import type {
  OfflineScanEventPayload,
  OfflineSnapshotResponse,
} from "../schemas/qr";

const DB_NAME = "gymconnect_kiosk_offline_v1";
const DB_VERSION = 1;
const SNAPSHOTS_STORE = "snapshots";
const QUEUE_STORE = "queued_scans";

export interface QueuedOfflineScanRecord {
  client_event_id: string;
  branch_id: string;
  member_name: string | null;
  payload: OfflineScanEventPayload;
}

const memorySnapshots = new Map<string, OfflineSnapshotResponse>();
const memoryQueue = new Map<string, QueuedOfflineScanRecord>();

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window;
}

function openKioskDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
        db.createObjectStore(SNAPSHOTS_STORE, { keyPath: "branch_id" });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, {
          keyPath: "client_event_id",
        });
        store.createIndex("branch_id", "branch_id", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function saveOfflineSnapshot(
  snapshot: OfflineSnapshotResponse,
): Promise<void> {
  memorySnapshots.set(snapshot.branch_id, snapshot);
  if (!hasIndexedDb()) return;

  try {
    const db = await openKioskDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOTS_STORE, "readwrite");
      tx.objectStore(SNAPSHOTS_STORE).put(snapshot);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to store snapshot."));
    });
    db.close();
  } catch {
    // Memory cache already updated as safe fallback
  }
}

export async function loadOfflineSnapshot(
  branchId: string,
): Promise<OfflineSnapshotResponse | null> {
  if (!hasIndexedDb()) {
    return memorySnapshots.get(branchId) ?? null;
  }

  try {
    const db = await openKioskDb();
    const record = await new Promise<OfflineSnapshotResponse | null>(
      (resolve, reject) => {
        const tx = db.transaction(SNAPSHOTS_STORE, "readonly");
        const req = tx.objectStore(SNAPSHOTS_STORE).get(branchId);
        req.onsuccess = () =>
          resolve((req.result as OfflineSnapshotResponse | undefined) ?? null);
        req.onerror = () =>
          reject(req.error ?? new Error("Failed to read snapshot."));
      },
    );
    db.close();
    if (record) {
      memorySnapshots.set(branchId, record);
      return record;
    }
    return memorySnapshots.get(branchId) ?? null;
  } catch {
    return memorySnapshots.get(branchId) ?? null;
  }
}

export async function enqueueOfflineScan(
  record: QueuedOfflineScanRecord,
): Promise<void> {
  memoryQueue.set(record.client_event_id, record);
  if (!hasIndexedDb()) return;

  try {
    const db = await openKioskDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      tx.objectStore(QUEUE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to queue offline scan."));
    });
    db.close();
  } catch {
    // Memory fallback holds record
  }
}

export async function listQueuedOfflineScans(
  branchId: string,
): Promise<QueuedOfflineScanRecord[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryQueue.values())
      .filter((item) => item.branch_id === branchId)
      .sort((a, b) =>
        a.payload.scanned_at.localeCompare(b.payload.scanned_at),
      );
  }

  try {
    const db = await openKioskDb();
    const items = await new Promise<QueuedOfflineScanRecord[]>(
      (resolve, reject) => {
        const tx = db.transaction(QUEUE_STORE, "readonly");
        const index = tx.objectStore(QUEUE_STORE).index("branch_id");
        const req = index.getAll(branchId);
        req.onsuccess = () =>
          resolve((req.result as QueuedOfflineScanRecord[] | undefined) ?? []);
        req.onerror = () =>
          reject(req.error ?? new Error("Failed to list offline queue."));
      },
    );
    db.close();
    return items.sort((a, b) =>
      a.payload.scanned_at.localeCompare(b.payload.scanned_at),
    );
  } catch {
    return Array.from(memoryQueue.values())
      .filter((item) => item.branch_id === branchId)
      .sort((a, b) =>
        a.payload.scanned_at.localeCompare(b.payload.scanned_at),
      );
  }
}

export async function removeQueuedOfflineScans(
  clientEventIds: readonly string[],
): Promise<void> {
  for (const id of clientEventIds) {
    memoryQueue.delete(id);
  }
  if (!hasIndexedDb() || clientEventIds.length === 0) return;

  try {
    const db = await openKioskDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, "readwrite");
      const store = tx.objectStore(QUEUE_STORE);
      for (const id of clientEventIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to clear synced scans."));
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function clearAllKioskOfflineData(): Promise<void> {
  memorySnapshots.clear();
  memoryQueue.clear();
  if (!hasIndexedDb()) return;

  try {
    const db = await openKioskDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([SNAPSHOTS_STORE, QUEUE_STORE], "readwrite");
      tx.objectStore(SNAPSHOTS_STORE).clear();
      tx.objectStore(QUEUE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to clear kiosk offline data."));
    });
    db.close();
  } catch {
    // Never throw on logout if IndexedDB is unavailable or blocked.
  }
}
