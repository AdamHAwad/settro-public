"use client";

import { useRouter } from "next/navigation";
import {
  Bot,
  LayoutDashboard,
  MessageSquare,
  Phone,
  Megaphone,
  Clapperboard,
  UtensilsCrossed,
  Gift,
  Settings,
  Users,
  PanelLeftClose,
} from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useSidebar } from "@/contexts/SidebarContext";

const baseNavItems = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { name: "AI Employee", href: "/ai-employee", icon: Bot },
  { name: "Conversations", href: "/conversations", icon: MessageSquare },
  { name: "Phone", href: "/phone", icon: Phone },
  { name: "Campaigns", href: "/campaigns", icon: Megaphone },
  { name: "Studio", href: "/studio", icon: Clapperboard },
  { name: "Menu", href: "/menu", icon: UtensilsCrossed },
  { name: "Referrals", href: "/referrals", icon: Gift },
  { name: "Customers", href: "/customers", icon: Users },
  { name: "Settings", href: "/settings", icon: Settings },
];

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  showAiEmployeeNav: boolean;
}

export function CommandPalette({
  open,
  onOpenChange,
  showAiEmployeeNav,
}: CommandPaletteProps) {
  const router = useRouter();
  const { toggle } = useSidebar();
  const navItems = showAiEmployeeNav
    ? baseNavItems
    : baseNavItems.filter((item) => item.href !== "/ai-employee");

  const runCommand = (command: () => void) => {
    onOpenChange(false);
    command();
  };

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Navigation">
          {navItems.map((item) => (
            <CommandItem
              key={item.href}
              value={item.name}
              onSelect={() => runCommand(() => router.push(item.href))}
            >
              <item.icon className="mr-2 h-4 w-4" />
              {item.name}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Quick Actions">
          <CommandItem
            value="Toggle sidebar"
            onSelect={() => runCommand(toggle)}
          >
            <PanelLeftClose className="mr-2 h-4 w-4" />
            Toggle sidebar
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
