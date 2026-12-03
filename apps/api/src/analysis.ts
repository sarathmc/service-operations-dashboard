import type { DashboardResponse, DailyTrend, QualityIssue, QualityResponse, ServiceSummary, SourceRecord } from "@service-dashboard/contracts";
import type { IndexedRecord, ValidationResult } from "./data.js";

export const EXPECTED_SERVICES = ["auth-api", "payments-api", "search", "notifications", "reports", "media-resize", "web-gateway", "ledger"] as const;

export interface Analysis { dashboard: DashboardResponse; quality: QualityResponse }

export function analyzeSource(validation: ValidationResult, sourceRecordCount: number): Analysis {
  const issues: QualityIssue[] = [];
  const duplicateGroups = findDuplicates(validation.records);
  const duplicateIndexes = new Set<number>();
  for (const group of duplicateGroups) {
    group.slice(1).forEach((entry) => duplicateIndexes.add(entry.sourceIndex));
    issues.push({ type: "exact-duplicate", message: "Exact duplicate records are excluded from aggregate metrics.", sourceIndexes: group.map((entry) => entry.sourceIndex), sourceRecords: group.map((entry) => entry.source) });
  }

  for (const item of validation.invalid) issues.push({ type: "invalid-record", message: item.message, sourceIndexes: [item.sourceIndex], sourceRecords: [item.source] });
  const unique = validation.records.filter((entry) => !duplicateIndexes.has(entry.sourceIndex));
  for (const item of unique) {
    if (item.record.cost_usd < 0) issues.push({ type: "invalid-cost", message: "Negative cost is excluded from cost metrics; other valid metrics are retained.", sourceIndexes: [item.sourceIndex], sourceRecords: [item.source] });
    if (item.record.p95_ms === null) issues.push({ type: "missing-latency", message: "Latency is missing and remains null.", sourceIndexes: [item.sourceIndex], sourceRecords: [item.source] });
  }
  const services = new Set(unique.map(({ record }) => record.service));
  if (services.has("payments-api") && services.has("Payments-API")) issues.push({ type: "service-alias", message: "Case variants payments-api and Payments-API are separate exact identifiers; possible alias requires review.", sourceIndexes: unique.filter(({ record }) => record.service === "payments-api" || record.service === "Payments-API").map(({ sourceIndex }) => sourceIndex) });

  const dashboard = aggregate(unique);
  return { dashboard, quality: { sourceRecordCount, includedRecordCount: unique.length, excludedDuplicateCount: duplicateIndexes.size, issues, sourceIndexBase: 0 } };
}

function findDuplicates(records: IndexedRecord[]): IndexedRecord[][] {
  const groups = new Map<string, IndexedRecord[]>();
  for (const entry of records) {
    const key = canonicalRecord(entry.source);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

function canonicalRecord(source: unknown): string {
  return stableStringify(source);
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function aggregate(entries: IndexedRecord[]): DashboardResponse {
  const byService = new Map<string, SourceRecord[]>();
  entries.forEach(({ record }) => byService.set(record.service, [...(byService.get(record.service) ?? []), record]));
  const serviceSummaries: ServiceSummary[] = [...byService].map(([service, rows]) => {
    const requests = sum(rows.map((row) => row.requests));
    const errors = sum(rows.map((row) => row.errors));
    const validCosts = rows.filter((row) => row.cost_usd >= 0).map((row) => toCents(row.cost_usd));
    const latency = rows.flatMap((row) => row.p95_ms === null ? [] : [row.p95_ms]);
    const costCents = validCosts.length ? sum(validCosts) : null;
    return { service, requests, errors, errorRate: requests === 0 ? null : errors / requests, costCents, costUsd: costCents === null ? null : costCents / 100, averageP95Ms: latency.length ? sum(latency) / latency.length : null, highestObservedP95Ms: latency.length ? Math.max(...latency) : null, records: rows.length };
  }).sort((a, b) => a.service.localeCompare(b.service));
  const allRows = entries.map(({ record }) => record);
  const dailyTrends = aggregateDaily(allRows);
  const requests = sum(serviceSummaries.map((service) => service.requests));
  const errors = sum(serviceSummaries.map((service) => service.errors));
  const costs = allRows.filter((row) => row.cost_usd >= 0).map((row) => toCents(row.cost_usd));
  const costCents = costs.length ? sum(costs) : null;
  const observed = serviceSummaries.map(({ service }) => service);
  const expected = [...EXPECTED_SERVICES];
  const dates = allRows.map(({ date }) => date).sort();
  return {
    generatedAt: new Date().toISOString(),
    coverageAssumption: { expectedServices: EXPECTED_SERVICES.length, isBusinessContract: false },
    coverage: { expected: expected.length, observed: observed.length, missing: expected.filter((service) => !observed.includes(service)), unexpected: observed.filter((service) => !expected.includes(service as typeof EXPECTED_SERVICES[number])) },
    totals: { requests, errors, errorRate: requests === 0 ? null : errors / requests, costCents, costUsd: costCents === null ? null : costCents / 100 },
    services: serviceSummaries,
    dailyTrends,
    highestObservedDailyP95Ms: dailyTrends.reduce<number | null>((highest, day) => day.highestObservedP95Ms === null ? highest : highest === null ? day.highestObservedP95Ms : Math.max(highest, day.highestObservedP95Ms), null),
    dateRange: { from: dates[0] ?? null, to: dates.at(-1) ?? null }
  };
}

function aggregateDaily(rows: SourceRecord[]): DailyTrend[] {
  const byDate = new Map<string, SourceRecord[]>();
  rows.forEach((row) => byDate.set(row.date, [...(byDate.get(row.date) ?? []), row]));
  return [...byDate].sort(([dateA], [dateB]) => dateA.localeCompare(dateB)).map(([date, records]) => {
    const requests = sum(records.map(({ requests }) => requests));
    const errors = sum(records.map(({ errors }) => errors));
    const costs = records.filter(({ cost_usd }) => cost_usd >= 0).map(({ cost_usd }) => toCents(cost_usd));
    const latency = records.flatMap(({ p95_ms }) => p95_ms === null ? [] : [p95_ms]);
    const costCents = costs.length ? sum(costs) : null;
    return { date, requests, errors, errorRate: requests === 0 ? null : errors / requests, costCents, costUsd: costCents === null ? null : costCents / 100, highestObservedP95Ms: latency.length ? Math.max(...latency) : null };
  });
}

function toCents(dollars: number): number { return Math.round(dollars * 100); }
function sum(values: number[]): number { return values.reduce((total, value) => total + value, 0); }