import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable, shareReplay } from "rxjs";
import type { DashboardResponse, QualityResponse } from "@service-dashboard/contracts";

export interface DashboardFilters { from: string; to: string; service: string }

declare global {
  var __SERVICE_DASHBOARD_API_BASE_URL__: string | undefined;
}

@Injectable({ providedIn: "root" })
export class DashboardApiService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = globalThis.__SERVICE_DASHBOARD_API_BASE_URL__?.replace(/\/$/, "") ?? "";
  private qualityRequest?: Observable<QualityResponse>;

  getDashboard(filters: DashboardFilters): Observable<DashboardResponse> {
    let params = new HttpParams();
    if (filters.from) params = params.set("from", filters.from);
    if (filters.to) params = params.set("to", filters.to);
    if (filters.service) params = params.set("service", filters.service);
    return this.http.get<DashboardResponse>(`${this.apiBaseUrl}/api/dashboard`, { params });
  }

  getQuality(): Observable<QualityResponse> {
    return this.qualityRequest ??= this.http.get<QualityResponse>(`${this.apiBaseUrl}/api/quality`).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  }
}