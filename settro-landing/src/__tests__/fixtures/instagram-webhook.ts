import type { InstagramWebhookPayload } from '../../types';

export const inboundMessageFixture: InstagramWebhookPayload = {
  object: 'instagram',
  entry: [
    {
      id: '1234567890',
      time: Date.now(),
      messaging: [
        {
          sender: { id: 'user_instagram_id_123' },
          recipient: { id: 'page_instagram_id_456' },
          timestamp: Date.now(),
          message: {
            mid: 'message_id_abc123',
            text: 'Hi, I saw your post about the new pizza menu. I want to order!',
          },
        },
      ],
    },
  ],
};

export const objectionMessageFixture: InstagramWebhookPayload = {
  object: 'instagram',
  entry: [
    {
      id: '1234567890',
      time: Date.now(),
      messaging: [
        {
          sender: { id: 'user_instagram_id_123' },
          recipient: { id: 'page_instagram_id_456' },
          timestamp: Date.now(),
          message: {
            mid: 'message_id_abc124',
            text: 'Is this an automated system?',
          },
        },
      ],
    },
  ],
};

export const bookingIntentFixture: InstagramWebhookPayload = {
  object: 'instagram',
  entry: [
    {
      id: '1234567890',
      time: Date.now(),
      messaging: [
        {
          sender: { id: 'user_instagram_id_123' },
          recipient: { id: 'page_instagram_id_456' },
          timestamp: Date.now(),
          message: {
            mid: 'message_id_abc125',
            text: 'Yes, I would love to place an order!',
          },
        },
      ],
    },
  ],
};
