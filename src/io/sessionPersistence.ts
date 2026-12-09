import type { ConflictFilterTab } from '../components/DiagnosticsDashboard';
import type { HoldoutConfig } from '../components/HoldoutConfigPanel';
import type { AuditReport, ScannedDataset } from '../types/dataset';

const DB_NAME = 'dataset-scanner-session-db';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';
const ACTIVE_KEY = 'active';

export interface PersistedSession {
  dataset: ScannedDataset;
  auditReport: AuditReport | null;
  config: HoldoutConfig;
  activeConflictFilter: ConflictFilterTab;
  includeUnlabeledInSplit: boolean;
  savedAt: number;
}

function openSessionDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível neste navegador.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir IndexedDB.'));
  });
}

/**
 * Salva a sessão ativa no IndexedDB.
 * No modo `fs-access`, os `FileSystemDirectoryHandle` e `FileSystemFileHandle`
 * são clonáveis nativamente pelo navegador e ocupam pouca memória (~100B cada),
 * permitindo restaurar datasets de até 80 mil imagens mesmo após descarte de aba.
 */
export async function savePersistedSession(session: PersistedSession): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(session, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao salvar sessão no IndexedDB.'));
      tx.onabort = () => reject(tx.error ?? new Error('Transação abortada no IndexedDB.'));
    });
    db.close();
  } catch {
    // Falhas de cota (ex: modo fallback webkitdirectory com arquivos muito grandes)
    // não devem interromper o fluxo do usuário.
  }
}

export async function loadPersistedSession(): Promise<PersistedSession | null> {
  try {
    const db = await openSessionDb();
    const result = await new Promise<PersistedSession | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
      req.onsuccess = () => resolve((req.result as PersistedSession | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Erro ao ler sessão do IndexedDB.'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearPersistedSession(): Promise<void> {
  try {
    const db = await openSessionDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao limpar sessão no IndexedDB.'));
    });
    db.close();
  } catch {
    // Ignora silenciosamente
  }
}
