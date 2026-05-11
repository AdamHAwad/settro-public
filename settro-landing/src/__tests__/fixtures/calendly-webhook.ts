import type { CalendlyWebhookPayload } from '../../types';

export const bookingCreatedFixture: CalendlyWebhookPayload = {
  event: 'invitee.created',
  payload: {
    event_type: {
      uuid: 'event_type_uuid_123',
      kind: 'One-on-One',
      name: 'Strategy Call',
    },
    event: {
      uuid: 'event_uuid_456',
      start_time: '2025-10-26T14:00:00Z',
      end_time: '2025-10-26T14:30:00Z',
      status: 'active',
    },
    invitee: {
      uuid: 'invitee_uuid_789',
      email: 'prospect@example.com',
      name: 'John Doe',
      custom_questions_answers: [
        {
          question: 'What is your Instagram handle?',
          answer: '@johndoe',
        },
      ],
    },
  },
};

export const bookingCanceledFixture: CalendlyWebhookPayload = {
  event: 'invitee.canceled',
  payload: {
    event_type: {
      uuid: 'event_type_uuid_123',
      kind: 'One-on-One',
      name: 'Strategy Call',
    },
    event: {
      uuid: 'event_uuid_456',
      start_time: '2025-10-26T14:00:00Z',
      end_time: '2025-10-26T14:30:00Z',
      status: 'canceled',
    },
    invitee: {
      uuid: 'invitee_uuid_789',
      email: 'prospect@example.com',
      name: 'John Doe',
    },
  },
};
