import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  CheckCircle2,
  Clock,
  FileText,
  FolderOpen,
  Github,
  Info,
  KeyRound,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { AbstractBackdrop } from './components/AbstractBackdrop';
import { CursorCoords } from './components/CursorCoords';
import { FallingGridBlocks } from './components/FallingGridBlocks';
import { HeroFeatureCarousel } from './components/HeroFeatureCarousel';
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
  deleteEntriesAndLabels,
  deleteEntryAndLabel,
  editEntryClass,
  moveEntryToExternalDirectory,
  recomputeAuditReport,
  updateClassesTxtFile,
} from './io/entryMutations';
import {
  buildHoldoutPlan,
  executeHoldoutExport,
  ExportCancelledError,
  type ExportProgress,
  type ExportResult,
  type HoldoutPlan,
} from './io/holdoutExporter';
import {
  clearPersistedSession,
  loadPersistedSession,
  savePersistedSession,
} from './io/sessionPersistence';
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

function formatDurationMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = ((ms % 60_000) / 1000).toFixed(1);
  return `${minutes}m ${seconds}s`;
}

export default function App() {
  const fsAccessSupported = supportsFileSystemAccess();
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const classesFileInputRef = useRef<HTMLInputElement | null>(null);
  const poolRef = useRef<AuditWorkerPool | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const hasHydratedSessionRef = useRef(false);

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
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null);
  const [scanLiveElapsedMs, setScanLiveElapsedMs] = useState<number>(0);

  useEffect(() => {
    if (scanStartedAt === null) {
      setScanLiveElapsedMs(0);
      return;
    }
    const intervalId = window.setInterval(() => {
      setScanLiveElapsedMs(performance.now() - scanStartedAt);
    }, 100);
    return () => window.clearInterval(intervalId);
  }, [scanStartedAt]);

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
  const [isMovingExternal, setIsMovingExternal] = useState(false);
  const [isDeletingAllDuplicates, setIsDeletingAllDuplicates] = useState(false);

  const [holdoutPlan, setHoldoutPlan] = useState<HoldoutPlan | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [needsFolderPermission, setNeedsFolderPermission] = useState(false);
  const [restoredFromSession, setRestoredFromSession] = useState(false);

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

  // Restaura sessão persistida no IndexedDB caso a aba tenha sido recarregada/descartada após inatividade
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadPersistedSession();
      if (cancelled) return;

      if (saved && saved.dataset) {
        setDataset(saved.dataset);
        setAuditReport(saved.auditReport ?? null);
        if (saved.config) {
          setConfig(saved.config);
        }
        if (saved.activeConflictFilter) {
          setActiveConflictFilter(saved.activeConflictFilter);
        }
        if (typeof saved.includeUnlabeledInSplit === 'boolean') {
          setIncludeUnlabeledInSplit(saved.includeUnlabeledInSplit);
        }
        setRestoredFromSession(true);

        if (saved.dataset.ioMode === 'fs-access' && saved.dataset.rootHandle?.queryPermission) {
          try {
            const perm = await saved.dataset.rootHandle.queryPermission({ mode: 'readwrite' });
            if (!cancelled && perm !== 'granted') {
              setNeedsFolderPermission(true);
            }
          } catch {
            if (!cancelled) setNeedsFolderPermission(true);
          }
        }
      }

      hasHydratedSessionRef.current = true;
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Salva automaticamente a sessão no IndexedDB (debounce + ao ocultar aba)
  useEffect(() => {
    if (!hasHydratedSessionRef.current || !dataset) return;

    const persistNow = () => {
      void savePersistedSession({
        dataset,
        auditReport,
        config,
        activeConflictFilter,
        includeUnlabeledInSplit,
        savedAt: Date.now(),
      });
    };

    const timer = window.setTimeout(persistNow, 400);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        persistNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [dataset, auditReport, config, activeConflictFilter, includeUnlabeledInSplit]);

  // Mantém um Web Lock leve enquanto houver dataset carregado para desencorajar o descarte da aba por inatividade
  useEffect(() => {
    if (!dataset || typeof navigator === 'undefined' || !('locks' in navigator)) return;

    let releaseLock: (() => void) | null = null;
    const holdPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    navigator.locks
      .request('dataset-scanner-active-session', { mode: 'shared' }, () => holdPromise)
      .catch(() => {
        // Ignora se bloqueado pelo ambiente
      });

    return () => {
      releaseLock?.();
    };
  }, [dataset !== null]);

  const handleReactivateFolderPermission = async () => {
    if (!dataset?.rootHandle?.requestPermission) {
      setNeedsFolderPermission(false);
      return;
    }
    try {
      const perm = await dataset.rootHandle.requestPermission({ mode: 'readwrite' });
      if (perm === 'granted') {
        if (config.outputDirHandle?.requestPermission) {
          try {
            await config.outputDirHandle.requestPermission({ mode: 'readwrite' });
          } catch {
            // Usuário pode reativar pasta de saída depois
          }
        }
        setNeedsFolderPermission(false);
        showToast(
          'success',
          'Acesso reativado',
          `Permissão da pasta "${dataset.rootName}" restaurada com sucesso.`
        );
      } else {
        showToast(
          'error',
          'Permissão não concedida',
          'Conceda o acesso à pasta local para visualizar imagens, editar labels ou exportar.'
        );
      }
    } catch (err) {
      showToast(
        'error',
        'Erro ao reativar permissão',
        err instanceof Error ? err.message : 'Não foi possível restaurar o acesso à pasta.'
      );
    }
  };

  const handleClearPersistedSession = async () => {
    await clearPersistedSession();
    setDataset(null);
    setAuditReport(null);
    setHoldoutPlan(null);
    setExportResult(null);
    setProgress(null);
    setNeedsFolderPermission(false);
    setRestoredFromSession(false);
  };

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
      const scanned = await pickAndScanDirectory(() => {
        setScanStartedAt(performance.now());
      });
      setDataset(scanned);
      setAuditReport(null);
      setHoldoutPlan(null);
      setExportResult(null);
      setProgress(null);
      setNeedsFolderPermission(false);
      setRestoredFromSession(false);
      setActiveConflictFilter('all_conflicts');
      showToast(
        'success',
        'Pasta carregada com sucesso',
        `${scanned.totalImages.toLocaleString('pt-BR')} imagens e ${scanned.totalLabels.toLocaleString('pt-BR')} labels mapeadas em ${formatDurationMs(scanned.scanElapsedMs)}.`
      );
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
      setScanStartedAt(null);
      setIsScanningDir(false);
    }
  };

  const handleFallbackFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setScanError(null);
    setIsScanningDir(true);
    setScanStartedAt(performance.now());
    try {
      const scanned = await scanFileList(files);
      setDataset(scanned);
      setAuditReport(null);
      setHoldoutPlan(null);
      setExportResult(null);
      setProgress(null);
      setNeedsFolderPermission(false);
      setRestoredFromSession(false);
      setActiveConflictFilter('all_conflicts');
      showToast(
        'success',
        'Pasta carregada com sucesso',
        `${scanned.totalImages.toLocaleString('pt-BR')} imagens e ${scanned.totalLabels.toLocaleString('pt-BR')} labels mapeadas em ${formatDurationMs(scanned.scanElapsedMs)}.`
      );
      setTimeout(scrollToWorkspace, 120);
    } catch (err) {
      setDataset(null);
      setAuditReport(null);
      setScanError(err instanceof Error ? err.message : 'Erro ao validar a pasta selecionada.');
    } finally {
      setScanStartedAt(null);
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
      const targetEntry = payload.targetEntry;
      let workingDataset = dataset;
      let updatedClassesTxt = false;

      if (payload.newClassName !== null) {
        const classesRes = await updateClassesTxtFile(
          workingDataset,
          payload.newClassId,
          payload.newClassName
        );
        workingDataset = {
          ...workingDataset,
          classNames: classesRes.classNames,
          metadataFile: classesRes.metadataFile,
        };
        updatedClassesTxt = true;
      }

      const res = await editEntryClass({
        dataset: workingDataset,
        entry: targetEntry,
        newClassId: payload.newClassId,
        targetClassFolder: payload.targetClassFolder,
        targetSubfolder: payload.targetSubfolder,
        rewriteLabelId: payload.rewriteLabelId,
        createEmptyLabelIfOrphan: payload.createEmptyLabelIfOrphan,
      });

      const nextEntries = workingDataset.entries.map((item) =>
        item.id === targetEntry.id ? res.updatedEntry : item
      );
      const nextClassFolders =
        res.updatedEntry.classFolder &&
        !workingDataset.classFolders.includes(res.updatedEntry.classFolder)
          ? [...workingDataset.classFolders, res.updatedEntry.classFolder].sort((a, b) =>
              a.localeCompare(b)
            )
          : workingDataset.classFolders;

      const nextDataset: ScannedDataset = {
        ...workingDataset,
        classFolders: nextClassFolders,
        entries: nextEntries,
        totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
      };
      const nextReport = recomputeAuditReport(nextDataset, auditReport, {
        type: 'update',
        oldId: targetEntry.id,
        updatedEntry: res.updatedEntry,
        updatedLabelSummary: res.updatedLabelSummary,
      });

      setDataset(nextDataset);
      setAuditReport(nextReport);
      setEditTarget(null);

      const newClassName = resolveClassName(payload.newClassId, nextDataset.classNames);
      const displayName = targetEntry.imageRef?.name ?? targetEntry.stem;
      const diskSuffix = res.persistedToDisk ? ' no disco.' : ' em memória.';
      const classesNote = updatedClassesTxt ? ' classes.txt atualizado.' : '';
      const targetPathLabel =
        res.updatedEntry.imageRef?.relativePath ??
        res.updatedEntry.labelRef?.relativePath ??
        res.updatedEntry.id;

      if (payload.folderMoved && !payload.rewriteLabelId) {
        showToast(
          'success',
          'Imagem movida com sucesso',
          `"${displayName}" movida para "${targetPathLabel}"${diskSuffix}${classesNote}`
        );
      } else if (payload.folderMoved) {
        showToast(
          'success',
          'Imagem movida e classe atualizada',
          `"${displayName}" movida para "${targetPathLabel}" com classe "${newClassName}" (#${payload.newClassId})${diskSuffix}${classesNote}`
        );
      } else {
        showToast(
          'success',
          'Classe atualizada com sucesso',
          `"${displayName}" agora está em "${newClassName}" (#${payload.newClassId}) e a label .txt foi atualizada${diskSuffix}${classesNote}`
        );
      }
    } catch (err) {
      showToast(
        'error',
        'Falha ao salvar alterações',
        err instanceof Error ? err.message : 'Não foi possível atualizar a imagem/label correspondente.'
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

  const handleDeleteEntryFromModal = async (
    targetEntry: DatasetEntry,
    role: 'original' | 'duplicate'
  ) => {
    if (!dataset || !auditReport) return;
    setIsDeletingEntry(true);
    try {
      const prevGroup = auditReport.duplicateGroups.find((g) =>
        g.member_ids.includes(targetEntry.id)
      );
      const promotedId = prevGroup?.member_ids.find((id) => id !== targetEntry.id) ?? null;

      const res = await deleteEntryAndLabel(dataset, targetEntry);

      const nextEntries = dataset.entries.filter((item) => item.id !== targetEntry.id);
      const nextDataset: ScannedDataset = {
        ...dataset,
        entries: nextEntries,
        totalImages: nextEntries.filter((e) => e.imageRef !== null).length,
        totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
      };
      const nextReport = recomputeAuditReport(nextDataset, auditReport, {
        type: 'delete',
        id: targetEntry.id,
      });

      setDataset(nextDataset);
      setAuditReport(nextReport);

      if (editTarget?.entry.id === targetEntry.id) {
        if (promotedId) {
          const promotedEntry = nextDataset.entries.find((item) => item.id === promotedId);
          const promotedRecord = nextReport.recordsById[promotedId];
          if (promotedEntry && promotedRecord) {
            setEditTarget({ entry: promotedEntry, record: promotedRecord });
          } else {
            setEditTarget(null);
          }
        } else {
          setEditTarget(null);
        }
      } else if (editTarget) {
        const refreshedRecord = nextReport.recordsById[editTarget.entry.id];
        if (refreshedRecord) {
          setEditTarget({ entry: editTarget.entry, record: refreshedRecord });
        } else {
          setEditTarget(null);
        }
      }

      const deletedItems = [res.deletedImageName, res.deletedLabelName]
        .filter(Boolean)
        .join(' e ');
      showToast(
        'success',
        role === 'original'
          ? 'Original excluída — duplicada promovida a original'
          : 'Duplicada excluída',
        role === 'original'
          ? `Removido(s) ${deletedItems}${res.persistedToDisk ? ' do disco.' : ' da sessão.'} A duplicada e sua label foram mantidas como nova original.`
          : `Removido(s) ${deletedItems}${res.persistedToDisk ? ' do disco.' : ' da sessão.'}`
      );
    } catch (err) {
      showToast(
        'error',
        role === 'original' ? 'Falha ao excluir original' : 'Falha ao excluir duplicada',
        err instanceof Error ? err.message : 'Erro inesperado ao tentar remover os arquivos.'
      );
    } finally {
      setIsDeletingEntry(false);
    }
  };

  const handleMoveEntryToExternalFolder = async (targetEntry: DatasetEntry) => {
    if (!dataset || !auditReport || !fsAccessSupported || !window.showDirectoryPicker) return;
    setIsMovingExternal(true);
    try {
      const targetDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const res = await moveEntryToExternalDirectory(dataset, targetEntry, targetDirHandle);

      const nextEntries = dataset.entries.filter((item) => item.id !== targetEntry.id);
      const nextDataset: ScannedDataset = {
        ...dataset,
        entries: nextEntries,
        totalImages: nextEntries.filter((e) => e.imageRef !== null).length,
        totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
      };
      const nextReport = recomputeAuditReport(nextDataset, auditReport, {
        type: 'delete',
        id: targetEntry.id,
      });

      setDataset(nextDataset);
      setAuditReport(nextReport);
      setEditTarget(null);

      const movedItems = [res.movedImageName, res.movedLabelName].filter(Boolean).join(' e ');
      showToast(
        'success',
        'Imagem movida para pasta externa',
        `${movedItems} movido(s) para "${res.targetDirName}" e removido(s) da pasta do dataset.`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showToast(
        'error',
        'Falha ao mover para pasta externa',
        err instanceof Error ? err.message : 'Não foi possível mover os arquivos para a pasta selecionada.'
      );
    } finally {
      setIsMovingExternal(false);
    }
  };

  const handleDeleteAllDuplicates = async (duplicateIds: string[]) => {
    if (!dataset || !auditReport || duplicateIds.length === 0) return;
    setIsDeletingAllDuplicates(true);
    try {
      const idSet = new Set(duplicateIds);
      const targetEntries = dataset.entries.filter((item) => idSet.has(item.id));
      const res = await deleteEntriesAndLabels(dataset, targetEntries);

      if (res.deletedIds.length > 0) {
        const deletedSet = new Set(res.deletedIds);
        const nextEntries = dataset.entries.filter((item) => !deletedSet.has(item.id));
        const nextDataset: ScannedDataset = {
          ...dataset,
          entries: nextEntries,
          totalImages: nextEntries.filter((e) => e.imageRef !== null).length,
          totalLabels: nextEntries.filter((e) => e.labelRef !== null).length,
        };
        const nextReport = recomputeAuditReport(nextDataset, auditReport, {
          type: 'delete_many',
          ids: res.deletedIds,
        });

        setDataset(nextDataset);
        setAuditReport(nextReport);

        if (editTarget && deletedSet.has(editTarget.entry.id)) {
          setEditTarget(null);
        }
      }

      if (res.failedCount > 0) {
        showToast(
          'error',
          'Exclusão parcial de duplicadas',
          `${res.deletedIds.length.toLocaleString('pt-BR')} duplicada(s) excluída(s), mas ${res.failedCount.toLocaleString('pt-BR')} falharam.`
        );
      } else {
        showToast(
          'success',
          'Duplicadas excluídas em lote',
          `${res.deletedIds.length.toLocaleString('pt-BR')} imagem(ns) duplicada(s) e labels removidas${
            res.persistedToDisk ? ' do disco.' : ' da sessão.'
          }`
        );
      }
    } catch (err) {
      showToast(
        'error',
        'Falha ao excluir duplicadas',
        err instanceof Error ? err.message : 'Erro inesperado durante a exclusão em lote.'
      );
    } finally {
      setIsDeletingAllDuplicates(false);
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
    <div id="inicio" className="relative flex min-h-screen flex-col overflow-x-clip">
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

      {/* Hero Editorial Assimétrico — referência less. + grid quadriculado caindo atrás do texto */}
      <header className="relative z-10 flex min-h-screen flex-col justify-between bg-[var(--bg)] text-on-surface-strong transition-colors duration-200">
        {/* Topbar Minimalista: coordenadas do cursor à esquerda + navegação à direita */}
        <nav className="relative z-20 flex items-center justify-between px-6 py-6 md:px-14">
          <CursorCoords />
          <div className="ml-auto flex items-center gap-6">
            <div className="hidden items-center gap-7 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-on-surface-muted md:flex">
              <a href="#inicio" className="text-on-surface-strong transition hover:text-[#ea6a12]">
                Início
              </a>
              <a href="#workspace" className="transition hover:text-[#ea6a12]">
                Holdout
              </a>
              {auditReport && (
                <>
                  <a href="#diagnostico" className="transition hover:text-[#ea6a12]">
                    Diagnóstico
                  </a>
                  <a href="#exportacao" className="transition hover:text-[#ea6a12]">
                    Exportar
                  </a>
                </>
              )}
            </div>

            {/* Switch minimalista com frame de affordance e hover laranja */}
            <button
              type="button"
              role="switch"
              aria-checked={theme === 'dark'}
              aria-label="Alternar tema claro e escuro"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="btn-frame-hover liquid-glass-switch relative inline-flex h-10 w-[68px] shrink-0 cursor-pointer items-center rounded-full p-1"
            >
              <span
                className={`flex h-7 w-7 transform items-center justify-center rounded-full transition-transform duration-200 ${
                  theme === 'dark' ? 'translate-x-7' : 'translate-x-0'
                }`}
                style={{
                  backgroundColor: theme === 'dark' ? '#f47a1f' : '#151514',
                  color: theme === 'dark' ? '#151514' : '#f4efe6',
                }}
              >
                {theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" strokeWidth={1.5} />
                ) : (
                  <Sun className="h-3.5 w-3.5" strokeWidth={1.5} />
                )}
              </span>
            </button>
          </div>
        </nav>

        {/* Corpo do Hero: proporção assimétrica (coluna esquerda com grid caindo + título ao fundo; direita com carrossel editorial) */}
        <div className="relative grid flex-1 grid-cols-1 items-stretch lg:grid-cols-[1.12fr_1fr]">
          {/* Coluna Esquerda: caixas do grid caindo ATRÁS do texto até o começo do padding do carrossel */}
          <div className="relative flex flex-col justify-end gap-7 px-6 pb-10 pt-20 md:pl-14 md:pr-10 lg:pb-14 lg:pt-12">
            <FallingGridBlocks />

            <div className="relative z-10 flex flex-col gap-7">
              {/* Botões minimalistas (apenas ícone, legenda no hover, frame de mira + hover laranja) */}
              <div className="flex flex-wrap items-center gap-4">
                <IconTooltipButton
                  label={
                    isScanningDir
                      ? 'Mapeando pasta...'
                      : dataset
                        ? `Trocar pasta (${dataset.rootName})`
                        : 'Selecionar pasta'
                  }
                  onClick={handlePickInputDirectory}
                  disabled={isScanningDir || isRunningAudit || isExporting}
                  variant="cta"
                  alwaysExpanded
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
                    alwaysExpanded
                  >
                    <FileText className="h-5 w-5" strokeWidth={1.5} />
                  </IconTooltipButton>
                ) : (
                  <IconTooltipButton label="Role para configurar" onClick={scrollToWorkspace}>
                    <ArrowDown className="h-5 w-5" strokeWidth={1.5} />
                  </IconTooltipButton>
                )}
              </div>

              <div className="space-y-4">
                <h1
                  aria-label="Dataset scanner"
                  className="font-display text-[clamp(3.1rem,7.2vw,7.4rem)] font-bold uppercase leading-[0.84] tracking-[-0.04em] text-on-surface-strong"
                >
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <span>DATA</span>
                    <span className="translate-y-[-0.14em] font-medium tracking-[0.04em] text-on-surface-strong/75">
                      SET
                    </span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-baseline pl-8 sm:pl-14 md:pl-20">
                    <span className="tracking-[-0.05em]">SCAN</span>
                    <span className="translate-y-[0.08em] font-semibold tracking-[0.02em]">
                      NER
                    </span>
                    <span className="text-[#ea6a12]">.</span>
                  </span>
                </h1>

                <p className="font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-on-surface-muted">
                  100% Local &nbsp;·&nbsp; Até 80.000 imagens (~10 GB) &nbsp;·&nbsp; Zero upload
                </p>
              </div>
            </div>
          </div>

          {/* Coluna Direita: carrossel editorial com quadro principal + próximo quadro espiando */}
          <div className="relative z-10 flex items-center pb-10 pl-6 pr-0 pt-6 md:pl-8 lg:pb-14 lg:pt-6">
            <HeroFeatureCarousel />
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

        {/* Aviso de Sessão Restaurada / Reativação de Permissão de Pasta Local */}
        {dataset && (needsFolderPermission || restoredFromSession) && (
          <section className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-6 lg:grid-cols-[160px_1fr] lg:gap-12">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
              Sessão
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[#ea6a12]" strokeWidth={1.5} />
                <div>
                  <p className="font-display font-bold text-on-surface-strong">
                    {needsFolderPermission
                      ? 'Sessão restaurada — reative o acesso à pasta local'
                      : 'Sessão restaurada automaticamente'}
                  </p>
                  <p className="text-xs text-on-surface-muted">
                    {needsFolderPermission
                      ? `Os dados da auditoria de "${dataset.rootName}" foram preservados. Clique ao lado para reautorizar a leitura/gravação dos arquivos.`
                      : `Os dados de "${dataset.rootName}" foram mantidos automaticamente em armazenamento local do navegador.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {needsFolderPermission && (
                  <button
                    type="button"
                    onClick={handleReactivateFolderPermission}
                    className="sol-btn-primary h-10 px-4 text-xs"
                  >
                    <KeyRound className="h-4 w-4" strokeWidth={1.5} />
                    <span>Reativar acesso à pasta</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearPersistedSession}
                  className="sol-btn-ghost h-10 px-4 text-xs"
                >
                  Limpar sessão
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Progresso da Indexação da Pasta em Tempo Real */}
        {scanStartedAt !== null && (
          <section className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-10 lg:grid-cols-[160px_1fr] lg:gap-12">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
              Indexação
            </div>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Clock className="h-5 w-5 animate-pulse text-[#ea6a12]" strokeWidth={1.5} />
                <div>
                  <p className="font-display font-bold text-on-surface-strong">
                    Processando pasta do dataset...
                  </p>
                  <p className="text-xs text-on-surface-muted">
                    Mapeando ponteiros de imagens e labels no disco local.
                  </p>
                </div>
              </div>
              <span className="font-display text-headline-md font-bold tabular-nums text-on-surface-strong">
                {formatDurationMs(scanLiveElapsedMs)}
              </span>
            </div>
          </section>
        )}

        {/* 01 · Ficha Técnica do Dataset Carregado */}
        {dataset && (
          <section className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-12 lg:grid-cols-[160px_1fr] lg:gap-12">
            <div className="space-y-1">
              <p className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums text-on-surface-muted">
                01
              </p>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
                Dataset
              </p>
            </div>

            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-on-surface-muted">
                  Pasta Raiz
                </p>
                <p className="mt-1.5 truncate font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.rootName}
                </p>
                <p className="mt-1 text-xs text-on-surface-muted">
                  {dataset.layout === 'class-folders'
                    ? `Por classes (${dataset.classFolders.length} pastas)`
                    : 'Estrutura padrão (images/ + labels/)'}
                </p>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-on-surface-muted">
                  Imagens Mapeadas
                </p>
                <p className="mt-1.5 font-display text-headline-md font-bold tabular-nums text-on-surface-strong">
                  {dataset.totalImages.toLocaleString('pt-BR')}
                </p>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-on-surface-muted">
                  Labels (.txt)
                </p>
                <p className="mt-1.5 font-display text-headline-md font-bold tabular-nums text-on-surface-strong">
                  {dataset.totalLabels.toLocaleString('pt-BR')}
                </p>
                <p className="mt-1 text-xs tabular-nums text-on-surface-muted">
                  {dataset.entries.length.toLocaleString('pt-BR')} chaves únicas
                </p>
              </div>

              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-on-surface-muted">
                  Mapeamento Classes
                </p>
                <p className="mt-1.5 font-display text-headline-md font-bold text-on-surface-strong">
                  {dataset.metadataFile?.filename ?? 'Automático (Class 0..N)'}
                </p>
                <p className="mt-1 text-xs tabular-nums text-on-surface-muted">
                  {Object.keys(dataset.classNames).length} classes mapeadas
                </p>
              </div>

              <div>
                <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-on-surface-muted">
                  <Clock className="h-3.5 w-3.5 text-[#ea6a12]" strokeWidth={1.5} />
                  <span>Tempo de Processamento</span>
                </p>
                <p className="mt-1.5 font-display text-headline-md font-bold tabular-nums text-on-surface-strong">
                  {formatDurationMs(dataset.scanElapsedMs)}
                </p>
                <p className="mt-1 text-xs text-on-surface-muted">Indexação da pasta local</p>
              </div>
            </div>
          </section>
        )}

        {/* 02 · Ficha Técnica: Configuração Holdout */}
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
          <section className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-10 lg:grid-cols-[160px_1fr] lg:gap-12">
            <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
              Execução
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-baseline font-display font-bold text-on-surface-strong">
                  <span>Importando dataset</span>
                  <span className="bouncing-dots ml-0.5 inline-flex" aria-hidden="true">
                    <span>.</span>
                    <span>.</span>
                    <span>.</span>
                  </span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-on-surface-strong">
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
            </div>
          </section>
        )}

        {/* 03, 04 e 05 · Pranchas de Diagnóstico, Saneamento e Exportação */}
        {dataset && auditReport && (
          <>
            <div
              id="diagnostico"
              className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-4 lg:grid-cols-[160px_1fr] lg:gap-12"
            >
              <div className="space-y-1 pt-10">
                <p className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums text-on-surface-muted">
                  03
                </p>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
                  Diagnóstico
                </p>
              </div>
              <div>
                <DiagnosticsDashboard
                  report={auditReport}
                  activeFilter={activeConflictFilter}
                  onSelectFilter={setActiveConflictFilter}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-4 lg:grid-cols-[160px_1fr] lg:gap-12">
              <div className="space-y-1 pt-10">
                <p className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums text-on-surface-muted">
                  04
                </p>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
                  Saneamento
                </p>
              </div>
              <div>
                <ConflictGallery
                  dataset={dataset}
                  report={auditReport}
                  activeFilter={activeConflictFilter}
                  onSelectFilter={setActiveConflictFilter}
                  includeUnlabeledInSplit={includeUnlabeledInSplit}
                  onToggleIncludeUnlabeled={setIncludeUnlabeledInSplit}
                  onRequestEditClass={(entry, record) => setEditTarget({ entry, record })}
                  onRequestDeleteEntry={(entry, record) => setDeleteTarget({ entry, record })}
                  isDeletingAllDuplicates={isDeletingAllDuplicates}
                  onDeleteAllDuplicates={handleDeleteAllDuplicates}
                />
              </div>
            </div>

            {holdoutPlan && (
              <div
                id="exportacao"
                className="grid grid-cols-1 gap-6 border-t border-[var(--hairline)] py-4 lg:grid-cols-[160px_1fr] lg:gap-12"
              >
                <div className="space-y-1 pt-10">
                  <p className="font-mono text-xs font-semibold tracking-[0.14em] tabular-nums text-on-surface-muted">
                    05
                  </p>
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-on-surface-muted">
                    Exportação
                  </p>
                </div>
                <div>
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

      {/* Modal 1: Overlay de Visualização + Editar Classe / Mover de Pasta */}
      {dataset && auditReport && editTarget && (
        <EditClassModal
          key={editTarget.entry.id}
          dataset={dataset}
          report={auditReport}
          entry={editTarget.entry}
          record={editTarget.record}
          isSaving={isSavingEdit}
          isDeletingEntry={isDeletingEntry}
          isMovingExternal={isMovingExternal}
          onClose={() =>
            !isSavingEdit && !isDeletingEntry && !isMovingExternal && setEditTarget(null)
          }
          onConfirm={handleConfirmEditClass}
          onDeleteEntry={handleDeleteEntryFromModal}
          onMoveToExternalFolder={handleMoveEntryToExternalFolder}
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
