export const dashboardQueryKeys = {
  menu: ["tab", "menu"] as const,
  referrals: ["tab", "referrals"] as const,
  campaigns: ["tab", "campaigns"] as const,
  campaignEntitlements: ["tab", "campaignEntitlements"] as const,
  aiEmployeeConsole: ["tab", "aiEmployee", "console"] as const,
  phone: ["tab", "phone"] as const,
  studioProjects: ["tab", "studioProjects"] as const,
  conversationMessages: (id: string) => ["tab", "conversationMessages", id] as const,
};
