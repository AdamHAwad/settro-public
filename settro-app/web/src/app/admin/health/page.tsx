import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  Database,
  Server,
  Phone,
  Cpu,
  RefreshCw,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface DependencyStatus {
  status: "healthy" | "unhealthy" | "degraded" | "unconfigured";
  latency_ms?: number;
  error?: string;
  account_status?: string;
}

interface HealthResponse {
  status: "healthy" | "unhealthy" | "degraded";
  timestamp: string;
  total_latency_ms: number;
  checks: {
    database: DependencyStatus;
    redis: DependencyStatus;
    twilio: DependencyStatus;
    openrouter: DependencyStatus;
  };
}

async function getHealthStatus(): Promise<HealthResponse | null> {
  const apiUrl = process.env.SETTRO_API_URL || "http://localhost:3000";

  try {
    const response = await fetch(`${apiUrl}/health/detailed`, {
      cache: "no-store",
    });

    if (!response.ok) {
      // Even if status is 503, try to parse the body
      const data = await response.json();
      return data;
    }

    return await response.json();
  } catch (error) {
    console.error("Failed to fetch health status:", error);
    return null;
  }
}

function getStatusIcon(status: string) {
  switch (status) {
    case "healthy":
      return CheckCircle;
    case "unhealthy":
      return XCircle;
    case "degraded":
    case "unconfigured":
      return AlertTriangle;
    default:
      return AlertTriangle;
  }
}

function getStatusColor(status: string) {
  switch (status) {
    case "healthy":
      return "text-success";
    case "unhealthy":
      return "text-error";
    case "degraded":
      return "text-accent";
    case "unconfigured":
      return "text-text-muted";
    default:
      return "text-text-muted";
  }
}

function getStatusBgColor(status: string) {
  switch (status) {
    case "healthy":
      return "bg-success/10 border-success/20";
    case "unhealthy":
      return "bg-error/10 border-error/20";
    case "degraded":
      return "bg-accent/10 border-accent/20";
    case "unconfigured":
      return "bg-surface-light border-border";
    default:
      return "bg-surface-light border-border";
  }
}

function getDependencyIcon(name: string) {
  switch (name) {
    case "database":
      return Database;
    case "redis":
      return Server;
    case "twilio":
      return Phone;
    case "openrouter":
      return Cpu;
    default:
      return Server;
  }
}

function getDependencyLabel(name: string) {
  switch (name) {
    case "database":
      return "PostgreSQL Database";
    case "redis":
      return "Redis Cache";
    case "twilio":
      return "Twilio API";
    case "openrouter":
      return "OpenRouter AI";
    default:
      return name;
  }
}

export default async function AdminHealthPage() {
  const health = await getHealthStatus();

  if (!health) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">System Health</h1>
          <p className="text-text-secondary mt-1">
            Monitor the status of all system dependencies
          </p>
        </div>

        <div className="card bg-error/10 border border-error/20">
          <div className="flex items-center gap-3">
            <XCircle className="w-6 h-6 text-error" />
            <div>
              <h3 className="font-medium text-error">Unable to Fetch Health Status</h3>
              <p className="text-sm text-text-secondary mt-1">
                The backend API is not responding. Please check if the server is running.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const OverallIcon = getStatusIcon(health.status);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">System Health</h1>
          <p className="text-text-secondary mt-1">
            Monitor the status of all system dependencies
          </p>
        </div>
        <form>
          <button
            type="submit"
            className="btn btn-secondary flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </form>
      </div>

      {/* Overall Status Banner */}
      <div
        className={cn(
          "card border",
          getStatusBgColor(health.status)
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div
              className={cn(
                "w-12 h-12 rounded-xl flex items-center justify-center",
                health.status === "healthy"
                  ? "bg-success/20"
                  : health.status === "unhealthy"
                  ? "bg-error/20"
                  : "bg-accent/20"
              )}
            >
              <OverallIcon
                className={cn("w-6 h-6", getStatusColor(health.status))}
              />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-text-primary capitalize">
                System {health.status}
              </h2>
              <p className="text-sm text-text-secondary">
                All dependency checks completed in {health.total_latency_ms}ms
              </p>
            </div>
          </div>
          <div className="text-right">
            <div className="flex items-center gap-2 text-sm text-text-muted">
              <Clock className="w-4 h-4" />
              Last checked: {new Date(health.timestamp).toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Dependency Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Object.entries(health.checks || {}).map(([name, check]) => {
          const Icon = getDependencyIcon(name);
          const StatusIcon = getStatusIcon(check.status);
          const label = getDependencyLabel(name);

          return (
            <div
              key={name}
              className={cn(
                "card border transition-all hover:shadow-lg",
                getStatusBgColor(check.status)
              )}
            >
              <div className="flex items-start justify-between mb-4">
                <div
                  className={cn(
                    "w-10 h-10 rounded-lg flex items-center justify-center",
                    check.status === "healthy"
                      ? "bg-success/20"
                      : check.status === "unhealthy"
                      ? "bg-error/20"
                      : check.status === "degraded"
                      ? "bg-accent/20"
                      : "bg-surface-light"
                  )}
                >
                  <Icon
                    className={cn("w-5 h-5", getStatusColor(check.status))}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusIcon
                    className={cn("w-4 h-4", getStatusColor(check.status))}
                  />
                  <span
                    className={cn(
                      "text-sm font-medium capitalize",
                      getStatusColor(check.status)
                    )}
                  >
                    {check.status}
                  </span>
                </div>
              </div>

              <h3 className="font-medium text-text-primary">{label}</h3>

              {check.latency_ms !== undefined && (
                <p className="text-sm text-text-muted mt-1">
                  Response time: {check.latency_ms}ms
                </p>
              )}

              {check.account_status && (
                <p className="text-sm text-text-muted mt-1">
                  Account: {check.account_status}
                </p>
              )}

              {check.error && (
                <div className="mt-3 p-2 bg-error/10 rounded-lg">
                  <p className="text-xs text-error font-mono break-all">
                    {check.error}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* JSON Response */}
      <details className="card">
        <summary className="cursor-pointer text-sm font-medium text-text-primary hover:text-primary">
          View Raw JSON Response
        </summary>
        <pre className="mt-4 p-4 bg-background rounded-lg text-xs text-text-secondary overflow-x-auto">
          {JSON.stringify(health, null, 2)}
        </pre>
      </details>

      {/* Info */}
      <div className="card bg-surface-light border-primary/20">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="font-medium text-text-primary">Health Check Information</h3>
            <ul className="text-sm text-text-secondary mt-2 space-y-1">
              <li>
                <strong>Healthy:</strong> Service is fully operational
              </li>
              <li>
                <strong>Degraded:</strong> Service is partially operational or unconfigured
              </li>
              <li>
                <strong>Unhealthy:</strong> Service is not responding or has errors
              </li>
              <li>
                <strong>Unconfigured:</strong> Required environment variables are not set
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
