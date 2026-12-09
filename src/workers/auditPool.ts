import * as Comlink from 'comlink';
import { resolveClassName } from '../io/classMetadata';
import type {
  AuditProgress,
  AuditReport,
  ClassBalanceStat,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from '../types/dataset';
import type { HashEntry } from '../wasm/bridge';
import type { AuditWorkerApi } from './audit.worker';

export interface AuditRunOptions {
  computeDhash?: boolean;
  duplicateThreshold?: number;
  batchSize?: number;
  onProgress?: (progress: AuditProgress) => void;
}

interface WorkerSlot {
  raw: Worker;
  api: Comlink.Remote<AuditWorkerApi>;
}

export class AuditWorkerPool {
  private slots: WorkerSlot[] = [];
  public readonly workerCount: number;

  constructor(maxWorkers?: number) {
    const hw =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    // Limita a 8 workers simultâneos para conter pico de RAM Wasm em datasets de até 80k imagens (~10 GB)
    this.workerCount = Math.max(2, Math.min(maxWorkers ?? hw, 8));
  }

  private ensureSpawned(): void {
    if (this.slots.length > 0) return;
    for (let i = 0; i < this.workerCount; i++) {
      const raw = new Worker(new URL('./audit.worker.ts', import.meta.url), {
        type: 'module',
      });
      const api = Comlink.wrap<AuditWorkerApi>(raw);
      this.slots.push({ raw, api });
    }
  }

  async runAudit(
    dataset: ScannedDataset,
    options: AuditRunOptions = {}
  ): Promise<AuditReport> {
    const {
      computeDhash = true,
      duplicateThreshold = 4,
      batchSize = 64,
      onProgress,
    } = options;

    const startTime = performance.now();
    this.ensureSpawned();

    const entries = dataset.entries;
    const total = entries.length;

    // Aquece os módulos Wasm em paralelo nos workers
    await Promise.all(this.slots.map((s) => s.api.warmup()));

    const batches: DatasetEntry[][] = [];
    for (let i = 0; i < total; i += batchSize) {
      batches.push(entries.slice(i, i + batchSize));
    }

    let nextBatchIdx = 0;
    let processed = 0;

    const recordsById: Record<string, EntryAuditRecord> = {};
    const corruptedIds: string[] = [];
    const orphanImageIds: string[] = [];
    const orphanLabelIds: string[] = [];
    const unlabeledIds: string[] = [];
    const multiclassIds: string[] = [];
    const malformedLabelIds: string[] = [];
    const hashEntries: HashEntry[] = [];

    const imageCountByClass = new Map<number, number>();
    const instanceCountByClass = new Map<number, number>();
    let validPairedCount = 0;

    onProgress?.({
      processed: 0,
      total,
      phase: 'auditing',
      percent: 0,
    });

    const runWorkerLoop = async (slot: WorkerSlot) => {
      while (true) {
        const currentIdx = nextBatchIdx++;
        if (currentIdx >= batches.length) break;

        const batch = batches[currentIdx];
        const batchResults = await slot.api.processBatch(batch, computeDhash);

        for (let i = 0; i < batchResults.length; i++) {
          const rec = batchResults[i];
          recordsById[rec.id] = rec;

          if (rec.issues.includes('corrupted')) corruptedIds.push(rec.id);
          if (rec.issues.includes('orphan_image')) orphanImageIds.push(rec.id);
          if (rec.issues.includes('orphan_label')) orphanLabelIds.push(rec.id);
          if (rec.issues.includes('unlabeled')) unlabeledIds.push(rec.id);
          if (rec.issues.includes('multiclass')) multiclassIds.push(rec.id);
          if (rec.issues.includes('malformed_label')) malformedLabelIds.push(rec.id);

          if (rec.imageValid && rec.dhashHex) {
            hashEntries.push({ id: rec.id, dhash_hex: rec.dhashHex });
          }

          if (rec.hasImage && rec.hasLabel && rec.imageValid) {
            validPairedCount++;
          }

          if (rec.labelSummary && rec.labelSummary.class_counts.length > 0) {
            for (const [cid, count] of rec.labelSummary.class_counts) {
              imageCountByClass.set(cid, (imageCountByClass.get(cid) ?? 0) + 1);
              instanceCountByClass.set(cid, (instanceCountByClass.get(cid) ?? 0) + count);
            }
          }
        }

        processed += batch.length;
        onProgress?.({
          processed,
          total,
          phase: 'auditing',
          percent: total > 0 ? Math.min(92, Math.round((processed / total) * 92)) : 92,
        });
      }
    };

    await Promise.all(this.slots.map((slot) => runWorkerLoop(slot)));

    onProgress?.({
      processed: total,
      total,
      phase: 'deduplicating',
      percent: 95,
    });

    const duplicateGroups =
      computeDhash && hashEntries.length >= 2
        ? await this.slots[0].api.findDuplicates(hashEntries, duplicateThreshold)
        : [];

    const duplicateIdSet = new Set<string>();
    for (const group of duplicateGroups) {
      for (const memberId of group.member_ids) {
        duplicateIdSet.add(memberId);
        const rec = recordsById[memberId];
        if (rec && !rec.issues.includes('duplicate')) {
          rec.issues.push('duplicate');
        }
      }
    }

    // Cálculo de balanceamento entre classes (RF07 / CA-11)
    const allClassIds = Array.from(imageCountByClass.keys()).sort((a, b) => a - b);
    const totalClassImages = allClassIds.reduce(
      (acc, cid) => acc + (imageCountByClass.get(cid) ?? 0),
      0
    );
    const counts = allClassIds.map((cid) => imageCountByClass.get(cid) ?? 0);
    const maxCount = counts.length > 0 ? Math.max(...counts) : 0;
    const minCount = counts.length > 0 ? Math.min(...counts) : 0;
    const meanCount = counts.length > 0 ? totalClassImages / counts.length : 0;
    const imbalanceRatio = minCount > 0 ? maxCount / minCount : maxCount > 0 ? Infinity : 1;
    const hasSevereImbalance = counts.length >= 2 && imbalanceRatio >= 3;

    const classStats: ClassBalanceStat[] = allClassIds.map((cid) => {
      const imageCount = imageCountByClass.get(cid) ?? 0;
      const instanceCount = instanceCountByClass.get(cid) ?? 0;
      const sharePct =
        totalClassImages > 0 ? Number(((imageCount / totalClassImages) * 100).toFixed(1)) : 0;
      const isMinority =
        counts.length >= 2 && (imageCount < meanCount * 0.5 || (maxCount >= 3 && imageCount <= maxCount / 3));
      return {
        classId: cid,
        className: resolveClassName(cid, dataset.classNames),
        imageCount,
        instanceCount,
        sharePct,
        isMinority,
      };
    });

    const elapsedMs = Math.round(performance.now() - startTime);

    onProgress?.({
      processed: total,
      total,
      phase: 'done',
      percent: 100,
    });

    return {
      totalEntries: total,
      validPairedCount,
      corruptedIds,
      orphanImageIds,
      orphanLabelIds,
      unlabeledIds,
      multiclassIds,
      malformedLabelIds,
      duplicateGroups,
      duplicateIds: Array.from(duplicateIdSet),
      classStats,
      hasSevereImbalance,
      imbalanceRatio: Number.isFinite(imbalanceRatio) ? Number(imbalanceRatio.toFixed(2)) : 0,
      elapsedMs,
      workerCount: this.workerCount,
      recordsById,
    };
  }

  terminate(): void {
    for (const slot of this.slots) {
      slot.raw.terminate();
    }
    this.slots = [];
  }
}
