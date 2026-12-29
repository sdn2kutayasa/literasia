/**
 * =====================================================================
 * LITERASIA — Konektor Database Google Spreadsheet (Google Apps Script)
 * =====================================================================
 * Cara pasang:
 * 1. Buat Google Spreadsheet baru di Google Drive sekolah Anda.
 * 2. Buka menu Ekstensi -> Apps Script.
 * 3. Hapus isi bawaan di Code.gs, lalu tempel seluruh kode ini & Simpan.
 * 4. (Opsional tapi disarankan) Buka Project Settings -> Script Properties:
 *    - Tambahkan properti `API_SECRET` berisi kode acak yang sama dengan
 *      `APPS_SCRIPT_SECRET` di Settings > Secrets aplikasi LITERASIA.
 *    - Jika tidak di-bound ke Spreadsheet, tambahkan juga `SPREADSHEET_ID`.
 * 5. Klik Terapkan (Deploy) -> Deployment baru (New deployment):
 *    - Jenis: Aplikasi web (Web app)
 *    - Jalankan sebagai (Execute as): Saya (Me)
 *    - Siapa yang memiliki akses (Who has access): Siapa saja (Anyone)
 * 6. Salin URL Web App (berakhiran /exec) lalu tempel di menu
 *    "Database Spreadsheet" pada Portal Guru LITERASIA atau di Secrets
 *    sebagai `APPS_SCRIPT_WEBHOOK_URL`.
 * =====================================================================
 */

var CHUNK_SIZE = 45000;
var LOCK_TIMEOUT_MS = 15000;
var MAX_PAYLOAD_CHUNKS = 20;

var COLLECTION_SCHEMAS = {
  teachers: ["name", "email", "lastLogin"],
  students: ["teacherId", "nisn", "nis", "namaLengkap", "kelas", "username", "fase"],
  assessments: ["teacherId", "title", "type", "token", "isActive", "createdAt"],
  assessment_media: ["assessmentId", "teacherId", "caption", "updatedAt"],
  assessment_responses: [
    "assessmentId",
    "studentId",
    "teacherId",
    "studentName",
    "status",
    "submittedAt",
  ],
  numerasi_sessions: [
    "studentId",
    "teacherId",
    "studentName",
    "studentClass",
    "operation",
    "level",
    "score",
    "accuracy",
    "completedAt",
  ],
  latihan_mandiri_submissions: [
    "studentId",
    "teacherId",
    "studentName",
    "studentClass",
    "activityType",
    "topic",
    "title",
    "score",
    "dateKey",
    "submittedAt",
  ],
};

function getSpreadsheet_() {
  var propId = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (propId && propId.trim()) {
    return SpreadsheetApp.openById(propId.trim());
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error(
      "Spreadsheet tidak ditemukan. Jalankan script ini dari Ekstensi -> Apps Script di dalam Spreadsheet, atau isi Script Property SPREADSHEET_ID."
    );
  }
  return active;
}

function getBaseHeaders_(collectionName) {
  var summaryCols = COLLECTION_SCHEMAS[collectionName] || [];
  return ["id", "updatedAt"].concat(summaryCols).concat(["_payload_1"]);
}

function getOrCreateSheet_(collectionName) {
  if (!COLLECTION_SCHEMAS[collectionName]) {
    throw new Error("Koleksi tidak diizinkan: " + collectionName);
  }
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(collectionName);
  var baseHeaders = getBaseHeaders_(collectionName);
  if (!sheet) {
    sheet = ss.insertSheet(collectionName);
    sheet.getRange(1, 1, 1, baseHeaders.length).setValues([baseHeaders]);
    sheet.getRange(1, 1, 1, baseHeaders.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
    return sheet;
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, baseHeaders.length).setValues([baseHeaders]);
    sheet.getRange(1, 1, 1, baseHeaders.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getHeaders_(sheet, collectionName) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var required = getBaseHeaders_(collectionName);
  var changed = false;
  for (var i = 0; i < required.length; i++) {
    if (headers.indexOf(required[i]) === -1) {
      headers.push(required[i]);
      changed = true;
    }
  }
  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return headers;
}

function ensurePayloadColumns_(sheet, headers, neededChunks) {
  if (neededChunks > MAX_PAYLOAD_CHUNKS) {
    throw new Error("Ukuran data terlalu besar untuk disimpan dalam sel Spreadsheet.");
  }
  var changed = false;
  for (var c = 1; c <= neededChunks; c++) {
    var colName = "_payload_" + c;
    if (headers.indexOf(colName) === -1) {
      headers.push(colName);
      changed = true;
    }
  }
  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return headers;
}

function splitChunks_(text) {
  if (!text) return [""];
  if (text.length <= CHUNK_SIZE) return [text];
  var chunks = [];
  for (var i = 0; i < text.length; i += CHUNK_SIZE) {
    chunks.push(text.slice(i, i + CHUNK_SIZE));
  }
  return chunks;
}

function parseRow_(headers, rowValues) {
  var idIdx = headers.indexOf("id");
  var id = idIdx >= 0 ? String(rowValues[idIdx] || "").trim() : "";
  if (!id) return null;

  var payloadParts = [];
  for (var c = 1; c <= MAX_PAYLOAD_CHUNKS; c++) {
    var idx = headers.indexOf("_payload_" + c);
    if (idx === -1) break;
    var val = rowValues[idx];
    if (val !== undefined && val !== null && val !== "") {
      payloadParts.push(String(val));
    }
  }

  var doc = {};
  if (payloadParts.length > 0) {
    try {
      doc = JSON.parse(payloadParts.join(""));
    } catch (e) {
      doc = {};
    }
  }

  doc.id = id;
  return doc;
}

function buildRow_(headers, collectionName, docId, docObj) {
  var nowIso = new Date().toISOString();
  var cleanDoc = {};
  var keys = Object.keys(docObj || {});
  for (var k = 0; k < keys.length; k++) {
    if (keys[k] !== "id") {
      cleanDoc[keys[k]] = docObj[keys[k]];
    }
  }

  var jsonText = JSON.stringify(cleanDoc);
  var chunks = splitChunks_(jsonText);
  var row = new Array(headers.length);
  for (var i = 0; i < headers.length; i++) {
    row[i] = "";
  }

  var idIdx = headers.indexOf("id");
  if (idIdx >= 0) row[idIdx] = String(docId);

  var updIdx = headers.indexOf("updatedAt");
  if (updIdx >= 0) row[updIdx] = nowIso;

  var summaryCols = COLLECTION_SCHEMAS[collectionName] || [];
  for (var s = 0; s < summaryCols.length; s++) {
    var col = summaryCols[s];
    var colIdx = headers.indexOf(col);
    if (colIdx >= 0 && cleanDoc[col] !== undefined && cleanDoc[col] !== null) {
      var val = cleanDoc[col];
      if (typeof val === "object") {
        row[colIdx] = JSON.stringify(val).slice(0, 500);
      } else {
        row[colIdx] = String(val).slice(0, 500);
      }
    }
  }

  for (var c = 0; c < chunks.length; c++) {
    var pIdx = headers.indexOf("_payload_" + (c + 1));
    if (pIdx >= 0) {
      row[pIdx] = chunks[c];
    }
  }

  return row;
}

function findRowIndexById_(sheet, headers, docId) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  var idIdx = headers.indexOf("id");
  if (idIdx === -1) return -1;
  var idValues = sheet.getRange(2, idIdx + 1, lastRow - 1, 1).getValues();
  var target = String(docId);
  for (var i = 0; i < idValues.length; i++) {
    if (String(idValues[i][0]) === target) {
      return i + 2; // 1-based sheet row
    }
  }
  return -1;
}

function readAllRecords_(collectionName) {
  var sheet = getOrCreateSheet_(collectionName);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var headers = getHeaders_(sheet, collectionName);
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var records = [];
  for (var i = 0; i < values.length; i++) {
    var parsed = parseRow_(headers, values[i]);
    if (parsed) records.push(parsed);
  }
  return records;
}

function applyDotPatch_(baseObj, patchObj) {
  var result = JSON.parse(JSON.stringify(baseObj || {}));
  var keys = Object.keys(patchObj || {});
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (key === "id") continue;
    var value = patchObj[key];
    if (key.indexOf(".") !== -1) {
      var parts = key.split(".");
      var cur = result;
      for (var p = 0; p < parts.length - 1; p++) {
        if (!cur[parts[p]] || typeof cur[parts[p]] !== "object") {
          cur[parts[p]] = {};
        }
        cur = cur[parts[p]];
      }
      cur[parts[parts.length - 1]] = value;
    } else {
      result[key] = value;
    }
  }
  return result;
}

function generateId_(prefix) {
  var ts = new Date().getTime().toString(36);
  var rand = Utilities.getUuid().replace(/-/g, "").slice(0, 8);
  var clean = String(prefix || "doc").replace(/[^a-zA-Z0-9]/g, "").slice(0, 6);
  return (clean || "doc") + "_" + ts + "_" + rand;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function verifySecret_(body) {
  var configured = PropertiesService.getScriptProperties().getProperty("API_SECRET");
  if (!configured || !configured.trim()) return true;
  return String(body && body.secret ? body.secret : "") === configured.trim();
}

function initAllSheets_() {
  var names = Object.keys(COLLECTION_SCHEMAS);
  for (var i = 0; i < names.length; i++) {
    getOrCreateSheet_(names[i]);
  }
}

function handlePing_() {
  initAllSheets_();
  var ss = getSpreadsheet_();
  var counts = {};
  var names = Object.keys(COLLECTION_SCHEMAS);
  for (var i = 0; i < names.length; i++) {
    var sheet = ss.getSheetByName(names[i]);
    counts[names[i]] = sheet ? Math.max(0, sheet.getLastRow() - 1) : 0;
  }
  return {
    ok: true,
    data: {
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      counts: counts,
    },
  };
}

function doGet() {
  try {
    return jsonOut_({
      ok: true,
      service: "LITERASIA Apps Script Connector",
      message: "Konektor aktif. Gunakan POST dari server aplikasi LITERASIA.",
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var body = JSON.parse(raw);

    if (!verifySecret_(body)) {
      return jsonOut_({ ok: false, error: "Secret API tidak cocok." });
    }

    var action = String(body.action || "");
    if (action === "ping") {
      return jsonOut_(handlePing_());
    }

    var col = String(body.collection || "");
    if (!COLLECTION_SCHEMAS[col]) {
      return jsonOut_({ ok: false, error: "Koleksi tidak valid: " + col });
    }

    // Read operations do not need script lock
    if (action === "list") {
      var allDocs = readAllRecords_(col);
      return jsonOut_({ ok: true, data: allDocs });
    }

    if (action === "get") {
      var getId = String(body.id || "").trim();
      if (!getId) return jsonOut_({ ok: false, error: "ID dokumen wajib diisi." });
      var sheet = getOrCreateSheet_(col);
      var headers = getHeaders_(sheet, col);
      var rowIndex = findRowIndexById_(sheet, headers, getId);
      if (rowIndex === -1) {
        return jsonOut_({ ok: true, data: null });
      }
      var rowVals = sheet.getRange(rowIndex, 1, 1, headers.length).getValues()[0];
      return jsonOut_({ ok: true, data: parseRow_(headers, rowVals) });
    }

    // Write operations acquire script lock to prevent race conditions
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
      return jsonOut_({
        ok: false,
        error: "Spreadsheet sedang sibuk menyimpan data lain. Mohon coba sesaat lagi.",
      });
    }

    try {
      var wSheet = getOrCreateSheet_(col);
      var wHeaders = getHeaders_(wSheet, col);

      if (action === "create") {
        var newId = body.id ? String(body.id).trim() : generateId_(col);
        var payloadObj = body.data || {};
        var neededChunks = splitChunks_(JSON.stringify(payloadObj)).length;
        wHeaders = ensurePayloadColumns_(wSheet, wHeaders, neededChunks);
        var newRow = buildRow_(wHeaders, col, newId, payloadObj);
        wSheet.appendRow(newRow);
        var created = applyDotPatch_(payloadObj, {});
        created.id = newId;
        return jsonOut_({ ok: true, data: created });
      }

      if (action === "set") {
        var setId = String(body.id || "").trim();
        if (!setId) return jsonOut_({ ok: false, error: "ID dokumen wajib diisi." });
        var incoming = body.data || {};
        var merge = Boolean(body.merge);
        var existingRowIdx = findRowIndexById_(wSheet, wHeaders, setId);

        var finalDoc = incoming;
        if (merge && existingRowIdx !== -1) {
          var existingVals = wSheet.getRange(existingRowIdx, 1, 1, wHeaders.length).getValues()[0];
          var existingDoc = parseRow_(wHeaders, existingVals) || {};
          finalDoc = applyDotPatch_(existingDoc, incoming);
        }

        var setChunks = splitChunks_(JSON.stringify(finalDoc)).length;
        wHeaders = ensurePayloadColumns_(wSheet, wHeaders, setChunks);
        var setRow = buildRow_(wHeaders, col, setId, finalDoc);

        if (existingRowIdx !== -1) {
          wSheet.getRange(existingRowIdx, 1, 1, wHeaders.length).setValues([setRow]);
        } else {
          wSheet.appendRow(setRow);
        }
        finalDoc.id = setId;
        return jsonOut_({ ok: true, data: finalDoc });
      }

      if (action === "update") {
        var updId = String(body.id || "").trim();
        if (!updId) return jsonOut_({ ok: false, error: "ID dokumen wajib diisi." });
        var patch = body.data || {};
        var updRowIdx = findRowIndexById_(wSheet, wHeaders, updId);
        if (updRowIdx === -1) {
          return jsonOut_({ ok: false, error: "Dokumen tidak ditemukan: " + updId });
        }
        var oldVals = wSheet.getRange(updRowIdx, 1, 1, wHeaders.length).getValues()[0];
        var oldDoc = parseRow_(wHeaders, oldVals) || {};
        var patchedDoc = applyDotPatch_(oldDoc, patch);
        var updChunks = splitChunks_(JSON.stringify(patchedDoc)).length;
        wHeaders = ensurePayloadColumns_(wSheet, wHeaders, updChunks);
        var updRow = buildRow_(wHeaders, col, updId, patchedDoc);
        wSheet.getRange(updRowIdx, 1, 1, wHeaders.length).setValues([updRow]);
        patchedDoc.id = updId;
        return jsonOut_({ ok: true, data: patchedDoc });
      }

      if (action === "delete") {
        var delId = String(body.id || "").trim();
        if (!delId) return jsonOut_({ ok: false, error: "ID dokumen wajib diisi." });
        var delRowIdx = findRowIndexById_(wSheet, wHeaders, delId);
        if (delRowIdx !== -1) {
          wSheet.deleteRow(delRowIdx);
        }
        return jsonOut_({ ok: true, data: { deleted: delRowIdx !== -1, id: delId } });
      }

      if (action === "batch_upsert") {
        var items = Array.isArray(body.items) ? body.items : [];
        if (items.length === 0) {
          return jsonOut_({ ok: true, data: { upserted: 0 } });
        }

        // Load existing ID -> row index map once for speed
        var lastRow = wSheet.getLastRow();
        var idToRow = {};
        if (lastRow > 1) {
          var idIdx = wHeaders.indexOf("id");
          var allIds = wSheet.getRange(2, idIdx + 1, lastRow - 1, 1).getValues();
          for (var r = 0; r < allIds.length; r++) {
            var existingId = String(allIds[r][0] || "").trim();
            if (existingId) idToRow[existingId] = r + 2;
          }
        }

        var maxChunksNeeded = 1;
        for (var m = 0; m < items.length; m++) {
          var itemData = items[m] && items[m].data ? items[m].data : {};
          var chunkCount = splitChunks_(JSON.stringify(itemData)).length;
          if (chunkCount > maxChunksNeeded) maxChunksNeeded = chunkCount;
        }
        wHeaders = ensurePayloadColumns_(wSheet, wHeaders, maxChunksNeeded);

        var rowsToAppend = [];
        for (var b = 0; b < items.length; b++) {
          var entry = items[b];
          if (!entry || !entry.id) continue;
          var eId = String(entry.id).trim();
          var eRow = buildRow_(wHeaders, col, eId, entry.data || {});
          if (idToRow[eId]) {
            wSheet.getRange(idToRow[eId], 1, 1, wHeaders.length).setValues([eRow]);
          } else {
            rowsToAppend.push(eRow);
          }
        }

        if (rowsToAppend.length > 0) {
          wSheet
            .getRange(wSheet.getLastRow() + 1, 1, rowsToAppend.length, wHeaders.length)
            .setValues(rowsToAppend);
        }
        return jsonOut_({ ok: true, data: { upserted: items.length } });
      }

      return jsonOut_({ ok: false, error: "Aksi tidak dikenali: " + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: String(err && err.message ? err.message : err),
    });
  }
}
