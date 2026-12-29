import {
  collection as fbCollection,
  getDocs as fbGetDocs,
  getFirestore,
} from "firebase/firestore";
import { getApp } from "firebase/app";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  ALLOWED_COLLECTIONS,
  AllowedCollection,
  COLLECTION_LABELS,
} from "./sheetsQuery";
import { batchUpsertRecords } from "./sheetsDb";

export interface MigrationProgress {
  collection: AllowedCollection;
  label: string;
  status: "pending" | "reading" | "writing" | "done" | "error";
  count: number;
  error?: string;
}

/**
 * One-click migration helper to copy existing documents from Firebase Firestore
 * into the connected Google Spreadsheet tabs via Apps Script `batch_upsert`.
 */
export async function migrateAllFromFirestoreToSheets(
  onProgress?: (states: MigrationProgress[]) => void
): Promise<MigrationProgress[]> {
  const fbDbId =
    (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
    "ai-studio-d067e131-c8dc-405d-ba96-6f43842a52da";
  const legacyDb = getFirestore(getApp(), fbDbId);

  const states: MigrationProgress[] = ALLOWED_COLLECTIONS.map((col) => ({
    collection: col,
    label: COLLECTION_LABELS[col],
    status: "pending",
    count: 0,
  }));

  const notify = () => onProgress?.(states.map((s) => ({ ...s })));
  notify();

  for (let i = 0; i < states.length; i++) {
    const entry = states[i];
    try {
      entry.status = "reading";
      notify();

      const snap = await fbGetDocs(fbCollection(legacyDb, entry.collection));
      const items = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, any>,
      }));

      entry.count = items.length;
      if (items.length > 0) {
        entry.status = "writing";
        notify();
        await batchUpsertRecords(entry.collection, items);
      }

      entry.status = "done";
      notify();
    } catch (err: any) {
      entry.status = "error";
      entry.error =
        err instanceof Error
          ? err.message
          : "Gagal membaca atau memindahkan data.";
      notify();
    }
  }

  return states;
}
