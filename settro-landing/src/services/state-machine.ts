import { db } from '../lib/db';
import { logger } from '../lib/logger';
import type { Contact, ConversationState, Message, Client, ObjectionTemplate } from '../types';
import { llmService } from './llm';
import { instagramService } from './instagram';

interface StateTransitionResult {
  new_state: ConversationState;
  should_send_message: boolean;
  message?: string;
  lead_score_delta?: number;
  confidence?: number;
  needs_human_review?: boolean;
}

export class StateMachine {
  /**
   * Process incoming message and determine state transitions
   */
  async processMessage(
    contact: Contact,
    client: Client,
    incomingMessage: string
  ): Promise<StateTransitionResult> {
    try {
      logger.info({
        contactId: contact.id,
        currentState: contact.state,
        messagePreview: incomingMessage.substring(0, 50),
      }, 'Processing message through state machine');

      // Get conversation history
      const messages = await this.getConversationHistory(contact.id);

      // Get objection templates for this client
      const objectionTemplates = await this.getObjectionTemplates(client.id);

      // Generate LLM response
      const llmResponse = await llmService.generateResponse({
        contact,
        messages,
        client,
        objection_templates: objectionTemplates,
      });

      // Update conversation metadata from LLM response
      if (llmResponse.metadata) {
        await this.updateConversationMetadata(contact.id, llmResponse.metadata);
      }

      // Determine state transition based on phase
      const newState = this.mapPhaseToState(
        llmResponse.metadata?.phase || contact.conversation_metadata?.phase || 'opening',
        contact.state
      );

      // Calculate lead score delta from qualification signals
      const qualificationScore = llmResponse.metadata?.qualification_signals?.score || 0;
      const leadScoreDelta = this.calculateLeadScoreDelta(qualificationScore, contact.lead_score);

      // Track analytics event
      if (newState !== contact.state) {
        await this.trackStateTransition(contact, client, contact.state, newState);
      }

      // Check for suggested actions (e.g., send_booking_link, mark_disqualified)
      const requiresHuman = llmResponse.suggested_actions?.includes('requires_human') || false;

      return {
        new_state: newState,
        should_send_message: !requiresHuman,
        message: llmResponse.message,
        lead_score_delta: leadScoreDelta,
      };
    } catch (error) {
      logger.error({
        error,
        contactId: contact.id,
      }, 'State machine processing failed');

      // Fail gracefully - don't change state, flag for human
      return {
        new_state: contact.state,
        should_send_message: false,
      };
    }
  }

  /**
   * Handle booking confirmation (from Calendly webhook)
   */
  async handleBookingConfirmed(contact: Contact, client: Client): Promise<void> {
    logger.info({
      contactId: contact.id,
    }, 'Handling booking confirmation');

    // Transition to booked state
    await db.query(
      `UPDATE contacts SET state = $1, updated_at = NOW() WHERE id = $2`,
      ['booked', contact.id]
    );

    // Send confirmation message
    const confirmationMessage = `Awesome! I see you've placed your order 🎉 We're getting started on it right now. Really looking forward to serving you!`;

    try {
      await instagramService.sendMessage({
        recipientId: contact.instagram_user_id,
        text: confirmationMessage,
        accessToken: client.access_token,
      });

      // Save message to history
      await this.saveMessage(contact.id, 'bot', confirmationMessage);

      // Track analytics
      await this.trackAnalyticsEvent(client.id, contact.id, 'booked');
    } catch (error) {
      logger.error({
        error,
        contactId: contact.id,
      }, 'Failed to send order confirmation');
    }
  }

  /**
   * Send reminder for upcoming reservation
   */
  async sendBookingReminder(bookingId: string): Promise<void> {
    const booking = await db.queryOne<{
      id: string;
      contact_id: string;
      client_id: string;
      scheduled_at: Date;
    }>(
      `SELECT id, contact_id, client_id, scheduled_at FROM bookings WHERE id = $1`,
      [bookingId]
    );

    if (!booking) {
      logger.warn({ bookingId }, 'Booking not found for reminder');
      return;
    }

    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [booking.contact_id]
    );

    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [booking.client_id]
    );

    if (!contact || !client) {
      logger.warn({ bookingId }, 'Contact or client not found for reminder');
      return;
    }

    const reminderMessage = `Hey! Quick reminder about your reservation tomorrow at ${booking.scheduled_at.toLocaleTimeString()}. Really excited to see you! 😊 Just reply 'yes' to confirm you're still coming.`;

    try {
      await instagramService.sendMessage({
        recipientId: contact.instagram_user_id,
        text: reminderMessage,
        accessToken: client.access_token,
      });

      // Update booking
      await db.query(
        `UPDATE bookings SET reminder_sent_at = NOW() WHERE id = $1`,
        [bookingId]
      );

      await this.saveMessage(contact.id, 'bot', reminderMessage);
    } catch (error) {
      logger.error({
        error,
        bookingId,
      }, 'Failed to send booking reminder');
    }
  }

  /**
   * Map conversation phase to conversation state
   */
  private mapPhaseToState(
    phase: string,
    currentState: ConversationState
  ): ConversationState {
    const phaseToStateMap: Record<string, ConversationState> = {
      'opening': 'prospect',
      'discovery': 'qualifying',
      'challenge': 'qualifying',
      'decision_required': 'qualifying',
      'offering': 'booking_offered',
      'booking': 'booking_offered',
      'disqualified': 'disqualified',
    };

    return phaseToStateMap[phase] || currentState;
  }

  /**
   * Calculate lead score delta from qualification signals
   */
  private calculateLeadScoreDelta(qualificationScore: number, _currentLeadScore: number): number {
    // Map qualification score (-10 to +10) to lead score delta
    if (qualificationScore >= 6) return 15;
    if (qualificationScore >= 4) return 10;
    if (qualificationScore >= 2) return 5;
    if (qualificationScore >= 0) return 0;
    if (qualificationScore >= -3) return -5;
    return -10;
  }

  /**
   * Update conversation metadata after each message
   */
  private async updateConversationMetadata(
    contactId: string,
    metadata: {
      phase: string;
      discovery_checklist: any;
      qualification_signals: any;
      message_count: number;
    }
  ): Promise<void> {
    await db.query(
      `UPDATE contacts
       SET conversation_metadata = $1,
           updated_at = NOW()
       WHERE id = $2`,
      [JSON.stringify(metadata), contactId]
    );
  }

  /**
   * Get conversation history for a contact
   */
  private async getConversationHistory(contactId: string): Promise<Message[]> {
    return db.query<Message>(
      `SELECT * FROM messages WHERE contact_id = $1 ORDER BY timestamp ASC LIMIT 20`,
      [contactId]
    );
  }

  /**
   * Get objection templates for client
   */
  private async getObjectionTemplates(clientId: string): Promise<ObjectionTemplate[]> {
    // Get both client-specific and global templates
    return db.query<ObjectionTemplate>(
      `SELECT * FROM objection_templates
       WHERE (client_id = $1 OR client_id IS NULL) AND is_active = true`,
      [clientId]
    );
  }

  /**
   * Save message to database
   */
  async saveMessage(
    contactId: string,
    sender: 'user' | 'bot' | 'human',
    text: string,
    instagramMessageId?: string
  ): Promise<void> {
    await db.query(
      `INSERT INTO messages (contact_id, sender, text, instagram_message_id)
       VALUES ($1, $2, $3, $4)`,
      [contactId, sender, text, instagramMessageId]
    );

    // Update contact's last_message_at
    await db.query(
      `UPDATE contacts SET last_message_at = NOW() WHERE id = $1`,
      [contactId]
    );
  }

  /**
   * Track state transition analytics
   */
  private async trackStateTransition(
    contact: Contact,
    client: Client,
    fromState: ConversationState,
    toState: ConversationState
  ): Promise<void> {
    const eventTypeMap: Record<string, string> = {
      prospect_qualifying: 'conversation_started',
      qualifying_booking_offered: 'qualified',
      booking_offered_booked: 'booked',
      qualifying_disqualified: 'disqualified',
    };

    const eventType = eventTypeMap[`${fromState}_${toState}`];
    if (eventType) {
      await this.trackAnalyticsEvent(client.id, contact.id, eventType);
    }
  }

  /**
   * Track analytics event
   */
  private async trackAnalyticsEvent(
    clientId: string,
    contactId: string | undefined,
    eventType: string,
    eventData: Record<string, unknown> = {}
  ): Promise<void> {
    await db.query(
      `INSERT INTO analytics_events (client_id, contact_id, event_type, event_data)
       VALUES ($1, $2, $3, $4)`,
      [clientId, contactId || null, eventType, JSON.stringify(eventData)]
    );
  }
}

export const stateMachine = new StateMachine();
