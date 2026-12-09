import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  Copy,
  FileText,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { resolveClassName } from '../io/classMetadata';
import type {
  AuditReport,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from '../types/dataset';
import { FullImagePreview } from './FullImagePreview';

export interface EditClassConfirmPayload {
  newClassId: number;
  targetClassFolder: string | null;
  rewriteLabelId: boolean;
  createEmptyLabelIfOrphan: boolean;
}

interface EditClassModalProps {
  dataset: ScannedDataset;
  report: AuditReport;
  entry: DatasetEntry;
  record: EntryAuditRecord;
  isSaving: boolean;
  isDeletingDuplicate: boolean;
  onClose: () => void;
  onConfirm: (payload: EditClassConfirmPayload) => Promise<void>;
  onDeleteDuplicate: (duplicateEntry: DatasetEntry) => Promise<void>;
}

export function EditClassModal({
  dataset,
  report,
  entry,
  record,
  isSaving,
  isDeletingDuplicate,
  onClose,
  onConfirm,
  onDeleteDuplicate,
}: EditClassModalProps) {
  const editSectionRef = useRef<HTMLDivElement | null>(null);

  const isClassFolders = dataset.layout === 'class-folders' && dataset.classFolders.length >= 2;
  const isOrphanImage = !entry.labelRef;
  const isSingleClassLabel =
    Boolean(entry.labelRef) &&
    Boolean(record.labelSummary) &&
    !record.labelSummary!.is_empty &&
    !record.labelSummary!.is_multiclass;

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

  const [confirmDeleteDup, setConfirmDeleteDup] = useState<DatasetEntry | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDeleteDup && !isDeletingDuplicate) {
        setConfirmDeleteDup(null);
      } else if (!isSaving && !isDeletingDuplicate) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDeleteDup, isDeletingDuplicate, isSaving, onClose]);

  const classOptions = useMemo(() => {
    const idSet = new Set<number>();
    for (const key of Object.keys(dataset.classNames)) {
      const n = Number(key);
      if (!Number.isNaN(n) && n >= 0) idSet.add(n);
    }
    for (const stat of report.classStats) {
      if (stat.classId >= 0) idSet.add(stat.classId);
    }
    if (record.primaryClassId >= 0) idSet.add(record.primaryClassId);
    if (idSet.size === 0) idSet.add(0);

    return Array.from(idSet)
      .sort((a, b) => a - b)
      .map((id) => ({
        id,
        name: resolveClassName(id, dataset.classNames),
      }));
  }, [dataset.classNames, report.classStats, record.primaryClassId]);

  const initialClassId = useMemo(() => {
    const firstDifferent = classOptions.find((c) => c.id !== record.primaryClassId);
    return firstDifferent ? firstDifferent.id : classOptions[0]?.id ?? 0;
  }, [classOptions, record.primaryClassId]);

  const [selectedClassId, setSelectedClassId] = useState<number>(initialClassId);
  const [useCustomId, setUseCustomId] = useState(false);
  const [customClassId, setCustomClassId] = useState<number>(initialClassId);

  const availableFolders = useMemo(
    () => dataset.classFolders.filter((f) => f !== entry.classFolder),
    [dataset.classFolders, entry.classFolder]
  );
  const [targetFolder, setTargetFolder] = useState<string>(availableFolders[0] ?? '');

  const [rewriteLabelId, setRewriteLabelId] = useState<boolean>(
    isClassFolders ? isSingleClassLabel : true
  );
  const [orphanMode, setOrphanMode] = useState<'create-empty' | 'image-only'>('create-empty');
  const [error, setError] = useState<string | null>(null);

  const finalClassId = useCustomId ? customClassId : selectedClassId;

  const handleFolderChange = (folder: string) => {
    setTargetFolder(folder);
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
    setError(null);
    try {
      await onConfirm({
        newClassId: finalClassId,
        targetClassFolder: isClassFolders ? targetFolder || null : null,
        rewriteLabelId: !isOrphanImage && rewriteLabelId,
        createEmptyLabelIfOrphan: isOrphanImage && orphanMode === 'create-empty',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar classe.');
    }
  };

  const handleConfirmDeleteDuplicate = async () => {
    if (!confirmDeleteDup) return;
    await onDeleteDuplicate(confirmDeleteDup);
    setConfirmDeleteDup(null);
  };

  const formatEntryClassLabel = (targetRecord: EntryAuditRecord | undefined) => {
    if (!targetRecord || targetRecord.primaryClassId < 0) return 'Sem classe';
    return `${resolveClassName(targetRecord.primaryClassId, dataset.classNames)} (#${targetRecord.primaryClassId})`;
  };

  const currentClassLabel = formatEntryClassLabel(record);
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
          if (!isSaving && !isDeletingDuplicate && !confirmDeleteDup) {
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
              <div className="flex items-center gap-2.5">
                {hasSideBySideDuplicates && (
                  <Copy className="h-5 w-5 text-[#fb8500]" strokeWidth={1.5} />
                )}
                <div>
                  <p className="font-display text-label-sm uppercase text-on-surface-muted">
                    {hasSideBySideDuplicates
                      ? `Comparação de Duplicadas (${duplicateGroup?.member_ids.length ?? 2}x)`
                      : 'Visualização Ampliada'}
                  </p>
                  <h3 className="text-body-lg font-bold text-on-surface-strong">
                    {hasSideBySideDuplicates
                      ? 'Original vs. Duplicada'
                      : entry.imageRef?.name ?? entry.stem}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={isSaving || isDeletingDuplicate}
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
                      <span className="inline-flex items-center rounded-full bg-[#219ebc]/20 px-3 py-1 font-display text-xs font-bold uppercase text-accent-blue">
                        Original
                      </span>
                      {originalRecord?.imageValid && (
                        <span className="text-xs text-on-surface-muted">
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

                    <div className="space-y-0.5 text-sm">
                      <p
                        className="truncate font-display font-bold text-on-surface-strong"
                        title={originalEntry.imageRef?.relativePath ?? originalEntry.id}
                      >
                        {originalEntry.imageRef?.name ?? originalEntry.stem}
                      </p>
                      <p className="text-xs text-on-surface-muted">
                        Classe: <strong className="text-on-surface-strong">{formatEntryClassLabel(originalRecord)}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Direita: Duplicada */}
                  <div className="flex flex-col space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-full bg-[#fb8500]/20 px-3 py-1 font-display text-xs font-bold uppercase text-accent-orange">
                        Duplicada
                      </span>
                      {duplicateRecord?.imageValid && (
                        <span className="text-xs text-on-surface-muted">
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

                    <div className="flex flex-wrap items-center justify-between gap-3">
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
                        onClick={() => setConfirmDeleteDup(selectedDuplicateEntry)}
                        disabled={isDeletingDuplicate || isSaving}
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
                <span>Role para baixo para editar a classe</span>
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Seção 2: Modal de Edição de Classe (ajustado à largura da exibição lado a lado) */}
          <div ref={editSectionRef} className="sol-modal w-full space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Pencil className="h-5 w-5 text-[#219ebc]" strokeWidth={1.5} />
                <div>
                  <p className="font-display text-label-sm uppercase text-on-surface-muted">
                    Editar Classe (RF11 / RF12)
                  </p>
                  <h3 className="text-body-lg font-bold text-on-surface-strong">
                    Alterar Classe & Atualizar Label YOLO
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving || isDeletingDuplicate}
                className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-1 text-base">
              <p className="text-on-surface-muted">
                Imagem:{' '}
                <strong className="text-on-surface-strong">
                  {entry.imageRef?.name ?? entry.stem}
                </strong>
              </p>
              <p className="text-on-surface-muted">
                Label:{' '}
                <strong className="text-on-surface-strong">
                  {entry.labelRef?.name ?? 'Ausente (imagem órfã)'}
                </strong>
              </p>
              <p className="text-on-surface-muted">
                Classe atual: <strong className="text-accent-blue">{currentClassLabel}</strong>
              </p>
            </div>

            {isClassFolders && (
              <div className="space-y-1.5">
                <label
                  htmlFor="target-folder-select"
                  className="block font-display text-label-sm uppercase text-on-surface-muted"
                >
                  Pasta de Classe de Destino
                </label>
                <select
                  id="target-folder-select"
                  value={targetFolder}
                  onChange={(e) => handleFolderChange(e.target.value)}
                  className="sol-input w-full cursor-pointer"
                >
                  {availableFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      {folder}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
                    onChange={(e) => setUseCustomId(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#219ebc]"
                  />
                  <span>Digitar outro ID</span>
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
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={customClassId}
                  onChange={(e) =>
                    setCustomClassId(
                      Number.isNaN(e.target.valueAsNumber) ? 0 : e.target.valueAsNumber
                    )
                  }
                  className="sol-input w-full"
                  placeholder="Ex: 2"
                />
              )}
            </div>

            {!isOrphanImage ? (
              <div className="space-y-2 text-sm text-on-surface-muted">
                <div className="flex items-start gap-2">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
                  <p>
                    A label{' '}
                    <strong className="text-on-surface-strong">{entry.labelRef?.name}</strong> será
                    atualizada automaticamente para o ID{' '}
                    <strong className="text-accent-blue">#{finalClassId}</strong> preservando todas
                    as coordenadas YOLO.
                  </p>
                </div>

                {record.labelSummary?.is_multiclass && (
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
                  {isClassFolders && (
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
                disabled={isSaving || isDeletingDuplicate}
                className="sol-btn-ghost"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSaving || isDeletingDuplicate}
                className="sol-btn-primary"
              >
                {isSaving ? 'Salvando...' : 'Salvar Nova Classe'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de Confirmação de Exclusão da Duplicada */}
      {confirmDeleteDup && (
        <div
          className="glass-overlay fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !isDeletingDuplicate && setConfirmDeleteDup(null)}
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
                    Excluir foto duplicada?
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteDup(null)}
                disabled={isDeletingDuplicate}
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
                  {dataset.ioMode === 'fs-access'
                    ? 'A imagem duplicada e sua label .txt correspondente serão removidas permanentemente do disco.'
                    : 'A imagem duplicada e sua label .txt correspondente serão removidas da sessão atual.'}
                </p>
              </div>

              <div className="space-y-1 text-on-surface-muted">
                {confirmDeleteDup.imageRef && (
                  <p className="break-all">
                    Imagem:{' '}
                    <strong className="text-on-surface-strong">
                      {confirmDeleteDup.imageRef.relativePath}
                    </strong>
                  </p>
                )}
                {confirmDeleteDup.labelRef && (
                  <p className="break-all">
                    Label:{' '}
                    <strong className="text-on-surface-strong">
                      {confirmDeleteDup.labelRef.relativePath}
                    </strong>
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteDup(null)}
                disabled={isDeletingDuplicate}
                className="sol-btn-ghost"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteDuplicate}
                disabled={isDeletingDuplicate}
                className="sol-btn-danger h-11 px-5"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                <span>{isDeletingDuplicate ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
