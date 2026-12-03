import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
import { loadSource } from "./data.js";

const rows = [{ date: "2026-01-01", service: "payments-api", region: "west", requests: 100, errors: 1, p95_ms: 10, cost_usd: 2.35 }];

describe("API", () => {
  it("returns typed dashboard and quality summaries", async () => {
    const app = createApp(async () => rows);
    const dashboard = await request(app).get("/api/dashboard").expect(200);
    expect(dashboard.body.totals).toMatchObject({ requests: 100, costCents: 235, costUsd: 2.35 });
    expect(dashboard.body.dailyTrends).toEqual([{ date: "2026-01-01", requests: 100, errors: 1, errorRate: 0.01, costCents: 235, costUsd: 2.35, highestObservedP95Ms: 10 }]);
    expect(dashboard.body.highestObservedDailyP95Ms).toBe(10);
    expect(dashboard.body.coverageAssumption.isBusinessContract).toBe(false);
    const quality = await request(app).get("/api/quality").expect(200);
    expect(quality.body).toMatchObject({ sourceRecordCount: 1, sourceIndexBase: 0 });
  });

  it("validates filters and matches exact service identifiers", async () => {
    const app = createApp(async () => rows);
    await request(app).get("/api/dashboard?from=bad").expect(400).expect(({ body }) => expect(body.error.code).toBe("INVALID_QUERY"));
    await request(app).get("/api/dashboard?from=2026-02-31").expect(400);
    await request(app).get("/api/dashboard?from=2026-01-02&to=2026-01-01").expect(400);
    await request(app).get("/api/dashboard?service=Payments-API").expect(400).expect(({ body }) => expect(body.error).toEqual({ code: "INVALID_QUERY", message: "service must match an exact service identifier in the source data." }));
    const response = await request(app).get("/api/dashboard?service=payments-api&from=2026-01-01&to=2026-01-01").expect(200);
    expect(response.body.totals.requests).toBe(100);
    const empty = await request(app).get("/api/dashboard?from=2026-01-02").expect(200);
    expect(empty.body.services).toEqual([]);
    expect(empty.body.totals.errorRate).toBeNull();
    expect(empty.body.dateRange).toEqual({ from: null, to: null });
  });

  it("loads static source data only once across dashboard and quality requests", async () => {
    const loader = vi.fn(async () => rows);
    const app = createApp(loader);
    await request(app).get("/api/dashboard").expect(200);
    await request(app).get("/api/quality").expect(200);
    await request(app).get("/api/dashboard").expect(200);
    expect(loader).toHaveBeenCalledOnce();
  });

  it("allows only the configured frontend origin through CORS", async () => {
    vi.stubEnv("FRONTEND_ORIGIN", "https://dashboard.example.com");
    const app = createApp(async () => rows);
    await request(app).get("/api/health").set("Origin", "https://dashboard.example.com").expect(200).expect("Access-Control-Allow-Origin", "https://dashboard.example.com");
    await request(app).options("/api/health").set("Origin", "https://dashboard.example.com").expect(204).expect("Access-Control-Allow-Methods", "GET, OPTIONS");
    await request(app).get("/api/health").set("Origin", "https://untrusted.example.com").expect(200).expect(({ headers }) => expect(headers["access-control-allow-origin"]).toBeUndefined());
    await request(app).options("/api/health").set("Origin", "https://untrusted.example.com").expect(403);
    vi.unstubAllEnvs();
  });

  it("loads and analyzes the unchanged project source data", async () => {
    const app = createApp(loadSource);
    const dashboard = await request(app).get("/api/dashboard").expect(200);
    const quality = await request(app).get("/api/quality").expect(200);
    expect(dashboard.body.totals.requests).toBeGreaterThan(0);
    expect(quality.body.sourceRecordCount).toBeGreaterThan(0);
    expect(quality.body.excludedDuplicateCount).toBe(1);
    expect(quality.body.issues.some((issue: { type: string }) => issue.type === "service-alias")).toBe(true);
    expect(quality.body.issues.find((issue: { type: string }) => issue.type === "invalid-cost")?.sourceIndexes).toEqual([66]);
  });

  it("returns a safe error response without leaking loader details", async () => {
    const app = createApp(async () => { throw new Error("private filesystem path"); });
    const response = await request(app).get("/api/dashboard").expect(500);
    expect(response.body.error).toEqual({ code: "INTERNAL_ERROR", message: "The request could not be completed." });
    expect(JSON.stringify(response.body)).not.toContain("private filesystem path");
  });
});