import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Copy,
  FileText,
  Folder,
  FolderInput,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { resolveClassName } from '../io/classMetadata';
import { normalizeRelativeFolder } from '../io/entryMutations';
import type {
  AuditReport,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from '../types/dataset';
import { FullImagePreview } from './FullImagePreview';

export interface EditClassConfirmPayload {
  targetEntry: DatasetEntry;
  newClassId: number;
  newClassName: string | null;
  targetClassFolder: string | null;
  targetSubfolder: string | null;
  rewriteLabelId: boolean;
  createEmptyLabelIfOrphan: boolean;
  folderMoved: boolean;
}

interface EditClassModalProps {
  dataset: ScannedDataset;
  report: AuditReport;
  entry: DatasetEntry;
  record: EntryAuditRecord;
  isSaving: boolean;
  isDeletingEntry: boolean;
  isMovingExternal: boolean;
  onClose: () => void;
  onConfirm: (payload: EditClassConfirmPayload) => Promise<void>;
  onDeleteEntry: (targetEntry: DatasetEntry, role: 'original' | 'duplicate') => Promise<void>;
  onMoveToExternalFolder: (targetEntry: DatasetEntry) => Promise<void>;
}

function getParentFolderPath(dataset: ScannedDataset, item: DatasetEntry): string {
  const relPath = item.imageRef?.relativePath ?? item.labelRef?.relativePath ?? '';
  const lastSlash = relPath.lastIndexOf('/');
  const parentRel = lastSlash >= 0 ? relPath.slice(0, lastSlash) : '';
  return parentRel ? `${dataset.rootName}/${parentRel}` : dataset.rootName;
}

function getFlatSubfolder(item: DatasetEntry): string {
  return item.id.includes('/') ? item.id.slice(0, item.id.lastIndexOf('/')) : '';
}

export function EditClassModal({
  dataset,
  report,
  entry,
  record,
  isSaving,
  isDeletingEntry,
  isMovingExternal,
  onClose,
  onConfirm,
  onDeleteEntry,
  onMoveToExternalFolder,
}: EditClassModalProps) {
  const editSectionRef = useRef<HTMLDivElement | null>(null);
  const isBusy = isSaving || isDeletingEntry || isMovingExternal;

  const isClassFolders = dataset.layout === 'class-folders';

  const entryById = useMemo(() => {
    const map = new Map<string, DatasetEntry>();
    for (const item of dataset.entries) {
      map.set(item.id, item);
    }
    return map;
  }, [dataset.entries]);

  const duplicateGroup = useMemo(() => {
    const group = report.duplicateGroups.find((g) => g.member_ids.includes(entry.id));
    if (!group || group.member_ids.length < 2) return null;
    return group;
  }, [report.duplicateGroups, entry.id]);

  const originalEntry = useMemo(() => {
    if (!duplicateGroup) return null;
    return entryById.get(duplicateGroup.representative_id) ?? null;
  }, [duplicateGroup, entryById]);

  const duplicateEntries = useMemo(() => {
    if (!duplicateGroup) return [];
    return duplicateGroup.member_ids
      .filter((id) => id !== duplicateGroup.representative_id)
      .map((id) => entryById.get(id))
      .filter((item): item is DatasetEntry => Boolean(item));
  }, [duplicateGroup, entryById]);

  const [selectedDupId, setSelectedDupId] = useState<string>(() => {
    if (!duplicateGroup) return '';
    if (entry.id !== duplicateGroup.representative_id) return entry.id;
    return duplicateGroup.member_ids.find((id) => id !== duplicateGroup.representative_id) ?? '';
  });

  useEffect(() => {
    if (duplicateEntries.length === 0) {
      setSelectedDupId('');
      return;
    }
    if (!duplicateEntries.some((d) => d.id === selectedDupId)) {
      const preferred = duplicateEntries.find((d) => d.id === entry.id) ?? duplicateEntries[0];
      setSelectedDupId(preferred.id);
    }
  }, [duplicateEntries, selectedDupId, entry.id]);

  const selectedDuplicateEntry = useMemo(
    () => duplicateEntries.find((d) => d.id === selectedDupId) ?? duplicateEntries[0] ?? null,
    [duplicateEntries, selectedDupId]
  );

  const hasSideBySideDuplicates = Boolean(originalEntry && selectedDuplicateEntry);

  const windowEntries = useMemo(() => {
    if (hasSideBySideDuplicates && originalEntry) {
      return [
        { entry: originalEntry, badge: 'Original' },
        ...duplicateEntries.map((dup, index) => ({
          entry: dup,
          badge: duplicateEntries.length > 1 ? `Duplicada #${index + 1}` : 'Duplicada',
        })),
      ];
    }
    return [{ entry, badge: 'Original' }];
  }, [hasSideBySideDuplicates, originalEntry, duplicateEntries, entry]);

  const [activeEditEntryId, setActiveEditEntryId] = useState<string>(entry.id);

  useEffect(() => {
    if (!windowEntries.some((item) => item.entry.id === activeEditEntryId)) {
      setActiveEditEntryId(windowEntries[0]?.entry.id ?? entry.id);
    }
  }, [windowEntries, activeEditEntryId, entry.id]);

  const activeEditEntry = useMemo(
    () => windowEntries.find((item) => item.entry.id === activeEditEntryId)?.entry ?? entry,
    [windowEntries, activeEditEntryId, entry]
  );

  const activeEditRecord = report.recordsById[activeEditEntry.id] ?? record;

  const isOrphanImage = !activeEditEntry.labelRef;
  const isSingleClassLabel =
    Boolean(activeEditEntry.labelRef) &&
    Boolean(activeEditRecord.labelSummary) &&
    !activeEditRecord.labelSummary!.is_empty &&
    !activeEditRecord.labelSummary!.is_multiclass;

  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<{
    entry: DatasetEntry;
    role: 'original' | 'duplicate';
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteTarget && !isDeletingEntry) {
        setConfirmDeleteTarget(null);
      } else if (!isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDeleteTarget, isDeletingEntry, isBusy, onClose]);

  const classOptions = useMemo(() => {
    const idSet = new Set<number>();
    for (const key of Object.keys(dataset.classNames)) {
      const n = Number(key);
      if (!Number.isNaN(n) && n >= 0) idSet.add(n);
    }
    for (const stat of report.classStats) {
      if (stat.classId >= 0) idSet.add(stat.classId);
    }
    if (activeEditRecord.primaryClassId >= 0) idSet.add(activeEditRecord.primaryClassId);
    if (idSet.size === 0) idSet.add(0);

    return Array.from(idSet)
      .sort((a, b) => a - b)
      .map((id) => ({
        id,
        name: resolveClassName(id, dataset.classNames),
      }));
  }, [dataset.classNames, report.classStats, activeEditRecord.primaryClassId]);

  const nextSuggestedClassId = useMemo(() => {
    const maxId = classOptions.reduce((acc, opt) => Math.max(acc, opt.id), -1);
    return maxId + 1;
  }, [classOptions]);

  const initialClassId = useMemo(() => {
    if (activeEditRecord.primaryClassId >= 0) return activeEditRecord.primaryClassId;
    return classOptions[0]?.id ?? 0;
  }, [classOptions, activeEditRecord.primaryClassId]);

  const [selectedClassId, setSelectedClassId] = useState<number>(initialClassId);
  const [useCustomId, setUseCustomId] = useState(false);
  const [customClassId, setCustomClassId] = useState<number>(nextSuggestedClassId);
  const [customClassName, setCustomClassName] = useState<string>('');

  const currentFlatSubfolder = useMemo(
    () => getFlatSubfolder(activeEditEntry),
    [activeEditEntry]
  );

  const flatSubfolderOptions = useMemo(() => {
    if (isClassFolders) return [];
    const set = new Set<string>(['']);
    for (const item of dataset.entries) {
      set.add(getFlatSubfolder(item));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [dataset.entries, isClassFolders]);

  const [targetFolder, setTargetFolder] = useState<string>(() =>
    isClassFolders
      ? activeEditEntry.classFolder ?? dataset.classFolders[0] ?? ''
      : currentFlatSubfolder
  );
  const [useNewFolder, setUseNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [rewriteLabelId, setRewriteLabelId] = useState<boolean>(
    isClassFolders ? isSingleClassLabel : true
  );
  const [orphanMode, setOrphanMode] = useState<'create-empty' | 'image-only'>('create-empty');
  const [error, setError] = useState<string | null>(null);

  // Sincroniza os campos do formulário quando o usuário troca a imagem selecionada no dropdown
  useEffect(() => {
    setTargetFolder(
      isClassFolders
        ? activeEditEntry.classFolder ?? dataset.classFolders[0] ?? ''
        : getFlatSubfolder(activeEditEntry)
    );
    setUseNewFolder(false);
    setNewFolderName('');
    setSelectedClassId(
      activeEditRecord.primaryClassId >= 0
        ? activeEditRecord.primaryClassId
        : classOptions[0]?.id ?? 0
    );
    setUseCustomId(false);
    setCustomClassId(nextSuggestedClassId);
    setCustomClassName('');
    setRewriteLabelId(isClassFolders ? isSingleClassLabel : true);
    setError(null);
  }, [activeEditEntry.id]);

  const finalClassId = useCustomId ? customClassId : selectedClassId;
  const effectiveFolderRaw = useNewFolder ? newFolderName : targetFolder;

  const isFolderChanged = useMemo(() => {
    const trimmed = effectiveFolderRaw.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (isClassFolders) {
      return trimmed.length > 0 && trimmed !== (activeEditEntry.classFolder ?? '');
    }
    return trimmed !== currentFlatSubfolder;
  }, [effectiveFolderRaw, isClassFolders, activeEditEntry.classFolder, currentFlatSubfolder]);

  const isClassChanged = finalClassId !== activeEditRecord.primaryClassId || useCustomId;

  const handleFolderChange = (folder: string) => {
    setTargetFolder(folder);
    if (!isClassFolders) return;
    for (const opt of classOptions) {
      if (opt.name.toLowerCase() === folder.toLowerCase()) {
        setSelectedClassId(opt.id);
        setUseCustomId(false);
        return;
      }
    }
    const idx = dataset.classFolders.indexOf(folder);
    if (idx >= 0) {
      setSelectedClassId(idx);
      setUseCustomId(false);
    }
  };

  const handleSubmit = async () => {
    if (!Number.isInteger(finalClassId) || finalClassId < 0) {
      setError('Informe um ID numérico inteiro válido (>= 0).');
      return;
    }

    if (useCustomId && !customClassName.trim() && !dataset.classNames[finalClassId]) {
      setError('Informe o nome da nova classe para atualizar o classes.txt.');
      return;
    }

    let normalizedFolder = '';
    try {
      normalizedFolder = normalizeRelativeFolder(effectiveFolderRaw);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nome de pasta inválido.');
      return;
    }

    if (isClassFolders && useNewFolder && (!normalizedFolder || normalizedFolder.includes('/'))) {
      setError('Informe um nome válido para a nova pasta de classe (sem "/").');
      return;
    }

    if (!isClassFolders && useNewFolder && !normalizedFolder) {
      setError('Digite o nome da nova subpasta de destino.');
      return;
    }

    setError(null);
    const shouldRewriteLabel =
      !isOrphanImage && rewriteLabelId && (isClassChanged || !isFolderChanged);

    try {
      await onConfirm({
        targetEntry: activeEditEntry,
        newClassId: finalClassId,
        newClassName: useCustomId
          ? customClassName.trim() || dataset.classNames[finalClassId] || `Class ${finalClassId}`
          : null,
        targetClassFolder: isClassFolders ? normalizedFolder || activeEditEntry.classFolder : null,
        targetSubfolder: !isClassFolders ? normalizedFolder : null,
        rewriteLabelId: shouldRewriteLabel,
        createEmptyLabelIfOrphan: isOrphanImage && orphanMode === 'create-empty',
        folderMoved: isFolderChanged,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar alterações.');
    }
  };

  const handleConfirmDeleteTarget = async () => {
    if (!confirmDeleteTarget) return;
    await onDeleteEntry(confirmDeleteTarget.entry, confirmDeleteTarget.role);
    setConfirmDeleteTarget(null);
  };

  const formatEntryClassLabel = (targetRecord: EntryAuditRecord | undefined) => {
    if (!targetRecord || targetRecord.primaryClassId < 0) return 'Sem classe';
    return `${resolveClassName(targetRecord.primaryClassId, dataset.classNames)} (#${targetRecord.primaryClassId})`;
  };

  const currentClassLabel = formatEntryClassLabel(record);
  const activeEditClassLabel = formatEntryClassLabel(activeEditRecord);
  const originalRecord = originalEntry ? report.recordsById[originalEntry.id] : undefined;
  const duplicateRecord = selectedDuplicateEntry
    ? report.recordsById[selectedDuplicateEntry.id]
    : undefined;

  return (
    <>
      <div
        className="glass-overlay fixed inset-0 z-50 overflow-y-auto p-4 sm:p-6 md:p-8"
        role="dialog"
        aria-modal="true"
        onClick={() => {
          if (!isBusy && !confirmDeleteTarget) {
            onClose();
          }
        }}
      >
        <div
          className={`mx-auto my-2 w-full space-y-6 ${
            hasSideBySideDuplicates ? 'max-w-5xl' : 'max-w-3xl'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Seção 1: Overlay de Visualização Ampliada (Original à esquerda, Duplicada à direita) */}
          <div className="sol-modal space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                {hasSideBySideDuplicates && (
                  <Copy className="h-5 w-5 shrink-0 text-[#fb8500]" strokeWidth={1.5} />
                )}
                <div className="min-w-0">
                  <p className="font-display text-label-sm uppercase text-on-surface-muted">
                    {hasSideBySideDuplicates
                      ? `Comparação de Duplicadas (${duplicateGroup?.member_ids.length ?? 2}x)`
                      : 'Visualização Ampliada'}
                  </p>
                  <h3 className="truncate text-body-lg font-bold text-on-surface-strong">
                    {hasSideBySideDuplicates
                      ? 'Original vs. Duplicada'
                      : entry.imageRef?.name ?? entry.stem}
                  </h3>
                  {!hasSideBySideDuplicates && (
                    <p
                      className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-xs text-on-surface-muted"
                      title={getParentFolderPath(dataset, entry)}
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[#ea6a12]" strokeWidth={1.5} />
                      <span className="truncate">{getParentFolderPath(dataset, entry)}</span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={isBusy}
                className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
                aria-label="Fechar visualização"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            {hasSideBySideDuplicates && originalEntry && selectedDuplicateEntry ? (
              <div className="space-y-4">
                {duplicateEntries.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-xs font-bold uppercase text-on-surface-muted">
                      Duplicadas no grupo:
                    </span>
                    {duplicateEntries.map((dup, index) => (
                      <button
                        key={dup.id}
                        type="button"
                        onClick={() => setSelectedDupId(dup.id)}
                        className={
                          dup.id === selectedDuplicateEntry.id
                            ? 'glass-pill-btn-active'
                            : 'glass-pill-btn'
                        }
                      >
                        Duplicada #{index + 1}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  {/* Esquerda: Original */}
                  <div className="flex flex-col space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex shrink-0 items-center rounded-full bg-[#219ebc]/20 px-3 py-1 font-display text-xs font-bold uppercase text-accent-blue">
                          Original
                        </span>
                        <span
                          className="flex min-w-0 items-center gap-1 truncate font-mono text-xs text-on-surface-muted"
                          title={getParentFolderPath(dataset, originalEntry)}
                        >
                          <Folder className="h-3.5 w-3.5 shrink-0 text-[#ea6a12]" strokeWidth={1.5} />
                          <span className="truncate">
                            {getParentFolderPath(dataset, originalEntry)}
                          </span>
                        </span>
                      </div>
                      {originalRecord?.imageValid && (
                        <span className="shrink-0 text-xs text-on-surface-muted">
                          {originalRecord.width}×{originalRecord.height} (
                          {originalRecord.imageFormat?.toUpperCase()})
                        </span>
                      )}
                    </div>

                    <FullImagePreview
                      imageRef={originalEntry.imageRef}
                      isValid={Boolean(originalRecord?.imageValid)}
                      alt={originalEntry.imageRef?.name ?? originalEntry.stem}
                      maxHeightClass="max-h-[54vh]"
                    />

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                        <p
                          className="truncate font-display font-bold text-on-surface-strong"
                          title={originalEntry.imageRef?.relativePath ?? originalEntry.id}
                        >
                          {originalEntry.imageRef?.name ?? originalEntry.stem}
                        </p>
                        <p className="text-xs text-on-surface-muted">
                          Classe:{' '}
                          <strong className="text-on-surface-strong">
                            {formatEntryClassLabel(originalRecord)}
                          </strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteTarget({ entry: originalEntry, role: 'original' })
                        }
                        disabled={isBusy}
                        className="sol-btn-danger shrink-0"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        <span>Excluir original</span>
                      </button>
                    </div>
                  </div>

                  {/* Direita: Duplicada */}
                  <div className="flex flex-col space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex shrink-0 items-center rounded-full bg-[#fb8500]/20 px-3 py-1 font-display text-xs font-bold uppercase text-accent-orange">
                          Duplicada
                        </span>
                        <span
                          className="flex min-w-0 items-center gap-1 truncate font-mono text-xs text-on-surface-muted"
                          title={getParentFolderPath(dataset, selectedDuplicateEntry)}
                        >
                          <Folder className="h-3.5 w-3.5 shrink-0 text-[#ea6a12]" strokeWidth={1.5} />
                          <span className="truncate">
                            {getParentFolderPath(dataset, selectedDuplicateEntry)}
                          </span>
                        </span>
                      </div>
                      {duplicateRecord?.imageValid && (
                        <span className="shrink-0 text-xs text-on-surface-muted">
                          {duplicateRecord.width}×{duplicateRecord.height} (
                          {duplicateRecord.imageFormat?.toUpperCase()})
                        </span>
                      )}
                    </div>

                    <FullImagePreview
                      imageRef={selectedDuplicateEntry.imageRef}
                      isValid={Boolean(duplicateRecord?.imageValid)}
                      alt={selectedDuplicateEntry.imageRef?.name ?? selectedDuplicateEntry.stem}
                      maxHeightClass="max-h-[54vh]"
                    />

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                        <p
                          className="truncate font-display font-bold text-on-surface-strong"
                          title={
                            selectedDuplicateEntry.imageRef?.relativePath ??
                            selectedDuplicateEntry.id
                          }
                        >
                          {selectedDuplicateEntry.imageRef?.name ?? selectedDuplicateEntry.stem}
                        </p>
                        <p className="text-xs text-on-surface-muted">
                          Classe:{' '}
                          <strong className="text-on-surface-strong">
                            {formatEntryClassLabel(duplicateRecord)}
                          </strong>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteTarget({
                            entry: selectedDuplicateEntry,
                            role: 'duplicate',
                          })
                        }
                        disabled={isBusy}
                        className="sol-btn-danger shrink-0"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        <span>Excluir duplicada</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <FullImagePreview
                  imageRef={entry.imageRef}
                  isValid={record.imageValid}
                  alt={entry.imageRef?.name ?? entry.stem}
                  maxHeightClass="max-h-[65vh]"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-on-surface-muted">
                  <span>
                    Classe atual: <strong className="text-accent-blue">{currentClassLabel}</strong>
                  </span>
                  {record.imageValid && (
                    <span>
                      {record.width}×{record.height} ({record.imageFormat?.toUpperCase()})
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => editSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className="glass-pill-btn gap-1.5 text-xs normal-case tracking-normal"
              >
                <span>Role para baixo para editar a classe ou mover de pasta</span>
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Seção 2: Modal de Edição de Classe & Movimentação de Pasta */}
          <div ref={editSectionRef} className="sol-modal w-full space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Pencil className="h-5 w-5 text-[#219ebc]" strokeWidth={1.5} />
                <div>
                  <p className="font-display text-label-sm uppercase text-on-surface-muted">
                    Editar & Organizar
                  </p>
                  <h3 className="text-body-lg font-bold text-on-surface-strong">
                    Alterar Classe, Atualizar Label & Mover de Pasta
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isBusy}
                className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-2.5 text-base">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-image-select"
                  className="block font-display text-label-sm uppercase text-on-surface-muted"
                >
                  Imagem
                </label>
                <select
                  id="edit-image-select"
                  value={activeEditEntry.id}
                  onChange={(e) => setActiveEditEntryId(e.target.value)}
                  className="sol-input w-full cursor-pointer"
                >
                  {windowEntries.map((item) => {
                    const imgName = item.entry.imageRef?.name ?? item.entry.stem;
                    const parentPath = getParentFolderPath(dataset, item.entry);
                    return (
                      <option key={item.entry.id} value={item.entry.id}>
                        {windowEntries.length > 1
                          ? `${item.badge} — ${imgName} (${parentPath})`
                          : imgName}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-on-surface-muted">
                  <span>Pasta pai:</span>
                  <strong className="inline-flex items-center gap-1 font-mono text-xs text-on-surface-strong">
                    <Folder className="h-3.5 w-3.5 shrink-0 text-[#ea6a12]" strokeWidth={1.5} />
                    <span>{getParentFolderPath(dataset, activeEditEntry)}</span>
                  </strong>
                </p>
                <p className="text-sm text-on-surface-muted">
                  Classe atual:{' '}
                  <strong className="text-accent-blue">{activeEditClassLabel}</strong>
                </p>
              </div>
            </div>

            {/* Mover imagem de pasta (dentro do dataset ou para pasta externa no disco) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="target-folder-select"
                  className="block font-display text-label-sm uppercase text-on-surface-muted"
                >
                  {isClassFolders
                    ? 'Mover para Pasta de Classe'
                    : 'Mover para Pasta do Dataset'}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-sm text-on-surface-muted">
                  <input
                    type="checkbox"
                    checked={useNewFolder}
                    onChange={(e) => setUseNewFolder(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#219ebc]"
                  />
                  <span>Criar / digitar nova pasta</span>
                </label>
              </div>

              {!useNewFolder ? (
                <select
                  id="target-folder-select"
                  value={targetFolder}
                  onChange={(e) => handleFolderChange(e.target.value)}
                  className="sol-input w-full cursor-pointer"
                >
                  {isClassFolders
                    ? dataset.classFolders.map((folder) => (
                        <option key={folder} value={folder}>
                          {folder === activeEditEntry.classFolder ? `${folder} (atual)` : folder}
                        </option>
                      ))
                    : flatSubfolderOptions.map((sub) => (
                        <option key={sub || '__root__'} value={sub}>
                          {sub ? `images/${sub}` : 'images/ (raiz)'}
                          {sub === currentFlatSubfolder ? ' (atual)' : ''}
                        </option>
                      ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="sol-input w-full"
                  placeholder={
                    isClassFolders
                      ? 'Ex: nova_classe'
                      : 'Ex: revisao ou lote_02 (cria dentro de images/ e labels/)'
                  }
                />
              )}

              {dataset.ioMode === 'fs-access' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-on-surface-muted">
                    Ou mova a imagem e sua label para qualquer outra pasta do computador:
                  </span>
                  <button
                    type="button"
                    onClick={() => onMoveToExternalFolder(activeEditEntry)}
                    disabled={isBusy}
                    className="glass-pill-btn gap-1.5 text-xs normal-case tracking-normal"
                  >
                    <FolderInput className="h-3.5 w-3.5 text-[#ea6a12]" strokeWidth={1.5} />
                    <span>
                      {isMovingExternal ? 'Movendo...' : 'Escolher pasta externa...'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="target-class-id-select"
                  className="block font-display text-label-sm uppercase text-on-surface-muted"
                >
                  Nova Classe Atribuída
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-sm text-on-surface-muted">
                  <input
                    type="checkbox"
                    checked={useCustomId}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setUseCustomId(checked);
                      if (checked) {
                        setCustomClassId(nextSuggestedClassId);
                        setCustomClassName(dataset.classNames[nextSuggestedClassId] ?? '');
                      }
                    }}
                    className="h-3.5 w-3.5 accent-[#219ebc]"
                  />
                  <span>Digitar nova classe</span>
                </label>
              </div>

              {!useCustomId ? (
                <select
                  id="target-class-id-select"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(Number(e.target.value))}
                  className="sol-input w-full cursor-pointer"
                >
                  {classOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      #{opt.id} — {opt.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[120px_1fr]">
                    <div className="space-y-1">
                      <label className="block text-xs text-on-surface-muted">ID da classe</label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={customClassId}
                        onChange={(e) => {
                          const nextId = Number.isNaN(e.target.valueAsNumber)
                            ? 0
                            : e.target.valueAsNumber;
                          setCustomClassId(nextId);
                          if (dataset.classNames[nextId]) {
                            setCustomClassName(dataset.classNames[nextId]);
                          }
                        }}
                        className="sol-input w-full"
                        placeholder="Ex: 2"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs text-on-surface-muted">
                        Nome da classe (atualiza classes.txt)
                      </label>
                      <input
                        type="text"
                        value={customClassName}
                        onChange={(e) => setCustomClassName(e.target.value)}
                        className="sol-input w-full"
                        placeholder="Ex: cinto_irregular"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-on-surface-muted">
                    O arquivo <strong className="text-on-surface-strong">classes.txt</strong> será
                    atualizado automaticamente com esta classe.
                  </p>
                </div>
              )}
            </div>

            {!isOrphanImage ? (
              <div className="space-y-2 text-sm text-on-surface-muted">
                <div className="flex items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
                  <p>
                    A label{' '}
                    <strong className="text-on-surface-strong">
                      {activeEditEntry.labelRef?.name}
                    </strong>{' '}
                    será atualizada automaticamente para o ID{' '}
                    <strong className="text-accent-blue">#{finalClassId}</strong> preservando todas
                    as coordenadas YOLO.
                  </p>
                </div>

                {activeEditRecord.labelSummary?.is_multiclass && (
                  <label className="flex cursor-pointer items-start gap-2 text-accent-amber">
                    <input
                      type="checkbox"
                      checked={rewriteLabelId}
                      onChange={(e) => setRewriteLabelId(e.target.checked)}
                      className="mt-1 h-3.5 w-3.5 accent-[#219ebc]"
                    />
                    <span>
                      Esta imagem possui múltiplas classes no `.txt`. Confirmar substituição do ID
                      de todas as linhas para #{finalClassId}.
                    </span>
                  </label>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-sm">
                <div className="flex items-start gap-2 text-accent-amber">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                  <div>
                    <p className="font-display font-bold">
                      Imagem Órfã — Sem `.txt` Associado (CA-14)
                    </p>
                    <p className="text-on-surface">
                      Escolha se deseja criar um `.txt` vazio correspondente ou manter sem label:
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 text-on-surface-strong">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="orphanEditMode"
                      checked={orphanMode === 'create-empty'}
                      onChange={() => setOrphanMode('create-empty')}
                      className="h-3.5 w-3.5 accent-[#219ebc]"
                    />
                    <span>Criar um arquivo `.txt` vazio correspondente</span>
                  </label>
                  {isFolderChanged && (
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="orphanEditMode"
                        checked={orphanMode === 'image-only'}
                        onChange={() => setOrphanMode('image-only')}
                        className="h-3.5 w-3.5 accent-[#219ebc]"
                      />
                      <span>Mover apenas a imagem</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {dataset.ioMode === 'webkitdirectory' && (
              <p className="text-sm text-accent-blue">
                Modo compatibilidade (Firefox/Safari): a alteração é salva em memória e aplicada na
                exportação do <strong>holdout.zip</strong>.
              </p>
            )}

            {error && <p className="text-sm font-bold text-accent-red">{error}</p>}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={isBusy}
                className="sol-btn-ghost"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isBusy}
                className="sol-btn-primary"
              >
                {isSaving
                  ? 'Salvando...'
                  : isFolderChanged && isClassChanged
                    ? 'Mover & Salvar Classe'
                    : isFolderChanged
                      ? 'Mover Imagem'
                      : 'Salvar Nova Classe'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de Confirmação de Exclusão (Original ou Duplicada) */}
      {confirmDeleteTarget && (
        <div
          className="glass-overlay fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !isDeletingEntry && setConfirmDeleteTarget(null)}
        >
          <div
            className="sol-modal w-full max-w-md space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Trash2 className="h-5 w-5 text-[#fb8500]" strokeWidth={1.5} />
                <div>
                  <p className="font-display text-label-sm uppercase text-accent-orange">
                    Confirmar Exclusão
                  </p>
                  <h3 className="text-body-lg font-bold text-on-surface-strong">
                    {confirmDeleteTarget.role === 'original'
                      ? 'Excluir foto original?'
                      : 'Excluir foto duplicada?'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                disabled={isDeletingEntry}
                className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
                aria-label="Fechar confirmação"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5 text-accent-orange">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                <p>
                  <strong>Esta alteração não poderá ser desfeita.</strong>{' '}
                  {confirmDeleteTarget.role === 'original'
                    ? dataset.ioMode === 'fs-access'
                      ? 'A imagem original e sua label .txt correspondente serão removidas permanentemente do disco.'
                      : 'A imagem original e sua label .txt correspondente serão removidas da sessão atual.'
                    : dataset.ioMode === 'fs-access'
                      ? 'A imagem duplicada e sua label .txt correspondente serão removidas permanentemente do disco.'
                      : 'A imagem duplicada e sua label .txt correspondente serão removidas da sessão atual.'}
                </p>
              </div>

              <div className="space-y-1 text-on-surface-muted">
                {confirmDeleteTarget.entry.imageRef && (
                  <p className="break-all">
                    Imagem:{' '}
                    <strong className="text-on-surface-strong">
                      {confirmDeleteTarget.entry.imageRef.relativePath}
                    </strong>
                  </p>
                )}
                {confirmDeleteTarget.entry.labelRef && (
                  <p className="break-all">
                    Label:{' '}
                    <strong className="text-on-surface-strong">
                      {confirmDeleteTarget.entry.labelRef.relativePath}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                disabled={isDeletingEntry}
                className="sol-btn-ghost"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTarget}
                disabled={isDeletingEntry}
                className="sol-btn-danger h-11 px-5"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                <span>{isDeletingEntry ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
