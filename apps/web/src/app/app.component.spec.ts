import { TestBed } from "@angular/core/testing";
import { of, Subject, throwError } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { DashboardResponse, QualityResponse } from "@service-dashboard/contracts";
import { DashboardApiService } from "./dashboard-api.service.js";
import { AppComponent } from "./app.component.js";

const dashboard = {
  generatedAt: "2026-10-01T00:00:00.000Z",
  coverageAssumption: { expectedServices: 8, isBusinessContract: false },
  coverage: { expected: 8, observed: 0, missing: [], unexpected: [] },
  totals: { requests: 0, errors: 0, errorRate: null, costCents: null, costUsd: null },
  services: [
    { service: "Payments-API", requests: 80, errors: 8, errorRate: 0.1, costCents: 400, costUsd: 4, averageP95Ms: 40, highestObservedP95Ms: 55, records: 1 },
    { service: "payments-api", requests: 120, errors: 2, errorRate: 1 / 60, costCents: 600, costUsd: 6, averageP95Ms: null, highestObservedP95Ms: null, records: 1 }
  ],
  dailyTrends: [],
  highestObservedDailyP95Ms: null,
  dateRange: { from: null, to: null }
} as DashboardResponse;

const quality = { sourceRecordCount: 0, includedRecordCount: 0, excludedDuplicateCount: 0, issues: [], sourceIndexBase: 0 } as QualityResponse;

describe("AppComponent", () => {
  it("applies exact service selection and updates KPIs, rows, and missing latency", async () => {
    const filteredDashboard = {
      ...dashboard,
      totals: { requests: 100, errors: 5, errorRate: 0.05, costCents: 235, costUsd: 2.35 },
      services: [{ service: "payments-api", requests: 100, errors: 5, errorRate: 0.05, costCents: 235, costUsd: 2.35, averageP95Ms: null, highestObservedP95Ms: null, records: 1 }],
      dailyTrends: [{ date: "2026-10-01", requests: 100, errors: 5, errorRate: 0.05, costCents: 235, costUsd: 2.35, highestObservedP95Ms: null }],
      highestObservedDailyP95Ms: null
    } as DashboardResponse;
    const api = {
      getDashboard: vi.fn(({ service }: { service: string }) => of(service ? filteredDashboard : dashboard)),
      getQuality: vi.fn(() => of(quality))
    };
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [{ provide: DashboardApiService, useValue: api }]
    }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(api.getDashboard).toHaveBeenCalledOnce();
    expect(host.querySelector('a.skip-link[href="#main-content"]')).not.toBeNull();
    expect(host.querySelector('main#main-content[tabindex="-1"]')).not.toBeNull();
    const select = host.querySelector<HTMLSelectElement>('select[name="service"]');
    expect(select).not.toBeNull();
    expect(host.querySelector('label input[name="from"]')).not.toBeNull();
    expect(host.querySelector('button[type="submit"]')?.textContent).toContain("Apply filters");
    expect(new Set([...select!.options].map(({ value }) => value))).toEqual(new Set(["", "Payments-API", "payments-api"]));
    select!.value = "payments-api";
    select!.dispatchEvent(new Event("change", { bubbles: true }));
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getDashboard).toHaveBeenLastCalledWith({ from: "", to: "", service: "payments-api" });
    expect(host.querySelector(".metric-grid")?.textContent).toContain("100");
    expect(host.querySelector(".service-card tbody")?.textContent).toContain("payments-api");
    expect(host.querySelector(".service-card tbody")?.textContent).toContain("Not available");
    expect(host.querySelector('[aria-label^="Service performance table"]')).not.toBeNull();
    expect([...host.querySelectorAll(".service-card tbody td")].map((cell) => cell.getAttribute("data-label"))).toEqual([
      "Requests", "Errors", "Weighted error rate", "Valid cost (USD)", "Highest observed p95"
    ]);
    expect(host.querySelector(".table-scroll-hint")?.textContent).toContain("Scroll horizontally");
    expect(host.querySelector(".data-table-details tbody")?.textContent).toContain("2026-10-01");
    expect(host.querySelectorAll(".trend-card")).toHaveLength(4);
    expect(host.querySelectorAll(".trend-chart circle")).toHaveLength(3);
    expect(host.querySelectorAll(".trend-card:last-child .trend-chart circle")).toHaveLength(0);

    const from = host.querySelector<HTMLInputElement>('input[name="from"]')!;
    from.value = "2026-10-01";
    from.dispatchEvent(new Event("input", { bubbles: true }));
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getDashboard).toHaveBeenLastCalledWith({ from: "2026-10-01", to: "", service: "payments-api" });

    host.querySelector<HTMLButtonElement>(".filter-actions .button-quiet")!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.getDashboard).toHaveBeenLastCalledWith({ from: "", to: "", service: "" });
    expect(host.querySelector<HTMLSelectElement>('select[name="service"]')?.value).toBe("");
  });

  it("shows loading, empty, missing-data, and source-finding states", async () => {
    const response = new Subject<DashboardResponse>();
    const api = { getDashboard: vi.fn(() => response), getQuality: vi.fn(() => of({ ...quality, issues: [{ type: "service-alias", message: "Possible alias", sourceIndexes: [3] }] })) };
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [{ provide: DashboardApiService, useValue: api }] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const loadingState = (fixture.nativeElement as HTMLElement).querySelector('[aria-live="polite"]');
    expect(loadingState?.textContent).toContain("Preparing your dashboard");
    expect(loadingState?.textContent).toContain("Fetching service metrics and validating source data...");
    expect((fixture.nativeElement as HTMLElement).querySelector("main")?.getAttribute("aria-busy")).toBe("true");
    expect((fixture.nativeElement as HTMLElement).querySelector(".metric-grid, .trend-chart")).toBeNull();

    response.next({ ...dashboard, services: [], dailyTrends: [], totals: { requests: 0, errors: 0, errorRate: null, costCents: null, costUsd: null } });
    response.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.textContent).toContain("No trend data for this selection");
    expect(host.textContent).toContain("No service records match these filters");
    expect(host.textContent).toContain("Not available");
    expect(host.textContent).toContain("Possible alias");
    expect(host.textContent).toContain("Source index: 3");
  });

  it("waits for both dashboard and quality responses before rendering metrics", async () => {
    const qualityResponse = new Subject<QualityResponse>();
    const api = { getDashboard: vi.fn(() => of(dashboard)), getQuality: vi.fn(() => qualityResponse) };
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [{ provide: DashboardApiService, useValue: api }] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(api.getDashboard).toHaveBeenCalledOnce();
    expect(api.getQuality).toHaveBeenCalledOnce();
    expect(host.querySelector(".metric-grid")).toBeNull();
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain("Preparing your dashboard");

    qualityResponse.next(quality);
    qualityResponse.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector(".metric-grid")).not.toBeNull();
  });

  it("shows a recoverable error state when an API request fails", async () => {
    const response = new Subject<DashboardResponse>();
    const api = { getDashboard: vi.fn().mockReturnValueOnce(throwError(() => new Error("private error"))).mockReturnValueOnce(response), getQuality: vi.fn(() => of(quality)) };
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [{ provide: DashboardApiService, useValue: api }] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Unable to load dashboard");
    expect(host.textContent).not.toContain("private error");
    host.querySelector<HTMLButtonElement>(".state-error button")!.click();
    fixture.detectChanges();
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain("Preparing your dashboard");
    expect(api.getDashboard).toHaveBeenCalledTimes(2);
    response.next(dashboard);
    response.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector(".metric-grid")?.textContent).toContain("0");
  });

  it("hides verified results while filters trigger a new request", async () => {
    const refresh = new Subject<DashboardResponse>();
    const api = { getDashboard: vi.fn().mockReturnValueOnce(of(dashboard)).mockReturnValueOnce(refresh), getQuality: vi.fn(() => of(quality)) };
    await TestBed.configureTestingModule({ imports: [AppComponent], providers: [{ provide: DashboardApiService, useValue: api }] }).compileComponents();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    (fixture.nativeElement as HTMLElement).querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('[aria-live="polite"]')?.textContent).toContain("Preparing your dashboard");
    expect(host.querySelector(".metric-grid, .trend-chart")).toBeNull();
    refresh.next(dashboard);
    refresh.complete();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector(".metric-grid")).not.toBeNull();
  });
});