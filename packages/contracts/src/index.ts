export interface SourceRecord {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number;
}

export interface ServiceSummary {
  service: string;
  requests: number;
  errors: number;
  errorRate: number | null;
  costCents: number | null;
  costUsd: number | null;
  averageP95Ms: number | null;
  highestObservedP95Ms: number | null;
  records: number;
}

export interface DailyTrend {
  date: string;
  requests: number;
  errors: number;
  errorRate: number | null;
  costCents: number | null;
  costUsd: number | null;
  highestObservedP95Ms: number | null;
}

export interface DashboardResponse {
  generatedAt: string;
  coverageAssumption: { expectedServices: number; isBusinessContract: false };
  coverage: { expected: number; observed: number; missing: string[]; unexpected: string[] };
  totals: { requests: number; errors: number; errorRate: number | null; costCents: number | null; costUsd: number | null };
  services: ServiceSummary[];
  dailyTrends: DailyTrend[];
  highestObservedDailyP95Ms: number | null;
  dateRange: { from: string | null; to: string | null };
}

export interface QualityIssue {
  type: "exact-duplicate" | "invalid-cost" | "missing-latency" | "service-alias" | "invalid-record";
  message: string;
  sourceIndexes: number[];
  sourceRecords?: unknown[];
}

export interface QualityResponse {
  sourceRecordCount: number;
  includedRecordCount: number;
  excludedDuplicateCount: number;
  issues: QualityIssue[];
  sourceIndexBase: 0;
}

export interface ApiError { error: { code: string; message: string } }