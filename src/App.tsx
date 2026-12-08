import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  CheckCircle2,
  FileText,
  FolderOpen,
  Github,
  Info,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import heroFolderImg from '../image.png';
import { AbstractBackdrop } from './components/AbstractBackdrop';
import { ConflictGallery } from './components/ConflictGallery';
import { DeleteEntryModal } from './components/DeleteEntryModal';
import {
  DiagnosticsDashboard,
  type ConflictFilterTab,
} from './components/DiagnosticsDashboard';
import {
  EditClassModal,
  type EditClassConfirmPayload,
} from './components/EditClassModal';
import {
  HoldoutConfigPanel,
  type HoldoutConfig,
} from './components/HoldoutConfigPanel';
import { HoldoutExportPanel } from './components/HoldoutExportPanel';
import { IconTooltipButton } from './components/IconTooltipButton';
import { parseUploadedClassMetadata, resolveClassName } from './io/classMetadata';
import {
  DatasetStructureError,
  pickAndScanDirectory,
  scanFileList,
  supportsFileSystemAccess,
} from './io/directoryScanner';
import {
  deleteEntryAndLabel,
  editEntryClass,
  recomputeAuditReport,
} from './io/entryMutations';
import {
  buildHoldoutPlan,
  executeHoldoutExport,
  ExportCancelledError,
  type ExportProgress,
  type ExportResult,
  type HoldoutPlan,
} from './io/holdoutExporter';
import type {
  AuditProgress,
  AuditReport,
  DatasetEntry,
  EntryAuditRecord,
  ScannedDataset,
} from './types/dataset';
import { AuditWorkerPool } from './workers/auditPool';

interface FeedbackToast {
  id: number;
  kind: 'success' | 'error';
  title: string;
  message: string;
}

const GITHUB_REPO_URL = 'https://github.com/hosanafg/dataset-scanner';

export default function App() {
  const fsAccessSupported = supportsFileSystemAccess();
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const classesFileInputRef = useRef<HTMLInputElement | null>(null);
  const poolRef = useRef<AuditWorkerPool | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'light';
    const saved = window.localStorage.getItem('dataset-scanner-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('dataset-scanner-theme', theme);
  }, [theme]);

  const [dataset, setDataset] = useState<ScannedDataset | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [toast, setToast] = useState<FeedbackToast | null>(null);
  const [isScanningDir, setIsScanningDir] = useState(false);

  const [config, setConfig] = useState<HoldoutConfig>({
    mode: 'stratified',
    preset: '70-15-15',
    trainPct: 70,
    valPct: 15,
    testPct: 15,
    exportZip: !fsAccessSupported,
    outputDirHandle: null,
    outputDirName: null,
  });

  const [isRunningAudit, setIsRunningAudit] = useState(false);
  const [progress, setProgress] = useState<AuditProgress | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReport | null>(null);

  const [activeConflictFilter, setActiveConflictFilter] =
    useState<ConflictFilterTab>('all_conflicts');
  const [includeUnlabeledInSplit, setIncludeUnlabeledInSplit] = useState<boolean>(false);

  const [editTarget, setEditTarget] = useState<{
    entry: DatasetEntry;
    record: EntryAuditRecord;
  } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    entry: DatasetEntry;
    record: EntryAuditRecord;
  } | null>(null);
  const [isDeletingEntry, setIsDeletingEntry] = useState(false);

  const [holdoutPlan, setHoldoutPlan] = useState<HoldoutPlan | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);

  const showToast = (kind: 'success' | 'error', title: string, message: string) => {
    const id = Date.now();
    setToast({ id, kind, title, message });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 6000);
  };

  useEffect(() => {
    return () => {
      poolRef.current?.terminate();
      exportAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!dataset || !auditReport) {
      setHoldoutPlan(null);
      return;
    }

    const sum = config.trainPct + config.valPct + config.testPct;
    if (
      config.trainPct < 0 ||
      config.valPct < 0 ||
      config.testPct < 0 ||
      Math.abs(sum - 100) > 1e-6
    ) {
      setHoldoutPlan(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const plan = await buildHoldoutPlan({
          dataset,
          report: auditReport,
          stratified: config.mode === 'stratified',
          trainPct: config.trainPct,
          valPct: config.valPct,
          testPct: config.testPct,
          includeUnlabeled: includeUnlabeledInSplit,
        });
        if (!cancelled) {
          setHoldoutPlan(plan);
          setExportResult(null);
        }
      } catch (err) {
        if (!cancelled) {
          setScanError(
            err instanceof Error ? err.message : 'Erro ao calcular o plano de Holdout.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    dataset,
    auditReport,
    config.mode,
    config.trainPct,
    config.valPct,
    config.testPct,
    includeUnlabeledInSplit,
  ]);

  const runAuditForDataset = async (targetDataset: ScannedDataset) => {
    setIsRunningAudit(true);
    try {
      if (!poolRef.current) {
        poolRef.current = new AuditWorkerPool();
      }
      const report = await poolRef.current.runAudit(targetDataset, {
        computeDhash: true,
        duplicateThreshold: 4,
        onProgress: setProgress,
      });
      setAuditReport(report);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Falha durante a execução da auditoria.'
      );
    } finally {
      setIsRunningAudit(false);
    }
  };

  const scrollToWorkspace = () => {
    document.getElementById('workspace')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handlePickInputDirectory = async () => {
    setScanError(null);
    if (!fsAccessSupported) {
      fallbackInputRef.current?.click();
      return;
    }

    setIsScanningDir(true);
    try {
      const scanned = await pickAndScanDirectory();
      setDataset(scanned);
      setAuditReport(null);
      setHoldoutPlan(null);
      setExportResult(null);
      setProgress(null);
      setActiveConflictFilter('all_conflicts');
      setTimeout(scrollToWorkspace, 120);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof DatasetStructureError) {
        setDataset(null);
        setAuditReport(null);
        setScanError(err.message);
      } else {
        setScanError(err instanceof Error ? err.message : 'Erro ao ler o diretório.');
      }
    } finally {
      setIsScanningDir(false);
    }
  };

  const handleFallbackFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setScanError(null);
    setIsScanningDir(true);
    try {
      const scanned = await scanFileList(files);
      setDataset(scanned);
      setAuditReport(null);
      setHoldoutPlan(null);
      setExportResult(null);
      setProgress(null);
      setActiveConflictFilter('all_conflicts');
      setTimeout(scrollToWorkspace, 120);
    } catch (err) {
      setDataset(null);
      setAuditReport(null);
      setScanError(err instanceof Error ? err.message : 'Erro ao validar a pasta selecionada.');
    } finally {
      setIsScanningDir(false);
      e.target.value = '';
    }
  };

  const handleSelectClassesFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !dataset) return;

    try {
      const parsed = await parseUploadedClassMetadata(file);
      const nextDataset: ScannedDataset = {
        ...dataset,
        metadataFile: parsed,
        classNames: parsed.classNames,
      };
      setDataset(nextDataset);

      if (auditReport) {
        setAuditReport({
          ...auditReport,
          classStats: auditReport.classStats.map((stat) => ({
            ...stat,
            className: resolveClassName(stat.classId, parsed.classNames),
          })),
        });
      }

      const count = Object.keys(parsed.classNames).length;
      showToast(
        'success',
        `${parsed.filename} carregado`,
        `${count} ${count === 1 ? 'classe mapeada' : 'classes mapeadas'} e aplicadas à auditoria e edição.`
      );
    } catch (err) {
      showToast(
        'error',
        'Erro ao ler arquivo de classes',
        err instanceof Error ? err.message : 'Não foi possível interpretar o arquivo selecionado.'
      );
    }
  };

  const handlePickOutputDir = async () => {
    if (!fsAccessSupported || !window.showDirectoryPicker) return;
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      setConfig((prev) => ({
        ...prev,
        outputDirHandle: dirHandle,
        outputDirName: dirHandle.name,
      }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setScanError(err instanceof Error ? err.message : 'Erro ao selecionar pasta de saída.');
    }
  };

  const handleExecuteAudit = async () => {
    if (!dataset) return;
    setScanError(null);
    setAuditReport(null);
    setExportResult(null);
    await runAuditForDataset(dataset);
  };

  const handleConfirmEditClass = async (payload: EditClassConfirmPayload) => {
    if (!dataset || !auditReport || !editTarget) return;
    setIsSavingEdit(true);
    try {
      const res = await editEntryClass({
        dataset,
        entry: editTarget.entry,
        newClassId: payload.newClassId,
        targetClassFolder: payload.targetClassFolder,
        rewriteLabelId: payload.rewriteLabelId,
        createEmptyLabelIfOrphan: payload.createEmptyLabelIfOrphan,
      });

      const nextEntries = dataset.entries.map((item) =>
        item.id === editTarget.entry.id ? res.updatedEntry : item
      );
      const nextDataset: ScannedDataset = {
        ...dataset,
        entries: nextEntries,
        totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
      };
      const nextReport = recomputeAuditReport(nextDataset, auditReport, {
        type: 'update',
        oldId: editTarget.entry.id,
        updatedEntry: res.updatedEntry,
        updatedLabelSummary: res.updatedLabelSummary,
      });

      setDataset(nextDataset);
      setAuditReport(nextReport);
      setEditTarget(null);

      const newClassName = resolveClassName(payload.newClassId, nextDataset.classNames);
      showToast(
        'success',
        'Classe atualizada com sucesso',
        `"${editTarget.entry.imageRef?.name ?? editTarget.entry.stem}" agora está em "${newClassName}" (#${payload.newClassId}) e a label .txt foi atualizada${
          res.persistedToDisk ? ' no disco.' : ' em memória.'
        }`
      );
    } catch (err) {
      showToast(
        'error',
        'Falha ao alterar classe',
        err instanceof Error ? err.message : 'Não foi possível atualizar a label correspondente.'
      );
      throw err;
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDeleteEntry = async () => {
    if (!dataset || !auditReport || !deleteTarget) return;
    setIsDeletingEntry(true);
    try {
      const res = await deleteEntryAndLabel(dataset, deleteTarget.entry);

      const nextEntries = dataset.entries.filter((item) => item.id !== deleteTarget.entry.id);
      const nextDataset: ScannedDataset = {
        ...dataset,
        entries: nextEntries,
        totalImages: nextEntries.filter((e) => e.imageRef !== null).length,
        totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
      };
      const nextReport = recomputeAuditReport(nextDataset, auditReport, {
        type: 'delete',
        id: deleteTarget.entry.id,
      });

      setDataset(nextDataset);
      setAuditReport(nextReport);
      setDeleteTarget(null);

      const deletedItems = [res.deletedImageName, res.deletedLabelName]
        .filter(Boolean)
        .join(' e ');
      showToast(
        'success',
        'Exclusão concluída',
        `Removido(s) ${deletedItems}${res.persistedToDisk ? ' do disco.' : ' da sessão.'}`
      );
    } catch (err) {
      showToast(
        'error',
        'Falha ao excluir imagem/label',
        err instanceof Error ? err.message : 'Erro inesperado ao tentar remover os arquivos.'
      );
    } finally {
      setIsDeletingEntry(false);
    }
  };

  const handleExportHoldout = async () => {
    if (!dataset || !holdoutPlan) return;
    setScanError(null);
    setIsExporting(true);
    setExportResult(null);
    setExportProgress(null);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const res = await executeHoldoutExport({
        dataset,
        plan: holdoutPlan,
        outputDirHandle: config.outputDirHandle,
        exportZip: config.exportZip,
        signal: controller.signal,
        onProgress: setExportProgress,
      });
      setExportResult(res);
      showToast(
        'success',
        'Exportação Holdout finalizada',
        `${res.totalPairsExported.toLocaleString('pt-BR')} pares 1:1 exportados com sucesso.`
      );
    } catch (err) {
      if (err instanceof ExportCancelledError) {
        showToast(
          'error',
          'Exportação interrompida',
          'A operação foi cancelada pelo usuário antes da conclusão.'
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Erro durante a exportação Holdout.';
        setScanError(msg);
        showToast('error', 'Erro na exportação', msg);
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  return (
    <div id="inicio" className="relative flex min-h-screen flex-col">
      <AbstractBackdrop />

      {/* Inputs ocultos */}
      <input
        ref={fallbackInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        onChange={handleFallbackFiles}
      />
      <input
        ref={classesFileInputRef}
        type="file"
        accept=".txt,.yaml,.yml"
        className="hidden"
        onChange={handleSelectClassesFile}
      />

      {/* Topbar Minimalista estilo Landing Page (referência) */}
      <nav className="relative z-10 flex items-center justify-between px-6 py-7 md:px-14">
        <a
          href="#inicio"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[#023047] font-display text-sm font-bold tracking-tight text-[#e8f4fa] transition hover:bg-[#ffb703] hover:text-[#011b29] dark:bg-[#e8f4fa] dark:text-[#011b29] dark:hover:bg-[#ffb703]"
          aria-label="Dataset scanner"
        >
          ds.
        </a>

        <div className="flex items-center gap-6">
          <div className="hidden items-center gap-7 font-display text-xs font-bold uppercase tracking-[0.16em] text-on-surface-muted md:flex">
            <a href="#inicio" className="text-on-surface-strong transition hover:text-accent-blue">
              Início
            </a>
            <a href="#workspace" className="transition hover:text-on-surface-strong">
              Holdout
            </a>
            {auditReport && (
              <>
                <a href="#diagnostico" className="transition hover:text-on-surface-strong">
                  Diagnóstico
                </a>
                <a href="#exportacao" className="transition hover:text-on-surface-strong">
                  Exportar
                </a>
              </>
            )}
          </div>

          {/* Sliding button sem legenda em glassmorphism */}
          <button
            type="button"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label="Alternar tema claro e escuro"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className="relative inline-flex h-10 w-[68px] shrink-0 cursor-pointer items-center rounded-full border border-[var(--glass-btn-border)] bg-[var(--glass-btn-bg)] p-1 backdrop-blur-md transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#219ebc]"
          >
            <span
              className={`flex h-8 w-8 transform items-center justify-center rounded-full transition-transform duration-200 ${
                theme === 'dark' ? 'translate-x-7' : 'translate-x-0'
              }`}
              style={{
                backgroundColor: theme === 'dark' ? '#ffb703' : '#023047',
                color: theme === 'dark' ? '#011b29' : '#ffb703',
              }}
            >
              {theme === 'dark' ? (
                <Moon className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Sun className="h-4 w-4" strokeWidth={1.5} />
              )}
            </span>
          </button>
        </div>
      </nav>

      {/* Hero Landing Page — ponta do cabo USB de image.png conectada ao final de "Dataset scanner" */}
      <header className="relative z-10 flex min-h-[78vh] flex-col justify-center overflow-hidden px-6 py-12 md:px-14">
        <div className="relative z-10 space-y-5">
          <p className="font-display text-xs font-bold uppercase tracking-[0.26em] text-accent-orange">
            Local-First • YOLO &amp; Holdout
          </p>

          <div className="flex flex-col items-start md:flex-row md:items-start">
            <div className="shrink-0 space-y-8">
              <h1 className="whitespace-nowrap font-display text-[clamp(2.8rem,6.4vw,6.2rem)] font-bold leading-[0.95] tracking-tight text-on-surface-strong">
                Dataset scanner
              </h1>

              {/* Ícones minimalistas sem legenda (legenda expande no hover com glassmorphism) */}
              <div className="flex flex-wrap items-center gap-3">
                <IconTooltipButton
                  label={
                    isScanningDir
                      ? 'Mapeando ponteiros...'
                      : dataset
                        ? `Trocar pasta (${dataset.rootName})`
                        : 'Selecionar pasta local'
                  }
                  onClick={handlePickInputDirectory}
                  disabled={isScanningDir || isRunningAudit || isExporting}
                  variant="cta"
                >
                  <FolderOpen className="h-5 w-5" strokeWidth={1.5} />
                </IconTooltipButton>

                {dataset ? (
                  <IconTooltipButton
                    label={
                      dataset.metadataFile
                        ? `Trocar ${dataset.metadataFile.filename}`
                        : 'Selecionar classes.txt'
                    }
                    onClick={() => classesFileInputRef.current?.click()}
                    disabled={isRunningAudit || isExporting}
                  >
                    <FileText className="h-5 w-5" strokeWidth={1.5} />
                  </IconTooltipButton>
                ) : (
                  <IconTooltipButton label="Configurar Holdout" onClick={scrollToWorkspace}>
                    <ArrowDown className="h-5 w-5" strokeWidth={1.5} />
                  </IconTooltipButton>
                )}
              </div>
            </div>

            {/* Imagem conectada diretamente ao final de "Dataset scanner" (ponta USB a ~24.5% do topo) */}
            <div className="pointer-events-none mt-6 flex-1 select-none md:-ml-1 md:-mt-[4.8rem] lg:-mt-[5.6rem] xl:-mt-[6.4rem]">
              <img
                src={heroFolderImg}
                alt="Pasta azul conectada via cabo USB ao título Dataset scanner"
                className="h-[320px] w-full max-w-[680px] object-fill object-left-top md:h-[400px] lg:h-[470px] xl:h-[520px]"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Grid Modular — alinhado ao mesmo padding lateral do título */}
      <main id="workspace" className="relative z-10 flex-1 px-6 md:px-14">
        {!fsAccessSupported && (
          <div className="sol-section flex items-start gap-3">
            <Info className="mt-1 h-5 w-5 shrink-0 text-accent-cyan" strokeWidth={1.5} />
            <div className="text-body-md">
              <p className="font-display font-bold text-on-surface-strong">
                Modo de Compatibilidade Ativado (Firefox / Safari)
              </p>
              <p className="text-on-surface-muted">
                Seu navegador não suporta gravação direta em diretórios locais. A leitura será feita
                via seleção de pasta e a exportação será realizada automaticamente em{' '}
                <strong className="text-on-surface-strong">holdout.zip</strong>.
              </p>
            </div>
          </div>
        )}

        {scanError && (
          <div className="sol-section flex items-start gap-3 text-accent-red">
            <AlertCircle className="mt-1 h-5 w-5 shrink-0" strokeWidth={1.5} />
            <div>
              <p className="font-display font-bold">Atenção</p>
              <p className="text-on-surface-strong">{scanError}</p>
            </div>
          </div>
        )}

        {/* Resumo Modular do Dataset Carregado */}
        {dataset && (
          <section className="sol-section">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="font-display text-label-sm uppercase text-on-surface-muted">
                  Pasta Raiz
                </p>
                <p className="mt-1 truncate font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.rootName}
                </p>
                <p className="text-sm text-on-surface-muted">
                  {dataset.layout === 'class-folders'
                    ? `Por classes (${dataset.classFolders.length} pastas)`
                    : 'Estrutura padrão (images/ + labels/)'}
                </p>
              </div>

              <div>
                <p className="font-display text-label-sm uppercase text-on-surface-muted">
                  Imagens Mapeadas
                </p>
                <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.totalImages.toLocaleString('pt-BR')}
                </p>
                <p className="text-sm text-on-surface-muted">Ponteiros em disco (zero RAM)</p>
              </div>

              <div>
                <p className="font-display text-label-sm uppercase text-on-surface-muted">
                  Labels (.txt)
                </p>
                <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.totalLabels.toLocaleString('pt-BR')}
                </p>
                <p className="text-sm text-on-surface-muted">
                  {dataset.entries.length.toLocaleString('pt-BR')} chaves únicas
                </p>
              </div>

              <div>
                <p className="font-display text-label-sm uppercase text-on-surface-muted">
                  Mapeamento Classes
                </p>
                <p className="mt-1 font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.metadataFile?.filename ?? 'Automático (Class 0..N)'}
                </p>
                <p className="text-sm text-on-surface-muted">
                  {Object.keys(dataset.classNames).length} classes mapeadas
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Módulo 2: Configuração Holdout */}
        <HoldoutConfigPanel
          disabled={!dataset || isExporting}
          isRunning={isRunningAudit}
          fsAccessSupported={fsAccessSupported}
          config={config}
          onChange={setConfig}
          onPickOutputDir={handlePickOutputDir}
          onClearOutputDir={() =>
            setConfig((prev) => ({
              ...prev,
              outputDirHandle: null,
              outputDirName: null,
            }))
          }
          onExecute={handleExecuteAudit}
        />

        {/* Progresso da Auditoria em Tempo Real */}
        {isRunningAudit && progress && (
          <section className="sol-section space-y-3">
            <div className="flex items-center justify-between text-base">
              <span className="font-display font-bold text-on-surface-strong">
                {progress.phase === 'auditing'
                  ? 'Auditando imagens e labels em paralelo (Rust/Wasm)...'
                  : 'Agrupando duplicadas perceptuais (BK-Tree)...'}
              </span>
              <span className="font-display font-bold text-on-surface-strong">
                {progress.processed.toLocaleString('pt-BR')} /{' '}
                {progress.total.toLocaleString('pt-BR')} ({progress.percent}%)
              </span>
            </div>
            <div className="glass-progress-track">
              <div
                className="glass-progress-fill"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </section>
        )}

        {/* Módulos 3, 4 e 5 */}
        {dataset && auditReport && (
          <>
            <div id="diagnostico">
              <DiagnosticsDashboard
                report={auditReport}
                activeFilter={activeConflictFilter}
                onSelectFilter={setActiveConflictFilter}
              />
            </div>

            <ConflictGallery
              dataset={dataset}
              report={auditReport}
              activeFilter={activeConflictFilter}
              onSelectFilter={setActiveConflictFilter}
              includeUnlabeledInSplit={includeUnlabeledInSplit}
              onToggleIncludeUnlabeled={setIncludeUnlabeledInSplit}
              onRequestEditClass={(entry, record) => setEditTarget({ entry, record })}
              onRequestDeleteEntry={(entry, record) => setDeleteTarget({ entry, record })}
            />

            {holdoutPlan && (
              <div id="exportacao">
                <HoldoutExportPanel
                  dataset={dataset}
                  config={config}
                  plan={holdoutPlan}
                  isExporting={isExporting}
                  exportProgress={exportProgress}
                  exportResult={exportResult}
                  onExport={handleExportHoldout}
                  onCancelExport={handleCancelExport}
                />
              </div>
            )}
          </>
        )}
      </main>

      {/* Rodapé — ano de lançamento + GitHub (sem linha divisória) */}
      <footer className="relative z-10 mt-14 px-6 md:px-14">
        <div className="flex items-center justify-between py-6">
          <span className="font-display text-sm font-medium text-on-surface-muted">
            © 2026 Dataset scanner
          </span>

          <IconTooltipButton label="Repositório no GitHub" href={GITHUB_REPO_URL}>
            <Github className="h-5 w-5" strokeWidth={1.5} />
          </IconTooltipButton>
        </div>
      </footer>

      {/* Modal 1: Editar Classe */}
      {dataset && auditReport && editTarget && (
        <EditClassModal
          dataset={dataset}
          report={auditReport}
          entry={editTarget.entry}
          record={editTarget.record}
          isSaving={isSavingEdit}
          onClose={() => !isSavingEdit && setEditTarget(null)}
          onConfirm={handleConfirmEditClass}
        />
      )}

      {/* Modal 2: Excluir Imagem + Label */}
      {dataset && deleteTarget && (
        <DeleteEntryModal
          dataset={dataset}
          entry={deleteTarget.entry}
          isDeleting={isDeletingEntry}
          onClose={() => !isDeletingEntry && setDeleteTarget(null)}
          onConfirm={handleConfirmDeleteEntry}
        />
      )}

      {/* Toast Flutuante de Feedback Visual */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="glass-tooltip fixed bottom-5 right-5 z-50 flex max-w-md items-start gap-3 p-4"
        >
          {toast.kind === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent-green" strokeWidth={1.5} />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-accent-red" strokeWidth={1.5} />
          )}
          <div className="min-w-0 flex-1 text-sm">
            <p
              className={`font-display font-bold ${
                toast.kind === 'success' ? 'text-accent-green' : 'text-accent-red'
              }`}
            >
              {toast.title}
            </p>
            <p className="mt-0.5 text-on-surface">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="glass-pill-btn h-7 w-7 p-0"
            aria-label="Fechar aviso"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}
    </div>
  );
}
