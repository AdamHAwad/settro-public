"use client";

import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { SubscriptionWarningBanner } from "@/components/SubscriptionWarningBanner";
import { OnboardingChecklist } from "@/components/OnboardingChecklist";
import { DashboardQueryProvider } from "@/components/providers/DashboardQueryProvider";
import { SidebarProvider } from "@/contexts/SidebarContext";

interface DashboardShellProps {
  restaurantName: string;
  subscriptionPlan: string;
  showDemoNav: boolean;
  showAiEmployeeNav: boolean;
  showSocialChecklist: boolean;
  isInGracePeriod: boolean;
  gracePeriodDaysRemaining: number;
  facebookConnected: boolean;
  instagramConnected: boolean;
  children: React.ReactNode;
}

export function DashboardShell({
  restaurantName,
  subscriptionPlan,
  showDemoNav,
  showAiEmployeeNav,
  showSocialChecklist,
  isInGracePeriod,
  gracePeriodDaysRemaining,
  facebookConnected,
  instagramConnected,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const suppressFloatingChecklist = pathname === "/ai-employee";

  return (
    <DashboardQueryProvider>
      <SidebarProvider>
        <div className="flex h-screen bg-background">
          <Sidebar
            restaurantName={restaurantName}
            subscriptionPlan={subscriptionPlan}
            showDemoNav={showDemoNav}
            showAiEmployeeNav={showAiEmployeeNav}
          />
          <main className="flex-1 overflow-auto flex flex-col min-w-0">
            <TopBar showAiEmployeeNav={showAiEmployeeNav} />
            {isInGracePeriod && (
              <SubscriptionWarningBanner daysRemaining={gracePeriodDaysRemaining} />
            )}
            <div className="flex-1 px-6 py-6">
              {children}
            </div>
          </main>
          {showSocialChecklist && !suppressFloatingChecklist ? (
            <OnboardingChecklist
              facebookConnected={facebookConnected}
              instagramConnected={instagramConnected}
            />
          ) : null}
        </div>
      </SidebarProvider>
    </DashboardQueryProvider>
  );
}
