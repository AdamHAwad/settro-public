import { type SupportedPosProvider } from "@/lib/pos-types";
import { cn } from "@/lib/utils";

const POS_PROVIDER_LOGO_SRC: Record<SupportedPosProvider, string> = {
  square: "/pos/square.svg",
  clover: "/pos/clover.svg",
};

export const POS_PROVIDER_LOGO_THEME_CLASS = "brightness-0 dark:brightness-100";

export function getPosProviderLogoSrc(provider: SupportedPosProvider): string {
  return POS_PROVIDER_LOGO_SRC[provider];
}

export function getPosProviderLogoClassName(className?: string): string {
  return cn(POS_PROVIDER_LOGO_THEME_CLASS, className);
}
