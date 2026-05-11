import ownerQuestionPagesRaw from './ownerQuestionPages.json';
import type { SolutionPageKey } from './pageKeys';
import type { QuestionClusterKey } from './questionClusters';

export const OWNER_QUESTION_PAGE_KEYS = [
  'stopLosingPhoneOrdersDuringRush',
  'missedCallTextBackWorthIt',
  'missedCallTextBackVsVoicemail',
  'takeOrdersByTextAfterMissedCall',
  'measureLostPhoneOrderRevenue',
  'howDoRestaurantsGetMoreOrdersFromSocialMedia',
  'howDoIGetRestaurantOrdersFromInstagram',
  'canRestaurantsTakeOrdersThroughInstagramDms',
  'canRestaurantsTakeOrdersThroughFacebookMessenger',
  'howCanMyRestaurantGetMoreDirectOnlineOrders',
  'whatIsTheBestOnlineOrderingSystemForSmallRestaurant',
  'doesSquareOnlineOrderingWorkForRestaurants',
  'doesCloverHaveOnlineOrderingForRestaurants',
  'doINeedAnotherTabletForRestaurantOnlineOrdering',
  'howDoIMakeRestaurantPromoVideos',
  'whatIsTheBestAiVideoGeneratorForRestaurants',
  'howDoICreateRestaurantReelsFaster',
  'whatKindOfRestaurantReelsActuallyLeadToOrders',
  'howDoIWinBackInactiveRestaurantCustomers',
  'whatRestaurantTextMessageCampaignsActuallyWork',
  'howDoITrackRestaurantCampaignPerformance',
  'whatRestaurantMarketingKpisShouldITrack',
  'howDoIKnowIfInstagramOrFacebookIsDrivingOrders'
] as const;

export type OwnerQuestionPageKey = (typeof OWNER_QUESTION_PAGE_KEYS)[number];

export interface OwnerQuestionPageContent {
  cluster: QuestionClusterKey;
  lastReviewedAt: string;
  primaryHubRoute: SolutionPageKey;
  question: string;
  shortAnswer: string;
  ownerPain: string;
  directAnswerBullets: string[];
  decisionSection: {
    title: string;
    intro: string;
    columns: [string, string, string];
    rows: Array<{
      label: string;
      recommendation: string;
      why: string;
    }>;
  };
  operatorChecklist: string[];
  faq: Array<{
    question: string;
    answer: string;
  }>;
  sources: Array<{
    category: 'Industry context' | 'Settro public claim' | 'Public app proof';
    label: string;
    href: string;
    note: string;
  }>;
  relatedResources: Array<{
    label: string;
    path: string;
  }>;
  recommendedNextStep: {
    title: string;
    description: string;
    label: string;
    path: string;
  };
}

export const ownerQuestionPages = ownerQuestionPagesRaw as Record<OwnerQuestionPageKey, OwnerQuestionPageContent>;

export function isOwnerQuestionPageKey(value: string): value is OwnerQuestionPageKey {
  return OWNER_QUESTION_PAGE_KEYS.includes(value as OwnerQuestionPageKey);
}
