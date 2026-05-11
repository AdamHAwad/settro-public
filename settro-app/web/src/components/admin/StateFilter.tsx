"use client";

import { useRef } from "react";
import { getConversationStateLabel } from "@/lib/conversation-state";
import { AppSelect } from "@/components/ui/app-select";

interface StateFilterProps {
  currentState?: string;
  search?: string;
  states: string[];
}

export function StateFilter({ currentState, search, states }: StateFilterProps) {
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} className="flex gap-2">
      {search && <input type="hidden" name="search" value={search} />}
      <AppSelect
        name="state"
        defaultValue={currentState || "all"}
        triggerClassName="w-auto min-w-[180px]"
        aria-label="Filter by conversation state"
        options={states.map((state) => ({
          value: state,
          label: state === "all" ? "All States" : getConversationStateLabel(state),
        }))}
        onValueChange={() => {
          queueMicrotask(() => formRef.current?.requestSubmit());
        }}
      />
    </form>
  );
}
