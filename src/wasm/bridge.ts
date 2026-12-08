import init, {
  audit_image_bytes,
  compute_dhash,
  compute_holdout_split,
  find_duplicate_groups,
  hamming_distance_hex,
  parse_yolo_label,
  rewrite_yolo_class_id,
  validate_image_header,
} from '../../wasm-core/pkg/wasm_core.js';

export interface ImageValidationResult {
  valid: boolean;
  format: string | null;
  width: number;
  height: number;
  error: string | null;
}

export interface ImageAuditResult extends ImageValidationResult {
  dhash_hex: string | null;
}

export interface HashEntry {
  id: string;
  dhash_hex: string;
}

export interface DuplicateGroup {
  representative_id: string;
  member_ids: string[];
  max_distance: number;
}

export interface YoloLabelSummary {
  is_empty: boolean;
  box_count: number;
  class_ids: number[];
  class_counts: [number, number][];
  is_multiclass: boolean;
  malformed_lines: number;
}

export interface HoldoutItem {
  id: string;
  class_id: number;
}

export interface HoldoutSplitResult {
  train: string[];
  val: string[];
  test: string[];
}

let initPromise: Promise<void> | null = null;

export function ensureWasmReady(): Promise<void> {
  if (!initPromise) {
    initPromise = init().then(() => undefined);
  }
  return initPromise;
}

export function validateImageHeader(bytes: Uint8Array): ImageValidationResult {
  return validate_image_header(bytes) as ImageValidationResult;
}

export function computeDhash(bytes: Uint8Array): string {
  return compute_dhash(bytes);
}

export function auditImageBytes(bytes: Uint8Array, computeHash = true): ImageAuditResult {
  return audit_image_bytes(bytes, computeHash) as ImageAuditResult;
}

export function hammingDistanceHex(aHex: string, bHex: string): number {
  return hamming_distance_hex(aHex, bHex);
}

export function findDuplicateGroups(entries: HashEntry[], maxDistance = 4): DuplicateGroup[] {
  return find_duplicate_groups(entries, maxDistance) as DuplicateGroup[];
}

export function parseYoloLabel(content: string): YoloLabelSummary {
  return parse_yolo_label(content) as YoloLabelSummary;
}

export function rewriteYoloClassId(content: string, newClassId: number): string {
  return rewrite_yolo_class_id(content, newClassId);
}

export function computeHoldoutSplit(
  items: HoldoutItem[],
  stratified: boolean,
  trainPct: number,
  valPct: number,
  testPct: number,
  seed = 42
): HoldoutSplitResult {
  return compute_holdout_split(
    items,
    stratified,
    trainPct,
    valPct,
    testPct,
    seed
  ) as HoldoutSplitResult;
}
