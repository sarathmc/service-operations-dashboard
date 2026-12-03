import express, { type ErrorRequestHandler } from "express";
import type { ApiError, DashboardResponse, QualityResponse } from "@service-dashboard/contracts";
import { analyzeSource } from "./analysis.js";
import { loadSource, validateSource } from "./data.js";

export type SourceLoader = () => Promise<unknown>;

export function createApp(sourceLoader: SourceLoader = loadSource) {
  const app = express();
  let sourcePromise: Promise<unknown> | undefined;
  const getSource = () => sourcePromise ??= sourceLoader();
  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const origin = request.get("Origin");
    const allowedOrigin = process.env.FRONTEND_ORIGIN;
    if (origin && allowedOrigin && origin === allowedOrigin) {
      response.set("Access-Control-Allow-Origin", allowedOrigin);
      response.vary("Origin");
      if (request.method === "OPTIONS") {
        response.set("Access-Control-Allow-Methods", "GET, OPTIONS");
        response.set("Access-Control-Allow-Headers", "Content-Type");
        return response.sendStatus(204);
      }
    } else if (request.method === "OPTIONS") {
      return response.sendStatus(origin ? 403 : 204);
    }
    return next();
  });
  app.get("/api/health", (_request, response) => response.json({ status: "ok" }));
  app.get("/api/dashboard", async (request, response, next) => {
    try {
      const filters = parseFilters(request.query);
      if (!filters.ok) return response.status(400).json({ error: { code: "INVALID_QUERY", message: filters.message } } satisfies ApiError);
      const source = await getSource();
      const validation = validateSource(source);
      if (filters.service && !validation.records.some(({ record }) => record.service === filters.service)) return response.status(400).json({ error: { code: "INVALID_QUERY", message: "service must match an exact service identifier in the source data." } } satisfies ApiError);
      const filtered = validation.records.filter(({ record }) => (!filters.from || record.date >= filters.from) && (!filters.to || record.date <= filters.to) && (!filters.service || record.service === filters.service));
      const analysis = analyzeSource({ records: filtered, invalid: validation.invalid }, (source as unknown[]).length);
      const result: DashboardResponse = analysis.dashboard;
      return response.json(result);
    } catch (error) { return next(error); }
  });
  app.get("/api/quality", async (_request, response, next) => {
    try {
      const source = await getSource();
      const validation = validateSource(source);
      const result: QualityResponse = analyzeSource(validation, (source as unknown[]).length).quality;
      return response.json(result);
    } catch (error) { return next(error); }
  });
  const errors: ErrorRequestHandler = (_error, _request, response, _next) => {
    response.status(500).json({ error: { code: "INTERNAL_ERROR", message: "The request could not be completed." } } satisfies ApiError);
  };
  app.use(errors);
  return app;
}

interface Filters { ok: true; from?: string; to?: string; service?: string }
interface InvalidFilters { ok: false; message: string }

function parseFilters(query: Record<string, unknown>): Filters | InvalidFilters {
  const from = query.from;
  const to = query.to;
  const service = query.service;
  if ((from !== undefined && !validDateQuery(from)) || (to !== undefined && !validDateQuery(to))) return { ok: false, message: "from and to must be valid YYYY-MM-DD dates." };
  if (typeof from === "string" && typeof to === "string" && from > to) return { ok: false, message: "from must be on or before to." };
  if (service !== undefined && (typeof service !== "string" || service.length === 0)) return { ok: false, message: "service must be a non-empty exact service identifier." };
  return { ok: true, ...(typeof from === "string" ? { from } : {}), ...(typeof to === "string" ? { to } : {}), ...(typeof service === "string" ? { service } : {}) };
}

function validDateQuery(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}