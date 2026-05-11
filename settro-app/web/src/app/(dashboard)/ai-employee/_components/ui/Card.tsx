import { ReactNode } from "react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function Card({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  return (
    <div
      data-testid={testId}
      className={cn(
        "bg-white dark:bg-slate-900 rounded-[24px] border border-slate-200/50 dark:border-white/10 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.02)] overflow-hidden",
        className
      )}
    >
      {children}
    </div>
  );
}
