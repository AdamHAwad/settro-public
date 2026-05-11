import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { AuditLogFilters } from "./AuditLogFilters";
import {
  Shield,
  LogIn,
  LogOut,
  UserPlus,
  Download,
  RefreshCw,
  Settings,
  Eye,
  XCircle,
  Store,
} from "lucide-react";

interface AuditLogEntry {
  id: string;
  admin_username: string;
  action_type: string;
  resource_type: string | null;
  resource_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

const actionTypes = [
  { value: "all", label: "All Actions" },
  { value: "login", label: "Login" },
  { value: "login_failed", label: "Login Failed" },
  { value: "logout", label: "Logout" },
  { value: "data_access", label: "Data Access" },
  { value: "settings_change", label: "Settings Change" },
  { value: "account_create", label: "Account Create" },
  { value: "restaurant_update", label: "Restaurant Update" },
  { value: "restaurant_download", label: "Restaurant Download" },
  { value: "restaurant_regenerate", label: "Restaurant Regenerate" },
  { value: "impersonate", label: "Impersonate" },
];

async function getAuditLogs(
  actionType?: string,
  adminUsername?: string,
  limit: number = 100
): Promise<AuditLogEntry[]> {
  const supabase = createAdminClient();

  let query = supabase
    .from("admin_audit_log")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (actionType && actionType !== "all") {
    query = query.eq("action_type", actionType);
  }

  if (adminUsername) {
    query = query.ilike("admin_username", `%${adminUsername}%`);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching audit logs:", error);
    return [];
  }

  return (data || []) as AuditLogEntry[];
}

async function getUniqueAdmins(): Promise<string[]> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("admin_audit_log")
    .select("admin_username")
    .order("admin_username");

  if (error) {
    console.error("Error fetching admin usernames:", error);
    return [];
  }

  // Get unique usernames
  const usernames = [...new Set((data || []).map((d) => d.admin_username))];
  return usernames;
}

function getActionIcon(actionType: string) {
  switch (actionType) {
    case "login":
      return LogIn;
    case "login_failed":
      return XCircle;
    case "logout":
      return LogOut;
    case "account_create":
      return UserPlus;
    case "restaurant_download":
      return Download;
    case "restaurant_regenerate":
      return RefreshCw;
    case "restaurant_update":
    case "settings_change":
      return Settings;
    case "data_access":
      return Eye;
    case "impersonate":
      return Store;
    default:
      return Shield;
  }
}

function getActionColor(actionType: string) {
  switch (actionType) {
    case "login":
      return "bg-success/20 text-success";
    case "login_failed":
      return "bg-error/20 text-error";
    case "logout":
      return "bg-text-muted/20 text-text-muted";
    case "account_create":
      return "bg-primary/20 text-primary";
    case "restaurant_download":
      return "bg-accent/20 text-accent";
    case "restaurant_regenerate":
      return "bg-accent/20 text-accent";
    case "restaurant_update":
    case "settings_change":
      return "bg-warning/20 text-warning";
    case "data_access":
      return "bg-primary/20 text-primary";
    case "impersonate":
      return "bg-error/20 text-error";
    default:
      return "bg-surface-light text-text-muted";
  }
}

function formatActionType(actionType: string): string {
  return actionType
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function formatDetails(
  details: Record<string, unknown> | null,
  actionType: string
): string {
  if (!details || Object.keys(details).length === 0) {
    return "";
  }

  switch (actionType) {
    case "login_failed":
      return `Reason: ${details.reason || "unknown"}`;
    case "account_create":
      return `Email: ${details.email || "unknown"}`;
    case "restaurant_update":
      if (Array.isArray(details.fields_updated)) {
        return `Fields: ${details.fields_updated.join(", ")}`;
      }
      return "";
    case "restaurant_download":
      return `Files: ${
        Array.isArray(details.files_included)
          ? details.files_included.length
          : 0
      }`;
    default:
      return JSON.stringify(details);
  }
}

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; admin?: string }>;
}) {
  const { action, admin } = await searchParams;
  const [logs, uniqueAdmins] = await Promise.all([
    getAuditLogs(action, admin),
    getUniqueAdmins(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">
          Security Audit Log
        </h1>
        <p className="text-text-secondary mt-1">
          Track all admin actions for security and compliance
        </p>
      </div>

      {/* Filters */}
      <AuditLogFilters
        actionTypes={actionTypes}
        uniqueAdmins={uniqueAdmins}
        currentAction={action || "all"}
        currentAdmin={admin || ""}
        logCount={logs.length}
      />

      {/* Audit Logs */}
      <div className="card p-0 overflow-hidden">
        <div className="divide-y divide-border max-h-[700px] overflow-y-auto">
          {logs.length === 0 ? (
            <div className="py-12 text-center text-text-muted">
              <Shield className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p>No audit logs found</p>
            </div>
          ) : (
            logs.map((entry) => {
              const Icon = getActionIcon(entry.action_type);
              const colorClass = getActionColor(entry.action_type);
              const details = formatDetails(entry.details, entry.action_type);

              return (
                <div
                  key={entry.id}
                  className="p-4 hover:bg-surface-light/50 transition-colors"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={cn(
                        "w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0",
                        colorClass
                      )}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-text-primary">
                              {formatActionType(entry.action_type)}
                            </span>
                            <span className="badge badge-secondary text-xs">
                              {entry.admin_username}
                            </span>
                          </div>
                          {entry.resource_type && entry.resource_id && (
                            <p className="text-xs text-text-muted mt-0.5">
                              {entry.resource_type}: {entry.resource_id}
                            </p>
                          )}
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-xs text-text-muted">
                            {new Date(entry.created_at).toLocaleString()}
                          </p>
                          {entry.ip_address && (
                            <p className="text-xs text-text-muted font-mono">
                              {entry.ip_address}
                            </p>
                          )}
                        </div>
                      </div>
                      {details && (
                        <div className="mt-2 p-3 bg-background rounded-lg">
                          <p className="text-sm text-text-secondary whitespace-pre-wrap break-words">
                            {details.length > 300
                              ? details.substring(0, 300) + "..."
                              : details}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Security Notice */}
      <div className="card bg-surface-light border-primary/20">
        <h3 className="text-sm font-medium text-text-primary mb-2">
          About Audit Logging
        </h3>
        <ul className="text-sm text-text-secondary space-y-1">
          <li>
            All admin login attempts (successful and failed) are recorded.
          </li>
          <li>
            Data access, account creation, and settings changes are tracked.
          </li>
          <li>
            Logs include IP address and user agent for security investigation.
          </li>
          <li>
            Audit logs are retained indefinitely for compliance purposes.
          </li>
        </ul>
      </div>
    </div>
  );
}
