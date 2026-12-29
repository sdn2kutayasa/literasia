import {
  AllowedCollection,
  FilterOp,
  QueryFilter,
  QueryOrder,
  SheetRecord,
} from "./sheetsQuery";

/**
 * Drop-in modular API backed by Google Spreadsheet via `/api/sheets/op`
 * (Express server proxy -> Google Apps Script Web App connector).
 *
 * Keeps the exact signatures used across LITERASIA pages:
 *   collection, doc, query, where, orderBy, limit,
 *   getDoc, getDocs, getCountFromServer, addDoc, setDoc, updateDoc, deleteDoc, onSnapshot
 */

export interface SheetsDbHandle {
  readonly __kind: "sheets_db";
}

export const sheetsDb: SheetsDbHandle = { __kind: "sheets_db" };

export interface CollectionRef {
  readonly __kind: "collection";
  readonly path: AllowedCollection;
}

export interface DocRef {
  readonly __kind: "doc";
  readonly collection: AllowedCollection;
  readonly id: string;
  readonly path: string;
}

export type QueryConstraint =
  | { readonly __kind: "where"; readonly filter: QueryFilter }
  | { readonly __kind: "orderBy"; readonly order: QueryOrder }
  | { readonly __kind: "limit"; readonly count: number };

export interface QueryRef {
  readonly __kind: "query";
  readonly collection: AllowedCollection;
  readonly filters: QueryFilter[];
  readonly orders: QueryOrder[];
  readonly limitCount?: number;
}

export interface SnapshotMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface DocSnapshot<T = any> {
  readonly id: string;
  readonly ref: DocRef;
  readonly metadata: SnapshotMetadata;
  exists(): boolean;
  data(): T | undefined;
}

export interface QuerySnapshot<T = any> {
  readonly docs: Array<DocSnapshot<T>>;
  readonly empty: boolean;
  readonly size: number;
  readonly metadata: SnapshotMetadata;
  forEach(cb: (docSnap: DocSnapshot<T>) => void): void;
}

export interface AggregateCountSnapshot {
  data(): { count: number };
}

export class SheetsDbError extends Error {
  code: string;
  constructor(message: string, code: string = "sheets-error") {
    super(message);
    this.name = "SheetsDbError";
    this.code = code;
  }
}

const POLL_INTERVAL_MS = 6000;

async function callSheetsOp(payload: Record<string, any>): Promise<any> {
  const response = await fetch("/api/sheets/op", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body?.ok) {
    throw new SheetsDbError(
      body?.error || `Gagal mengakses database Google Spreadsheet (HTTP ${response.status}).`,
      body?.code || (response.status === 503 ? "sheets-not-configured" : "sheets-error")
    );
  }
  return body.data;
}

function makeDocSnapshot<T = any>(
  col: AllowedCollection,
  id: string,
  record: SheetRecord | null
): DocSnapshot<T> {
  const ref: DocRef = {
    __kind: "doc",
    collection: col,
    id,
    path: `${col}/${id}`,
  };
  let dataWithoutId: any = undefined;
  if (record) {
    const copy: any = { ...record };
    delete copy.id;
    dataWithoutId = copy;
  }
  return {
    id,
    ref,
    metadata: { fromCache: false, hasPendingWrites: false },
    exists: () => record !== null,
    data: () => (record !== null ? (dataWithoutId as T) : undefined),
  };
}

function makeQuerySnapshot<T = any>(
  col: AllowedCollection,
  records: SheetRecord[]
): QuerySnapshot<T> {
  const docs = records.map((rec) => makeDocSnapshot<T>(col, rec.id, rec));
  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    metadata: { fromCache: false, hasPendingWrites: false },
    forEach: (cb) => docs.forEach(cb),
  };
}

export function collection(
  _db: any,
  collectionName: string
): CollectionRef {
  return {
    __kind: "collection",
    path: collectionName as AllowedCollection,
  };
}

export function doc(
  dbOrCol: any,
  pathOrId: string,
  maybeId?: string
): DocRef {
  if (dbOrCol && dbOrCol.__kind === "collection") {
    const colName = dbOrCol.path as AllowedCollection;
    const id = String(pathOrId);
    return {
      __kind: "doc",
      collection: colName,
      id,
      path: `${colName}/${id}`,
    };
  }
  const colName = String(pathOrId) as AllowedCollection;
  const id = String(maybeId || "");
  return {
    __kind: "doc",
    collection: colName,
    id,
    path: `${colName}/${id}`,
  };
}

export function where(field: string, op: FilterOp, value: unknown): QueryConstraint {
  return {
    __kind: "where",
    filter: { field, op, value },
  };
}

export function orderBy(
  field: string,
  direction: "asc" | "desc" = "asc"
): QueryConstraint {
  return {
    __kind: "orderBy",
    order: { field, direction },
  };
}

export function limit(count: number): QueryConstraint {
  return {
    __kind: "limit",
    count,
  };
}

export function query(
  target: CollectionRef | QueryRef,
  ...constraints: QueryConstraint[]
): QueryRef {
  const col =
    target.__kind === "query" ? target.collection : target.path;
  const filters: QueryFilter[] =
    target.__kind === "query" ? [...target.filters] : [];
  const orders: QueryOrder[] =
    target.__kind === "query" ? [...target.orders] : [];
  let limitCount: number | undefined =
    target.__kind === "query" ? target.limitCount : undefined;

  for (const c of constraints) {
    if (!c) continue;
    if (c.__kind === "where") filters.push(c.filter);
    else if (c.__kind === "orderBy") orders.push(c.order);
    else if (c.__kind === "limit") limitCount = c.count;
  }

  return {
    __kind: "query",
    collection: col,
    filters,
    orders,
    limitCount,
  };
}

export async function getDoc<T = any>(ref: DocRef): Promise<DocSnapshot<T>> {
  const data = await callSheetsOp({
    action: "get",
    collection: ref.collection,
    id: ref.id,
  });
  return makeDocSnapshot<T>(ref.collection, ref.id, data ?? null);
}

export async function getDocs<T = any>(
  target: CollectionRef | QueryRef
): Promise<QuerySnapshot<T>> {
  const col = target.__kind === "query" ? target.collection : target.path;
  const filters = target.__kind === "query" ? target.filters : [];
  const orders = target.__kind === "query" ? target.orders : [];
  const limitCount = target.__kind === "query" ? target.limitCount : undefined;

  const records = await callSheetsOp({
    action: "list",
    collection: col,
    filters,
    orders,
    limitCount,
  });
  return makeQuerySnapshot<T>(col, Array.isArray(records) ? records : []);
}

export async function getCountFromServer(
  target: CollectionRef | QueryRef
): Promise<AggregateCountSnapshot> {
  const col = target.__kind === "query" ? target.collection : target.path;
  const filters = target.__kind === "query" ? target.filters : [];
  const result = await callSheetsOp({
    action: "count",
    collection: col,
    filters,
  });
  const count = Number(result?.count || 0);
  return {
    data: () => ({ count }),
  };
}

export async function addDoc(
  colRef: CollectionRef,
  data: Record<string, any>
): Promise<DocRef> {
  const created = await callSheetsOp({
    action: "create",
    collection: colRef.path,
    data,
  });
  const newId = String(created?.id || "");
  return {
    __kind: "doc",
    collection: colRef.path,
    id: newId,
    path: `${colRef.path}/${newId}`,
  };
}

export async function setDoc(
  ref: DocRef,
  data: Record<string, any>,
  options?: { merge?: boolean }
): Promise<void> {
  await callSheetsOp({
    action: "set",
    collection: ref.collection,
    id: ref.id,
    data,
    merge: Boolean(options?.merge),
  });
}

export async function updateDoc(
  ref: DocRef,
  data: Record<string, any>
): Promise<void> {
  await callSheetsOp({
    action: "update",
    collection: ref.collection,
    id: ref.id,
    data,
  });
}

export async function deleteDoc(ref: DocRef): Promise<void> {
  await callSheetsOp({
    action: "delete",
    collection: ref.collection,
    id: ref.id,
  });
}

export async function getAllRecordsFresh(
  collectionName: AllowedCollection
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const records = await callSheetsOp({
    action: "list",
    collection: collectionName,
    forceRefresh: true,
  });
  if (!Array.isArray(records)) return [];
  return records.map((rec: SheetRecord) => {
    const copy: Record<string, any> = { ...rec };
    const id = String(copy.id || "");
    delete copy.id;
    return { id, data: copy };
  });
}

export async function batchUpsertRecords(
  collectionName: AllowedCollection,
  items: Array<{ id: string; data: Record<string, any> }>
): Promise<{ upserted: number }> {
  const CHUNK = 25;
  let total = 0;
  for (let i = 0; i < items.length; i += CHUNK) {
    const slice = items.slice(i, i + CHUNK);
    const res = await callSheetsOp({
      action: "batch_upsert",
      collection: collectionName,
      items: slice,
    });
    total += Number(res?.upserted || slice.length);
  }
  return { upserted: total };
}

/**
 * Adaptive polling replacement for Firestore `onSnapshot`.
 * Runs immediately, polls every 6 seconds while the tab is visible,
 * and pauses automatically when the browser tab is hidden.
 */
export function onSnapshot(
  target: DocRef | CollectionRef | QueryRef,
  onNext: (snapshot: any) => void,
  onError?: (error: Error) => void
): () => void {
  let active = true;
  let inFlight = false;
  let lastSerialized = "";

  const pollOnce = async () => {
    if (!active || inFlight) return;
    if (typeof document !== "undefined" && document.hidden) return;
    inFlight = true;
    try {
      if (target.__kind === "doc") {
        const snap = await getDoc(target);
        if (!active) return;
        const sig = JSON.stringify(snap.exists() ? snap.data() : null);
        if (sig !== lastSerialized) {
          lastSerialized = sig;
          onNext(snap);
        }
      } else {
        const snap = await getDocs(target);
        if (!active) return;
        const sig = JSON.stringify(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
        if (sig !== lastSerialized) {
          lastSerialized = sig;
          onNext(snap);
        }
      }
    } catch (err: any) {
      if (active && onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
    } finally {
      inFlight = false;
    }
  };

  void pollOnce();
  const intervalId = setInterval(() => {
    void pollOnce();
  }, POLL_INTERVAL_MS);

  const handleVisibility = () => {
    if (!document.hidden) {
      void pollOnce();
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibility);
  }

  return () => {
    active = false;
    clearInterval(intervalId);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibility);
    }
  };
}

export async function fetchSheetsStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  source: "env" | "runtime" | "none";
  hasSecret: boolean;
  webhookUrlMasked: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  counts?: Record<string, number> | null;
  error?: string;
}> {
  const res = await fetch("/api/sheets/status");
  if (!res.ok) {
    throw new Error("Gagal mengecek status koneksi Google Spreadsheet.");
  }
  return res.json();
}
