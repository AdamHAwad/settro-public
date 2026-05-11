"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Store,
  MessageSquare,
  Users,
  UserPlus,
  CreditCard,
  LineChart,
  FileText,
  Settings,
  LogOut,
  Activity,
  Webhook,
  Shield,
} from "lucide-react";

const navigation = [
  { name: "Overview", href: "/admin", icon: LayoutDashboard },
  { name: "Restaurants", href: "/admin/restaurants", icon: Store },
  { name: "Conversations", href: "/admin/conversations", icon: MessageSquare },
  { name: "Users", href: "/admin/users", icon: Users },
  { name: "Create Account", href: "/admin/create-account", icon: UserPlus },
  { name: "Billing", href: "/admin/billing", icon: CreditCard },
  { name: "Metrics", href: "/admin/metrics", icon: LineChart },
  { name: "Webhooks", href: "/admin/webhooks", icon: Webhook },
  { name: "Logs", href: "/admin/logs", icon: FileText },
  { name: "Audit Log", href: "/admin/audit-log", icon: Shield },
  { name: "Health", href: "/admin/health", icon: Activity },
  { name: "Security", href: "/admin/security", icon: Shield },
  { name: "Settings", href: "/admin/settings", icon: Settings },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();

  const handleSignOut = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST" });
      router.push("/admin/login");
      router.refresh();
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  return (
    <div className="flex flex-col h-full bg-surface border-r border-border w-64">
      {/* Logo */}
      <div className="p-6 border-b border-border">
        <Link href="/admin" className="flex items-center gap-2">
          <Image
            src="/final-logo-white.svg"
            alt="Settro"
            width={32}
            height={32}
            className="w-8 h-8 rounded-lg"
          />
          <span className="text-xl font-bold text-text-primary">
            Settro Admin
          </span>
        </Link>
      </div>

      {/* Admin badge */}
      <div className="px-6 py-4 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-success animate-pulse"></div>
          <p className="text-xs text-text-muted uppercase tracking-wider">
            Superadmin
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
        {navigation.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/admin" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-text-secondary hover:text-text-primary hover:bg-surface-light"
              )}
            >
              <item.icon className="w-5 h-5" />
              {item.name}
            </Link>
          );
        })}
      </nav>

      {/* Sign out */}
      <div className="p-4 border-t border-border">
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-surface-light transition-all duration-200 w-full"
        >
          <LogOut className="w-5 h-5" />
          Sign out
        </button>
      </div>
    </div>
  );
}
