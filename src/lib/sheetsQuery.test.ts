import test from "node:test";
import assert from "node:assert/strict";
import {
  applyQueryToRecords,
  applyUpdatePatch,
  isAllowedCollection,
  isValidAppsScriptUrl,
  isValidDocId,
  joinPayloadChunks,
  splitPayloadChunks,
} from "./sheetsQuery";

test("isValidAppsScriptUrl accepts valid Google Apps Script Web App exec URLs only", () => {
  assert.equal(
    isValidAppsScriptUrl(
      "https://script.google.com/macros/s/AKfycbx1234567890_abc-DEF/exec"
    ),
    true
  );
  assert.equal(
    isValidAppsScriptUrl(
      "https://script.google.com/macros/s/AKfycbx1234567890/exec/"
    ),
    true
  );
  // Reject insecure or SSRF-prone URLs
  assert.equal(isValidAppsScriptUrl("http://script.google.com/macros/s/abc/exec"), false);
  assert.equal(isValidAppsScriptUrl("https://evil.com/macros/s/abc/exec"), false);
  assert.equal(isValidAppsScriptUrl("http://127.0.0.1:3000/api/health"), false);
  assert.equal(isValidAppsScriptUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isValidAppsScriptUrl("https://script.google.com/home"), false);
  assert.equal(isValidAppsScriptUrl(""), false);
});

test("isAllowedCollection and isValidDocId enforce strict allowlists", () => {
  assert.equal(isAllowedCollection("students"), true);
  assert.equal(isAllowedCollection("assessment_media"), true);
  assert.equal(isAllowedCollection("users"), false);
  assert.equal(isAllowedCollection("__proto__"), false);

  assert.equal(isValidDocId("siswa_01-kelas6"), true);
  assert.equal(isValidDocId("abc.def"), true);
  assert.equal(isValidDocId("../secret"), false);
  assert.equal(isValidDocId("a/b"), false);
  assert.equal(isValidDocId(""), false);
});

test("splitPayloadChunks and joinPayloadChunks round-trip large payloads safely", () => {
  const bigImage = "data:image/jpeg;base64," + "A".repeat(160_000);
  const original = {
    assessmentId: "asm_123",
    caption: "Ilustrasi cerita",
    imageUrl: bigImage,
  };
  const json = JSON.stringify(original);
  const chunks = splitPayloadChunks(json, 45_000);
  assert.ok(chunks.length >= 4);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 45_000);
  }
  const restored = joinPayloadChunks(chunks);
  assert.deepEqual(restored, original);
});

test("applyQueryToRecords filters, sorts, and limits accurately", () => {
  const rows = [
    { id: "s1", kelas: "6A", score: 8, status: "submitted", tags: ["k1", "k2"] },
    { id: "s2", kelas: "6B", score: 9, status: "submitted", tags: ["k1"] },
    { id: "s3", kelas: "6A", score: 6, status: "in_progress", tags: ["k3"] },
    { id: "s4", kelas: "6A", score: 10, status: "submitted", tags: ["k1", "k4"] },
  ];

  const submitted6A = applyQueryToRecords(rows, {
    filters: [
      { field: "kelas", op: "==", value: "6A" },
      { field: "status", op: "==", value: "submitted" },
    ],
    orders: [{ field: "score", direction: "desc" }],
    limitCount: 1,
  });
  assert.equal(submitted6A.length, 1);
  assert.equal(submitted6A[0].id, "s4");

  const inFilter = applyQueryToRecords(rows, {
    filters: [{ field: "id", op: "in", value: ["s1", "s3"] }],
  });
  assert.deepEqual(
    inFilter.map((r) => r.id),
    ["s1", "s3"]
  );

  const containsFilter = applyQueryToRecords(rows, {
    filters: [{ field: "tags", op: "array-contains", value: "k4" }],
  });
  assert.deepEqual(
    containsFilter.map((r) => r.id),
    ["s4"]
  );
});

test("applyUpdatePatch handles flat and dot-notation keys without mutating id", () => {
  const existing = {
    id: "resp_1",
    status: "in_progress",
    analysis: { rata_rata: 7, catatan: "Awal" },
  };
  const updated = applyUpdatePatch(existing, {
    id: "hacked",
    status: "submitted",
    "analysis.rata_rata": 9,
  });
  assert.equal(updated.id, "resp_1");
  assert.equal(updated.status, "submitted");
  assert.equal(updated.analysis.rata_rata, 9);
  assert.equal(updated.analysis.catatan, "Awal");
});
