# Service Operations Dashboard

A read-only operations overview backed by `data/service-usage.json`. It summarizes service requests, weighted error rates, valid reported costs, observed daily p95 measurements, service-level comparisons, and source-data quality so an operations lead can prioritize investigation without implying unsupported targets or causes.

## Product features

- Four executive metrics: total requests, weighted error rate, valid cost in USD, and highest observed daily p95 latency.
- Daily request, weighted-error-rate, valid-cost, and observed-p95 trends, with an expandable exact-value data table for assistive technology and narrow-screen access.
- Inclusive date filtering and exact service selection; all displayed aggregates and trends come from the API.
- Service comparison ranked by observed error rate, with factual error-presence signals rather than assumed severity thresholds.
- Source-quality findings with original rows, zero-based source array positions, duplicate counts, missing measurements, invalid costs, and case-sensitive identifier warnings.
- Responsive loading, error, empty, and missing-data states; keyboard skip navigation, labeled filters, visible focus, semantic tables, and reduced-motion support.

## Architecture

```mermaid
flowchart LR
  JSON["data/service-usage.json"] --> API["Node.js / Express API\nvalidation · quality · aggregation"]
  API --> CONTRACTS["Shared TypeScript contracts"]
  CONTRACTS --> API
  CONTRACTS --> WEB["Angular standalone dashboard"]
  API --> WEB
```

The npm workspace contains `apps/api` (Node.js, TypeScript, Express), `apps/web` (Angular standalone, strict TypeScript), and `packages/contracts` (shared API types). The API loads the static JSON relative to its module, validates without mutating it, and performs server-side filtering and aggregation. The Angular development server proxies `/api` to the API.

No database is needed for this assessment: the only source is a small, static JSON file, and the dashboard is read-only. Adding persistence would create operational and migration costs without a current write workflow or query requirement.

## Prerequisites

- Node.js 26 or newer (`engines` requirement `>=26.0.0`)
- npm 11 or newer

## Install and run (Windows PowerShell)

From the project root:

```powershell
npm install
npm run dev
```

Open `http://localhost:4200`. This starts the API on `http://localhost:3000` and the Angular development server on port `4200`; the frontend dev proxy forwards `/api` requests to the API. Stop both with `Ctrl+C`. To run only the API, use `npm run dev --workspace=@service-dashboard/api`.

## API endpoints

- `GET /api/health` — returns `{ "status": "ok" }`.
- `GET /api/dashboard` — returns totals, service summaries, date range, coverage, daily trends, and highest observed daily p95. Optional query parameters: `service`, `from`, `to`; date format is `YYYY-MM-DD` and bounds are inclusive. Unknown exact service IDs, invalid dates, and reversed date ranges return HTTP 400.
- `GET /api/quality` — returns source/included/duplicate counts and findings with original rows and zero-based positions.

`/api/dashboard` returns the filtered totals, per-service summaries, and one `dailyTrends` entry for each included date; each daily entry contains `requests`, `errors`, weighted `errorRate`, `costCents`, `costUsd`, and nullable `highestObservedP95Ms`. `highestObservedDailyP95Ms` is the maximum available daily measurement or `null`. API errors use `{ "error": { "code": "...", "message": "..." } }`; internal exception details are not exposed.

Live source-backed response excerpts captured during verification (values are specific to the current dataset):

```json
{
  "totals": { "requests": 44817354, "errors": 168255, "costCents": 1686028, "costUsd": 16860.28 },
  "dailyTrends": [
    { "date": "2026-10-01", "requests": 1683950, "errors": 5292, "errorRate": 0.003142611122658036, "costCents": 63658, "costUsd": 636.58, "highestObservedP95Ms": 1020 }
  ],
  "highestObservedDailyP95Ms": 1389
}
```

For `GET /api/dashboard?from=2026-10-01&to=2026-10-01&service=payments-api`, verification returned 96,720 requests, 434 errors, a weighted error rate of `0.004487179487179487`, and `9,834` cents cost for the exact `payments-api` identifier.

## Data assumptions and calculation methodology

- The source contains 241 records; exact duplicate records are detected using all source fields and only repeated copies are excluded, yielding 240 included records. Original source rows and every duplicate position remain in quality findings.
- `Payments-API` and `payments-api` are distinct exact identifiers. Their potential alias is a data-quality warning, not an automatic merge.
- Eight expected services is a provisional assessment assumption, not a confirmed business contract. Coverage is filter-scoped; source-quality findings describe the full dataset.
- Error rate is total errors divided by total requests. Daily rates are weighted using the same ratio, not averaged from row rates.
- Costs are rounded to integer cents per source measurement before aggregation. Negative cost removes only that cost measurement; request and error values remain included.
- Missing p95 remains `null`. Daily and service latency displays use the highest observed input measurement; no fleet-wide p95 is calculated by averaging percentiles.
- Quality findings display source positions as zero-based array indexes. The original source JSON is never rewritten or silently repaired.

## Test and production build

```powershell
npm test
npm run build
```

`npm test` runs API unit/integration tests and Angular behavior tests. `npm run build` builds the contracts, API, and production Angular app.

## Accessibility, performance, and limitations

The interface uses semantic landmarks and heading order, labeled native filters, a skip link, visible focus indicators, chart names and exact-value tables, non-color status text, responsive table scrolling, and reduced-motion handling. These are implementation practices, not a WCAG conformance certification. Automated browser visual checks and assistive-technology testing have not been performed; browser automation was not available during the audit. Run the application and manually inspect desktop, tablet, and 320px mobile widths, keyboard navigation, filters, and browser console.

The API reads and validates the source once per app instance; the Angular service caches the quality response and requests updated aggregates when filters change. Daily charts are native SVG and have no chart-library dependency. No historical comparison baseline, severity target, alerting, persistence, authentication, deployment configuration, or confirmed business roster is supplied by the assessment data.

The Angular proxy is development-only. For production, serve the built frontend statically and route `/api` to the Node service behind the intended network boundary; configure TLS, host/origin policy, and process supervision in the deployment platform. The API defaults to port `3000`, overridable with `PORT`.

Potential follow-up work, if the assessment scope expands, includes confirming the authoritative service roster and operational thresholds with stakeholders, adding trusted historical comparison windows and alerting, and defining authentication/authorization for any hosted deployment. A database becomes relevant only if the source becomes dynamic or users need persisted workflows.

## Submission checklist

1. Run `npm test` and `npm run build` locally.
2. Run `npm run dev` and inspect the dashboard at desktop and mobile widths; verify filters, keyboard focus, and the browser console.
3. Review the final source and configuration for assessment-specific requirements.
4. Only after explicit repository-setup approval, create a private repository; inspect ignored/generated files and the staged diff, and confirm dataset/license terms before any push.
5. Do not publish or deploy without explicit approval.