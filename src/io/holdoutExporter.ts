import { Zip, ZipPassThrough } from 'fflate';
import type {
  AuditReport,
  DatasetEntry,
  FileRef,
  ScannedDataset,
} from '../types/dataset';
import {
  computeHoldoutSplit,
  ensureWasmReady,
  type HoldoutItem,
  type HoldoutSplitResult,
} from '../wasm/bridge';

export type PartitionName = 'train' | 'val' | 'test';

export interface HoldoutPlan {
  eligibleCount: number;
  excludedCorrupted: number;
  excludedOrphans: number;
  excludedUnlabeled: number;
  split: HoldoutSplitResult;
  perClassCounts: Array<{
    classId: number;
    train: number;
    val: number;
    test: number;
    total: number;
  }>;
}

export interface ExportProgress {
  writtenPairs: number;
  totalPairs: number;
  percent: number;
  currentFile: string;
}

export class ExportCancelledError extends Error {
  constructor() {
    super('Exportação interrompida pelo usuário.');
    this.name = 'ExportCancelledError';
  }
}

export interface ExportResult {
  totalPairsExported: number;
  trainCount: number;
  valCount: number;
  testCount: number;
  wroteLocalDirectory: boolean;
  downloadedZip: boolean;
  metadataCopied: string | null;
  elapsedMs: number;
}

async function readFileBytes(ref: FileRef): Promise<Uint8Array> {
  const file = ref.kind === 'handle' ? await ref.handle.getFile() : ref.file;
  return new Uint8Array(await file.arrayBuffer());
}

/**
 * Seleciona apenas pares válidos 1:1 (excluindo corrompidas e órfãs — CA-07 / CA-08 / CA-20)
 * e calcula o particionamento Holdout exato no motor Rust/Wasm (RF04 / RF05 / CA-15).
 */
export async function buildHoldoutPlan(params: {
  dataset: ScannedDataset;
  report: AuditReport;
  stratified: boolean;
  trainPct: number;
  valPct: number;
  testPct: number;
  includeUnlabeled: boolean;
  seed?: number;
}): Promise<HoldoutPlan> {
  const {
    dataset,
    report,
    stratified,
    trainPct,
    valPct,
    testPct,
    includeUnlabeled,
    seed = 42,
  } = params;

  await ensureWasmReady();

  const items: HoldoutItem[] = [];
  const classById = new Map<string, number>();

  let excludedCorrupted = 0;
  let excludedOrphans = 0;
  let excludedUnlabeled = 0;

  for (const entry of dataset.entries) {
    const rec = report.recordsById[entry.id];
    if (!rec) continue;

    // Pareamento 1:1 obrigatório (CA-20)
    if (!entry.imageRef || !entry.labelRef) {
      excludedOrphans++;
      continue;
    }

    // Imagens ilegíveis sempre excluídas (CA-07)
    if (!rec.imageValid || rec.issues.includes('corrupted')) {
      excludedCorrupted++;
      continue;
    }

    // Imagens sem anotação conforme escolha do usuário (CA-09)
    if (rec.issues.includes('unlabeled') && !includeUnlabeled) {
      excludedUnlabeled++;
      continue;
    }

    items.push({ id: entry.id, class_id: rec.primaryClassId });
    classById.set(entry.id, rec.primaryClassId);
  }

  const split = computeHoldoutSplit(items, stratified, trainPct, valPct, testPct, seed);

  // Estatísticas por classe na prévia (para validar CA-15 visualmente)
  const perClassMap = new Map<number, { train: number; val: number; test: number }>();
  const bump = (id: string, part: PartitionName) => {
    const cid = classById.get(id) ?? -1;
    const row = perClassMap.get(cid) ?? { train: 0, val: 0, test: 0 };
    row[part]++;
    perClassMap.set(cid, row);
  };

  split.train.forEach((id) => bump(id, 'train'));
  split.val.forEach((id) => bump(id, 'val'));
  split.test.forEach((id) => bump(id, 'test'));

  const perClassCounts = Array.from(perClassMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([classId, counts]) => ({
      classId,
      train: counts.train,
      val: counts.val,
      test: counts.test,
      total: counts.train + counts.val + counts.test,
    }));

  return {
    eligibleCount: items.length,
    excludedCorrupted,
    excludedOrphans,
    excludedUnlabeled,
    split,
    perClassCounts,
  };
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(dot) : '';
}

function getEntryDirSegments(entry: DatasetEntry): string[] {
  if (!entry.id.includes('/')) return [];
  return entry.id
    .slice(0, entry.id.lastIndexOf('/'))
    .split('/')
    .filter(Boolean);
}

function resolveUniqueStem(
  stem: string,
  dirKey: string,
  usedStemsByDir: Map<string, Set<string>>
): string {
  let usedStems = usedStemsByDir.get(dirKey);
  if (!usedStems) {
    usedStems = new Set<string>();
    usedStemsByDir.set(dirKey, usedStems);
  }
  if (!usedStems.has(stem)) {
    usedStems.add(stem);
    return stem;
  }
  let counter = 1;
  while (usedStems.has(`${stem}_${counter}`)) {
    counter++;
  }
  const unique = `${stem}_${counter}`;
  usedStems.add(unique);
  return unique;
}

async function getOrCreateSubdir(
  root: FileSystemDirectoryHandle,
  segments: string[],
  cache: Map<string, FileSystemDirectoryHandle>
): Promise<FileSystemDirectoryHandle> {
  if (segments.length === 0) return root;
  const fullKey = segments.join('/');
  const cached = cache.get(fullKey);
  if (cached) return cached;

  let curr = root;
  let prefix = '';
  for (const seg of segments) {
    prefix = prefix ? `${prefix}/${seg}` : seg;
    let next = cache.get(prefix);
    if (!next) {
      next = await curr.getDirectoryHandle(seg, { create: true });
      cache.set(prefix, next);
    }
    curr = next;
  }
  return curr;
}

async function writeUint8ArrayToDir(
  dir: FileSystemDirectoryHandle,
  filename: string,
  bytes: Uint8Array
): Promise<void> {
  const handle = await dir.getFileHandle(filename, { create: true });
  const writable = await handle.createWritable();
  // Copia para ArrayBuffer padrão para compatibilidade estrita com FileSystemWriteChunkType
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await writable.write(copy.buffer);
  await writable.close();
}

function pushZipPassThrough(zip: Zip, path: string, bytes: Uint8Array): void {
  const entry = new ZipPassThrough(path);
  zip.add(entry);
  entry.push(bytes, true);
}

/**
 * Executa a exportação Holdout gravando diretamente no diretório local selecionado (RF13)
 * e/ou empacotando `holdout.zip` via `fflate` com nível 0 (RF14 / RF15 / RF16 / CA-16..CA-20).
 */
export async function executeHoldoutExport(params: {
  dataset: ScannedDataset;
  plan: HoldoutPlan;
  outputDirHandle: FileSystemDirectoryHandle | null;
  exportZip: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: ExportProgress) => void;
}): Promise<ExportResult> {
  const { dataset, plan, outputDirHandle, exportZip, signal, onProgress } = params;

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new ExportCancelledError();
    }
  };

  checkAborted();

  if (!outputDirHandle && !exportZip) {
    throw new Error(
      'Nenhum destino de saída selecionado. Escolha um diretório local ou marque a exportação em .zip.'
    );
  }

  const startTime = performance.now();
  const entryById = new Map<string, DatasetEntry>();
  for (const e of dataset.entries) {
    entryById.set(e.id, e);
  }

  // Preparar árvore local `holdout/images/{train,val,test}` e `holdout/labels/{train,val,test}`
  let holdoutRoot: FileSystemDirectoryHandle | null = null;
  let localImageDirs: Record<PartitionName, FileSystemDirectoryHandle> | null = null;
  let localLabelDirs: Record<PartitionName, FileSystemDirectoryHandle> | null = null;

  if (outputDirHandle) {
    holdoutRoot = await outputDirHandle.getDirectoryHandle('holdout', { create: true });
    const imagesRoot = await holdoutRoot.getDirectoryHandle('images', { create: true });
    const labelsRoot = await holdoutRoot.getDirectoryHandle('labels', { create: true });

    localImageDirs = {
      train: await imagesRoot.getDirectoryHandle('train', { create: true }),
      val: await imagesRoot.getDirectoryHandle('val', { create: true }),
      test: await imagesRoot.getDirectoryHandle('test', { create: true }),
    };
    localLabelDirs = {
      train: await labelsRoot.getDirectoryHandle('train', { create: true }),
      val: await labelsRoot.getDirectoryHandle('val', { create: true }),
      test: await labelsRoot.getDirectoryHandle('test', { create: true }),
    };
  }

  // Preparar stream fflate (compressão nível 0 — ZipPassThrough)
  const zipChunks: BlobPart[] = [];
  let zipInstance: Zip | null = null;
  let zipFinishedPromise: Promise<void> | null = null;

  if (exportZip) {
    zipFinishedPromise = new Promise<void>((resolve, reject) => {
      zipInstance = new Zip((err, data, final) => {
        if (err) {
          reject(err);
          return;
        }
        if (data && data.byteLength > 0) {
          const chunkCopy = new Uint8Array(data.byteLength);
          chunkCopy.set(data);
          zipChunks.push(chunkCopy.buffer);
        }
        if (final) {
          resolve();
        }
      });
    });
  }

  // Copiar `classes.txt` ou `data.yaml` para a raiz de `holdout/` (RF16)
  let metadataCopied: string | null = null;
  if (dataset.metadataFile) {
    const encoder = new TextEncoder();
    const metaBytes = encoder.encode(dataset.metadataFile.rawContent);
    metadataCopied = dataset.metadataFile.filename;

    if (holdoutRoot) {
      await writeUint8ArrayToDir(holdoutRoot, dataset.metadataFile.filename, metaBytes);
    }
    if (zipInstance) {
      pushZipPassThrough(zipInstance, `holdout/${dataset.metadataFile.filename}`, metaBytes);
    }
  }

  const partitions: Array<{ name: PartitionName; ids: string[] }> = [
    { name: 'train', ids: plan.split.train },
    { name: 'val', ids: plan.split.val },
    { name: 'test', ids: plan.split.test },
  ];

  const totalPairs =
    plan.split.train.length + plan.split.val.length + plan.split.test.length;
  let writtenPairs = 0;

  onProgress?.({
    writtenPairs: 0,
    totalPairs,
    percent: 0,
    currentFile: 'Iniciando exportação...',
  });

  for (const part of partitions) {
    const usedStemsByDir = new Map<string, Set<string>>();
    const imgSubdirCache = new Map<string, FileSystemDirectoryHandle>();
    const lblSubdirCache = new Map<string, FileSystemDirectoryHandle>();

    for (const id of part.ids) {
      checkAborted();

      const entry = entryById.get(id);
      if (!entry || !entry.imageRef || !entry.labelRef) continue;

      const dirSegments = getEntryDirSegments(entry);
      const dirKey = dirSegments.join('/');
      const uniqueStem = resolveUniqueStem(entry.stem, dirKey, usedStemsByDir);
      const imgExt = getExtension(entry.imageRef.name) || '.jpg';
      const imgFilename = `${uniqueStem}${imgExt}`;
      const lblFilename = `${uniqueStem}.txt`;
      const relImgPath = dirKey ? `${dirKey}/${imgFilename}` : imgFilename;
      const relLblPath = dirKey ? `${dirKey}/${lblFilename}` : lblFilename;

      // Lê uma vez e grava em ambos os destinos (local e/ou zip) sem reter em memória
      const [imgBytes, lblBytes] = await Promise.all([
        readFileBytes(entry.imageRef),
        readFileBytes(entry.labelRef),
      ]);

      checkAborted();

      if (localImageDirs && localLabelDirs) {
        const [targetImgDir, targetLblDir] = await Promise.all([
          getOrCreateSubdir(localImageDirs[part.name], dirSegments, imgSubdirCache),
          getOrCreateSubdir(localLabelDirs[part.name], dirSegments, lblSubdirCache),
        ]);
        await Promise.all([
          writeUint8ArrayToDir(targetImgDir, imgFilename, imgBytes),
          writeUint8ArrayToDir(targetLblDir, lblFilename, lblBytes),
        ]);
      }

      if (zipInstance) {
        pushZipPassThrough(zipInstance, `holdout/images/${part.name}/${relImgPath}`, imgBytes);
        pushZipPassThrough(zipInstance, `holdout/labels/${part.name}/${relLblPath}`, lblBytes);
      }

      writtenPairs++;
      if (writtenPairs % 5 === 0 || writtenPairs === totalPairs) {
        onProgress?.({
          writtenPairs,
          totalPairs,
          percent: totalPairs > 0 ? Math.round((writtenPairs / totalPairs) * 100) : 100,
          currentFile: `holdout/images/${part.name}/${relImgPath}`,
        });
        // Cede um tick para manter o botão de cancelar instantaneamente responsivo
        await new Promise((r) => setTimeout(r, 0));
      }
    }
  }

  checkAborted();

  if (zipInstance && zipFinishedPromise) {
    (zipInstance as Zip).end();
    await zipFinishedPromise;

    const blob = new Blob(zipChunks, { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'holdout.zip';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return {
    totalPairsExported: writtenPairs,
    trainCount: plan.split.train.length,
    valCount: plan.split.val.length,
    testCount: plan.split.test.length,
    wroteLocalDirectory: Boolean(outputDirHandle),
    downloadedZip: exportZip,
    metadataCopied,
    elapsedMs: Math.round(performance.now() - startTime),
  };
}
