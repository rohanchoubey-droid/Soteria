# 🔥 Soteria (sGTM + Firestore + Google Sheets) Implementation

This repository documents a complete **Value-Based Bidding (Soteria)** setup using:

- 📊 Google Sheets (source of truth)
- ⚙️ Apps Script (data pipeline)
- ☁️ Cloud Functions (API layer)
- 🗄️ Firestore (secure storage)
- 🌐 Server-side Google Tag Manager (sGTM)
- 📈 Google Analytics / Ads (conversion tracking)

---

# 🎯 Architecture Overview

```

Google Sheets
↓
Apps Script (Batch + Retry)
↓
Cloud Function (HTTP)
↓
Firestore (products collection)
↓
sGTM (Transformation + Lookup)
↓
GA4 / Google Ads (Profit-based value)

```

---

# 🧱 Data Structure

## Google Sheet

**Tab Name:**
```

SKU level data for Soteria

```

**Columns:**
```

sku | NET PROFIT

```

---

## Firestore

**Collection:**
```

products

```

**Document ID:**
```

Sanitized SKU ( / → _ )

````

**Document Example:**
```json
{
  "net_profit": 120.50
}
````

---

# ⚙️ Apps Script (Data Pipeline)

## ✅ Responsibilities

* Read Google Sheet
* Clean SKU (`/ → _`)
* Convert profit to double
* Batch processing (50 → retry 10 → fallback 1)
* Retry failed batches
* Prevent duplicates (idempotent writes)

---

## ▶️ Run Script

1. Open Google Sheet
2. Go to `Extensions → Apps Script`
3. Run:

```
syncToFirestore
```

---

## ⏰ Automation

Set trigger:

```
Time-driven → Every 1 hour
```

---

# ☁️ Cloud Function

## Purpose

* Accept batch payload
* Write/update Firestore documents

---

## Deployment Example

```bash
gcloud functions deploy firestore_writer \
  --gen2 \
  --runtime python311 \
  --region us-east1 \
  --source . \
  --entry-point firestore_writer \
  --trigger-http \
  --allow-unauthenticated \
  --timeout=540 \
  --memory=1Gi \
  --max-instances=20 \
  --min-instances=1
```

---

## Behavior

* Uses `sku` as document ID
* `.set()` ensures:

  * ✅ Updates existing docs
  * ❌ No duplicates

---

# 🗄️ Firestore

## Rules (Recommended)

Restrict access to service account:

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /products/{docId} {
      allow read, write: if request.auth != null;
    }
  }
}
```

---

## Important Notes

* Always use `(default)` database
* Do NOT use `/` in document IDs

---

# 🌐 sGTM Setup (Soteria Core)

---

## 🔁 Transformation (CRITICAL)

### Type:

```
Augment Event
```

### Target:

```
ecommerce.items
```

---

## 🧠 Template Logic

Sanitize SKU:

```javascript
const items = (data.ecommerce && data.ecommerce.items) || [];

let output = [];

for (let i = 0; i < items.length; i++) {
  let item = items[i];

  if (!item || !item.item_sku) {
    output.push(item);
    continue;
  }

  let sku = item.item_sku.toString().trim();

  // sanitize (NO regex)
  sku = sku.split("/").join("_");
  sku = sku.split(" ").join("_");

  let newItem = {};

  for (let key in item) {
    if (item.hasOwnProperty(key)) {
      newItem[key] = item[key];
    }
  }

  newItem.item_sku = sku;

  output.push(newItem);
}

return output;
```

---

## 🔍 Firestore Variable

| Field       | Value        |
| ----------- | ------------ |
| Collection  | `products`   |
| ID Field    | `item_sku`   |
| Value Field | `net_profit` |

---

# 📊 GA4 / Ads Setup

Replace:

```
value = revenue
```

With:

```
value = profit (Firestore)
```

---

# 🔄 Data Matching Rule (CRITICAL)

All must match exactly:

| Layer       | Value          |
| ----------- | -------------- |
| Sheet       | PUM-513/1-BG18 |
| Apps Script | PUM-513_1-BG18 |
| Firestore   | PUM-513_1-BG18 |
| sGTM        | PUM-513_1-BG18 |

---

# ⚠️ Common Issues

---

## ❌ items []

**Fix:**

```
Use ecommerce.items instead of items
```

---

## ❌ Profit null

**Fix:**

* Check column name: `NET PROFIT`
* Ensure numeric values

---

## ❌ Firestore lookup fails

**Fix:**

* SKU mismatch
* Missing transformation

---

## ❌ 500 Errors

**Fix:**

* Batching already implemented
* Retry logic enabled

---

# 👨‍💼 Operational Guide (For Team)

---

## Daily Workflow

```
Sheet updated → Script runs → Firestore updated → sGTM uses latest data
```

---

## Manual Run (If Needed)

1. Open Sheet
2. Apps Script
3. Run `syncToFirestore`

---

## Check Logs

Look for:

```
TOTAL SENT
RETRY SENT
FAILED
```

---

## Expected

```
FAILED < 10
```

---

## If Issues

* Check SKU format
* Check profit values
* Re-run script (safe)

---

# 🔁 Idempotency

This system is **safe to run multiple times**

```
✔ No duplicates
✔ Only updates
```

---

# 🚀 Features

* ✅ Secure profit storage
* ✅ Real-time enrichment (Soteria)
* ✅ Scalable batching
* ✅ Retry + fallback logic
* ✅ Server-side transformation
* ✅ GA4 value-based bidding ready

---

# 🔥 Future Improvements

* ⚡ sGTM caching (reduce Firestore reads)
* 📉 Cost optimization
* 📊 Monitoring dashboard
* 🔄 Delete sync support

---

# 🧠 Key Takeaway

This setup enables:

```
Profit-based bidding without exposing sensitive data on frontend
```

---

# 📜 License

MIT (or as applicable)

---

# 🙌 Credits

* Google Soteria Architecture
* sGTM + Firestore integration
