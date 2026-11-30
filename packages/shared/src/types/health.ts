export type HealthStatus = 'ok' | 'degraded' | 'error';

export interface DependencyHealth {
  status: HealthStatus;
  /** Round-trip latency in milliseconds, when measurable. */
  latencyMs?: number;
  message?: string;
}

export interface HealthResponse {
  status: HealthStatus;
  service: string;
  version: string;
  environment: string;
  /** Process uptime in seconds. */
  uptimeSeconds: number;
  timestamp: string;
  dependencies: {
    database: DependencyHealth;
  };
}
