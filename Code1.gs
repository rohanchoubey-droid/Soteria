function syncToFirestore() {
  const url = "https://us-east1-gtm-k3593dn6-ytuyn.cloudfunctions.net/firestore_writer";

  const sheet = SpreadsheetApp.getActiveSpreadsheet()
    .getSheetByName("SKU level data for Soteria");

  const data = sheet.getDataRange().getValues();
  const headers = data[0];

  const skuIndex = headers.findIndex(h => h.toString().trim().toLowerCase() === "sku");
  const profitIndex = headers.findIndex(h => h.toString().trim().toLowerCase() === "netprofit");

  let allRows = [];
  let totalSkipped = 0;

  // ── CLEAN DATA ─────────────────────────────────────────────
  for (let j = 1; j < data.length; j++) {
    const rawSku = data[j][skuIndex];
    const rawProfit = data[j][profitIndex];

    const sku = rawSku ? rawSku.toString().trim() : "";

    let cleanedProfit = rawProfit;
    if (typeof cleanedProfit === "string") {
      cleanedProfit = cleanedProfit.replace(/,/g, "").replace(/[₹$€£¥]/g, "").trim();
    }

    const numericProfit = Number(cleanedProfit);

    if (!sku || isNaN(numericProfit)) {
      totalSkipped++;
      continue;
    }

    allRows.push({
      sku: sku.replace(/\//g, "_"),
      net_profit: parseFloat((Math.round(numericProfit * 100) / 100).toFixed(2))
    });
  }

  Logger.log(`✅ Clean rows: ${allRows.length} | Skipped: ${totalSkipped}`);

  // ── PRIMARY BATCHING (50) ─────────────────────────────────
  const PRIMARY_BATCH = 50;
  let failedBatches = [];
  let totalSent = 0;
  let batchNumber = 1;

  for (let i = 0; i < allRows.length; i += PRIMARY_BATCH) {
    const batch = allRows.slice(i, i + PRIMARY_BATCH);

    Logger.log(`🚀 Batch #${batchNumber} size: ${batch.length}`);

    const result = sendBatch(url, batch, batchNumber);

    if (result.success) {
      totalSent += batch.length;
      Logger.log(`✅ Batch #${batchNumber} SUCCESS`);
    } else {
      Logger.log(`❌ Batch #${batchNumber} FAILED → queued for retry`);
      failedBatches.push(batch);
    }

    batchNumber++;
    Utilities.sleep(1000);
  }

  // ── RETRY FAILED BATCHES IN SMALLER CHUNKS (10) ───────────
  Logger.log(`\n🔁 RETRYING FAILED BATCHES...`);

  const RETRY_BATCH = 10;
  let retrySent = 0;
  let permanentlyFailed = [];

  for (let b = 0; b < failedBatches.length; b++) {
    const failedBatch = failedBatches[b];

    Logger.log(`⚠️ Retrying failed batch group #${b + 1}`);

    for (let i = 0; i < failedBatch.length; i += RETRY_BATCH) {
      const retryBatch = failedBatch.slice(i, i + RETRY_BATCH);

      const retryResult = sendBatch(url, retryBatch, `retry-${b + 1}-${i}`);

      if (retryResult.success) {
        retrySent += retryBatch.length;
        Logger.log(`   ✅ Retry success (${retryBatch.length})`);
      } else {
        Logger.log(`   ❌ Retry failed → fallback row mode`);

        // FINAL fallback → row by row
        for (let row of retryBatch) {
          const single = sendBatch(url, [row], "final");

          if (single.success) {
            retrySent++;
          } else {
            permanentlyFailed.push(row.sku);
            Logger.log(`      ❌ Permanent fail → ${row.sku}`);
          }

          Utilities.sleep(200);
        }
      }

      Utilities.sleep(500);
    }
  }

  // ── FINAL SUMMARY ─────────────────────────────────────────
  Logger.log("\n====================================");
  Logger.log(`🎯 TOTAL SENT (initial): ${totalSent}`);
  Logger.log(`🔁 RETRY SENT         : ${retrySent}`);
  Logger.log(`⚠️ SKIPPED            : ${totalSkipped}`);
  Logger.log(`❌ PERMANENT FAIL     : ${permanentlyFailed.length}`);

  if (permanentlyFailed.length > 0) {
    Logger.log("Failed SKUs: " + permanentlyFailed.join(", "));
  }

  Logger.log("✅ SYNC COMPLETE");
}


// ── Helper: send one batch with retries ──────────────────────────────────────
function sendBatch(url, payload, batchNumber) {
  const maxRetries = 3;
  let retries = maxRetries;
  let lastError = "";
  let lastBody  = "";
  let lastCode  = null;

  while (retries > 0) {
    let response;
    try {
      response = UrlFetchApp.fetch(url, {
        method          : "post",
        contentType     : "application/json",
        payload         : JSON.stringify(payload),
        muteHttpExceptions: true   // ← lets us read 4xx/5xx instead of throwing
      });

      lastCode = response.getResponseCode();
      lastBody = response.getContentText();

      Logger.log(`   📬 Attempt ${maxRetries - retries + 1} → HTTP ${lastCode} | Body: ${lastBody.substring(0, 400)}`);

      if (lastCode === 200) {
        return { success: true };
      }

      // Non-200: log and retry
      lastError = `HTTP ${lastCode}`;
      retries--;

      if (retries > 0) {
        Logger.log(`   ♻️  Retrying... (${retries} left)`);
        Utilities.sleep(1500);
      }

    } catch (e) {
      // Network-level error (DNS, timeout, etc.)
      lastError = e.message;
      lastBody  = "(no response — network error)";
      retries--;

      Logger.log(`   ⚠️  Network error: ${e.message} | Retries left: ${retries}`);

      if (retries > 0) {
        Utilities.sleep(1500);
      }
    }
  }

  return {
    success : false,
    error   : lastError,
    httpCode: lastCode,
    body    : lastBody
  };
}
