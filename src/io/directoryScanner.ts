import {
  type ClassMetadataFile,
  type DatasetEntry,
  type DatasetLayout,
  type FileRef,
  IMAGE_EXTENSIONS,
  type ScannedDataset,
} from '../types/dataset';
import { parseClassesTxt, parseDataYaml } from './classMetadata';

export const MAX_DATASET_IMAGES = 80_000;
/** ~10 GB com margem operacional (~10.5 GiB) para datasets grandes no navegador. */
export const MAX_DATASET_BYTES = Math.round(10.5 * 1024 * 1024 * 1024);

export class DatasetStructureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatasetStructureError';
  }
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function getExtension(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return '';
  return filename.slice(dot).toLowerCase();
}

function getStem(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return filename;
  return filename.slice(0, dot);
}

function isImageFile(filename: string): boolean {
  return IMAGE_EXTENSIONS.has(getExtension(filename));
}

function isLabelFile(filename: string): boolean {
  const lower = filename.toLowerCase();
  if (lower === 'classes.txt') return false;
  return getExtension(filename) === '.txt';
}

async function readMetadataFromDirHandle(
  dirHandle: FileSystemDirectoryHandle,
  candidates: readonly ('data.yaml' | 'classes.txt')[]
): Promise<ClassMetadataFile | null> {
  for (const candidate of candidates) {
    try {
      const fileHandle = await dirHandle.getFileHandle(candidate);
      const file = await fileHandle.getFile();
      const rawContent = await file.text();
      const classNames =
        candidate === 'data.yaml' ? parseDataYaml(rawContent) : parseClassesTxt(rawContent);
      if (Object.keys(classNames).length > 0) {
        return { filename: candidate, rawContent, classNames };
      }
    } catch {
      // Arquivo opcional não encontrado
    }
  }
  return null;
}

async function collectFilesFromDirHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix: string,
  predicate: (name: string) => boolean
): Promise<Map<string, FileRef>> {
  const map = new Map<string, FileRef>();

  async function walk(current: FileSystemDirectoryHandle, relPrefix: string) {
    for await (const [name, handle] of current.entries()) {
      if (handle.kind === 'directory') {
        const nextPrefix = relPrefix ? `${relPrefix}/${name}` : name;
        await walk(handle as FileSystemDirectoryHandle, nextPrefix);
      } else if (handle.kind === 'file' && predicate(name)) {
        const stem = getStem(name);
        const key = relPrefix ? `${relPrefix}/${stem}` : stem;
        const relativePath = relPrefix ? `${prefix}/${relPrefix}/${name}` : `${prefix}/${name}`;
        map.set(key, {
          kind: 'handle',
          handle: handle as FileSystemFileHandle,
          name,
          relativePath,
        });
      }
    }
  }

  await walk(dirHandle, '');
  return map;
}

function mergePairs(
  entriesMap: Map<string, DatasetEntry>,
  imageMap: Map<string, FileRef>,
  labelMap: Map<string, FileRef>,
  classFolder: string | null
) {
  const allKeys = new Set<string>([...imageMap.keys(), ...labelMap.keys()]);
  for (const key of allKeys) {
    const id = classFolder ? `${classFolder}/${key}` : key;
    const stem = key.includes('/') ? key.slice(key.lastIndexOf('/') + 1) : key;
    entriesMap.set(id, {
      id,
      stem,
      classFolder,
      imageRef: imageMap.get(key) ?? null,
      labelRef: labelMap.get(key) ?? null,
    });
  }
}

/**
 * Abre o seletor nativo de diretório (File System Access API — RF01) e mapeia
 * os ponteiros dos arquivos sem carregar seus conteúdos em RAM.
 */
export async function pickAndScanDirectory(
  onScanStart?: () => void
): Promise<ScannedDataset> {
  if (!supportsFileSystemAccess() || !window.showDirectoryPicker) {
    throw new Error('File System Access API não suportada neste navegador.');
  }

  const rootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
  onScanStart?.();
  return scanDirectoryHandle(rootHandle);
}

export async function scanDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle
): Promise<ScannedDataset> {
  const startTime = performance.now();
  const topDirs = new Map<string, FileSystemDirectoryHandle>();
  for await (const [name, handle] of rootHandle.entries()) {
    if (handle.kind === 'directory') {
      topDirs.set(name, handle as FileSystemDirectoryHandle);
    }
  }

  const hasRootImages = topDirs.has('images');
  const hasRootLabels = topDirs.has('labels');

  const entriesMap = new Map<string, DatasetEntry>();
  let layout: DatasetLayout = 'flat';
  const classFolders: string[] = [];

  if (hasRootImages && hasRootLabels) {
    layout = 'flat';
    const imagesDir = topDirs.get('images')!;
    const labelsDir = topDirs.get('labels')!;
    const [imageMap, labelMap] = await Promise.all([
      collectFilesFromDirHandle(imagesDir, 'images', isImageFile),
      collectFilesFromDirHandle(labelsDir, 'labels', isLabelFile),
    ]);
    mergePairs(entriesMap, imageMap, labelMap, null);
  } else if (hasRootImages !== hasRootLabels) {
    const missing = !hasRootImages ? 'images/' : 'labels/';
    throw new DatasetStructureError(
      `Estrutura inválida: o diretório obrigatório "${missing}" não foi encontrado na pasta "${rootHandle.name}".`
    );
  } else {
    // Verifica estrutura organizada por pastas de classes (<classe>/images e <classe>/labels)
    for (const [subName, subHandle] of topDirs.entries()) {
      let subImages: FileSystemDirectoryHandle | null = null;
      let subLabels: FileSystemDirectoryHandle | null = null;
      for await (const [childName, childHandle] of subHandle.entries()) {
        if (childHandle.kind === 'directory') {
          if (childName === 'images') subImages = childHandle as FileSystemDirectoryHandle;
          if (childName === 'labels') subLabels = childHandle as FileSystemDirectoryHandle;
        }
      }
      if (subImages && subLabels) {
        classFolders.push(subName);
        const [imageMap, labelMap] = await Promise.all([
          collectFilesFromDirHandle(subImages, `${subName}/images`, isImageFile),
          collectFilesFromDirHandle(subLabels, `${subName}/labels`, isLabelFile),
        ]);
        mergePairs(entriesMap, imageMap, labelMap, subName);
      }
    }

    if (classFolders.length === 0) {
      throw new DatasetStructureError(
        `Estrutura inválida: os diretórios obrigatórios "images/" e "labels/" não foram encontrados em "${rootHandle.name}" (nem em subpastas de classes).`
      );
    }
    layout = 'class-folders';
    classFolders.sort((a, b) => a.localeCompare(b));
  }

  let metadataFile = await readMetadataFromDirHandle(rootHandle, ['data.yaml', 'classes.txt']);
  if (!metadataFile && topDirs.has('labels')) {
    metadataFile = await readMetadataFromDirHandle(topDirs.get('labels')!, ['classes.txt']);
  }
  if (!metadataFile && layout === 'class-folders') {
    for (const folder of classFolders) {
      const subHandle = topDirs.get(folder);
      if (!subHandle) continue;
      try {
        const subLabels = await subHandle.getDirectoryHandle('labels');
        const found = await readMetadataFromDirHandle(subLabels, ['classes.txt']);
        if (found) {
          metadataFile = found;
          break;
        }
      } catch {
        // Ignora
      }
    }
  }
  const classNames: Record<number, string> = { ...(metadataFile?.classNames ?? {}) };

  // Se for layout por pastas de classes e não houver classes.txt/data.yaml, mapeia nomes das pastas
  if (layout === 'class-folders' && Object.keys(classNames).length === 0) {
    classFolders.forEach((folder, idx) => {
      classNames[idx] = folder;
    });
  }

  const entries = Array.from(entriesMap.values()).sort((a, b) => a.id.localeCompare(b.id));
  let totalImages = 0;
  let totalLabels = 0;
  for (const e of entries) {
    if (e.imageRef) totalImages++;
    if (e.labelRef) totalLabels++;
  }

  if (totalImages > MAX_DATASET_IMAGES) {
    throw new DatasetStructureError(
      `Limite excedido: o dataset contém ${totalImages.toLocaleString('pt-BR')} imagens (máximo suportado: ${MAX_DATASET_IMAGES.toLocaleString('pt-BR')} imagens / ~10 GB).`
    );
  }

  return {
    rootName: rootHandle.name,
    ioMode: 'fs-access',
    layout,
    rootHandle,
    classFolders,
    entries,
    totalImages,
    totalLabels,
    metadataFile,
    classNames,
    scanElapsedMs: performance.now() - startTime,
  };
}

/**
 * Fallback de leitura para Firefox/Safari via `<input webkitdirectory>` (RNF02).
 */
export async function scanFileList(fileList: FileList | File[]): Promise<ScannedDataset> {
  const startTime = performance.now();
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new DatasetStructureError('Nenhum arquivo encontrado na pasta selecionada.');
  }

  const firstRel = files[0].webkitRelativePath || files[0].name;
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : 'dataset';

  let hasRootImages = false;
  let hasRootLabels = false;
  const classFolderFlags = new Map<string, { images: boolean; labels: boolean }>();

  let metadataCandidate: { filename: 'classes.txt' | 'data.yaml'; file: File } | null = null;

  for (const file of files) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split('/');
    // Remove o diretório raiz (parts[0])
    const subParts = parts.length > 1 ? parts.slice(1) : parts;

    if (subParts.length === 1) {
      const lower = subParts[0].toLowerCase();
      if (lower === 'data.yaml') {
        metadataCandidate = { filename: 'data.yaml', file };
      } else if (lower === 'classes.txt' && !metadataCandidate) {
        metadataCandidate = { filename: 'classes.txt', file };
      }
      continue;
    }

    // Reconhece classes.txt também dentro de labels/ ou <classe>/labels/
    const lastLower = subParts[subParts.length - 1].toLowerCase();
    if (lastLower === 'classes.txt' && !metadataCandidate) {
      metadataCandidate = { filename: 'classes.txt', file };
    }

    if (subParts[0] === 'images') {
      hasRootImages = true;
    } else if (subParts[0] === 'labels') {
      hasRootLabels = true;
    } else if (subParts.length >= 3 && (subParts[1] === 'images' || subParts[1] === 'labels')) {
      const folder = subParts[0];
      const flags = classFolderFlags.get(folder) ?? { images: false, labels: false };
      if (subParts[1] === 'images') flags.images = true;
      if (subParts[1] === 'labels') flags.labels = true;
      classFolderFlags.set(folder, flags);
    }
  }

  const validClassFolders = Array.from(classFolderFlags.entries())
    .filter(([, f]) => f.images && f.labels)
    .map(([name]) => name)
    .sort((a, b) => a.localeCompare(b));

  let layout: DatasetLayout;
  if (hasRootImages && hasRootLabels) {
    layout = 'flat';
  } else if (hasRootImages !== hasRootLabels) {
    const missing = !hasRootImages ? 'images/' : 'labels/';
    throw new DatasetStructureError(
      `Estrutura inválida: o diretório obrigatório "${missing}" não foi encontrado na pasta "${rootName}".`
    );
  } else if (validClassFolders.length > 0) {
    layout = 'class-folders';
  } else {
    throw new DatasetStructureError(
      `Estrutura inválida: os diretórios obrigatórios "images/" e "labels/" não foram encontrados em "${rootName}".`
    );
  }

  const entriesMap = new Map<string, DatasetEntry>();
  const classFolderSet = new Set(validClassFolders);

  const ensureEntry = (id: string, stem: string, classFolder: string | null): DatasetEntry => {
    let entry = entriesMap.get(id);
    if (!entry) {
      entry = { id, stem, classFolder, imageRef: null, labelRef: null };
      entriesMap.set(id, entry);
    }
    return entry;
  };

  for (const file of files) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split('/');
    const subParts = parts.length > 1 ? parts.slice(1) : parts;
    if (subParts.length < 2) continue;

    if (layout === 'flat' && (subParts[0] === 'images' || subParts[0] === 'labels')) {
      const bucket = subParts[0];
      const innerPath = subParts.slice(1).join('/');
      const filename = subParts[subParts.length - 1];
      const stem = getStem(filename);
      const dirPrefix = subParts.slice(1, -1).join('/');
      const key = dirPrefix ? `${dirPrefix}/${stem}` : stem;

      if (bucket === 'images' && isImageFile(filename)) {
        const entry = ensureEntry(key, stem, null);
        entry.imageRef = {
          kind: 'file',
          file,
          name: filename,
          relativePath: `images/${innerPath}`,
          size: file.size,
        };
      } else if (bucket === 'labels' && isLabelFile(filename)) {
        const entry = ensureEntry(key, stem, null);
        entry.labelRef = {
          kind: 'file',
          file,
          name: filename,
          relativePath: `labels/${innerPath}`,
          size: file.size,
        };
      }
    } else if (
      layout === 'class-folders' &&
      subParts.length >= 3 &&
      classFolderSet.has(subParts[0]) &&
      (subParts[1] === 'images' || subParts[1] === 'labels')
    ) {
      const classFolder = subParts[0];
      const bucket = subParts[1];
      const innerPath = subParts.slice(2).join('/');
      const filename = subParts[subParts.length - 1];
      const stem = getStem(filename);
      const dirPrefix = subParts.slice(2, -1).join('/');
      const key = dirPrefix ? `${dirPrefix}/${stem}` : stem;
      const id = `${classFolder}/${key}`;

      if (bucket === 'images' && isImageFile(filename)) {
        const entry = ensureEntry(id, stem, classFolder);
        entry.imageRef = {
          kind: 'file',
          file,
          name: filename,
          relativePath: `${classFolder}/images/${innerPath}`,
          size: file.size,
        };
      } else if (bucket === 'labels' && isLabelFile(filename)) {
        const entry = ensureEntry(id, stem, classFolder);
        entry.labelRef = {
          kind: 'file',
          file,
          name: filename,
          relativePath: `${classFolder}/labels/${innerPath}`,
          size: file.size,
        };
      }
    }
  }

  let metadataFile: ClassMetadataFile | null = null;
  if (metadataCandidate) {
    const rawContent = await metadataCandidate.file.text();
    const classNames =
      metadataCandidate.filename === 'data.yaml'
        ? parseDataYaml(rawContent)
        : parseClassesTxt(rawContent);
    metadataFile = {
      filename: metadataCandidate.filename,
      rawContent,
      classNames,
    };
  }

  const classNames: Record<number, string> = { ...(metadataFile?.classNames ?? {}) };
  if (layout === 'class-folders' && Object.keys(classNames).length === 0) {
    validClassFolders.forEach((folder, idx) => {
      classNames[idx] = folder;
    });
  }

  const entries = Array.from(entriesMap.values()).sort((a, b) => a.id.localeCompare(b.id));
  let totalImages = 0;
  let totalLabels = 0;
  let totalBytes = 0;
  for (const e of entries) {
    if (e.imageRef) {
      totalImages++;
      totalBytes += e.imageRef.size ?? 0;
    }
    if (e.labelRef) {
      totalLabels++;
      totalBytes += e.labelRef.size ?? 0;
    }
  }

  if (totalImages > MAX_DATASET_IMAGES) {
    throw new DatasetStructureError(
      `Limite excedido: o dataset contém ${totalImages.toLocaleString('pt-BR')} imagens (máximo suportado: ${MAX_DATASET_IMAGES.toLocaleString('pt-BR')} imagens / ~10 GB).`
    );
  }

  if (totalBytes > MAX_DATASET_BYTES) {
    const sizeGb = (totalBytes / (1024 * 1024 * 1024)).toFixed(2);
    throw new DatasetStructureError(
      `Limite de tamanho excedido: o dataset possui ${sizeGb} GB (máximo suportado: ~10 GB / ${MAX_DATASET_IMAGES.toLocaleString('pt-BR')} imagens).`
    );
  }

  return {
    rootName,
    ioMode: 'webkitdirectory',
    layout,
    rootHandle: null,
    classFolders: validClassFolders,
    entries,
    totalImages,
    totalLabels,
    metadataFile,
    classNames,
    scanElapsedMs: performance.now() - startTime,
  };
}
