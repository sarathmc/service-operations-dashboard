import { CommonModule } from "@angular/common";
import { ChangeDetectorRef, Component, OnInit, inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Subscription, forkJoin, of } from "rxjs";
import type { DashboardResponse, QualityResponse, ServiceSummary } from "@service-dashboard/contracts";
import { DashboardApiService } from "./dashboard-api.service.js";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: "./app.component.html"
})
export class AppComponent implements OnInit {
  private readonly api = inject(DashboardApiService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  dashboard: DashboardResponse | null = null;
  quality: QualityResponse | null = null;
  loading = true;
  errorMessage: string | null = null;
  from = "";
  to = "";
  service = "";
  availableServices: string[] = [];
  private loadSubscription?: Subscription;

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loadSubscription?.unsubscribe();
    this.loading = true;
    this.errorMessage = null;
    this.loadSubscription = forkJoin({ dashboard: this.api.getDashboard({ from: this.from, to: this.to, service: this.service }), quality: this.quality ? of(this.quality) : this.api.getQuality() }).subscribe({
      next: ({ dashboard, quality }) => {
        this.dashboard = dashboard;
        this.quality = quality;
        if (this.availableServices.length === 0) this.availableServices = dashboard.services.map(({ service }) => service).sort((a, b) => a.localeCompare(b));
        this.loading = false;
        this.changeDetector.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.errorMessage = "Dashboard data could not be loaded. Check your connection and try again.";
        this.changeDetector.markForCheck();
      }
    });
  }

  formatMoney(cents: number | null): string {
    return cents === null ? "Not available" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
  }

  formatPercent(value: number | null): string {
    return value === null ? "Not available" : new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 }).format(value);
  }

  formatLatency(value: number | null): string {
    return value === null ? "Not available" : `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value)} ms`;
  }

  clearFilters(): void {
    this.from = "";
    this.to = "";
    this.service = "";
    this.load();
  }

  get serviceRows(): ServiceSummary[] {
    return [...(this.dashboard?.services ?? [])].sort((a, b) => (b.errorRate ?? -1) - (a.errorRate ?? -1) || b.errors - a.errors || a.service.localeCompare(b.service));
  }

  chartPath(metric: "requests" | "errorRate" | "costCents" | "highestObservedP95Ms"): string {
    const points = this.chartPoints(metric);
    let segments: string[] = [];
    let segment = "";
    points.forEach((point) => {
      if (point.value === null) {
        if (segment) segments.push(segment);
        segment = "";
      } else segment += `${segment ? " L" : "M"}${point.x} ${point.y}`;
    });
    if (segment) segments.push(segment);
    return segments.join(" ");
  }

  chartPoints(metric: "requests" | "errorRate" | "costCents" | "highestObservedP95Ms"): Array<{ date: string; x: number; y: number; value: number | null }> {
    const trends = this.dashboard?.dailyTrends ?? [];
    const values = trends.map((day) => metric === "requests" ? day.requests : metric === "errorRate" ? day.errorRate : metric === "costCents" ? day.costCents : day.highestObservedP95Ms);
    const maximum = Math.max(0, ...values.filter((value): value is number => value !== null));
    return trends.map((day, index) => {
      const value = values[index] ?? null;
      const x = trends.length < 2 ? 365 : 60 + index * 610 / (trends.length - 1);
      const y = value === null || maximum === 0 ? 140 : 136 - value / maximum * 108;
      return { date: day.date, x, y, value };
    });
  }

  chartAxis(metric: "requests" | "errorRate" | "costCents" | "highestObservedP95Ms"): { top: string; middle: string; bottom: string } {
    const values = (this.dashboard?.dailyTrends ?? []).map((day) => metric === "requests" ? day.requests : metric === "errorRate" ? day.errorRate : metric === "costCents" ? day.costCents : day.highestObservedP95Ms).filter((value): value is number => value !== null);
    const maximum = Math.max(0, ...values);
    const format = (value: number) => metric === "requests" ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value) : metric === "errorRate" ? this.formatPercent(value) : metric === "costCents" ? this.formatMoney(Math.round(value)) : this.formatLatency(value);
    return { top: format(maximum), middle: format(maximum / 2), bottom: format(0) };
  }

  chartValue(metric: "requests" | "errorRate" | "costCents" | "highestObservedP95Ms", value: number | null): string {
    if (value === null) return "Not available";
    if (metric === "requests") return new Intl.NumberFormat("en-US").format(value);
    if (metric === "errorRate") return this.formatPercent(value);
    return metric === "costCents" ? this.formatMoney(value) : this.formatLatency(value);
  }

  get qualityStatus(): string {
    return this.quality ? this.quality.issues.length ? `${this.quality.issues.length} source findings` : "No source findings" : "Checking source quality";
  }

  trackService(_index: number, item: ServiceSummary): string { return item.service; }
}