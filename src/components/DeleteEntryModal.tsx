import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { DatasetEntry, ScannedDataset } from '../types/dataset';

interface DeleteEntryModalProps {
  dataset: ScannedDataset;
  entry: DatasetEntry;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteEntryModal({
  dataset,
  entry,
  isDeleting,
  onClose,
  onConfirm,
}: DeleteEntryModalProps) {
  return (
    <div
      className="glass-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="sol-modal w-full max-w-md space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-[#fb8500]" strokeWidth={1.5} />
            <div>
              <p className="font-display text-label-sm uppercase text-accent-orange">
                Exclusão Sincronizada
              </p>
              <h3 className="text-body-lg font-bold text-on-surface-strong">
                Excluir Imagem e Label?
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-3 text-base">
          <div className="flex items-start gap-2.5 text-sm text-accent-orange">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
            <p>
              {dataset.ioMode === 'fs-access'
                ? 'Esta ação excluirá permanentemente do seu disco a imagem e o arquivo .txt correspondente.'
                : 'Esta ação removerá a imagem e o arquivo .txt correspondente da sessão atual (não serão incluídos no holdout.zip).'}
            </p>
          </div>

          <div className="space-y-1 text-sm">
            {entry.imageRef && (
              <p className="text-on-surface-muted">
                Imagem:{' '}
                <strong className="text-on-surface-strong">{entry.imageRef.relativePath}</strong>
              </p>
            )}
            {entry.labelRef ? (
              <p className="text-on-surface-muted">
                Label:{' '}
                <strong className="text-on-surface-strong">{entry.labelRef.relativePath}</strong>
              </p>
            ) : (
              <p className="text-on-surface-muted">Label: nenhuma label associada (imagem órfã)</p>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={isDeleting} className="sol-btn-ghost">
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="sol-btn-danger h-11 px-5"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            <span>{isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
