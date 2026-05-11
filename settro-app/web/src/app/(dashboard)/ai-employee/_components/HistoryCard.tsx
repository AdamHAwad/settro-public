import { AiEmployeeActionHistoryItem } from "@/lib/ai-employee/types";

export function HistoryCard({ history }: { history: AiEmployeeActionHistoryItem[] }) {
  if (!history || history.length === 0) return null;

  return (
    <div data-testid="ai-employee-history-card" className="shrink-0 border-t border-slate-200 dark:border-white/10">
      <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar px-4 py-2.5">
        <span className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500 tracking-wide shrink-0">Activity</span>
        {history.slice(0, 8).map((item) => (
          <div
            key={item.id}
            className="shrink-0 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 rounded-full px-3 py-1 border border-slate-200/50 dark:border-white/5 max-w-[200px]"
            aria-label={`${item.title}: ${item.summary}`}
            title={`${item.title}: ${item.summary}`}
          >
            <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
              {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="truncate font-medium">{item.title}</span>
            <span className="sr-only">: {item.summary}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
