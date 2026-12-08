import { useMemo, useState } from 'react';
import { AlertTriangle, FileText, Pencil, X } from 'lucide-react';
import { resolveClassName } from '../io/classMetadata';
import type {
  AuditReport,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from '../types/dataset';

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
  onClose: () => void;
  onConfirm: (payload: EditClassConfirmPayload) => Promise<void>;
}

export function EditClassModal({
  dataset,
  report,
  entry,
  record,
  isSaving,
  onClose,
  onConfirm,
}: EditClassModalProps) {
  const isClassFolders = dataset.layout === 'class-folders' && dataset.classFolders.length >= 2;
  const isOrphanImage = !entry.labelRef;
  const isSingleClassLabel =
    Boolean(entry.labelRef) &&
    Boolean(record.labelSummary) &&
    !record.labelSummary!.is_empty &&
    !record.labelSummary!.is_multiclass;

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

  const currentClassLabel =
    record.primaryClassId >= 0
      ? `${resolveClassName(record.primaryClassId, dataset.classNames)} (#${record.primaryClassId})`
      : 'Sem classe';

  return (
    <div
      className="glass-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="sol-modal w-full max-w-lg space-y-5">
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
            disabled={isSaving}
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
                setCustomClassId(Number.isNaN(e.target.valueAsNumber) ? 0 : e.target.valueAsNumber)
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
                A label <strong className="text-on-surface-strong">{entry.labelRef?.name}</strong>{' '}
                será atualizada automaticamente para o ID{' '}
                <strong className="text-accent-blue">#{finalClassId}</strong> preservando todas as
                coordenadas YOLO.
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
                  Esta imagem possui múltiplas classes no `.txt`. Confirmar substituição do ID de
                  todas as linhas para #{finalClassId}.
                </span>
              </label>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 text-sm">
            <div className="flex items-start gap-2 text-accent-amber">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
              <div>
                <p className="font-display font-bold">Imagem Órfã — Sem `.txt` Associado (CA-14)</p>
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
          <button type="button" onClick={onClose} disabled={isSaving} className="sol-btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving}
            className="sol-btn-primary"
          >
            {isSaving ? 'Salvando...' : 'Salvar Nova Classe'}
          </button>
        </div>
      </div>
    </div>
  );
}
