"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  ATTRIBUTION_COOKIE_NAME,
  ATTRIBUTION_STORAGE_KEY,
  deserializeAttributionFields,
  extractAttributionFields,
  hasAnyAttribution,
  mergeFirstTouch,
  serializeAttributionFields,
} from "@/lib/acquisition/shared.js";

function readCookieValue(name: string) {
  if (typeof document === "undefined") {
    return "";
  }

  const prefix = `${name}=`;
  const match = document.cookie
    .split(";")
    .map((chunk) => chunk.trim())
    .find((chunk) => chunk.startsWith(prefix));

  return match ? decodeURIComponent(match.slice(prefix.length)) : "";
}

function readStoredAttribution() {
  if (typeof window === "undefined") {
    return null;
  }

  const storageValue = window.localStorage.getItem(ATTRIBUTION_STORAGE_KEY);
  const fromStorage = deserializeAttributionFields(storageValue || "");
  if (hasAnyAttribution(fromStorage || {})) {
    return fromStorage;
  }

  return deserializeAttributionFields(readCookieValue(ATTRIBUTION_COOKIE_NAME));
}

function persistAttribution(fields: Record<string, string>) {
  const serialized = serializeAttributionFields(fields);
  if (!serialized || typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  window.localStorage.setItem(ATTRIBUTION_STORAGE_KEY, serialized);
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${ATTRIBUTION_COOKIE_NAME}=${encodeURIComponent(serialized)}; Path=/; Max-Age=${ATTRIBUTION_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function AcquisitionBridge() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const incoming = extractAttributionFields(searchParams);
    if (!hasAnyAttribution(incoming)) {
      return;
    }

    const existing = readStoredAttribution();
    const next = mergeFirstTouch(existing || {}, incoming);
    if (!next) {
      return;
    }

    persistAttribution(next);
  }, [pathname, searchParams]);

  return null;
}

