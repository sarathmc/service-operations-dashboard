import { describe, expect, it } from "vitest";
import { analyzeSource } from "./analysis.js";
import { validateSource } from "./data.js";

const row = { date: "2026-01-01", service: "payments-api", region: "west", requests: 100, errors: 5, p95_ms: null, cost_usd: 2.35 };

describe("analyzeSource", () => {
  it("excludes exact repeated copies from metrics and retains all source indexes", () => {
    const result = analyzeSource(validateSource([row, row]), 2);
    expect(result.dashboard.totals.requests).toBe(100);
    expect(result.quality.excludedDuplicateCount).toBe(1);
    expect(result.quality.issues.find(({ type }) => type === "exact-duplicate")?.sourceIndexes).toEqual([0, 1]);
  });

  it("does not collapse different full-source records with matching known fields", () => {
    const result = analyzeSource(validateSource([row, { ...row, note: "extra" }]), 2);
    expect(result.dashboard.totals.requests).toBe(200);
    expect(result.quality.excludedDuplicateCount).toBe(0);
  });

  it("keeps exact service casing distinct, warns about possible alias, and excludes only bad cost", () => {
    const result = analyzeSource(validateSource([row, { ...row, service: "Payments-API", date: "2026-01-02", cost_usd: -5 }]), 2);
    expect(result.dashboard.services.map(({ service }) => service).sort()).toEqual(["Payments-API", "payments-api"]);
    expect(result.dashboard.totals.requests).toBe(200);
    expect(result.dashboard.totals.costCents).toBe(235);
    expect(result.quality.issues.some(({ type }) => type === "service-alias")).toBe(true);
    expect(result.quality.issues.find(({ type }) => type === "invalid-cost")?.sourceIndexes).toEqual([1]);
    expect(result.dashboard.services.every(({ averageP95Ms }) => averageP95Ms === null)).toBe(true);
  });

  it("uses the eight-service coverage roster as an explicitly provisional assumption", () => {
    const result = analyzeSource(validateSource([row]), 1);
    expect(result.dashboard.coverageAssumption).toEqual({ expectedServices: 8, isBusinessContract: false });
    expect(result.dashboard.coverage.missing).toHaveLength(7);
  });

  it("returns daily weighted trends and highest observed latency without averaging percentiles", () => {
    const result = analyzeSource(validateSource([
      { ...row, requests: 100, errors: 10, p95_ms: 20, cost_usd: 1.01 },
      { ...row, service: "search", region: "east", requests: 300, errors: 3, p95_ms: 80, cost_usd: 2.02 },
      { ...row, date: "2026-01-02", requests: 100, errors: 0, p95_ms: null, cost_usd: -1 }
    ]), 3);

    expect(result.dashboard.dailyTrends).toEqual([
      { date: "2026-01-01", requests: 400, errors: 13, errorRate: 13 / 400, costCents: 303, costUsd: 3.03, highestObservedP95Ms: 80 },
      { date: "2026-01-02", requests: 100, errors: 0, errorRate: 0, costCents: null, costUsd: null, highestObservedP95Ms: null }
    ]);
    expect(result.dashboard.highestObservedDailyP95Ms).toBe(80);
    expect(result.dashboard.services.find(({ service }) => service === "search")?.highestObservedP95Ms).toBe(80);
    expect(result.dashboard.totals.requests).toBe(500);
    expect(result.dashboard.totals.costCents).toBe(303);
  });
});