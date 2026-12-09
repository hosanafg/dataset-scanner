import type { DuplicateGroup, YoloLabelSummary } from '../wasm/bridge';

export const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.bmp', '.webp']);

export type DatasetLayout = 'flat' | 'class-folders';

export type IoMode = 'fs-access' | 'webkitdirectory';

export type FileRef =
  | {
      kind: 'handle';
      handle: FileSystemFileHandle;
      name: string;
      relativePath: string;
      size?: number;
    }
  | {
      kind: 'file';
      file: File;
      name: string;
      relativePath: string;
      size: number;
    };

export interface DatasetEntry {
  /** Chave única do par (ex: "foto_01" ou "classe_A/foto_01"). */
  id: string;
  /** Nome base sem extensão. */
  stem: string;
  /** Nome da pasta de classe quando o dataset está organizado por pastas de classes. */
  classFolder: string | null;
  imageRef: FileRef | null;
  labelRef: FileRef | null;
}

export interface ClassMetadataFile {
  filename: 'classes.txt' | 'data.yaml';
  rawContent: string;
  classNames: Record<number, string>;
}

export interface ScannedDataset {
  rootName: string;
  ioMode: IoMode;
  layout: DatasetLayout;
  /** Handle da raiz (disponível apenas no modo fs-access para movimentações RF11/RF12). */
  rootHandle: FileSystemDirectoryHandle | null;
  /** Lista de subpastas de classes detectadas (quando layout === 'class-folders'). */
  classFolders: string[];
  entries: DatasetEntry[];
  totalImages: number;
  totalLabels: number;
  metadataFile: ClassMetadataFile | null;
  /** Mapeamento inicial de ID -> nome de classe. */
  classNames: Record<number, string>;
  /** Tempo de processamento (indexação) da pasta em milissegundos. */
  scanElapsedMs: number;
}

export interface EntryAuditRecord {
  id: string;
  stem: string;
  classFolder: string | null;
  hasImage: boolean;
  hasLabel: boolean;
  imageName: string | null;
  labelName: string | null;
  imageValid: boolean;
  imageFormat: string | null;
  width: number;
  height: number;
  imageError: string | null;
  dhashHex: string | null;
  labelSummary: YoloLabelSummary | null;
  /** ID de classe primária para estratificação (-1 se sem anotação). */
  primaryClassId: number;
  /** Categorias de conflito aplicáveis a este item. */
  issues: ConflictKind[];
}

export type ConflictKind =
  | 'corrupted'
  | 'orphan_image'
  | 'orphan_label'
  | 'unlabeled'
  | 'multiclass'
  | 'duplicate'
  | 'malformed_label';

export interface ClassBalanceStat {
  classId: number;
  className: string;
  imageCount: number;
  instanceCount: number;
  sharePct: number;
  isMinority: boolean;
}

export interface AuditReport {
  totalEntries: number;
  validPairedCount: number;
  corruptedIds: string[];
  orphanImageIds: string[];
  orphanLabelIds: string[];
  unlabeledIds: string[];
  multiclassIds: string[];
  malformedLabelIds: string[];
  duplicateGroups: DuplicateGroup[];
  duplicateIds: string[];
  classStats: ClassBalanceStat[];
  hasSevereImbalance: boolean;
  imbalanceRatio: number;
  elapsedMs: number;
  workerCount: number;
  recordsById: Record<string, EntryAuditRecord>;
}

export interface AuditProgress {
  processed: number;
  total: number;
  phase: 'auditing' | 'deduplicating' | 'done';
  percent: number;
}
