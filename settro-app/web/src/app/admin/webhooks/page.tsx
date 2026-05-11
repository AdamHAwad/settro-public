"use client";

import { useEffect, useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import {
  RefreshCw,
  Play,
  Trash2,
  AlertTriangle,
  CheckCircle,
  Clock,
  ChevronDown,
  ChevronUp,
  Inbox,
  RotateCcw,
  Zap,
} from "lucide-react";

interface QueueStats {
  webhookQueue: {
    name: string;
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  deadLetterQueue: {
    name: string;
    count: number;
  };
}

interface FailedJob {
  id: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
  metadata: {
    originalTimestamp?: string;
    idempotencyKey?: string;
  };
  attemptsMade: number;
  failedReason: string;
  stacktrace: string[];
  timestamp: number;
  processedOn: number;
  finishedOn: number;
}

interface DeadLetterJob {
  id: string;
  originalJobId: string;
  type: string;
  source: string;
  payload: Record<string, unknown>;
  metadata: {
    originalTimestamp?: string;
    idempotencyKey?: string;
    replayedFrom?: string;
    replayedAt?: string;
  };
  failedAt: string;
  attemptsMade: number;
  lastError: {
    message: string;
    stack: string;
    name: string;
  };
  failureHistory: string[];
  timestamp: number;
}

// Backend API URL - configurable via environment
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3000";

export default function WebhooksAdminPage() {
  const [stats, setStats] = useState<QueueStats | null>(null);
  const [failedJobs, setFailedJobs] = useState<FailedJob[]>([]);
  const [deadLetterJobs, setDeadLetterJobs] = useState<DeadLetterJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedJob, setExpandedJob] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"failed" | "deadLetter">("failed");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [statsRes, failedRes, dlqRes] = await Promise.all([
        fetch(`${BACKEND_URL}/webhook-admin/stats`),
        fetch(`${BACKEND_URL}/webhook-admin/failed`),
        fetch(`${BACKEND_URL}/webhook-admin/dead-letter`),
      ]);

      if (!statsRes.ok || !failedRes.ok || !dlqRes.ok) {
        throw new Error("Failed to fetch webhook data");
      }

      const [statsData, failedData, dlqData] = await Promise.all([
        statsRes.json(),
        failedRes.json(),
        dlqRes.json(),
      ]);

      setStats(statsData);
      setFailedJobs(failedData.jobs || []);
      setDeadLetterJobs(dlqData.jobs || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to connect to backend"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    // Refresh every 30 seconds
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleRetryFailed = async (jobId: string) => {
    setActionLoading(jobId);
    try {
      const res = await fetch(
        `${BACKEND_URL}/webhook-admin/failed/${jobId}/retry`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to retry job");
      await fetchData();
    } catch {
      alert("Failed to retry job");
    } finally {
      setActionLoading(null);
    }
  };

  const handleReplayDeadLetter = async (jobId: string) => {
    setActionLoading(jobId);
    try {
      const res = await fetch(
        `${BACKEND_URL}/webhook-admin/dead-letter/${jobId}/replay`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to replay job");
      await fetchData();
    } catch {
      alert("Failed to replay job");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRemoveDeadLetter = async (jobId: string) => {
    if (!confirm("Are you sure you want to remove this job?")) return;

    setActionLoading(jobId);
    try {
      const res = await fetch(
        `${BACKEND_URL}/webhook-admin/dead-letter/${jobId}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove job");
      await fetchData();
    } catch {
      alert("Failed to remove job");
    } finally {
      setActionLoading(null);
    }
  };

  const handleReplayAll = async () => {
    if (
      !confirm(
        `Are you sure you want to replay all ${deadLetterJobs.length} dead letter jobs?`
      )
    )
      return;

    setActionLoading("replay-all");
    try {
      const res = await fetch(
        `${BACKEND_URL}/webhook-admin/dead-letter/replay-all`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Failed to replay all jobs");
      await fetchData();
    } catch {
      alert("Failed to replay all jobs");
    } finally {
      setActionLoading(null);
    }
  };

  const formatTimestamp = (ts: number | string) => {
    if (!ts) return "N/A";
    const date = typeof ts === "number" ? new Date(ts) : new Date(ts);
    return date.toLocaleString();
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case "sms":
        return "bg-primary/20 text-primary";
      case "voice_dial_result":
        return "bg-accent/20 text-accent";
      case "agent_callback":
        return "bg-success/20 text-success";
      default:
        return "bg-surface-light text-text-muted";
    }
  };

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">
            Webhook Queue
          </h1>
          <p className="text-text-secondary mt-1">
            Monitor and manage webhook processing
          </p>
        </div>
        <div className="card bg-error/10 border-error/20">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-error" />
            <div>
              <p className="font-medium text-error">Connection Error</p>
              <p className="text-sm text-text-secondary mt-1">{error}</p>
              <p className="text-xs text-text-muted mt-2">
                Make sure the backend server is running and REDIS_URL is
                configured.
              </p>
            </div>
          </div>
          <button
            onClick={fetchData}
            className="btn btn-secondary mt-4"
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">
            Webhook Queue
          </h1>
          <p className="text-text-secondary mt-1">
            Monitor and manage webhook processing
          </p>
        </div>
        <button
          onClick={fetchData}
          disabled={loading}
          className="btn btn-secondary"
        >
          <RefreshCw
            className={cn("w-4 h-4 mr-2", loading && "animate-spin")}
          />
          Refresh
        </button>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center">
                <Zap className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.webhookQueue.active}
                </p>
                <p className="text-xs text-text-muted">Active</p>
              </div>
            </div>
          </div>
          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-accent/20 flex items-center justify-center">
                <Clock className="w-5 h-5 text-accent" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.webhookQueue.waiting + stats.webhookQueue.delayed}
                </p>
                <p className="text-xs text-text-muted">Pending</p>
              </div>
            </div>
          </div>
          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-error/20 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-error" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.webhookQueue.failed}
                </p>
                <p className="text-xs text-text-muted">Failed</p>
              </div>
            </div>
          </div>
          <div className="card">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-error/20 flex items-center justify-center">
                <Inbox className="w-5 h-5 text-error" />
              </div>
              <div>
                <p className="text-2xl font-bold text-text-primary">
                  {stats.deadLetterQueue.count}
                </p>
                <p className="text-xs text-text-muted">Dead Letter</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Completed count */}
      {stats && (
        <div className="flex items-center gap-2 text-sm text-text-muted">
          <CheckCircle className="w-4 h-4 text-success" />
          <span>
            {stats.webhookQueue.completed.toLocaleString()} webhooks processed
            successfully (last 24h)
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-4 border-b border-border">
        <button
          onClick={() => setActiveTab("failed")}
          className={cn(
            "pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
            activeTab === "failed"
              ? "border-primary text-primary"
              : "border-transparent text-text-muted hover:text-text-primary"
          )}
        >
          Failed Jobs ({failedJobs.length})
        </button>
        <button
          onClick={() => setActiveTab("deadLetter")}
          className={cn(
            "pb-3 px-1 text-sm font-medium border-b-2 transition-colors",
            activeTab === "deadLetter"
              ? "border-primary text-primary"
              : "border-transparent text-text-muted hover:text-text-primary"
          )}
        >
          Dead Letter Queue ({deadLetterJobs.length})
        </button>
      </div>

      {/* Failed Jobs */}
      {activeTab === "failed" && (
        <div className="card p-0 overflow-hidden">
          {failedJobs.length === 0 ? (
            <div className="py-12 text-center text-text-muted">
              <CheckCircle className="w-8 h-8 mx-auto mb-2 text-success opacity-50" />
              <p>No failed jobs</p>
              <p className="text-xs mt-1">
                All webhooks are processing successfully
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {failedJobs.map((job) => (
                <div
                  key={job.id}
                  className="hover:bg-surface-light/50 transition-colors"
                >
                  <div
                    className="p-4 cursor-pointer"
                    onClick={() =>
                      setExpandedJob(expandedJob === job.id ? null : job.id)
                    }
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span
                          className={cn(
                            "px-2 py-1 rounded text-xs font-medium uppercase",
                            getTypeColor(job.type)
                          )}
                        >
                          {job.type}
                        </span>
                        <span className="text-sm text-text-secondary">
                          {job.source}
                        </span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-xs text-text-muted">
                          Attempt {job.attemptsMade}/5
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRetryFailed(job.id);
                          }}
                          disabled={actionLoading === job.id}
                          className="btn btn-secondary btn-sm"
                        >
                          {actionLoading === job.id ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <RotateCcw className="w-4 h-4" />
                          )}
                        </button>
                        {expandedJob === job.id ? (
                          <ChevronUp className="w-4 h-4 text-text-muted" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-text-muted" />
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-error mt-2 truncate">
                      {job.failedReason}
                    </p>
                    <p className="text-xs text-text-muted mt-1">
                      {formatTimestamp(job.finishedOn)}
                    </p>
                  </div>
                  {expandedJob === job.id && (
                    <div className="px-4 pb-4 space-y-3">
                      <div className="bg-background rounded-lg p-3">
                        <p className="text-xs font-medium text-text-muted mb-2">
                          Payload
                        </p>
                        <pre className="text-xs text-text-secondary overflow-x-auto">
                          {JSON.stringify(job.payload, null, 2)}
                        </pre>
                      </div>
                      {job.stacktrace && job.stacktrace.length > 0 && (
                        <div className="bg-error/10 rounded-lg p-3">
                          <p className="text-xs font-medium text-error mb-2">
                            Stack Trace
                          </p>
                          <pre className="text-xs text-error/80 overflow-x-auto whitespace-pre-wrap">
                            {job.stacktrace.join("\n")}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dead Letter Queue */}
      {activeTab === "deadLetter" && (
        <>
          {deadLetterJobs.length > 0 && (
            <div className="flex justify-end">
              <button
                onClick={handleReplayAll}
                disabled={actionLoading === "replay-all"}
                className="btn btn-primary"
              >
                {actionLoading === "replay-all" ? (
                  <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                ) : (
                  <Play className="w-4 h-4 mr-2" />
                )}
                Replay All
              </button>
            </div>
          )}
          <div className="card p-0 overflow-hidden">
            {deadLetterJobs.length === 0 ? (
              <div className="py-12 text-center text-text-muted">
                <Inbox className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>Dead letter queue is empty</p>
                <p className="text-xs mt-1">
                  Jobs that fail 5 times will appear here
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {deadLetterJobs.map((job) => (
                  <div
                    key={job.id}
                    className="hover:bg-surface-light/50 transition-colors"
                  >
                    <div
                      className="p-4 cursor-pointer"
                      onClick={() =>
                        setExpandedJob(expandedJob === job.id ? null : job.id)
                      }
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "px-2 py-1 rounded text-xs font-medium uppercase",
                              getTypeColor(job.type)
                            )}
                          >
                            {job.type}
                          </span>
                          <span className="text-sm text-text-secondary">
                            {job.source}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplayDeadLetter(job.id);
                            }}
                            disabled={actionLoading === job.id}
                            className="btn btn-primary btn-sm"
                            title="Replay"
                          >
                            {actionLoading === job.id ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveDeadLetter(job.id);
                            }}
                            disabled={actionLoading === job.id}
                            className="btn btn-secondary btn-sm text-error hover:bg-error/20"
                            title="Remove"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          {expandedJob === job.id ? (
                            <ChevronUp className="w-4 h-4 text-text-muted" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-text-muted" />
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-error mt-2 truncate">
                        {job.lastError?.message}
                      </p>
                      <div className="flex items-center gap-4 mt-1">
                        <p className="text-xs text-text-muted">
                          Failed at: {formatTimestamp(job.failedAt)}
                        </p>
                        <p className="text-xs text-text-muted">
                          {job.attemptsMade} attempts made
                        </p>
                      </div>
                    </div>
                    {expandedJob === job.id && (
                      <div className="px-4 pb-4 space-y-3">
                        <div className="bg-background rounded-lg p-3">
                          <p className="text-xs font-medium text-text-muted mb-2">
                            Original Job ID
                          </p>
                          <code className="text-xs text-text-secondary">
                            {job.originalJobId}
                          </code>
                        </div>
                        <div className="bg-background rounded-lg p-3">
                          <p className="text-xs font-medium text-text-muted mb-2">
                            Payload
                          </p>
                          <pre className="text-xs text-text-secondary overflow-x-auto">
                            {JSON.stringify(job.payload, null, 2)}
                          </pre>
                        </div>
                        {job.lastError && (
                          <div className="bg-error/10 rounded-lg p-3">
                            <p className="text-xs font-medium text-error mb-2">
                              Last Error
                            </p>
                            <p className="text-xs text-error/80 font-medium">
                              {job.lastError.name}: {job.lastError.message}
                            </p>
                            {job.lastError.stack && (
                              <pre className="text-xs text-error/60 mt-2 overflow-x-auto whitespace-pre-wrap">
                                {job.lastError.stack}
                              </pre>
                            )}
                          </div>
                        )}
                        {job.metadata?.replayedFrom && (
                          <div className="bg-primary/10 rounded-lg p-3">
                            <p className="text-xs font-medium text-primary">
                              Replayed from: {job.metadata.replayedFrom}
                            </p>
                            {job.metadata.replayedAt && (
                              <p className="text-xs text-primary/80 mt-1">
                                At: {formatTimestamp(job.metadata.replayedAt)}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Info */}
      <div className="card bg-surface-light border-primary/20">
        <p className="text-sm text-text-secondary">
          <strong className="text-text-primary">How it works:</strong> Webhooks
          are processed with up to 5 retry attempts using exponential backoff.
          Failed jobs remain in the queue for manual retry. After all retries
          are exhausted, jobs move to the dead letter queue for inspection and
          replay.
        </p>
      </div>
    </div>
  );
}
