import * as Comlink from 'comlink';
import type {
  ConflictKind,
  DatasetEntry,
  EntryAuditRecord,
  FileRef,
} from '../types/dataset';
import {
  auditImageBytes,
  ensureWasmReady,
  findDuplicateGroups,
  parseYoloLabel,
  type DuplicateGroup,
  type HashEntry,
  type YoloLabelSummary,
} from '../wasm/bridge';

async function readFileFromRef(ref: FileRef): Promise<File> {
  return ref.kind === 'handle' ? ref.handle.getFile() : ref.file;
}

function resolvePrimaryClassId(summary: YoloLabelSummary | null): number {
  if (!summary || summary.class_counts.length === 0) return -1;
  // Escolhe a classe com mais instâncias na imagem (em empate, menor ID)
  let bestId = summary.class_counts[0][0];
  let bestCount = summary.class_counts[0][1];
  for (let i = 1; i < summary.class_counts.length; i++) {
    const [cid, count] = summary.class_counts[i];
    if (count > bestCount || (count === bestCount && cid < bestId)) {
      bestId = cid;
      bestCount = count;
    }
  }
  return bestId;
}

const auditWorkerApi = {
  async warmup(): Promise<void> {
    await ensureWasmReady();
  },

  async processBatch(
    batch: DatasetEntry[],
    computeDhash: boolean
  ): Promise<EntryAuditRecord[]> {
    await ensureWasmReady();

    const results: EntryAuditRecord[] = new Array(batch.length);

    for (let i = 0; i < batch.length; i++) {
      const entry = batch[i];
      const issues: ConflictKind[] = [];
      const hasImage = entry.imageRef !== null;
      const hasLabel = entry.labelRef !== null;

      let imageValid = false;
      let imageFormat: string | null = null;
      let width = 0;
      let height = 0;
      let imageError: string | null = null;
      let dhashHex: string | null = null;

      if (entry.imageRef) {
        try {
          const file = await readFileFromRef(entry.imageRef);
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const audit = auditImageBytes(bytes, computeDhash);
          imageValid = audit.valid;
          imageFormat = audit.format;
          width = audit.width;
          height = audit.height;
          imageError = audit.error;
          dhashHex = audit.dhash_hex;
          if (!audit.valid) {
            issues.push('corrupted');
          }
        } catch (err) {
          imageValid = false;
          imageError =
            err instanceof Error ? err.message : 'Falha ao ler arquivo de imagem';
          issues.push('corrupted');
        }
      }

      let labelSummary: YoloLabelSummary | null = null;
      if (entry.labelRef) {
        try {
          const file = await readFileFromRef(entry.labelRef);
          const text = await file.text();
          labelSummary = parseYoloLabel(text);
          if (labelSummary.is_empty) {
            issues.push('unlabeled');
          }
          if (labelSummary.is_multiclass) {
            issues.push('multiclass');
          }
          if (labelSummary.malformed_lines > 0) {
            issues.push('malformed_label');
          }
        } catch {
          issues.push('malformed_label');
        }
      }

      if (hasImage && !hasLabel) {
        issues.push('orphan_image');
      } else if (!hasImage && hasLabel) {
        issues.push('orphan_label');
      }

      results[i] = {
        id: entry.id,
        stem: entry.stem,
        classFolder: entry.classFolder,
        hasImage,
        hasLabel,
        imageName: entry.imageRef?.name ?? null,
        labelName: entry.labelRef?.name ?? null,
        imageValid,
        imageFormat,
        width,
        height,
        imageError,
        dhashHex,
        labelSummary,
        primaryClassId: resolvePrimaryClassId(labelSummary),
        issues,
      };
    }

    return results;
  },

  async findDuplicates(
    entries: HashEntry[],
    maxDistance: number
  ): Promise<DuplicateGroup[]> {
    await ensureWasmReady();
    return findDuplicateGroups(entries, maxDistance);
  },
};

export type AuditWorkerApi = typeof auditWorkerApi;

Comlink.expose(auditWorkerApi);
