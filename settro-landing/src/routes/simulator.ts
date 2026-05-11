import express, { Request, Response } from 'express';
import { db } from '../lib/db';
import { logger } from '../lib/logger';
import { stateMachine } from '../services/state-machine';
import type { Contact, SimulatorSession } from '../types';

const router = express.Router();

/**
 * Calculate realistic typing delay based on message length
 * Simulates human typing speed: ~60-80 WPM = ~300-400ms per word
 */
function calculateTypingDelay(message: string): number {
  const words = message.split(/\s+/).length;
  const baseDelay = 500; // Minimum delay
  const perWordDelay = 350; // Average ms per word
  const typingTime = words * perWordDelay;
  const thinkingTime = 300; // Additional delay for "thinking"

  // Add some randomness (+/- 20%)
  const randomFactor = 0.8 + Math.random() * 0.4;

  return Math.min(
    Math.floor((baseDelay + typingTime + thinkingTime) * randomFactor),
    4000 // Max 4 seconds
  );
}

/**
 * Get existing simulator session or return null
 */
async function getSession(sessionId: string): Promise<SimulatorSession | null> {
  const result = await db.queryOne<SimulatorSession>(
    `SELECT * FROM simulator_sessions WHERE id = $1`,
    [sessionId]
  );
  return result;
}

/**
 * Create new simulator session with simulated contact
 */
async function createSimulatedSession(
  sessionId: string,
  clientConfig: any
): Promise<SimulatorSession> {
  // Create simulated contact first
  // Use a consistent UUID for all simulator contacts
  const simulatorClientId = '00000000-0000-0000-0000-000000000000'; // Special UUID for simulator

  const contactResult = await db.query<Contact>(
    `INSERT INTO contacts (
      client_id,
      instagram_user_id,
      username,
      full_name,
      language,
      state,
      lead_score,
      is_simulated,
      created_at,
      updated_at
    ) VALUES (
      $1,
      $2,
      'simulated_user',
      'Demo User',
      'en',
      'prospect',
      0,
      true,
      NOW(),
      NOW()
    ) RETURNING *`,
    [simulatorClientId, `sim_${sessionId}`]
  );

  const contact = contactResult[0];

  // Create session
  const sessionResult = await db.query<SimulatorSession>(
    `INSERT INTO simulator_sessions (
      id,
      contact_id,
      client_config,
      created_at,
      last_activity_at,
      completed,
      metadata
    ) VALUES ($1, $2, $3, NOW(), NOW(), false, '{}') RETURNING *`,
    [sessionId, contact.id, JSON.stringify(clientConfig)]
  );

  logger.info({ sessionId, contactId: contact.id }, 'Created new simulator session');

  return sessionResult[0];
}

/**
 * Find or create simulated contact for session
 */
async function findOrCreateSimulatedContact(session: SimulatorSession): Promise<Contact> {
  const contact = await db.queryOne<Contact>(
    `SELECT * FROM contacts WHERE id = $1`,
    [session.contact_id]
  );

  if (!contact) {
    throw new Error(`Contact not found for session ${session.id}`);
  }

  return contact;
}

/**
 * POST /api/simulator/send-message
 * Send a message in the simulated Instagram DM conversation
 */
router.post('/send-message', async (req: Request, res: Response) => {
  try {
    const { session_id, message, client_config } = req.body;

    // Validation
    if (!session_id || !message) {
      return res.status(400).json({
        error: 'session_id and message are required',
      });
    }

    if (message.length > 1000) {
      return res.status(400).json({
        error: 'Message too long (max 1000 characters)',
      });
    }

    // Default client config if not provided
    const config = client_config || {
      offer_name: 'Free Strategy Call',
      calendly_link: 'https://calendly.com/demo',
      instagram_username: 'demo_business',
      brand_voice: 'friendly and professional',
    };

    // Get or create session
    let session = await getSession(session_id);
    if (!session) {
      session = await createSimulatedSession(session_id, config);
    }

    // Get contact
    const contact = await findOrCreateSimulatedContact(session);

    // Save user message
    await stateMachine.saveMessage(contact.id, 'user', message);

    logger.info({ sessionId: session_id, contactId: contact.id, message }, 'Processing simulated message');

    // Process through state machine (SAME AS PRODUCTION!)
    const result = await stateMachine.processMessage(
      contact,
      config as any, // Treat config as Client for state machine
      message
    );

    // Update contact state and lead score
    const newLeadScore = contact.lead_score + (result.lead_score_delta || 0);
    await db.query(
      `UPDATE contacts
       SET state = $1, lead_score = $2, last_message_at = NOW(), updated_at = NOW()
       WHERE id = $3`,
      [result.new_state, newLeadScore, contact.id]
    );

    // Save bot response if one was generated
    if (result.should_send_message && result.message) {
      await stateMachine.saveMessage(contact.id, 'bot', result.message);
    }

    // Update session activity
    await db.query(
      `UPDATE simulator_sessions
       SET last_activity_at = NOW(),
           completed = $1,
           conversion_event = $2
       WHERE id = $3`,
      [
        result.new_state === 'booked' || result.new_state === 'disqualified',
        result.new_state === 'booked' ? 'booked' : result.new_state === 'disqualified' ? 'disqualified' : null,
        session_id,
      ]
    );

    // Calculate realistic typing delay
    const typing_delay_ms = result.message ? calculateTypingDelay(result.message) : 0;

    // Return response
    return res.json({
      message: result.message || '',
      state: result.new_state,
      lead_score: newLeadScore,
      typing_delay_ms,
      should_end_conversation: result.new_state === 'booked' || result.new_state === 'disqualified',
      metadata: {
        confidence: result.confidence,
        needs_human_review: result.needs_human_review,
      },
    });

  } catch (error: any) {
    logger.error({ error, message: error.message }, 'Failed to process simulated message');
    return res.status(500).json({
      error: 'Failed to process message',
      details: error.message,
    });
  }
});

/**
 * GET /api/simulator/session/:session_id
 * Get session details and conversation history
 */
router.get('/session/:session_id', async (req: Request, res: Response) => {
  try {
    const { session_id } = req.params;

    // Get session
    const session = await getSession(session_id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Get contact
    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [session.contact_id]
    );

    if (!contact) {
      return res.status(404).json({ error: 'Contact not found' });
    }

    // Get conversation history
    const messages = await db.query(
      `SELECT id, sender, text, timestamp, metadata
       FROM messages
       WHERE contact_id = $1
       ORDER BY timestamp ASC`,
      [contact.id]
    );

    return res.json({
      session_id,
      created_at: session.created_at,
      last_activity_at: session.last_activity_at,
      completed: session.completed,
      conversion_event: session.conversion_event,
      contact: {
        id: contact.id,
        state: contact.state,
        lead_score: contact.lead_score,
        language: contact.language,
      },
      messages,
      client_config: session.client_config,
    });

  } catch (error: any) {
    logger.error({ error }, 'Failed to get simulator session');
    return res.status(500).json({
      error: 'Failed to get session',
      details: error.message,
    });
  }
});

/**
 * POST /api/simulator/reset/:session_id
 * Reset a simulator session (clear messages, reset state)
 */
router.post('/reset/:session_id', async (req: Request, res: Response) => {
  try {
    const { session_id } = req.params;

    // Get session
    const session = await getSession(session_id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    // Delete all messages for this contact
    await db.query(
      `DELETE FROM messages WHERE contact_id = $1`,
      [session.contact_id]
    );

    // Reset contact state
    await db.query(
      `UPDATE contacts
       SET state = 'prospect', lead_score = 0, last_message_at = NULL, updated_at = NOW()
       WHERE id = $1`,
      [session.contact_id]
    );

    // Reset session
    await db.query(
      `UPDATE simulator_sessions
       SET last_activity_at = NOW(), completed = false, conversion_event = NULL
       WHERE id = $1`,
      [session_id]
    );

    logger.info({ sessionId: session_id }, 'Reset simulator session');

    return res.json({ success: true, message: 'Session reset successfully' });

  } catch (error: any) {
    logger.error({ error }, 'Failed to reset simulator session');
    return res.status(500).json({
      error: 'Failed to reset session',
      details: error.message,
    });
  }
});

export default router;
