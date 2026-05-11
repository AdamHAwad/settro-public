"use client";

import { useEffect } from "react";
import { WarningCircle } from "@phosphor-icons/react";

export default function AiEmployeeError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("AI Employee route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center space-y-4 rounded-[2.5rem] border border-border bg-surface p-10 text-center shadow-sm">
      <WarningCircle className="h-10 w-10 text-error-500" weight="light" />
      <div className="space-y-2">
        <h2 className="heading-3">Console Initialization Failed</h2>
        <p className="max-w-md text-sm text-text-secondary">
          We couldn't load the AI Employee workspace. Please try refreshing or check your connection.
        </p>
      </div>
      <button
        type="button"
        onClick={() => reset()}
        className="btn btn-secondary mt-4"
      >
        Try again
      </button>
    </div>
  );
}
