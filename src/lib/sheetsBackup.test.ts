import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBackupPayload,
  formatBackupFilename,
  normalizeRecordId,
  parseBackupJson,
  sanitizeBackupValue,
} from "./sheetsBackup";

test("buildBackupPayload and parseBackupJson round-trip native LITERASIA backup", () => {
  const payload = buildBackupPayload(
    {
      students: [
        { id: "s1", data: { namaLengkap: "Budi Santoso", kelas: "6A" } },
      ],
      assessments: [
        { id: "a1", data: { title: "Membaca Pagi", isActive: true } },
      ],
    },
    "2026-12-29T00:00:00.000Z"
  );

  const parsed = parseBackupJson(JSON.stringify(payload));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.format, "literasia_v1");
  assert.equal(parsed.totalRecords, 2);
  assert.equal(parsed.counts.students, 1);
  assert.equal(parsed.counts.assessments, 1);
  assert.deepEqual(parsed.collections.students?.[0], {
    id: "s1",
    data: { namaLengkap: "Budi Santoso", kelas: "6A" },
  });
});

test("parseBackupJson supports flat collection maps, object maps, and nested data wrapper", () => {
  const flatMap = JSON.stringify({
    students: {
      "1234567890": { namaLengkap: "Siti Aminah", kelas: "6B" },
    },
    unknown_tab: [{ foo: "bar" }],
  });

  const flatParsed = parseBackupJson(flatMap);
  assert.equal(flatParsed.ok, true);
  assert.equal(flatParsed.format, "collections_map");
  assert.equal(flatParsed.counts.students, 1);
  assert.equal(flatParsed.collections.students?.[0].id, "1234567890");
  assert.deepEqual(flatParsed.skippedKeys, ["unknown_tab"]);

  const wrapped = JSON.stringify({
    exportedAt: "2026-12-28T10:00:00.000Z",
    data: {
      numerasi_sessions: [{ id: "n1", studentId: "s1", score: 90 }],
    },
  });
  const wrappedParsed = parseBackupJson(wrapped);
  assert.equal(wrappedParsed.ok, true);
  assert.equal(wrappedParsed.format, "nested_data");
  assert.equal(wrappedParsed.counts.numerasi_sessions, 1);
});

test("parseBackupJson prompts for target collection on bare JSON array and succeeds when supplied", () => {
  const rawArray = JSON.stringify([
    { username: "0011223344", namaLengkap: "Ani", kelas: "6A" },
    { username: "0055667788", namaLengkap: "Dina", kelas: "6A" },
  ]);

  const first = parseBackupJson(rawArray);
  assert.equal(first.ok, false);
  assert.equal(first.needsTargetCollection, true);
  assert.equal(first.rawArrayLength, 2);

  const second = parseBackupJson(rawArray, "students");
  assert.equal(second.ok, true);
  assert.equal(second.counts.students, 2);
  assert.equal(second.collections.students?.[0].id, "0011223344");
});

test("sanitizeBackupValue converts Firestore timestamps and strips unsafe keys", () => {
  const input = JSON.parse(
    '{"createdAt":{"_seconds":1700000000,"_nanoseconds":0},"__proto__":{"polluted":true},"nested":{"title":"Halo"}}'
  );
  const cleaned = sanitizeBackupValue(input);
  assert.equal(cleaned.createdAt, new Date(1700000000 * 1000).toISOString());
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, "__proto__"), false);
  assert.equal(cleaned.nested.title, "Halo");
});

test("normalizeRecordId cleans unsafe characters and formatBackupFilename formats YYYY-MM-DD", () => {
  assert.equal(normalizeRecordId("siswa/kelas 6A!"), "siswa-kelas_6A");
  assert.ok(normalizeRecordId("", "students", 0).startsWith("studen"));
  assert.equal(
    formatBackupFilename(new Date(2026, 11, 29)),
    "literasia-backup-2026-12-29.json"
  );
});
