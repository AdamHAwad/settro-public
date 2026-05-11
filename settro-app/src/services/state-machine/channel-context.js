/**
 * Create a channel context object from conversation, restaurant, and contact.
 * This abstraction allows handlers to be channel-agnostic.
 */
export function createChannelContext(conversation, restaurant, contact) {
  const channel = conversation?.channel || 'sms';

  switch (channel) {
    case 'facebook':
      return {
        channel: 'facebook',
        recipientId: contact.facebook_user_id,
        senderId: restaurant.facebook_page_id,
        pageAccessToken: restaurant.facebook_page_access_token,
      };
    case 'instagram':
      return {
        channel: 'instagram',
        recipientId: contact.instagram_user_id,
        senderId: restaurant.facebook_page_id || restaurant.instagram_account_id,
        pageAccessToken: restaurant.facebook_page_access_token || restaurant.instagram_access_token,
      };
    case 'sms':
    default:
      return {
        channel: 'sms',
        recipientId: contact.phone_e164,
        senderId: restaurant.twilio_number,
      };
  }
}
