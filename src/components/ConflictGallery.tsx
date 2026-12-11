import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  CheckCircle2,
  Filter,
  Images,
  Pencil,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { resolveClassName } from '../io/classMetadata';
import type {
  AuditReport,
  ConflictKind,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from '../types/dataset';
import type { ConflictFilterTab } from './DiagnosticsDashboard';
import { IconTooltipButton } from './IconTooltipButton';
import { ImageThumbnail } from './ImageThumbnail';

interface ConflictGalleryProps {
  dataset: ScannedDataset;
  report: AuditReport;
  activeFilter: ConflictFilterTab;
  onSelectFilter: (tab: ConflictFilterTab) => void;
  includeUnlabeledInSplit: boolean;
  onToggleIncludeUnlabeled: (include: boolean) => void;
  onRequestEditClass: (entry: DatasetEntry, record: EntryAuditRecord) => void;
  onRequestDeleteEntry: (entry: DatasetEntry, record: EntryAuditRecord) => void;
  isDeletingAllDuplicates: boolean;
  onDeleteAllDuplicates: (duplicateIds: string[]) => Promise<void>;
}

const COLUMNS = 3;
const ROW_HEIGHT = 350;

const ISSUE_META: Record<ConflictKind, { label: string; textClass: string }> = {
  corrupted: { label: 'Ilegível', textClass: 'text-accent-red' },
  orphan_image: { label: 'Imagem Órfã', textClass: 'text-accent-amber' },
  orphan_label: { label: 'Label Órfã', textClass: 'text-accent-amber' },
  unlabeled: { label: 'Sem Anotação', textClass: 'text-accent-blue' },
  duplicate: { label: 'Duplicada', textClass: 'text-accent-amber' },
  multiclass: { label: 'Multi-classe', textClass: 'text-accent-violet' },
  malformed_label: { label: 'Label Malformada', textClass: 'text-accent-red' },
};

export function ConflictGallery({
  dataset,
  report,
  activeFilter,
  onSelectFilter,
  includeUnlabeledInSplit,
  onToggleIncludeUnlabeled,
  onRequestEditClass,
  onRequestDeleteEntry,
  isDeletingAllDuplicates,
  onDeleteAllDuplicates,
}: ConflictGalleryProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDeleteAllDuplicatesModal, setShowDeleteAllDuplicatesModal] = useState(false);

  const removableDuplicateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const group of report.duplicateGroups) {
      for (const memberId of group.member_ids) {
        if (memberId !== group.representative_id) {
          ids.add(memberId);
        }
      }
    }
    return Array.from(ids);
  }, [report.duplicateGroups]);

  const handleConfirmDeleteAllDuplicates = async () => {
    await onDeleteAllDuplicates(removableDuplicateIds);
    setShowDeleteAllDuplicatesModal(false);
  };

  const entryById = useMemo(() => {
    const map = new Map<string, DatasetEntry>();
    for (const e of dataset.entries) {
      map.set(e.id, e);
    }
    return map;
  }, [dataset.entries]);

  const duplicateGroupByMember = useMemo(() => {
    const map = new Map<string, { groupIndex: number; size: number; maxDistance: number }>();
    report.duplicateGroups.forEach((group, idx) => {
      for (const memberId of group.member_ids) {
        map.set(memberId, {
          groupIndex: idx + 1,
          size: group.member_ids.length,
          maxDistance: group.max_distance,
        });
      }
    });
    return map;
  }, [report.duplicateGroups]);

  const allImageIds = useMemo(() => dataset.entries.map((e) => e.id), [dataset.entries]);

  const allConflictIds = useMemo(() => {
    const set = new Set<string>([
      ...report.corruptedIds,
      ...report.orphanImageIds,
      ...report.orphanLabelIds,
      ...report.unlabeledIds,
      ...report.duplicateIds,
      ...report.multiclassIds,
      ...report.malformedLabelIds,
    ]);
    return Array.from(set);
  }, [report]);

  const filteredIds = useMemo(() => {
    let base: string[];
    switch (activeFilter) {
      case 'all_images':
        base = allImageIds;
        break;
      case 'corrupted':
        base = report.corruptedIds;
        break;
      case 'orphans':
        base = [...report.orphanImageIds, ...report.orphanLabelIds];
        break;
      case 'unlabeled':
        base = report.unlabeledIds;
        break;
      case 'duplicates':
        base = report.duplicateIds;
        break;
      case 'multiclass':
        base = report.multiclassIds;
        break;
      case 'all_conflicts':
      default:
        base = allConflictIds;
        break;
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((id) => {
      if (id.toLowerCase().includes(q)) return true;
      const rec = report.recordsById[id];
      if (!rec) return false;
      const className = resolveClassName(rec.primaryClassId, dataset.classNames).toLowerCase();
      return className.includes(q);
    });
  }, [activeFilter, allConflictIds, allImageIds, dataset.classNames, report, searchQuery]);

  const rowCount = Math.ceil(filteredIds.length / COLUMNS);

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 2,
  });

  const tabs: Array<{ id: ConflictFilterTab; label: string; count: number }> = [
    { id: 'all_images', label: 'Todas Imagens', count: allImageIds.length },
    { id: 'all_conflicts', label: 'Conflitos', count: allConflictIds.length },
    { id: 'corrupted', label: 'Ilegíveis', count: report.corruptedIds.length },
    {
      id: 'orphans',
      label: 'Órfãos',
      count: report.orphanImageIds.length + report.orphanLabelIds.length,
    },
    { id: 'unlabeled', label: 'Sem Anotação', count: report.unlabeledIds.length },
    { id: 'duplicates', label: 'Duplicadas', count: report.duplicateIds.length },
    { id: 'multiclass', label: 'Multi-classe', count: report.multiclassIds.length },
  ];

  return (
    <>
      <section className="sol-section space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <Images className="h-5 w-5 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
            <h3 className="text-headline-md text-on-surface-strong">
              Manipulação do dataset ({filteredIds.length.toLocaleString('pt-BR')} itens)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {report.unlabeledIds.length > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-on-surface-strong">
                <input
                  type="checkbox"
                  checked={includeUnlabeledInSplit}
                  onChange={(e) => onToggleIncludeUnlabeled(e.target.checked)}
                  className="h-4 w-4 accent-[#219ebc]"
                />
                <span>Incluir sem anotação no Holdout</span>
              </label>
            )}

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-muted"
                strokeWidth={1.5}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar nome ou classe..."
                className="sol-input h-10 w-64 pl-10 pr-4 text-sm"
              />
            </div>

            {removableDuplicateIds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDeleteAllDuplicatesModal(true)}
                disabled={isDeletingAllDuplicates}
                className="sol-btn-danger h-10 shrink-0 gap-2 px-4 text-sm normal-case tracking-normal"
              >
                <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                <span>
                  {isDeletingAllDuplicates
                    ? 'Excluindo duplicadas...'
                    : `Excluir todas as duplicadas (${removableDuplicateIds.length.toLocaleString('pt-BR')})`}
                </span>
              </button>
            )}
          </div>
        </div>

      {/* Abas de Filtro — todas em glassmorphism */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="mr-1 h-4 w-4 text-on-surface-muted" strokeWidth={1.5} />
        {tabs.map((tab) => {
          const isActive = activeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectFilter(tab.id)}
              className={isActive ? 'glass-pill-btn-active' : 'glass-pill-btn'}
            >
              {tab.label} ({tab.count.toLocaleString('pt-BR')})
            </button>
          );
        })}
      </div>

      {/* Lista Virtualizada (RNF04 / CA-21) — grid modular sem cards */}
      {filteredIds.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
          <CheckCircle2 className="h-8 w-8 text-accent-green" strokeWidth={1.5} />
          <p className="font-display text-body-md font-bold text-on-surface-strong">
            Nenhum item encontrado neste filtro.
          </p>
          <p className="text-sm text-on-surface-muted">
            Todos os itens desta categoria estão íntegros ou fora do critério de busca.
          </p>
        </div>
      ) : (
        <div ref={scrollRef} className="h-[640px] overflow-y-auto pr-2">
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const startIdx = virtualRow.index * COLUMNS;
              const rowIds = filteredIds.slice(startIdx, startIdx + COLUMNS);

              return (
                <div
                  key={virtualRow.key}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                  className="grid grid-cols-1 gap-6 pb-6 md:grid-cols-3"
                >
                  {rowIds.map((id) => {
                    const entry = entryById.get(id);
                    const rec = report.recordsById[id];
                    if (!entry || !rec) return null;

                    const dupInfo = duplicateGroupByMember.get(id);
                    const assignedClasses =
                      rec.labelSummary && rec.labelSummary.class_ids.length > 0
                        ? rec.labelSummary.class_ids.map(
                            (cid) => `${resolveClassName(cid, dataset.classNames)} (#${cid})`
                          )
                        : [];

                    return (
                      <article key={id} className="flex flex-col justify-between space-y-2">
                        <div className="space-y-2">
                          <ImageThumbnail
                            imageRef={entry.imageRef}
                            isValid={rec.imageValid}
                            alt={entry.imageRef?.name ?? entry.id}
                            onClick={() => onRequestEditClass(entry, rec)}
                          />

                          {/* Classe Atribuída + Ícones Expansíveis (Editar / Excluir) */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5 font-display text-sm font-bold text-on-surface-strong">
                              <Tag className="h-3.5 w-3.5 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
                              <span className="truncate">
                                {assignedClasses.length > 0
                                  ? assignedClasses.join(', ')
                                  : 'Sem anotação'}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <IconTooltipButton
                                label="Editar"
                                onClick={() => onRequestEditClass(entry, rec)}
                              >
                                <Pencil className="h-4 w-4" strokeWidth={1.5} />
                              </IconTooltipButton>

                              <IconTooltipButton
                                label="Excluir"
                                onClick={() => onRequestDeleteEntry(entry, rec)}
                                variant="alert"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                              </IconTooltipButton>
                            </div>
                          </div>

                          <div>
                            <p
                              className="truncate font-display text-sm font-bold text-on-surface-strong"
                              title={entry.id}
                            >
                              {entry.imageRef?.name ?? entry.labelRef?.name ?? entry.stem}
                            </p>
                            <p className="truncate text-xs text-on-surface-muted">
                              {entry.classFolder ? `Pasta: ${entry.classFolder} • ` : ''}
                              {rec.imageValid
                                ? `${rec.width}×${rec.height} (${rec.imageFormat?.toUpperCase()})`
                                : rec.imageError ?? 'Sem imagem'}
                              {dupInfo ? ` • Dup #${dupInfo.groupIndex} (${dupInfo.size}x)` : ''}
                            </p>
                          </div>

                          {rec.issues.length > 0 && (
                            <p className="flex flex-wrap gap-x-2.5 gap-y-0.5 font-display text-xs font-bold uppercase">
                              {rec.issues.map((issue) => (
                                <span key={issue} className={ISSUE_META[issue].textClass}>
                                  {ISSUE_META[issue].label}
                                </span>
                              ))}
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      </section>

      {/* Modal de Confirmação para Excluir Todas as Duplicadas */}
      {showDeleteAllDuplicatesModal && (
        <div
          className="glass-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !isDeletingAllDuplicates && setShowDeleteAllDuplicatesModal(false)}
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
                    Exclusão em Lote
                  </p>
                  <h3 className="text-body-lg font-bold text-on-surface-strong">
                    Excluir todas as duplicadas?
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteAllDuplicatesModal(false)}
                disabled={isDeletingAllDuplicates}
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
                    ? 'Todas as imagens duplicadas e suas respectivas labels .txt serão excluídas permanentemente do seu disco.'
                    : 'Todas as imagens duplicadas e suas respectivas labels .txt serão removidas da sessão atual.'}
                </p>
              </div>

              <p className="text-on-surface-muted">
                Serão excluídas{' '}
                <strong className="text-on-surface-strong">
                  {removableDuplicateIds.length.toLocaleString('pt-BR')}
                </strong>{' '}
                cópia(s) duplicada(s) em{' '}
                <strong className="text-on-surface-strong">
                  {report.duplicateGroups.length.toLocaleString('pt-BR')}
                </strong>{' '}
                grupo(s), mantendo 1 imagem original por grupo.
              </p>
            </div>

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteAllDuplicatesModal(false)}
                disabled={isDeletingAllDuplicates}
                className="sol-btn-ghost"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAllDuplicates}
                disabled={isDeletingAllDuplicates}
                className="sol-btn-danger h-11 px-5"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                <span>
                  {isDeletingAllDuplicates
                    ? 'Excluindo...'
                    : `Excluir ${removableDuplicateIds.length.toLocaleString('pt-BR')} duplicadas`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
