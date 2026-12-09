import { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FolderCheck,
  FolderTree,
  HardDriveDownload,
  LayoutGrid,
  OctagonX,
  Table2,
} from 'lucide-react';
import { resolveClassName } from '../io/classMetadata';
import type {
  ExportProgress,
  ExportResult,
  HoldoutPlan,
} from '../io/holdoutExporter';
import type { ScannedDataset } from '../types/dataset';
import type { HoldoutConfig } from './HoldoutConfigPanel';
import { IconTooltipButton } from './IconTooltipButton';

interface HoldoutExportPanelProps {
  dataset: ScannedDataset;
  config: HoldoutConfig;
  plan: HoldoutPlan;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  exportResult: ExportResult | null;
  onExport: () => void;
  onCancelExport: () => void;
}

export function HoldoutExportPanel({
  dataset,
  config,
  plan,
  isExporting,
  exportProgress,
  exportResult,
  onExport,
  onCancelExport,
}: HoldoutExportPanelProps) {
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const hasDestination = Boolean(config.outputDirHandle || config.exportZip);
  const canExport = !isExporting && hasDestination && plan.eligibleCount > 0;
  const hasSubfolders =
    dataset.layout === 'class-folders' || dataset.entries.some((e) => e.id.includes('/'));

  const destinationSummary =
    config.outputDirName && config.exportZip
      ? `Híbrido: "${config.outputDirName}/holdout/" + holdout.zip (nível 0)`
      : config.outputDirName
        ? `Local: "${config.outputDirName}/holdout/"`
        : config.exportZip
          ? 'Fallback ZIP: download de holdout.zip (compressão nível 0)'
          : 'Nenhum destino selecionado';

  return (
    <section className="sol-section space-y-6">
      <div className="flex items-center gap-3">
        <HardDriveDownload className="h-5 w-5 shrink-0 text-[#219ebc]" strokeWidth={1.5} />
        <h2 className="text-headline-md text-on-surface-strong">
          Prévia do Holdout & Exportação em Stream
        </h2>
      </div>

      {/* Resumo das Partições */}
      <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="font-display text-label-sm uppercase text-on-surface-muted">
            Treino ({config.trainPct}%)
          </p>
          <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
            {plan.split.train.length.toLocaleString('pt-BR')} pares
          </p>
          <p className="text-sm text-on-surface-muted">
            {hasSubfolders
              ? 'holdout/images/train/<pasta> + labels/train/<pasta>'
              : 'holdout/images/train + labels/train'}
          </p>
        </div>

        <div>
          <p className="font-display text-label-sm uppercase text-on-surface-muted">
            Validação ({config.valPct}%)
          </p>
          <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
            {plan.split.val.length.toLocaleString('pt-BR')} pares
          </p>
          <p className="text-sm text-on-surface-muted">
            {hasSubfolders
              ? 'holdout/images/val/<pasta> + labels/val/<pasta>'
              : 'holdout/images/val + labels/val'}
          </p>
        </div>

        <div>
          <p className="font-display text-label-sm uppercase text-on-surface-muted">
            Teste ({config.testPct}%)
          </p>
          <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
            {plan.split.test.length.toLocaleString('pt-BR')} pares
          </p>
          <p className="text-sm text-on-surface-muted">
            {hasSubfolders
              ? 'holdout/images/test/<pasta> + labels/test/<pasta>'
              : 'holdout/images/test + labels/test'}
          </p>
        </div>

        <div>
          <p className="font-display text-label-sm uppercase text-on-surface-muted">
            Excluídos do Split
          </p>
          <p className="mt-1 font-display text-headline-md font-bold text-accent-amber">
            {(
              plan.excludedCorrupted +
              plan.excludedOrphans +
              plan.excludedUnlabeled
            ).toLocaleString('pt-BR')}
          </p>
          <p className="text-sm text-on-surface-muted">
            {plan.excludedCorrupted} ilegíveis • {plan.excludedOrphans} órfãos •{' '}
            {plan.excludedUnlabeled} sem anotação
          </p>
        </div>
      </div>

      {/* Destino & Ação de Exportação seguindo o fluxo de leitura à esquerda */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-base text-on-surface-muted">
          <div className="flex items-center gap-2">
            <FolderTree className="h-4 w-4 text-[#219ebc]" strokeWidth={1.5} />
            <span>
              Modo:{' '}
              <strong className="text-on-surface-strong">
                {config.mode === 'stratified' ? 'Estratificado por classe' : 'Aleatório pela raiz'}
              </strong>{' '}
              • Destino: <strong className="text-on-surface-strong">{destinationSummary}</strong>
            </span>
          </div>
          {dataset.metadataFile && (
            <span className="font-display text-sm font-bold text-on-surface-strong">
              + {dataset.metadataFile.filename} na raiz de holdout/
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {isExporting ? (
            <IconTooltipButton
              label="Interromper exportação"
              onClick={onCancelExport}
              variant="alert"
            >
              <OctagonX className="h-5 w-5" strokeWidth={1.5} />
            </IconTooltipButton>
          ) : (
            <IconTooltipButton
              label="Exportar Holdout"
              onClick={onExport}
              disabled={!canExport}
              variant="cta"
            >
              {config.exportZip && !config.outputDirHandle ? (
                <Archive className="h-5 w-5" strokeWidth={1.5} />
              ) : (
                <Download className="h-5 w-5" strokeWidth={1.5} />
              )}
            </IconTooltipButton>
          )}
        </div>
      </div>

      {/* Distribuição por Classe: Cards ou Tabela (total alinhado à esquerda) */}
      {plan.perClassCounts.length > 0 && (
        <div className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center gap-4">
            <p className="font-display text-label-sm uppercase text-on-surface-muted">
              Distribuição por Classe no Split ({plan.perClassCounts.length} classes)
            </p>
            <div className="inline-flex items-center gap-1.5">
              <IconTooltipButton
                label="Visualizar em cards"
                onClick={() => setViewMode('cards')}
                variant={viewMode === 'cards' ? 'active' : 'default'}
              >
                <LayoutGrid className="h-4 w-4" strokeWidth={1.5} />
              </IconTooltipButton>
              <IconTooltipButton
                label="Visualizar em tabela"
                onClick={() => setViewMode('table')}
                variant={viewMode === 'table' ? 'active' : 'default'}
              >
                <Table2 className="h-4 w-4" strokeWidth={1.5} />
              </IconTooltipButton>
            </div>
          </div>

          {viewMode === 'cards' ? (
            <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
              {plan.perClassCounts.map((row) => (
                <div key={row.classId} className="space-y-1 text-left">
                  <div className="flex flex-wrap items-baseline gap-2">
                    {row.classId >= 0 && (
                      <span className="font-display text-xs font-bold text-on-surface-muted">
                        #{row.classId}
                      </span>
                    )}
                    <h4 className="font-display text-base font-bold text-on-surface-strong">
                      {resolveClassName(row.classId, dataset.classNames)}
                    </h4>
                  </div>

                  <p className="font-display text-sm font-bold text-accent-blue">
                    Total: {row.total.toLocaleString('pt-BR')} imagens
                  </p>

                  <p className="text-sm text-on-surface-muted">
                    Treino <strong className="text-on-surface-strong">{row.train}</strong> • Val{' '}
                    <strong className="text-on-surface-strong">{row.val}</strong> • Teste{' '}
                    <strong className="text-on-surface-strong">{row.test}</strong>
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-base">
                <thead className="font-display text-label-sm uppercase text-on-surface-muted">
                  <tr>
                    <th className="py-2.5 pr-4">Classe</th>
                    <th className="px-4 py-2.5 text-right">Treino</th>
                    <th className="px-4 py-2.5 text-right">Validação</th>
                    <th className="px-4 py-2.5 text-right">Teste</th>
                    <th className="py-2.5 pl-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="text-on-surface">
                  {plan.perClassCounts.map((row) => (
                    <tr key={row.classId}>
                      <td className="py-2.5 pr-4 font-display font-bold text-on-surface-strong">
                        {resolveClassName(row.classId, dataset.classNames)}{' '}
                        <span className="font-normal text-on-surface-muted">
                          {row.classId >= 0 ? `(#${row.classId})` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">{row.train}</td>
                      <td className="px-4 py-2.5 text-right">{row.val}</td>
                      <td className="px-4 py-2.5 text-right">{row.test}</td>
                      <td className="py-2.5 pl-4 text-right font-display font-bold text-on-surface-strong">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Progresso da Exportação */}
      {isExporting && exportProgress && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-base">
            <span className="truncate font-display font-bold text-on-surface-strong">
              Gravando: {exportProgress.currentFile}
            </span>
            <span className="font-display font-bold text-on-surface-strong">
              {exportProgress.writtenPairs.toLocaleString('pt-BR')} /{' '}
              {exportProgress.totalPairs.toLocaleString('pt-BR')} ({exportProgress.percent}%)
            </span>
          </div>
          <div className="glass-progress-track">
            <div
              className="glass-progress-fill"
              style={{ width: `${exportProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Resultado Final */}
      {exportResult && !isExporting && (
        <div className="flex flex-col gap-3 pt-1 text-base md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent-green" strokeWidth={1.5} />
            <div>
              <p className="font-display font-bold text-accent-green">
                Exportação concluída em {(exportResult.elapsedMs / 1000).toFixed(2)}s
              </p>
              <p className="text-on-surface">
                {exportResult.totalPairsExported.toLocaleString('pt-BR')} pares 1:1 exportados (
                {exportResult.trainCount} train / {exportResult.valCount} val /{' '}
                {exportResult.testCount} test)
                {exportResult.metadataCopied ? ` + ${exportResult.metadataCopied}` : ''}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm font-bold text-accent-green">
            {exportResult.wroteLocalDirectory && (
              <span className="inline-flex items-center gap-1.5">
                <FolderCheck className="h-4 w-4" strokeWidth={1.5} />
                Diretório local gravado
              </span>
            )}
            {exportResult.downloadedZip && (
              <span className="inline-flex items-center gap-1.5">
                <Archive className="h-4 w-4" strokeWidth={1.5} />
                holdout.zip baixado
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
