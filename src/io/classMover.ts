import type { DatasetEntry, FileRef, ScannedDataset } from '../types/dataset';
import { ensureWasmReady, rewriteYoloClassId } from '../wasm/bridge';

export interface MoveEntryOptions {
  dataset: ScannedDataset;
  entry: DatasetEntry;
  targetClassFolder: string;
  /** Novo ID numérico da classe no `.txt` (CA-13). Se null, mantém o conteúdo original. */
  rewriteClassId: number | null;
  /** Quando a imagem é órfã (sem `.txt`), se true cria um `.txt` vazio no destino (CA-14). */
  createEmptyLabelIfOrphan: boolean;
}

export interface MoveEntryResult {
  updatedEntry: DatasetEntry;
  updatedLabelText: string | null;
  persistedToDisk: boolean;
}

async function readFileFromRef(ref: FileRef): Promise<File> {
  return ref.kind === 'handle' ? ref.handle.getFile() : ref.file;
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

/**
 * Move uma imagem (e sua label `.txt` acoplada) entre pastas de classes (RF11 / RF12 / CA-12..CA-14).
 * No modo File System Access API, grava no diretório de destino e remove da origem em disco.
 * No modo fallback (`webkitdirectory`), atualiza as referências lógicas em memória para exportação `.zip`.
 */
export async function moveDatasetEntryBetweenClasses(
  options: MoveEntryOptions
): Promise<MoveEntryResult> {
  const { dataset, entry, targetClassFolder, rewriteClassId, createEmptyLabelIfOrphan } =
    options;

  if (dataset.layout !== 'class-folders') {
    throw new Error(
      'A movimentação entre pastas de classes só está disponível para datasets organizados por pastas de classes.'
    );
  }

  if (entry.classFolder === targetClassFolder) {
    throw new Error('A imagem já está na pasta de classe selecionada.');
  }

  // Extrai subcaminho interno após `<classFolder>/` (caso haja subpastas)
  const keyWithoutClass = entry.classFolder
    ? entry.id.slice(entry.classFolder.length + 1)
    : entry.id;
  const innerDirSegments = keyWithoutClass.includes('/')
    ? keyWithoutClass.slice(0, keyWithoutClass.lastIndexOf('/')).split('/').filter(Boolean)
    : [];

  let updatedLabelText: string | null = null;
  if (entry.labelRef) {
    const labelFile = await readFileFromRef(entry.labelRef);
    const originalText = await labelFile.text();
    if (rewriteClassId !== null) {
      await ensureWasmReady();
      updatedLabelText = rewriteYoloClassId(originalText, rewriteClassId);
    } else {
      updatedLabelText = originalText;
    }
  } else if (createEmptyLabelIfOrphan) {
    updatedLabelText = '';
  }

  const newId = `${targetClassFolder}/${keyWithoutClass}`;
  const labelFilename = entry.labelRef?.name ?? `${entry.stem}.txt`;

  if (dataset.ioMode === 'fs-access' && dataset.rootHandle) {
    const targetClassDir = await dataset.rootHandle.getDirectoryHandle(targetClassFolder, {
      create: true,
    });
    const targetImagesRoot = await targetClassDir.getDirectoryHandle('images', { create: true });
    const targetLabelsRoot = await targetClassDir.getDirectoryHandle('labels', { create: true });

    const targetImagesDir = await ensureSubdir(targetImagesRoot, innerDirSegments);
    const targetLabelsDir = await ensureSubdir(targetLabelsRoot, innerDirSegments);

    let newImageRef: FileRef | null = null;
    if (entry.imageRef) {
      const imgFile = await readFileFromRef(entry.imageRef);
      const imgBuffer = await imgFile.arrayBuffer();
      const newImgHandle = await writeBytesToDir(targetImagesDir, entry.imageRef.name, imgBuffer);
      const newRelPath = [targetClassFolder, 'images', ...innerDirSegments, entry.imageRef.name].join(
        '/'
      );
      newImageRef = {
        kind: 'handle',
        handle: newImgHandle,
        name: entry.imageRef.name,
        relativePath: newRelPath,
      };
      await removeFileAtRelativePath(dataset.rootHandle, entry.imageRef.relativePath);
    }

    let newLabelRef: FileRef | null = null;
    if (updatedLabelText !== null) {
      const newLblHandle = await writeBytesToDir(targetLabelsDir, labelFilename, updatedLabelText);
      const newRelPath = [targetClassFolder, 'labels', ...innerDirSegments, labelFilename].join(
        '/'
      );
      newLabelRef = {
        kind: 'handle',
        handle: newLblHandle,
        name: labelFilename,
        relativePath: newRelPath,
      };
      if (entry.labelRef) {
        await removeFileAtRelativePath(dataset.rootHandle, entry.labelRef.relativePath);
      }
    }

    return {
      updatedEntry: {
        id: newId,
        stem: entry.stem,
        classFolder: targetClassFolder,
        imageRef: newImageRef,
        labelRef: newLabelRef,
      },
      updatedLabelText,
      persistedToDisk: true,
    };
  }

  // Fallback read-only (webkitdirectory): atualiza referências em memória para a exportação .zip
  let newImageRef: FileRef | null = null;
  if (entry.imageRef) {
    const newRelPath = [targetClassFolder, 'images', ...innerDirSegments, entry.imageRef.name].join(
      '/'
    );
    newImageRef = { ...entry.imageRef, relativePath: newRelPath };
  }

  let newLabelRef: FileRef | null = null;
  if (updatedLabelText !== null) {
    const newRelPath = [targetClassFolder, 'labels', ...innerDirSegments, labelFilename].join('/');
    const virtualFile = new File([updatedLabelText], labelFilename, { type: 'text/plain' });
    newLabelRef = {
      kind: 'file',
      file: virtualFile,
      name: labelFilename,
      relativePath: newRelPath,
      size: virtualFile.size,
    };
  }

  return {
    updatedEntry: {
      id: newId,
      stem: entry.stem,
      classFolder: targetClassFolder,
      imageRef: newImageRef,
      labelRef: newLabelRef,
    },
    updatedLabelText,
    persistedToDisk: false,
  };
}
