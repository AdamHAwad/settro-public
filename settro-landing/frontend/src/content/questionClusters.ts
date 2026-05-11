import type { OwnerQuestionPageKey } from './ownerQuestionPages';
import type { SolutionPageKey } from './pageKeys';

export type QuestionClusterKey =
  | 'phoneSms'
  | 'socialOrdering'
  | 'onlineOrderingIntegrations'
  | 'promoVideo'
  | 'campaignsRetentionReporting';

interface QuestionClusterResource {
  label: string;
  path: string;
}

interface QuestionClusterConfig {
  label: string;
  hubRoute: SolutionPageKey;
  questionKeys: OwnerQuestionPageKey[];
  supportingResources: QuestionClusterResource[];
}

export const PHONE_SMS_QUESTION_KEYS: OwnerQuestionPageKey[] = [
  'stopLosingPhoneOrdersDuringRush',
  'missedCallTextBackWorthIt',
  'missedCallTextBackVsVoicemail',
  'takeOrdersByTextAfterMissedCall',
  'measureLostPhoneOrderRevenue'
];

export const SOCIAL_ORDERING_QUESTION_KEYS: OwnerQuestionPageKey[] = [
  'howDoRestaurantsGetMoreOrdersFromSocialMedia',
  'howDoIGetRestaurantOrdersFromInstagram',
  'canRestaurantsTakeOrdersThroughInstagramDms',
  'canRestaurantsTakeOrdersThroughFacebookMessenger'
];

export const ONLINE_ORDERING_INTEGRATION_QUESTION_KEYS: OwnerQuestionPageKey[] = [
  'howCanMyRestaurantGetMoreDirectOnlineOrders',
  'whatIsTheBestOnlineOrderingSystemForSmallRestaurant',
  'doesSquareOnlineOrderingWorkForRestaurants',
  'doesCloverHaveOnlineOrderingForRestaurants',
  'doINeedAnotherTabletForRestaurantOnlineOrdering'
];

export const PROMO_VIDEO_QUESTION_KEYS: OwnerQuestionPageKey[] = [
  'howDoIMakeRestaurantPromoVideos',
  'whatIsTheBestAiVideoGeneratorForRestaurants',
  'howDoICreateRestaurantReelsFaster',
  'whatKindOfRestaurantReelsActuallyLeadToOrders'
];

export const CAMPAIGNS_RETENTION_REPORTING_QUESTION_KEYS: OwnerQuestionPageKey[] = [
  'howDoIWinBackInactiveRestaurantCustomers',
  'whatRestaurantTextMessageCampaignsActuallyWork',
  'howDoITrackRestaurantCampaignPerformance',
  'whatRestaurantMarketingKpisShouldITrack',
  'howDoIKnowIfInstagramOrFacebookIsDrivingOrders'
];

export const QUESTION_CLUSTERS: Record<QuestionClusterKey, QuestionClusterConfig> = {
  phoneSms: {
    label: 'Phone and SMS ordering',
    hubRoute: 'phoneOrderingSystem',
    questionKeys: PHONE_SMS_QUESTION_KEYS,
    supportingResources: [
      { label: 'Missed call text back software for restaurants', path: '/missed-call-text-back-software-for-restaurants' },
      { label: 'Restaurant phone ordering system', path: '/restaurant-phone-ordering-system' },
      { label: 'Revenue loss calculator', path: '/calculator' }
    ]
  },
  socialOrdering: {
    label: 'Social and DM ordering',
    hubRoute: 'socialMediaOrdering',
    questionKeys: SOCIAL_ORDERING_QUESTION_KEYS,
    supportingResources: [
      { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' },
      { label: 'Restaurant social ordering playbook', path: '/restaurant-social-ordering-playbook' },
      { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' }
    ]
  },
  onlineOrderingIntegrations: {
    label: 'Online ordering and POS integrations',
    hubRoute: 'restaurantOnlineOrderingSystem',
    questionKeys: ONLINE_ORDERING_INTEGRATION_QUESTION_KEYS,
    supportingResources: [
      { label: 'Restaurant online ordering system', path: '/restaurant-online-ordering-system' },
      { label: 'Square online ordering for restaurants', path: '/square-online-ordering-for-restaurants' },
      { label: 'Clover online ordering for restaurants', path: '/clover-online-ordering-for-restaurants' }
    ]
  },
  promoVideo: {
    label: 'Promo reels and AI video',
    hubRoute: 'aiVideoGenerator',
    questionKeys: PROMO_VIDEO_QUESTION_KEYS,
    supportingResources: [
      { label: 'AI video generator for restaurants', path: '/ai-video-generator-for-restaurants' },
      { label: 'Restaurant social ordering playbook', path: '/restaurant-social-ordering-playbook' },
      { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' }
    ]
  },
  campaignsRetentionReporting: {
    label: 'Campaigns, retention, and reporting',
    hubRoute: 'restaurantReEngagementCampaigns',
    questionKeys: CAMPAIGNS_RETENTION_REPORTING_QUESTION_KEYS,
    supportingResources: [
      { label: 'Restaurant re-engagement campaigns', path: '/restaurant-re-engagement-campaigns' },
      { label: 'Social media ordering for restaurants', path: '/social-media-ordering-for-restaurants' },
      { label: 'Restaurant social ordering playbook', path: '/restaurant-social-ordering-playbook' }
    ]
  }
};
