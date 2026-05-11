"use client";

import { Suspense } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { AppSelect } from "@/components/ui/app-select";

interface AuditLogFiltersProps {
  actionTypes: { value: string; label: string }[];
  uniqueAdmins: string[];
  currentAction: string;
  currentAdmin: string;
  logCount: number;
}

function AuditLogFiltersContent({
  actionTypes,
  uniqueAdmins,
  currentAction,
  currentAdmin,
  logCount,
}: AuditLogFiltersProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== "all" && value !== "") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    router.push(`${pathname}?${params.toString()}`);
  };

  return (
    <div className="flex flex-col sm:flex-row gap-4">
      <div className="flex gap-4 flex-1">
        <AppSelect
          value={currentAction}
          triggerClassName="w-auto min-w-[180px]"
          onValueChange={(value) => updateFilter("action", value)}
          options={actionTypes}
        />

        <AppSelect
          value={currentAdmin}
          triggerClassName="w-auto min-w-[180px]"
          onValueChange={(value) => updateFilter("admin", value)}
          options={[
            { value: "", label: "All Admins" },
            ...uniqueAdmins.map((username) => ({
              value: username,
              label: username,
            })),
          ]}
        />
      </div>

      <div className="text-sm text-text-muted">
        Showing {logCount} log(s)
      </div>
    </div>
  );
}

export function AuditLogFilters(props: AuditLogFiltersProps) {
  return (
    <Suspense fallback={null}>
      <AuditLogFiltersContent {...props} />
    </Suspense>
  );
}
