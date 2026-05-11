import { createAdminClient } from "@/lib/supabase/admin";
import { NextRequest } from "next/server";

export type AdminActionType =
  | "login"
  | "login_failed"
  | "logout"
  | "data_access"
  | "settings_change"
  | "account_create"
  | "restaurant_update"
  | "restaurant_download"
  | "restaurant_regenerate"
  | "impersonate"
  | "google_business_phone_update"
  | "google_business_description_update";

export interface AuditLogEntry {
  admin_username: string;
  action_type: AdminActionType;
  resource_type?: string;
  resource_id?: string;
  ip_address?: string;
  user_agent?: string;
  details?: Record<string, unknown>;
}

/**
 * Extract client IP address from request headers.
 * Handles various proxy headers.
 */
function getClientIp(request: NextRequest): string | undefined {
  // Check common proxy headers
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    // x-forwarded-for can contain multiple IPs, take the first one
    return forwardedFor.split(",")[0].trim();
  }

  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    return realIp;
  }

  // For Cloudflare
  const cfConnectingIp = request.headers.get("cf-connecting-ip");
  if (cfConnectingIp) {
    return cfConnectingIp;
  }

  return undefined;
}

/**
 * Log an admin action to the audit log.
 */
export async function logAdminAction(
  entry: AuditLogEntry,
  request?: NextRequest
): Promise<void> {
  try {
    const supabase = createAdminClient();

    const logEntry: Record<string, unknown> = {
      admin_username: entry.admin_username,
      action_type: entry.action_type,
      resource_type: entry.resource_type || null,
      resource_id: entry.resource_id || null,
      details: entry.details || {},
    };

    // Extract IP and user agent from request if provided
    if (request) {
      logEntry.ip_address = entry.ip_address || getClientIp(request);
      logEntry.user_agent =
        entry.user_agent || request.headers.get("user-agent") || null;
    } else {
      logEntry.ip_address = entry.ip_address || null;
      logEntry.user_agent = entry.user_agent || null;
    }

    const { error } = await supabase.from("admin_audit_log").insert(logEntry);

    if (error) {
      // Log error but don't throw - audit logging should not break main functionality
      console.error("Failed to write audit log:", error);
    }
  } catch (err) {
    // Log error but don't throw - audit logging should not break main functionality
    console.error("Audit logging error:", err);
  }
}

/**
 * Helper to log admin action with request context.
 * Extracts admin username from session automatically.
 */
export async function logAdminActionWithRequest(
  request: NextRequest,
  action_type: AdminActionType,
  options: {
    admin_username: string;
    resource_type?: string;
    resource_id?: string;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  await logAdminAction(
    {
      admin_username: options.admin_username,
      action_type,
      resource_type: options.resource_type,
      resource_id: options.resource_id,
      details: options.details,
    },
    request
  );
}
