import { describe, expect, it } from "vitest";
import { validateSource } from "./data.js";

const row = { date: "2026-01-01", service: "one", region: "west", requests: 10, errors: 2, p95_ms: null, cost_usd: -1 };

describe("validateSource", () => {
  it("keeps valid requests and errors even when cost is negative, and preserves missing latency", () => {
    const result = validateSource([row]);
    expect(result.records[0]?.record).toEqual(row);
    expect(result.invalid).toEqual([]);
  });

  it("reports malformed rows with their zero-based source positions", () => {
    const result = validateSource([row, { ...row, requests: -1 }]);
    expect(result.invalid.map(({ sourceIndex }) => sourceIndex)).toEqual([1]);
    expect(result.invalid[0]?.source).toEqual({ ...row, requests: -1 });
  });

  it("rejects a non-array source", () => {
    expect(() => validateSource({})).toThrow("Source data must be an array");
  });
});