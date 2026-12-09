import {
  AlertTriangle,
  Archive,
  FolderOutput,
  Play,
  X,
} from 'lucide-react';
import { IconTooltipButton } from './IconTooltipButton';

export type SplitPreset = '70-15-15' | '80-10-10' | 'custom';
export type SplitMode = 'stratified' | 'random';

export interface HoldoutConfig {
  mode: SplitMode;
  preset: SplitPreset;
  trainPct: number;
  valPct: number;
  testPct: number;
  exportZip: boolean;
  outputDirHandle: FileSystemDirectoryHandle | null;
  outputDirName: string | null;
}

interface HoldoutConfigPanelProps {
  disabled: boolean;
  isRunning: boolean;
  fsAccessSupported: boolean;
  config: HoldoutConfig;
  onChange: (next: HoldoutConfig) => void;
  onPickOutputDir: () => void;
  onClearOutputDir: () => void;
  onExecute: () => void;
}

export function HoldoutConfigPanel({
  disabled,
  isRunning,
  fsAccessSupported,
  config,
  onChange,
  onPickOutputDir,
  onClearOutputDir,
  onExecute,
}: HoldoutConfigPanelProps) {
  const sum = Number((config.trainPct + config.valPct + config.testPct).toFixed(2));
  const isSumValid =
    config.trainPct >= 0 &&
    config.valPct >= 0 &&
    config.testPct >= 0 &&
    Math.abs(sum - 100) < 1e-6;

  const hasOutputDestination = config.outputDirHandle !== null || config.exportZip;
  const canExecute = !disabled && !isRunning && isSumValid && hasOutputDestination;

  const handlePresetChange = (preset: SplitPreset) => {
    if (preset === '70-15-15') {
      onChange({ ...config, preset, trainPct: 70, valPct: 15, testPct: 15 });
    } else if (preset === '80-10-10') {
      onChange({ ...config, preset, trainPct: 80, valPct: 10, testPct: 10 });
    } else {
      onChange({ ...config, preset });
    }
  };

  return (
    <section
      className={`grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-12 transition-opacity lg:grid-cols-[160px_1fr] lg:gap-12 ${
        disabled ? 'pointer-events-none opacity-45' : ''
      }`}
    >
      {/* Índice de ficha técnica */}
      <div className="space-y-1">
        <p className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums text-on-surface-muted">
          02
        </p>
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
          Holdout
        </p>
      </div>

      <div className="space-y-8">
        <div>
          <h2 className="font-display text-headline-md font-bold text-on-surface-strong">
            Configuração & Saída
          </h2>
          <p className="mt-1 text-xs text-on-surface-muted">
            Defina o modo de particionamento, proporções de treino/validação/teste e destino.
          </p>
        </div>

        <div className="grid gap-10 md:grid-cols-2">
          {/* RF04 */}
          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-muted">
              Modo de Particionamento
            </p>
            <div className="space-y-3">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="splitMode"
                  checked={config.mode === 'stratified'}
                  onChange={() => onChange({ ...config, mode: 'stratified' })}
                  className="mt-1 h-4 w-4 accent-[#ea6a12]"
                />
                <div>
                  <p className="font-display text-sm font-bold text-on-surface-strong">
                    Split estratificado por classe
                  </p>
                  <p className="text-xs text-on-surface-muted">
                    Mantém a proporção exata de cada classe em treino, validação e teste.
                  </p>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="splitMode"
                  checked={config.mode === 'random'}
                  onChange={() => onChange({ ...config, mode: 'random' })}
                  className="mt-1 h-4 w-4 accent-[#ea6a12]"
                />
                <div>
                <p className="font-display text-body-md font-bold text-on-surface-strong">
                  Split aleatório pelo diretório raiz
                </p>
                <p className="text-sm text-on-surface-muted">
                  Particiona os pares imagem/label aleatoriamente sem estratificação.
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* RF05 */}
        <div className="space-y-3">
          <label
            htmlFor="split-preset"
            className="block font-display text-label-sm uppercase text-on-surface-muted"
          >
            Proporção do Split — Treino / Val / Teste (RF05)
          </label>
          <select
            id="split-preset"
            value={config.preset}
            onChange={(e) => handlePresetChange(e.target.value as SplitPreset)}
            className="sol-input w-full cursor-pointer"
          >
            <option value="70-15-15">70% / 15% / 15% (Treino / Validação / Teste)</option>
            <option value="80-10-10">80% / 10% / 10% (Treino / Validação / Teste)</option>
            <option value="custom">Outro (Configuração Manual)</option>
          </select>

          {config.preset === 'custom' && (
            <div className="grid grid-cols-3 gap-3 pt-1">
              {(
                [
                  ['Treino %', 'trainPct'],
                  ['Validação %', 'valPct'],
                  ['Teste %', 'testPct'],
                ] as const
              ).map(([label, field]) => (
                <div key={field} className="space-y-1">
                  <label className="block text-sm text-on-surface-muted">{label}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={config[field]}
                    onChange={(e) =>
                      onChange({
                        ...config,
                        [field]: Number.isNaN(e.target.valueAsNumber)
                          ? 0
                          : e.target.valueAsNumber,
                      })
                    }
                    className="sol-input w-full px-3 text-center"
                  />
                </div>
              ))}
            </div>
          )}

          {!isSumValid && (
            <p className="flex items-center gap-2 text-sm font-bold text-accent-red">
              <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>A soma das porcentagens deve ser exatamente 100% (atual: {sum}%).</span>
            </p>
          )}
        </div>
      </div>

      {/* RF13 / RF14 / RF15: Destino de Saída + Executar seguindo o fluxo de leitura à esquerda */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <IconTooltipButton
              label={
                config.outputDirName
                  ? `Pasta de saída: ${config.outputDirName}`
                  : 'Selecionar diretório local de saída'
              }
              onClick={onPickOutputDir}
              disabled={!fsAccessSupported || isRunning}
              variant={config.outputDirName ? 'active' : 'default'}
            >
              <FolderOutput className="h-5 w-5" strokeWidth={1.5} />
            </IconTooltipButton>

            {config.outputDirName && (
              <div className="flex items-center gap-1 text-sm font-bold text-on-surface-strong">
                <span>{config.outputDirName}</span>
                <IconTooltipButton label="Remover diretório local" onClick={onClearOutputDir}>
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </IconTooltipButton>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-base text-on-surface-strong">
            <input
              type="checkbox"
              checked={config.exportZip}
              disabled={!fsAccessSupported}
              onChange={(e) => onChange({ ...config, exportZip: e.target.checked })}
              className="h-4 w-4 accent-[#ea6a12]"
            />
            <Archive className="h-4 w-4 text-on-surface-muted" strokeWidth={1.5} />
            <span>Exportar também em .zip</span>
          </label>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <IconTooltipButton
            label={isRunning ? 'Processando auditoria...' : 'Executar auditoria'}
            onClick={onExecute}
            disabled={!canExecute}
            variant="cta"
          >
            <Play className="h-5 w-5" strokeWidth={1.5} />
          </IconTooltipButton>
        </div>
      </div>

      {!hasOutputDestination && (
        <p className="flex items-center gap-2 text-xs text-accent-red">
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>
            Selecione um diretório local de saída ou marque a opção Exportar também em .zip para
            habilitar a execução.
          </span>
        </p>
      )}
      </div>
    </section>
  );
}
