/**
 * Import artikel dari export MongoDB (articleCollections.json) ke Firestore.
 * =============================================================================
 * Pemakaian:
 *   1. Pastikan file JSON sudah ada di scripts/
 *   2. Pastikan scripts/serviceAccountKey.json sudah ada
 *   3. npm run import:mongodb:dry   ← cek dulu tanpa menulis ke Firestore
 *   4. npm run import:mongodb       ← import sesungguhnya
 *
 * Opsi:
 *   --dry-run       hanya menampilkan apa yang akan ditulis, tanpa menyentuh Firestore
 *   --limit=N       batasi jumlah dokumen yang diproses (untuk uji coba)
 *   --only=slug     proses satu artikel saja berdasarkan idArticle (slug)
 *
 * Konversi yang dilakukan:
 *   - _id.$oid             → mongoId (string)
 *   - createdAt.$date      → Firestore Timestamp
 *   - updatedAt.$date      → Firestore Timestamp
 *   - authors[]._id.$oid   → authors[].mongoId (string)
 *   - outBoundLink._id.$oid → outBoundLink.mongoId (string)
 *   - __v                  → dihapus (field internal Mongoose)
 *
 * Document ID Firestore = idArticle (slug artikel)
 * Koleksi tujuan        = "articles"
 */
"use strict";

const fs   = require("fs");
const path = require("path");

// ─── Konfigurasi ────────────────────────────────────────────────────────────
const ROOT           = path.resolve(__dirname, "..");
const MONGO_JSON     = path.join(__dirname, "DatabaseBlogDialogika.articleCollections.json");
const SERVICE_ACCOUNT = path.join(__dirname, "serviceAccountKey.json");
const COLLECTION_NAME = "articles";
const BATCH_SIZE      = 100; // Firestore max 500 & 10MB per batch; 100 lebih stabil untuk HTML panjang

// ─── Argumen CLI ─────────────────────────────────────────────────────────────
const args    = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const LIMIT   = (() => {
  const a = args.find(a => a.startsWith("--limit="));
  return a ? parseInt(a.split("=")[1], 10) : 0;
})();
const ONLY = (() => {
  const a = args.find(a => a.startsWith("--only="));
  return a ? a.split("=")[1] : "";
})();

// ─── Inisialisasi Firebase Admin ─────────────────────────────────────────────
function initFirebase() {
  const admin = require("firebase-admin");
  if (admin.apps.length) return admin.app();

  const credPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    (fs.existsSync(SERVICE_ACCOUNT) ? SERVICE_ACCOUNT : "");

  if (credPath) {
    const svcAccount = require(path.resolve(credPath));
    return admin.initializeApp({
      credential: admin.credential.cert(svcAccount),
      projectId: svcAccount.project_id || "dialogika-co",
    });
  }

  return admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: process.env.FIREBASE_PROJECT_ID || "dialogika-co",
  });
}

// ─── Helper konversi tipe MongoDB → nilai JS/Firestore ───────────────────────
function toTimestamp(admin, mongoDate) {
  if (!mongoDate) return null;
  // Format: { "$date": "2025-02-23T08:00:24.149Z" }
  const raw = mongoDate["$date"] || mongoDate;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : admin.firestore.Timestamp.fromDate(d);
}

function oidToString(oid) {
  if (!oid) return null;
  if (typeof oid === "string") return oid;
  return oid["$oid"] || String(oid);
}

// ─── Konversi 1 dokumen MongoDB → dokumen Firestore ──────────────────────────
function convertDocument(admin, raw) {
  // Salin semua field kecuali yang akan dikonversi/dihapus
  const { _id, __v, createdAt, updatedAt, authors, outBoundLink, ...rest } = raw;

  const doc = {
    ...rest,
    // Pastikan publik dapat membaca sesuai firestore.rules (status == 'published')
    status: rest.status || "published",

    // ID MongoDB disimpan sebagai string referensi
    mongoId: oidToString(_id),

    // Timestamp
    createdAt: toTimestamp(admin, createdAt),
    updatedAt: toTimestamp(admin, updatedAt),

    // Authors: bersihkan _id.$oid di tiap elemen
    authors: Array.isArray(authors)
      ? authors.map(({ _id: aid, ...aRest }) => ({
          ...aRest,
          mongoId: oidToString(aid),
        }))
      : [],

    // OutBoundLink: bersihkan _id.$oid
    outBoundLink: outBoundLink
      ? (() => {
          const { _id: oid, ...oRest } = outBoundLink;
          return { ...oRest, mongoId: oidToString(oid) };
        })()
      : null,
  };

  // Hapus field null agar Firestore lebih bersih
  Object.keys(doc).forEach(k => {
    if (doc[k] === null || doc[k] === undefined) delete doc[k];
  });

  return doc;
}

// ─── Main ────────────────────────────────────────────────────────────────────
async function main() {
  console.log("=".repeat(60));
  console.log("  Import MongoDB → Firestore");
  console.log("=".repeat(60));
  if (DRY_RUN) console.log("  MODE: DRY RUN (tidak ada data yang ditulis)\n");

  // 1. Baca file JSON
  if (!fs.existsSync(MONGO_JSON)) {
    console.error(`\n❌ File tidak ditemukan: ${MONGO_JSON}`);
    console.error("   Pastikan file JSON sudah ada di folder scripts/");
    process.exit(1);
  }

  let rawData;
  try {
    rawData = JSON.parse(fs.readFileSync(MONGO_JSON, "utf-8"));
  } catch (e) {
    console.error("❌ Gagal parse JSON:", e.message);
    process.exit(1);
  }

  if (!Array.isArray(rawData)) {
    console.error("❌ Format JSON tidak valid: harus berupa array dokumen.");
    process.exit(1);
  }

  console.log(`📄 Total dokumen di file JSON : ${rawData.length}`);

  // 2. Filter berdasarkan opsi --only dan --limit
  let docs = rawData;
  if (ONLY) {
    docs = docs.filter(d => d.idArticle === ONLY);
    if (docs.length === 0) {
      console.error(`❌ Tidak ditemukan dokumen dengan idArticle="${ONLY}"`);
      process.exit(1);
    }
  }
  if (LIMIT > 0) docs = docs.slice(0, LIMIT);

  console.log(`📝 Dokumen yang akan diproses : ${docs.length}`);
  console.log(`🗂️  Koleksi Firestore tujuan   : ${COLLECTION_NAME}`);
  console.log("");

  // 3. Inisialisasi Firebase (tidak dibutuhkan saat dry-run, tapi tetap init untuk validasi config)
  let admin, db;
  if (!DRY_RUN) {
    admin = require("firebase-admin");
    initFirebase();
    db = admin.firestore();
  } else {
    // Untuk konversi Timestamp saat dry-run, kita pakai mock sederhana
    admin = {
      firestore: {
        Timestamp: {
          fromDate: (d) => ({ _type: "Timestamp", value: d.toISOString() }),
        },
      },
    };
  }

  // 4. Konversi & tulis ke Firestore (atau tampilkan jika dry-run)
  let successCount = 0;
  let errorCount   = 0;
  const errors     = [];

  if (DRY_RUN) {
    // ── DRY RUN: tampilkan preview setiap dokumen ──
    console.log("─".repeat(60));
    console.log("PREVIEW DOKUMEN (dry-run):");
    console.log("─".repeat(60));

    for (const raw of docs) {
      const docId = raw.idArticle;
      if (!docId) {
        console.warn(`⚠️  Dokumen tanpa idArticle dilewati:`, JSON.stringify(raw._id));
        errorCount++;
        continue;
      }

      const converted = convertDocument(admin, raw);
      console.log(`\n📌 [${COLLECTION_NAME}/${docId}]`);
      console.log(`   title       : ${converted.title || "(tidak ada)"}`);
      console.log(`   mongoId     : ${converted.mongoId}`);
      console.log(`   authors     : ${(converted.authors || []).map(a => a.authorName).join(", ") || "-"}`);
      console.log(`   tags        : ${(converted.tags || []).join(", ") || "-"}`);
      console.log(`   thumbnail   : ${converted.thumbnail || "-"}`);
      console.log(`   createdAt   : ${converted.createdAt?.value || "-"}`);
      console.log(`   updatedAt   : ${converted.updatedAt?.value || "-"}`);
      console.log(`   content     : ${String(converted.content || "").length} karakter`);
      successCount++;
    }

    console.log("\n" + "─".repeat(60));
    console.log(`✅ Siap diimport : ${successCount} dokumen`);
    if (errorCount > 0) console.log(`⚠️  Dilewati     : ${errorCount} dokumen`);
    console.log("\n💡 Jalankan tanpa --dry-run untuk import sesungguhnya.");
    return;
  }

  // ── IMPORT SESUNGGUHNYA: pakai batch writes ──
  console.log("⬆️  Memulai upload ke Firestore...\n");

  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const chunk = docs.slice(i, i + BATCH_SIZE);
    const batch = db.batch();

    for (const raw of chunk) {
      const docId = raw.idArticle;
      if (!docId) {
        console.warn(`⚠️  Dokumen tanpa idArticle dilewati:`, JSON.stringify(raw._id));
        errors.push({ id: JSON.stringify(raw._id), reason: "Tidak ada idArticle" });
        errorCount++;
        continue;
      }

      try {
        const converted = convertDocument(admin, raw);
        const ref = db.collection(COLLECTION_NAME).doc(docId);
        batch.set(ref, converted, { merge: true }); // merge:true agar tidak overwrite field lain
        successCount++;
      } catch (e) {
        console.error(`❌ Gagal konversi "${docId}":`, e.message);
        errors.push({ id: docId, reason: e.message });
        errorCount++;
      }
    }

    // Commit batch
    try {
      await batch.commit();
      const done = Math.min(i + BATCH_SIZE, docs.length);
      console.log(`   ✅ Batch ${Math.floor(i / BATCH_SIZE) + 1} selesai — ${done}/${docs.length} dokumen`);
    } catch (e) {
      console.error(`❌ Gagal commit batch:`, e.message);
      errors.push({ id: `batch-${Math.floor(i / BATCH_SIZE) + 1}`, reason: e.message });
    }
  }

  // 5. Ringkasan
  console.log("\n" + "=".repeat(60));
  console.log("RINGKASAN IMPORT");
  console.log("=".repeat(60));
  console.log(`✅ Berhasil diimport : ${successCount} dokumen`);
  if (errorCount > 0) {
    console.log(`❌ Gagal / dilewati : ${errorCount} dokumen`);
    console.log("\nDetail error:");
    errors.forEach(e => console.log(`  - [${e.id}] ${e.reason}`));
  }
  console.log(`\n🎉 Import selesai! Cek Firestore Console:`);
  console.log(`   https://console.firebase.google.com/project/dialogika-co/firestore`);
}

main().catch(err => {
  console.error("\n❌ Error tidak terduga:", err);
  process.exit(1);
});
