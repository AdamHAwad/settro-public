export const SOLUTION_PAGE_KEYS = [
  'missedCallSoftware',
  'phoneOrderingSystem',
  'squareOnlineOrdering',
  'cloverOnlineOrdering',
  'aiVideoGenerator',
  'socialMediaOrdering',
  'restaurantOnlineOrderingSystem',
  'restaurantReEngagementCampaigns'
] as const;

export type SolutionPageKey = (typeof SOLUTION_PAGE_KEYS)[number];
