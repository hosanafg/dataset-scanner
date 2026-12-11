import { resolveClassName } from './classMetadata';
import { moveDatasetEntryBetweenClasses } from './classMover';
import type {
  AuditReport,
  ClassBalanceStat,
  ClassMetadataFile,
  ConflictKind,
  DatasetEntry,
  EntryAuditRecord,
  FileRef,
  ScannedDataset,
} from '../types/dataset';
import {
  ensureWasmReady,
  parseYoloLabel,
  rewriteYoloClassId,
  type YoloLabelSummary,
} from '../wasm/bridge';

async function readFileFromRef(ref: FileRef): Promise<File> {
  return ref.kind === 'handle' ? ref.handle.getFile() : ref.file;
}

async function removeFileAtRelativePath(
  rootHandle: FileSystemDirectoryHandle,
  relativePath: string
): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length < 2) return;
  const filename = parts[parts.length - 1];
  let curr = rootHandle;
  for (let i = 0; i < parts.length - 1; i++) {
    curr = await curr.getDirectoryHandle(parts[i], { create: false });
  }
  await curr.removeEntry(filename);
}

async function ensureSubdir(
  parent: FileSystemDirectoryHandle,
  segments: string[]
): Promise<FileSystemDirectoryHandle> {
  let curr = parent;
  for (const seg of segments) {
    if (!seg) continue;
    curr = await curr.getDirectoryHandle(seg, { create: true });
  }
  return curr;
}

async function writeBytesToDir(
  dir: FileSystemDirectoryHandle,
  filename: string,
  data: ArrayBuffer | string
): Promise<FileSystemFileHandle> {
  const fileHandle = await dir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(data);
  await writable.close();
  return fileHandle;
}

export function normalizeRelativeFolder(input: string): string {
  const cleaned = input.trim().replace(/\\/g, '/');
  if (!cleaned) return '';
  const parts = cleaned
    .split('/')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && p !== '.');
  if (parts.some((p) => p === '..')) {
    throw new Error('O nome da pasta de destino não pode conter "..".');
  }
  return parts.join('/');
}

function resolvePrimaryClassId(summary: YoloLabelSummary | null): number {
  if (!summary || summary.class_counts.length === 0) return -1;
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

export interface EditEntryClassOptions {
  dataset: ScannedDataset;
  entry: DatasetEntry;
  newClassId: number;
  /** Usado apenas quando `dataset.layout === 'class-folders'`. */
  targetClassFolder: string | null;
  /** Usado quando `dataset.layout === 'flat'` (string vazia = raiz `images/`). */
  targetSubfolder?: string | null;
  rewriteLabelId: boolean;
  createEmptyLabelIfOrphan: boolean;
}

export interface EditEntryClassResult {
  updatedEntry: DatasetEntry;
  updatedLabelSummary: YoloLabelSummary | null;
  persistedToDisk: boolean;
}

/**
 * Edita a classe de uma imagem:
 * - Em layout `class-folders`: move imagem + `.txt` entre pastas de classes e atualiza o ID no `.txt`.
 * - Em layout `flat`: atualiza diretamente o ID da classe no arquivo `.txt` correspondente em `labels/`.
 */
export async function editEntryClass(
  options: EditEntryClassOptions
): Promise<EditEntryClassResult> {
  const {
    dataset,
    entry,
    newClassId,
    targetClassFolder,
    targetSubfolder,
    rewriteLabelId,
    createEmptyLabelIfOrphan,
  } = options;

  await ensureWasmReady();

  if (dataset.layout === 'class-folders' && targetClassFolder) {
    const normalizedClassFolder = normalizeRelativeFolder(targetClassFolder);
    if (!normalizedClassFolder || normalizedClassFolder.includes('/')) {
      throw new Error('Informe um nome válido para a pasta de classe (sem subpastas).');
    }

    if (normalizedClassFolder !== entry.classFolder) {
      const keyWithoutClass = entry.classFolder
        ? entry.id.slice(entry.classFolder.length + 1)
        : entry.id;
      const candidateId = `${normalizedClassFolder}/${keyWithoutClass}`;
      if (dataset.entries.some((e) => e.id === candidateId && e.id !== entry.id)) {
        throw new Error(
          `Já existe uma imagem "${entry.stem}" na pasta "${normalizedClassFolder}".`
        );
      }

      const moved = await moveDatasetEntryBetweenClasses({
        dataset,
        entry,
        targetClassFolder: normalizedClassFolder,
        rewriteClassId: rewriteLabelId ? newClassId : null,
        createEmptyLabelIfOrphan,
      });
      const summary =
        moved.updatedLabelText !== null ? parseYoloLabel(moved.updatedLabelText) : null;
      return {
        updatedEntry: moved.updatedEntry,
        updatedLabelSummary: summary,
        persistedToDisk: moved.persistedToDisk,
      };
    }
  }

  // Layout plano (`images/` + `labels/`): movimentação entre subpastas dentro do dataset
  const currentSubfolder = entry.id.includes('/')
    ? entry.id.slice(0, entry.id.lastIndexOf('/'))
    : '';
  const normalizedTargetSubfolder =
    dataset.layout === 'flat' && targetSubfolder !== undefined && targetSubfolder !== null
      ? normalizeRelativeFolder(targetSubfolder)
      : currentSubfolder;
  const isMovingFlatSubfolder =
    dataset.layout === 'flat' && normalizedTargetSubfolder !== currentSubfolder;

  if (isMovingFlatSubfolder) {
    const newId = normalizedTargetSubfolder
      ? `${normalizedTargetSubfolder}/${entry.stem}`
      : entry.stem;
    if (dataset.entries.some((e) => e.id === newId && e.id !== entry.id)) {
      throw new Error(
        `Já existe uma imagem "${entry.stem}" na pasta "${
          normalizedTargetSubfolder ? `images/${normalizedTargetSubfolder}` : 'images/'
        }".`
      );
    }

    let updatedText: string | null = null;
    if (entry.labelRef) {
      const labelFile = await readFileFromRef(entry.labelRef);
      const originalText = await labelFile.text();
      updatedText = rewriteLabelId
        ? rewriteYoloClassId(originalText, newClassId)
        : originalText;
    } else if (createEmptyLabelIfOrphan) {
      updatedText = '';
    }

    const targetSegments = normalizedTargetSubfolder
      ? normalizedTargetSubfolder.split('/').filter(Boolean)
      : [];
    const labelFilename = entry.labelRef?.name ?? `${entry.stem}.txt`;

    let newImageRef: FileRef | null = null;
    let newLabelRef: FileRef | null = null;
    let persistedToDisk = false;

    if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
      if (entry.imageRef) {
        const imagesRoot = await dataset.rootHandle.getDirectoryHandle('images', { create: true });
        const targetImagesDir = await ensureSubdir(imagesRoot, targetSegments);
        const imgFile = await readFileFromRef(entry.imageRef);
        const imgBuffer = await imgFile.arrayBuffer();
        const newImgHandle = await writeBytesToDir(targetImagesDir, entry.imageRef.name, imgBuffer);
        newImageRef = {
          kind: 'handle',
          handle: newImgHandle,
          name: entry.imageRef.name,
          relativePath: ['images', ...targetSegments, entry.imageRef.name].join('/'),
        };
        await removeFileAtRelativePath(dataset.rootHandle, entry.imageRef.relativePath);
      }

      if (updatedText !== null) {
        const labelsRoot = await dataset.rootHandle.getDirectoryHandle('labels', { create: true });
        const targetLabelsDir = await ensureSubdir(labelsRoot, targetSegments);
        const newLblHandle = await writeBytesToDir(targetLabelsDir, labelFilename, updatedText);
        newLabelRef = {
          kind: 'handle',
          handle: newLblHandle,
          name: labelFilename,
          relativePath: ['labels', ...targetSegments, labelFilename].join('/'),
        };
        if (entry.labelRef) {
          await removeFileAtRelativePath(dataset.rootHandle, entry.labelRef.relativePath);
        }
      }
      persistedToDisk = true;
    } else {
      if (entry.imageRef) {
        newImageRef = {
          ...entry.imageRef,
          relativePath: ['images', ...targetSegments, entry.imageRef.name].join('/'),
        };
      }
      if (updatedText !== null) {
        const virtualFile = new File([updatedText], labelFilename, { type: 'text/plain' });
        newLabelRef = {
          kind: 'file',
          file: virtualFile,
          name: labelFilename,
          relativePath: ['labels', ...targetSegments, labelFilename].join('/'),
          size: virtualFile.size,
        };
      }
      persistedToDisk = false;
    }

    return {
      updatedEntry: {
        id: newId,
        stem: entry.stem,
        classFolder: null,
        imageRef: newImageRef,
        labelRef: newLabelRef,
      },
      updatedLabelSummary: updatedText !== null ? parseYoloLabel(updatedText) : null,
      persistedToDisk,
    };
  }

  // Layout plano (`images/` + `labels/`) ou atualização apenas do `.txt` na mesma pasta
  let updatedText: string | null = null;
  if (entry.labelRef) {
    const labelFile = await readFileFromRef(entry.labelRef);
    const originalText = await labelFile.text();
    updatedText = rewriteLabelId
      ? rewriteYoloClassId(originalText, newClassId)
      : originalText;
  } else if (createEmptyLabelIfOrphan) {
    updatedText = '';
  } else {
    throw new Error(
      'Esta imagem não possui arquivo .txt associado. Marque a opção para criar uma label ou verifique a pasta labels/.'
    );
  }

  const labelFilename = entry.labelRef?.name ?? `${entry.stem}.txt`;
  const innerDirSegments = entry.id.includes('/')
    ? entry.id.slice(0, entry.id.lastIndexOf('/')).split('/').filter(Boolean)
    : [];

  let newLabelRef: FileRef = entry.labelRef as FileRef;
  let persistedToDisk = false;

  if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
    if (entry.labelRef && entry.labelRef.kind === 'handle') {
      const writable = await entry.labelRef.handle.createWritable();
      await writable.write(updatedText);
      await writable.close();
      newLabelRef = entry.labelRef;
    } else {
      const labelsRoot = await dataset.rootHandle.getDirectoryHandle('labels', { create: true });
      const targetDir = await ensureSubdir(labelsRoot, innerDirSegments);
      const handle = await targetDir.getFileHandle(labelFilename, { create: true });
      const writable = await handle.createWritable();
      await writable.write(updatedText);
      await writable.close();
      newLabelRef = {
        kind: 'handle',
        handle,
        name: labelFilename,
        relativePath: ['labels', ...innerDirSegments, labelFilename].join('/'),
      };
    }
    persistedToDisk = true;
  } else {
    const virtualFile = new File([updatedText], labelFilename, { type: 'text/plain' });
    newLabelRef = {
      kind: 'file',
      file: virtualFile,
      name: labelFilename,
      relativePath:
        entry.labelRef?.relativePath ?? ['labels', ...innerDirSegments, labelFilename].join('/'),
      size: virtualFile.size,
    };
    persistedToDisk = false;
  }

  return {
    updatedEntry: {
      ...entry,
      labelRef: newLabelRef,
    },
    updatedLabelSummary: parseYoloLabel(updatedText),
    persistedToDisk,
  };
}

export interface UpdateClassesTxtResult {
  metadataFile: ClassMetadataFile;
  classNames: Record<number, string>;
  persistedToDisk: boolean;
}

/**
 * Serializa o mapa de classes para o formato YOLO `classes.txt` (1 nome por linha, indexado por ID).
 */
export function serializeClassesTxt(classNames: Record<number, string>): string {
  const numericIds = Object.keys(classNames)
    .map((k) => Number(k))
    .filter((n) => Number.isInteger(n) && n >= 0);
  if (numericIds.length === 0) return '';
  const maxId = Math.max(...numericIds);
  const lines: string[] = [];
  for (let i = 0; i <= maxId; i++) {
    lines.push(classNames[i]?.trim() || `Class ${i}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Atualiza o mapa de classes e persiste o arquivo `classes.txt` no disco (quando em modo fs-access).
 */
export async function updateClassesTxtFile(
  dataset: ScannedDataset,
  classId: number,
  className: string
): Promise<UpdateClassesTxtResult> {
  const trimmedName = className.trim() || dataset.classNames[classId] || `Class ${classId}`;
  const nextClassNames: Record<number, string> = {
    ...dataset.classNames,
    [classId]: trimmedName,
  };
  const rawContent = serializeClassesTxt(nextClassNames);

  let persistedToDisk = false;
  if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
    let targetDir: FileSystemDirectoryHandle = dataset.rootHandle;

    // Se já existir `classes.txt` apenas em `labels/classes.txt` (e não na raiz), atualiza lá
    let existsInRoot = false;
    try {
      await dataset.rootHandle.getFileHandle('classes.txt', { create: false });
      existsInRoot = true;
    } catch {
      existsInRoot = false;
    }

    if (!existsInRoot && dataset.layout === 'flat') {
      try {
        const labelsDir = await dataset.rootHandle.getDirectoryHandle('labels', { create: false });
        await labelsDir.getFileHandle('classes.txt', { create: false });
        targetDir = labelsDir;
      } catch {
        targetDir = dataset.rootHandle;
      }
    }

    await writeBytesToDir(targetDir, 'classes.txt', rawContent);
    persistedToDisk = true;
  }

  return {
    metadataFile: {
      filename: 'classes.txt',
      rawContent,
      classNames: nextClassNames,
    },
    classNames: nextClassNames,
    persistedToDisk,
  };
}

export interface MoveExternalEntryResult {
  movedImageName: string | null;
  movedLabelName: string | null;
  targetDirName: string;
  removedFromDisk: boolean;
}

/**
 * Move uma imagem (e sua label `.txt` se existir) para qualquer pasta externa escolhida pelo usuário
 * via File System Access API, removendo os arquivos originais da pasta do dataset.
 */
export async function moveEntryToExternalDirectory(
  dataset: ScannedDataset,
  entry: DatasetEntry,
  targetDirHandle: FileSystemDirectoryHandle
): Promise<MoveExternalEntryResult> {
  if (entry.imageRef) {
    const imgFile = await readFileFromRef(entry.imageRef);
    const imgBuffer = await imgFile.arrayBuffer();
    await writeBytesToDir(targetDirHandle, entry.imageRef.name, imgBuffer);
  }

  if (entry.labelRef) {
    const lblFile = await readFileFromRef(entry.labelRef);
    const lblText = await lblFile.text();
    await writeBytesToDir(targetDirHandle, entry.labelRef.name, lblText);
  }

  let removedFromDisk = false;
  if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
    if (entry.imageRef) {
      await removeFileAtRelativePath(dataset.rootHandle, entry.imageRef.relativePath);
    }
    if (entry.labelRef) {
      await removeFileAtRelativePath(dataset.rootHandle, entry.labelRef.relativePath);
    }
    removedFromDisk = true;
  }

  return {
    movedImageName: entry.imageRef?.name ?? null,
    movedLabelName: entry.labelRef?.name ?? null,
    targetDirName: targetDirHandle.name,
    removedFromDisk,
  };
}

export interface DeleteEntryResult {
  deletedImageName: string | null;
  deletedLabelName: string | null;
  persistedToDisk: boolean;
}

/**
 * Exclui a imagem e a label `.txt` correspondente de forma sincronizada.
 */
export async function deleteEntryAndLabel(
  dataset: ScannedDataset,
  entry: DatasetEntry
): Promise<DeleteEntryResult> {
  let persistedToDisk = false;

  if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
    if (entry.imageRef) {
      await removeFileAtRelativePath(dataset.rootHandle, entry.imageRef.relativePath);
    }
    if (entry.labelRef) {
      await removeFileAtRelativePath(dataset.rootHandle, entry.labelRef.relativePath);
    }
    persistedToDisk = true;
  }

  return {
    deletedImageName: entry.imageRef?.name ?? null,
    deletedLabelName: entry.labelRef?.name ?? null,
    persistedToDisk,
  };
}

export interface BulkDeleteEntriesResult {
  deletedIds: string[];
  failedCount: number;
  persistedToDisk: boolean;
}

/**
 * Exclui múltiplas entradas (imagem + label `.txt`) em lote de forma sincronizada.
 */
export async function deleteEntriesAndLabels(
  dataset: ScannedDataset,
  entries: DatasetEntry[]
): Promise<BulkDeleteEntriesResult> {
  const deletedIds: string[] = [];
  let failedCount = 0;
  const persistedToDisk = dataset.ioMode === 'fs-access' && Boolean(dataset.rootHandle);

  for (const entry of entries) {
    try {
      await deleteEntryAndLabel(dataset, entry);
      deletedIds.push(entry.id);
    } catch {
      failedCount++;
    }
  }

  return {
    deletedIds,
    failedCount,
    persistedToDisk,
  };
}

/**
 * Atualiza o `AuditReport` incrementalmente após editar classe ou excluir imagem+label,
 * sem precisar reprocessar todas as 35k imagens do zero.
 */
export function recomputeAuditReport(
  dataset: ScannedDataset,
  prevReport: AuditReport,
  mutation:
    | { type: 'delete'; id: string }
    | { type: 'delete_many'; ids: string[] }
    | {
        type: 'update';
        oldId: string;
        updatedEntry: DatasetEntry;
        updatedLabelSummary: YoloLabelSummary | null;
      }
): AuditReport {
  const nextRecordsById: Record<string, EntryAuditRecord> = { ...prevReport.recordsById };

  let nextDuplicateGroups = prevReport.duplicateGroups.map((g) => ({
    ...g,
    member_ids: [...g.member_ids],
  }));

  if (mutation.type === 'delete') {
    delete nextRecordsById[mutation.id];
    nextDuplicateGroups = nextDuplicateGroups
      .map((g) => {
        const filtered = g.member_ids.filter((mid) => mid !== mutation.id);
        return {
          ...g,
          representative_id: filtered[0] ?? g.representative_id,
          member_ids: filtered,
        };
      })
      .filter((g) => g.member_ids.length >= 2);
  } else if (mutation.type === 'delete_many') {
    const deleteSet = new Set(mutation.ids);
    for (const id of deleteSet) {
      delete nextRecordsById[id];
    }
    nextDuplicateGroups = nextDuplicateGroups
      .map((g) => {
        const filtered = g.member_ids.filter((mid) => !deleteSet.has(mid));
        return {
          ...g,
          representative_id: filtered[0] ?? g.representative_id,
          member_ids: filtered,
        };
      })
      .filter((g) => g.member_ids.length >= 2);
  } else {
    const prevRec = nextRecordsById[mutation.oldId];
    delete nextRecordsById[mutation.oldId];

    if (prevRec) {
      const hasImage = mutation.updatedEntry.imageRef !== null;
      const hasLabel = mutation.updatedEntry.labelRef !== null;
      const summary = mutation.updatedLabelSummary;

      const issues: ConflictKind[] = [];
      if (hasImage && !prevRec.imageValid) issues.push('corrupted');
      if (hasImage && !hasLabel) issues.push('orphan_image');
      if (!hasImage && hasLabel) issues.push('orphan_label');
      if (summary?.is_empty) issues.push('unlabeled');
      if (summary?.is_multiclass) issues.push('multiclass');
      if (summary && summary.malformed_lines > 0) issues.push('malformed_label');

      nextRecordsById[mutation.updatedEntry.id] = {
        ...prevRec,
        id: mutation.updatedEntry.id,
        stem: mutation.updatedEntry.stem,
        classFolder: mutation.updatedEntry.classFolder,
        hasImage,
        hasLabel,
        imageName: mutation.updatedEntry.imageRef?.name ?? null,
        labelName: mutation.updatedEntry.labelRef?.name ?? null,
        labelSummary: summary,
        primaryClassId: resolvePrimaryClassId(summary),
        issues,
      };
    }

    if (mutation.oldId !== mutation.updatedEntry.id) {
      nextDuplicateGroups = nextDuplicateGroups.map((g) => ({
        ...g,
        representative_id:
          g.representative_id === mutation.oldId
            ? mutation.updatedEntry.id
            : g.representative_id,
        member_ids: g.member_ids.map((mid) =>
          mid === mutation.oldId ? mutation.updatedEntry.id : mid
        ),
      }));
    }
  }

  // Re-aplica marcação de duplicadas
  const duplicateIdSet = new Set<string>();
  for (const group of nextDuplicateGroups) {
    for (const memberId of group.member_ids) {
      duplicateIdSet.add(memberId);
    }
  }

  const corruptedIds: string[] = [];
  const orphanImageIds: string[] = [];
  const orphanLabelIds: string[] = [];
  const unlabeledIds: string[] = [];
  const multiclassIds: string[] = [];
  const malformedLabelIds: string[] = [];

  const imageCountByClass = new Map<number, number>();
  const instanceCountByClass = new Map<number, number>();
  let validPairedCount = 0;

  for (const rec of Object.values(nextRecordsById)) {
    const isDup = duplicateIdSet.has(rec.id);
    const hasDupFlag = rec.issues.includes('duplicate');
    if (isDup && !hasDupFlag) {
      rec.issues = [...rec.issues, 'duplicate'];
    } else if (!isDup && hasDupFlag) {
      rec.issues = rec.issues.filter((i) => i !== 'duplicate');
    }

    if (rec.issues.includes('corrupted')) corruptedIds.push(rec.id);
    if (rec.issues.includes('orphan_image')) orphanImageIds.push(rec.id);
    if (rec.issues.includes('orphan_label')) orphanLabelIds.push(rec.id);
    if (rec.issues.includes('unlabeled')) unlabeledIds.push(rec.id);
    if (rec.issues.includes('multiclass')) multiclassIds.push(rec.id);
    if (rec.issues.includes('malformed_label')) malformedLabelIds.push(rec.id);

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
      counts.length >= 2 &&
      (imageCount < meanCount * 0.5 || (maxCount >= 3 && imageCount <= maxCount / 3));
    return {
      classId: cid,
      className: resolveClassName(cid, dataset.classNames),
      imageCount,
      instanceCount,
      sharePct,
      isMinority,
    };
  });

  return {
    ...prevReport,
    totalEntries: Object.keys(nextRecordsById).length,
    validPairedCount,
    corruptedIds,
    orphanImageIds,
    orphanLabelIds,
    unlabeledIds,
    multiclassIds,
    malformedLabelIds,
    duplicateGroups: nextDuplicateGroups,
    duplicateIds: Array.from(duplicateIdSet),
    classStats,
    hasSevereImbalance,
    imbalanceRatio: Number.isFinite(imbalanceRatio) ? Number(imbalanceRatio.toFixed(2)) : 0,
    recordsById: nextRecordsById,
  };
}
