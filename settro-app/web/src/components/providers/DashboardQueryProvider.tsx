"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { isFastTabsEnabled } from "@/lib/utils";

interface DashboardQueryProviderProps {
  children: React.ReactNode;
}

export function DashboardQueryProvider({ children }: DashboardQueryProviderProps) {
  const fastTabsEnabled = isFastTabsEnabled();

  const [queryClient] = useState(() => {
    return new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: fastTabsEnabled ? 45_000 : 0,
          gcTime: fastTabsEnabled ? 600_000 : 0,
          retry: 1,
          refetchOnWindowFocus: fastTabsEnabled ? false : true,
          refetchOnReconnect: true,
        },
      },
    });
  });

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
