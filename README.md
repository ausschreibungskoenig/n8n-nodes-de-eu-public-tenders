# n8n-nodes-de-eu-public-tenders

Official **n8n Community Node** for fetching live **German Public Tenders (Öffentliche Ausschreibungen)** from **`oeffentlichevergabe.de` (CC0 1.0)** and **EU TED v3 (Germany)** directly inside your n8n workflows — with real **eForms submission deadlines (`BT-131` / `BT-1311`)**, industry CPV presets, cross-source deduplication, and **AI Agent Tool support (`usableAsTool: true`)**.

Powered by the HTTP-first Apify Actor: **[German & EU Public Tenders Extractor (`ausschreibungskoenig/de-eu-public-tenders-extractor`)](https://apify.com/ausschreibungskoenig/de-eu-public-tenders-extractor)**.

---

## Key Features

- **Official Open Data Sources (No Scraping Fragility):**
  - **Bund (`oeffentlichevergabe.de`, CC0 1.0 Universal):** Official daily OCDS 1.1 exports automatically enriched with real submission & participation deadlines from official **eForms-DE XML** (~99.7% deadline coverage).
  - **EU TED Search API v3 (`ted.europa.eu`):** Active EU-threshold competition notices for Germany (`buyer-country = DEU`).
- **Cross-Source Deduplication:** Identical tenders published simultaneously on `oeffentlichevergabe.de` and `ted.europa.eu` are deduplicated automatically.
- **Built-in German Industry Presets (Branchen-Vorauswahl):**
  - **IT, Software, Cloud & KI** (`CPV 72, 48`)
  - **Bau, Architektur & Ingenieurwesen** (`CPV 45, 71`)
  - **Beratung, Recht, Audit & Sicherheit** (`CPV 79`)
  - **Reinigung, Facility & Entsorgung** (`CPV 90`)
  - **Medizin, Pharma & Labor** (`CPV 33, 85`)
  - Or **Custom CPV Prefixes** + **Keywords** + **Region / NUTS Code** + **Only Open Deadlines**.
- **Zero-Silent-Failure Pricing Guarantee:** The underlying Apify Pay-Per-Event Actor charges strictly per Zod-validated, deduplicated tender record (`$0.00` on empty results or upstream API errors) and respects your `maxResults` cap **before** billing.
- **Table- & CRM-Ready Output:** Optionally flattens arrays into `cpvCodesText`, `primaryCpv`, `nutsCodesText`, and `primaryDocumentUrl` so items drop straight into **Google Sheets, Airtable, HubSpot, Pipedrive, Notion, Slack, or Email**.
- **AI Agent Tool Ready:** Marked `usableAsTool: true`, so n8n AI Agents can query live German & EU public tenders dynamically.

---

## Installation in n8n

### Option 1: Via n8n UI (Recommended)
1. Open your n8n instance and go to **Settings → Community Nodes**.
2. Click **Install a community node**.
3. Enter:
   ```text
   n8n-nodes-de-eu-public-tenders
   ```
4. Accept the prompt and click **Install**.

### Option 2: Self-Hosted npm / Docker
```bash
npm install n8n-nodes-de-eu-public-tenders
```

---

## Credentials Setup (Takes 30 Seconds)

1. Create or open your [Apify account](https://apify.com/ausschreibungskoenig/de-eu-public-tenders-extractor) (includes free monthly credits to test).
2. Copy your **Personal API Token** from **[Apify Console → Settings → API & Integrations](https://console.apify.com/settings/integrations)**.
3. In n8n, create a new credential of type **Apify API (DE & EU Public Tenders)**, paste your token, and click **Test** (verifies against `GET https://api.apify.com/v2/users/me`).

---

## Ready-to-Import n8n Workflow Templates

Two complete, import-ready JSON workflows are included in the [`templates/`](./templates) folder:

1. **`templates/01-daily-it-tenders-alert.json`** — Weekday 08:00 (`Europe/Berlin`) IT & Software tender radar (`CPV 72, 48` + keywords `Software, Cloud, KI, Cyber, NIS2, Barrierefreiheit`) → formatted German digest to **Slack** & **Email** (only sends when matching tenders exist).
2. **`templates/02-tenders-to-google-sheets.json`** — Daily 07:30 automated procurement pipeline → idempotent `appendOrUpdate` upsert into a **Google Sheets CRM** matched by `id` (zero duplicate rows).

*To import in n8n: Open a workflow → menu (`...`) → **Import from File** → pick either JSON file → assign your Apify credential.*

---

## Example Output Item

```json
{
  "id": "21615b94-3d13-4b93-ad49-6f234020121d-01",
  "source": "bund-oeffentlichevergabe",
  "title": "Wartungsverlängerungen Netapp und Webscale Lizenz Storage GRID",
  "buyerName": "Phoenics.IT GmbH",
  "cpvCodes": ["50312100"],
  "cpvCodesText": "50312100",
  "primaryCpv": "50312100",
  "region": "30559 Hannover (DE254)",
  "nutsCodes": ["DE254"],
  "nutsCodesText": "DE254",
  "primaryNuts": "DE254",
  "publicationDate": "2026-12-24",
  "submissionDeadline": "2026-12-28T12:00:00+01:00",
  "deadlineType": "submission",
  "estimatedValue": 338000,
  "currency": "EUR",
  "noticeUrl": "https://oeffentlichevergabe.de/ui/de/notices/21615b94-3d13-4b93-ad49-6f234020121d",
  "primaryDocumentUrl": "https://bieterzugang.deutsche-evergabe.de/evergabe.bieter/api/supplier/external/deeplink/subproject/b0d8767f-91b1-4456-b4f2-00922a93e2a6",
  "license": "CC0 1.0 Universal (https://opendefinition.org/licenses/cc-zero/) – Quelle: Bekanntmachungsservice (oeffentlichevergabe.de)"
}
```

---

## Local Development & Verification

```bash
npm install
npm test              # Unit tests (payload builder, presets, continueOnFail, templates)
npm run build         # Strict TypeScript build + copy SVG icon & codex JSON to dist/
npm pack --dry-run    # Inspect exact npm package contents
```

---

## Data Licenses & Legal Attribution

- **German Federal Procurement Portal (`oeffentlichevergabe.de`):** **CC0 1.0 Universal (Public Domain)** — Source: *Bekanntmachungsservice (`oeffentlichevergabe.de`)*.
- **EU TED (`ted.europa.eu`):** **EU Open Data / TED Reuse** — *© European Union (`https://ted.europa.eu`)*.
- Every returned n8n item retains its official `license` string and `noticeUrl`.

---

## Quick API Reference (oeffentlichevergabe.de CC0 + EU TED v3)

Developers searching for **`oeffentlichevergabe.de API`**, **`eForms BT-131 deadline parser`**, or **`EU TED v3 IPv6 timeout fix`**:

### Known Pitfalls Solved Automatically by This Actor
- **Missing deadlines in OCDS:** German `ocds.zip` exports omit submission deadlines (`BT-131` / `BT-1311`). Our Actor automatically merges `eforms.zip` XML deadlines in memory (with ZIP-bomb & path-traversal protection).
- **EU TED v3 IPv6 hang:** On some Linux/Docker hosts, `api.ted.europa.eu` stalls over IPv6 — our client enforces IPv4 (`family: 4`).
- **Cross-source deduplication:** Removes duplicate German tenders published on both Bund and EU TED.
- **Same-day HTTP 400:** `pubDay` must be strictly in the past (`Europe/Berlin`).

### Run Directly via `curl` (Managed Apify Cloud — Zero Maintenance)
```bash
curl -X POST "https://api.apify.com/v2/acts/ausschreibungskoenig~de-eu-public-tenders-extractor/run-sync-get-dataset-items?token=YOUR_APIFY_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"sources":["bund","ted"],"cpvPrefixes":["72","48"],"onlyOpen":true,"maxResults":10}'
```

### Use Inside AI Agents (Claude / Cursor / MCP)
Connect via Apify MCP Server: `https://mcp.apify.com/?actors=ausschreibungskoenig/de-eu-public-tenders-extractor`

*Notice: Non-binding research assistance only — always verify deadlines directly on the official source portal.*
