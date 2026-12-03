import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { SourceRecord } from "@service-dashboard/contracts";

export async function loadSource(filePath = fileURLToPath(new URL("../../../data/service-usage.json", import.meta.url))): Promise<unknown> {
  const contents = await readFile(filePath, "utf8");
  return JSON.parse(contents) as unknown;
}

export interface IndexedRecord {
  sourceIndex: number;
  source: unknown;
  record: SourceRecord;
}

export interface ValidationResult {
  records: IndexedRecord[];
  invalid: Array<{ sourceIndex: number; source: unknown; message: string }>;
}

export function validateSource(value: unknown): ValidationResult {
  if (!Array.isArray(value)) throw new TypeError("Source data must be an array");
  const records: IndexedRecord[] = [];
  const invalid: ValidationResult["invalid"] = [];
  value.forEach((source: unknown, sourceIndex: number) => {
    const record = parseRecord(source);
    if (record === null) invalid.push({ sourceIndex, source, message: "Record is missing valid required fields" });
    else records.push({ sourceIndex, source, record });
  });
  return { records, invalid };
}

function parseRecord(value: unknown): SourceRecord | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const date = row.date;
  const validDate = isValidDate(date);
  if (!validDate || typeof row.service !== "string" || row.service.length === 0 || typeof row.region !== "string" || row.region.length === 0 || !isNonNegativeInteger(row.requests) || !isNonNegativeInteger(row.errors) || row.errors > row.requests || !(row.p95_ms === null || (typeof row.p95_ms === "number" && Number.isFinite(row.p95_ms) && row.p95_ms >= 0)) || typeof row.cost_usd !== "number" || !Number.isFinite(row.cost_usd)) return null;
  return { date, service: row.service, region: row.region, requests: row.requests, errors: row.errors, p95_ms: row.p95_ms, cost_usd: row.cost_usd };
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}