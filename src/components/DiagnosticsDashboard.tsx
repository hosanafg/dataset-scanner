import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  BarChart3,
  CheckCircle2,
  Copy,
  FileQuestion,
  ImageOff,
  Info,
  Layers,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { AuditReport, IoMode } from '../types/dataset';

export type ConflictFilterTab =
  | 'all_images'
  | 'all_conflicts'
  | 'corrupted'
  | 'orphans'
  | 'unlabeled'
  | 'duplicates'
  | 'multiclass';

type ClassSortBy = 'classId' | 'alphabetical' | 'count';
type SortDirection = 'asc' | 'desc';

interface DiagnosticsDashboardProps {
  report: AuditReport;
  ioMode: IoMode;
  activeFilter: ConflictFilterTab;
  onSelectFilter: (tab: ConflictFilterTab) => void;
  isDeletingAllDuplicates: boolean;
  onDeleteAllDuplicates: (duplicateIds: string[]) => Promise<void>;
}

export function DiagnosticsDashboard({
  report,
  ioMode,
  activeFilter,
  onSelectFilter,
  isDeletingAllDuplicates,
  onDeleteAllDuplicates,
}: DiagnosticsDashboardProps) {
  const [showRatioOverlay, setShowRatioOverlay] = useState(false);
  const [showDeleteAllDuplicatesModal, setShowDeleteAllDuplicatesModal] = useState(false);
  const [classSortBy, setClassSortBy] = useState<ClassSortBy>('classId');
  const [classSortDir, setClassSortDir] = useState<SortDirection>('asc');

  const orphanTotal = report.orphanImageIds.length + report.orphanLabelIds.length;
  const maxClassImages = Math.max(1, ...report.classStats.map((c) => c.imageCount));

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

  const sortedClassStats = useMemo(() => {
    const list = [...report.classStats];
    const dir = classSortDir === 'asc' ? 1 : -1;

    list.sort((a, b) => {
      if (classSortBy === 'alphabetical') {
        const cmp = a.className.localeCompare(b.className, 'pt-BR', { sensitivity: 'base' });
        return cmp !== 0 ? cmp * dir : (a.classId - b.classId) * dir;
      }
      if (classSortBy === 'count') {
        const cmp = a.imageCount - b.imageCount;
        return cmp !== 0 ? cmp * dir : a.classId - b.classId;
      }
      return (a.classId - b.classId) * dir;
    });

    return list;
  }, [report.classStats, classSortBy, classSortDir]);

  const handleSelectSortBy = (nextSort: ClassSortBy) => {
    if (classSortBy === nextSort) {
      setClassSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setClassSortBy(nextSort);
      setClassSortDir('asc');
    }
  };

  const handleConfirmDeleteAllDuplicates = async () => {
    await onDeleteAllDuplicates(removableDuplicateIds);
    setShowDeleteAllDuplicatesModal(false);
  };

  const metricCards: Array<{
    key: ConflictFilterTab;
    title: string;
    subtitle: string;
    count: number;
    icon: typeof ImageOff;
    colorClass: string;
  }> = [
    {
      key: 'corrupted',
      title: 'Imagens Ilegíveis',
      subtitle: 'Corrompidas / 0 bytes',
      count: report.corruptedIds.length,
      icon: ImageOff,
      colorClass: report.corruptedIds.length > 0 ? 'text-accent-red' : 'text-accent-green',
    },
    {
      key: 'orphans',
      title: 'Incompatibilidade',
      subtitle: `${report.orphanImageIds.length} imgs • ${report.orphanLabelIds.length} labels`,
      count: orphanTotal,
      icon: FileQuestion,
      colorClass: orphanTotal > 0 ? 'text-accent-amber' : 'text-accent-green',
    },
    {
      key: 'unlabeled',
      title: 'Sem Anotação',
      subtitle: '.txt vazio (0 linhas)',
      count: report.unlabeledIds.length,
      icon: Tag,
      colorClass: report.unlabeledIds.length > 0 ? 'text-accent-blue' : 'text-accent-green',
    },
    {
      key: 'duplicates',
      title: 'Duplicadas (dHash)',
      subtitle: `${report.duplicateGroups.length} grupos`,
      count: report.duplicateIds.length,
      icon: Copy,
      colorClass: report.duplicateIds.length > 0 ? 'text-accent-amber' : 'text-accent-green',
    },
    {
      key: 'multiclass',
      title: 'Multi-classe',
      subtitle: '2+ IDs no mesmo .txt',
      count: report.multiclassIds.length,
      icon: Layers,
      colorClass: report.multiclassIds.length > 0 ? 'text-accent-violet' : 'text-accent-green',
    },
  ];

  return (
    <>
      {/* Diagnóstico */}
      <section className="sol-section space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-accent-green" strokeWidth={1.5} />
            <h2 className="text-headline-md text-on-surface-strong">
              Relatório de Diagnóstico ({(report.elapsedMs / 1000).toFixed(2)}s)
            </h2>
          </div>

          <p className="text-sm text-on-surface-muted">
            <strong className="text-on-surface-strong">
              {report.validPairedCount.toLocaleString('pt-BR')}
            </strong>{' '}
            pares válidos / {report.totalEntries.toLocaleString('pt-BR')} entradas •{' '}
            {report.workerCount} workers
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
          {metricCards.map((card) => {
            const Icon = card.icon;
            const isSelected = activeFilter === card.key;

            return (
              <button
                key={card.key}
                type="button"
                onClick={() => onSelectFilter(card.key)}
                className={`cursor-pointer px-4 py-3 text-left ${
                  isSelected ? 'card-brutal-active' : 'card-brutal'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <Icon className={`h-4 w-4 shrink-0 ${card.colorClass}`} strokeWidth={1.5} />
                  <span className="font-display text-label-sm uppercase text-on-surface-muted">
                    {card.title}
                  </span>
                </div>
                <p className={`mt-1 font-display text-headline-md font-bold ${card.colorClass}`}>
                  {card.count.toLocaleString('pt-BR')}
                </p>
                <p className="text-sm leading-snug text-on-surface-muted">{card.subtitle}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* RF07 / CA-11: Distribuição & Balanceamento em 2 colunas */}
      <section className="sol-section space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-[#219ebc]" strokeWidth={1.5} />
            <div>
              <h3 className="text-headline-md text-on-surface-strong">
                Distribuição & Balanceamento de Classes (RF07)
              </h3>
              <p className="text-sm text-on-surface-muted">
                Contagem de imagens e instâncias (bounding boxes) por classe YOLO.
              </p>
            </div>
          </div>

          {report.classStats.length >= 2 && (
            <div className="group relative">
              <button
                type="button"
                onClick={() => setShowRatioOverlay(true)}
                className="glass-pill-btn gap-2 px-4 py-2 text-sm normal-case tracking-normal"
                aria-label="Explicação sobre Razão máx/mín"
              >
                <span>Razão máx/mín: {report.imbalanceRatio}x</span>
                <Info className="h-4 w-4 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
              </button>

              <div className="glass-tooltip pointer-events-none invisible absolute right-0 top-full z-30 mt-2 w-72 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100">
                <p className="font-display font-bold text-on-surface-strong">
                  O que é a Razão máx/mín?
                </p>
                <p className="mt-1 leading-snug text-on-surface">
                  É a divisão entre o volume da classe com mais imagens e o da classe com menos
                  imagens. Clique para ver mais detalhes.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Alerta de Desbalanceamento Severo + Botão de Excluir Todas as Duplicadas */}
        {(report.hasSevereImbalance || removableDuplicateIds.length > 0) && (
          <div className="flex flex-wrap items-start justify-between gap-6">
            {report.hasSevereImbalance ? (
              <div className="flex max-w-2xl items-start gap-3">
                <AlertTriangle
                  className="mt-1 h-5 w-5 shrink-0 text-[#fb8500]"
                  strokeWidth={1.5}
                />
                <div>
                  <p className="font-display font-bold text-on-surface-strong">
                    Desbalanceamento Severo Detectado (CA-11)
                  </p>
                  <p className="text-sm text-on-surface-muted">
                    Disparidade acentuada ({report.imbalanceRatio}x) entre a classe majoritária e as
                    classes minoritárias destacadas abaixo.
                    <br className="hidden sm:inline" /> Recomenda-se o{' '}
                    <strong className="text-on-surface-strong">
                      Split estratificado por classe
                    </strong>
                    .
                  </p>
                </div>
              </div>
            ) : (
              <div />
            )}

            {removableDuplicateIds.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDeleteAllDuplicatesModal(true)}
                disabled={isDeletingAllDuplicates}
                className="sol-btn-danger h-auto shrink-0 gap-2 px-4 py-2 text-sm normal-case tracking-normal"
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
        )}

        {/* Controles de Ordenação das Classes */}
        {report.classStats.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase text-on-surface-muted">
              <ArrowUpDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Ordenar:</span>
            </span>

            <button
              type="button"
              onClick={() => handleSelectSortBy('classId')}
              className={classSortBy === 'classId' ? 'glass-pill-btn-active' : 'glass-pill-btn'}
            >
              Nº da classe
            </button>

            <button
              type="button"
              onClick={() => handleSelectSortBy('alphabetical')}
              className={
                classSortBy === 'alphabetical' ? 'glass-pill-btn-active' : 'glass-pill-btn'
              }
            >
              Alfabética
            </button>

            <button
              type="button"
              onClick={() => handleSelectSortBy('count')}
              className={classSortBy === 'count' ? 'glass-pill-btn-active' : 'glass-pill-btn'}
            >
              Minoritária / Qtd.
            </button>

            <button
              type="button"
              onClick={() => setClassSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              className="glass-pill-btn gap-1.5"
              aria-label={
                classSortDir === 'asc'
                  ? 'Alterar para ordem decrescente'
                  : 'Alterar para ordem crescente'
              }
            >
              {classSortDir === 'asc' ? (
                <>
                  <ArrowUpNarrowWide className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {classSortBy === 'count' ? 'Crescente (Minoritárias)' : 'Crescente'}
                  </span>
                </>
              ) : (
                <>
                  <ArrowDownWideNarrow className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {classSortBy === 'count' ? 'Decrescente (Majoritárias)' : 'Decrescente'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {report.classStats.length === 0 ? (
          <p className="text-base text-on-surface-muted">
            Nenhuma anotação com bounding boxes encontrada nos arquivos `.txt`.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-x-12 gap-y-5 md:grid-cols-2">
            {sortedClassStats.map((stat) => {
              const barWidth = Math.max(4, Math.round((stat.imageCount / maxClassImages) * 100));
              return (
                <div key={stat.classId} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-base">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-xs font-bold text-on-surface-muted">
                        #{stat.classId}
                      </span>
                      <span className="font-display font-bold text-on-surface-strong">
                        {stat.className}
                      </span>

                      {stat.isMinority && (
                        <span className="group/min relative inline-flex items-center gap-1 bg-[var(--cta)] px-2 py-0.5 font-display text-[11px] font-bold uppercase text-[#121417]">
                          <span>Minoritária</span>
                          <Info
                            className="h-3.5 w-3.5 cursor-help"
                            strokeWidth={1.5}
                            aria-label="Explicação de classe minoritária"
                          />
                          <span
                            role="tooltip"
                            className="glass-tooltip pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-2 w-64 -translate-x-1/2 text-left text-xs font-normal normal-case opacity-0 transition-opacity group-hover/min:visible group-hover/min:opacity-100"
                          >
                            <strong className="block font-display text-on-surface-strong">
                              Classe Minoritária
                            </strong>
                            Possui menos de 50% da média de imagens por classe ou até 1/3 do volume
                            da classe majoritária. Use o split estratificado para preservar sua
                            representatividade.
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-sm text-on-surface-muted">
                      <span>
                        <strong className="text-on-surface-strong">
                          {stat.imageCount.toLocaleString('pt-BR')}
                        </strong>{' '}
                        imgs ({stat.sharePct}%)
                      </span>
                      <span>
                        <strong className="text-on-surface-strong">
                          {stat.instanceCount.toLocaleString('pt-BR')}
                        </strong>{' '}
                        inst.
                      </span>
                    </div>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#219ebc]/20">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: stat.isMinority ? '#fb8500' : '#219ebc',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Overlay Explicativo Softblur para Razão máx/mín */}
      {showRatioOverlay && (
        <div
          className="glass-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowRatioOverlay(false)}
        >
          <div
            className="sol-modal w-full max-w-md space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Info className="h-5 w-5 text-[#fb8500]" strokeWidth={1.5} />
                <h3 className="text-headline-md text-on-surface-strong">
                  Razão máx/mín ({report.imbalanceRatio}x)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRatioOverlay(false)}
                className="rounded-full p-1.5 text-on-surface-muted transition hover:bg-[var(--glass-hover-bg)] hover:text-on-surface-strong"
                aria-label="Fechar explicação"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3 text-base text-on-surface">
              <p>
                A <strong className="text-on-surface-strong">Razão máx/mín</strong> mede quantas
                vezes a classe com maior quantidade de imagens supera a classe com menor quantidade
                de imagens no dataset.
              </p>
              <div className="space-y-1.5 text-sm text-on-surface-muted">
                <p>
                  • <strong className="text-accent-green">Abaixo de 3x:</strong> distribuição
                  equilibrada.
                </p>
                <p>
                  • <strong className="text-accent-orange">Igual ou acima de 3x:</strong>{' '}
                  desbalanceamento severo — recomenda-se o{' '}
                  <strong className="text-on-surface-strong">Split estratificado por classe</strong>{' '}
                  para evitar que classes raras fiquem ausentes em validação ou teste.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowRatioOverlay(false)}
                className="sol-btn-primary"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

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
                  {ioMode === 'fs-access'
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
