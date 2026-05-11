import express, { Request, Response } from 'express';
import { db } from '../lib/db';
import { logger } from '../lib/logger';
import { instagramService } from '../services/instagram';
import { stateMachine } from '../services/state-machine';
import { Resend } from 'resend';
import type { Contact, Message, Booking, Client, ApiResponse, PaginatedResponse } from '../types';

const router = express.Router();

/**
 * Health check endpoint
 */
router.get('/health', async (_req: Request, res: Response<ApiResponse<{ status: string; db: boolean }>>) => {
  const dbHealthy = await db.healthCheck();

  res.status(dbHealthy ? 200 : 503).json({
    success: dbHealthy,
    data: {
      status: dbHealthy ? 'healthy' : 'unhealthy',
      db: dbHealthy,
    },
  });
});

/**
 * Get all conversations with pagination and filtering
 */
router.get('/conversations', async (req: Request, res: Response<ApiResponse<PaginatedResponse<Contact>>>) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = parseInt(req.query.pageSize as string) || 20;
    const state = req.query.state as string;
    const clientId = req.query.client_id as string;

    const offset = (page - 1) * pageSize;

    let whereClause = '1=1';
    const params: unknown[] = [];

    if (state) {
      params.push(state);
      whereClause += ` AND state = $${params.length}`;
    }

    if (clientId) {
      params.push(clientId);
      whereClause += ` AND client_id = $${params.length}`;
    }

    // Get total count
    const countResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM contacts WHERE ${whereClause}`,
      params
    );
    const total = countResult?.count || 0;

    // Get paginated results with last message info
    params.push(pageSize, offset);
    const contacts = await db.query<Contact & { last_message?: string; last_sender?: string; message_count?: number }>(
      `SELECT
        c.*,
        (SELECT m.text FROM messages m WHERE m.contact_id = c.id ORDER BY m.timestamp DESC LIMIT 1) as last_message,
        (SELECT m.sender FROM messages m WHERE m.contact_id = c.id ORDER BY m.timestamp DESC LIMIT 1) as last_sender,
        (SELECT COUNT(*) FROM messages m WHERE m.contact_id = c.id) as message_count
       FROM contacts c
       WHERE ${whereClause}
       ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      success: true,
      data: {
        conversations: contacts,
        items: contacts, // Keep for backward compatibility
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch conversations');
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch conversations',
      },
    });
  }
});

/**
 * Get single conversation with full message history
 */
router.get('/conversations/:contactId', async (req: Request, res: Response<ApiResponse<{ contact: Contact; messages: Message[] }>>) => {
  try {
    const { contactId } = req.params;

    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [contactId]
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Conversation not found',
        },
      });
    }

    const messages = await db.query<Message>(
      `SELECT * FROM messages WHERE contact_id = $1 ORDER BY timestamp ASC`,
      [contactId]
    );

    return res.json({
      success: true,
      data: {
        contact,
        messages,
      },
    });
  } catch (error) {
    logger.error({ error, contactId: req.params.contactId }, 'Failed to fetch conversation');
    return res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch conversation',
      },
    });
  }
});

/**
 * Get all leads with filtering and sorting
 * Leads are contacts with lead_score > 0 or in qualifying/qualified/booked states
 */
router.get('/leads', async (req: Request, res: Response<ApiResponse<PaginatedResponse<Contact>>>) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = parseInt(req.query.pageSize as string) || 20;
    const state = req.query.state as string;
    const clientId = req.query.client_id as string;
    const minScore = parseInt(req.query.min_score as string) || 0;

    const offset = (page - 1) * pageSize;

    let whereClause = '1=1';
    const params: unknown[] = [];

    // Only show leads (not all contacts)
    whereClause += ` AND (lead_score > 0 OR state IN ('qualifying', 'qualified', 'booked'))`;

    if (state && state !== 'all') {
      params.push(state);
      whereClause += ` AND state = $${params.length}`;
    }

    if (clientId) {
      params.push(clientId);
      whereClause += ` AND client_id = $${params.length}`;
    }

    if (minScore > 0) {
      params.push(minScore);
      whereClause += ` AND lead_score >= $${params.length}`;
    }

    // Get total count
    const countResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM contacts WHERE ${whereClause}`,
      params
    );
    const total = countResult?.count || 0;

    // Get paginated results with message count
    params.push(pageSize, offset);
    const leads = await db.query<Contact & { message_count?: number }>(
      `SELECT
        c.*,
        (SELECT COUNT(*) FROM messages m WHERE m.contact_id = c.id) as message_count
       FROM contacts c
       WHERE ${whereClause}
       ORDER BY c.lead_score DESC, c.last_message_at DESC NULLS LAST
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      success: true,
      data: {
        items: leads,
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch leads');
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch leads',
      },
    });
  }
});

/**
 * Refresh profile info for a contact from Instagram
 */
router.post('/conversations/:contactId/refresh-profile', async (req: Request, res: Response<ApiResponse<Contact>>) => {
  try {
    const { contactId } = req.params;

    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [contactId]
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Contact not found',
        },
      });
    }

    // Get client to access token
    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [contact.client_id]
    );

    if (!client) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'CLIENT_NOT_FOUND',
          message: 'Client not found',
        },
      });
    }

    // Fetch profile info from Instagram
    const profileInfo = await instagramService.getUserProfile(
      contact.instagram_user_id,
      client.access_token
    );

    if (profileInfo) {
      // Update contact with profile info
      // Note: Instagram API doesn't provide profile pictures for DM users
      await db.query(
        `UPDATE contacts
         SET username = $1, full_name = $2, updated_at = NOW()
         WHERE id = $3`,
        [
          profileInfo.username || contact.username,
          profileInfo.name || contact.full_name,
          contactId,
        ]
      );

      // Fetch updated contact
      const updatedContact = await db.queryOne<Contact>(
        `SELECT * FROM contacts WHERE id = $1`,
        [contactId]
      );

      return res.json({
        success: true,
        data: updatedContact!,
      });
    }

    return res.json({
      success: true,
      data: contact,
    });
  } catch (error) {
    logger.error({ error, contactId: req.params.contactId }, 'Failed to refresh profile');
    return res.status(500).json({
      success: false,
      error: {
        code: 'REFRESH_FAILED',
        message: 'Failed to refresh profile',
      },
    });
  }
});

/**
 * Send manual message (human override)
 */
router.post('/conversations/:contactId/message', async (req: Request, res: Response<ApiResponse<{ message_id: string }>>) => {
  try {
    const { contactId } = req.params;
    const { text } = req.body;

    if (!text || typeof text !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Message text is required',
        },
      });
    }

    // Get contact and client
    const contact = await db.queryOne<Contact>(
      `SELECT * FROM contacts WHERE id = $1`,
      [contactId]
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Contact not found',
        },
      });
    }

    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [contact.client_id]
    );

    if (!client) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Client not found',
        },
      });
    }

    // Send message via Instagram
    const result = await instagramService.sendMessage({
      recipientId: contact.instagram_user_id,
      text,
      accessToken: client.access_token,
    });

    // Save to database
    await stateMachine.saveMessage(contactId, 'human', text, result.message_id);

    // Log human takeover
    await db.query(
      `INSERT INTO audit_logs (client_id, contact_id, event_type, details)
       VALUES ($1, $2, 'HUMAN_MESSAGE_SENT', $3)`,
      [client.id, contactId, JSON.stringify({ text_preview: text.substring(0, 100) })]
    );

    return res.json({
      success: true,
      data: {
        message_id: result.message_id,
      },
    });
  } catch (error) {
    logger.error({ error, contactId: req.params.contactId }, 'Failed to send manual message');
    return res.status(500).json({
      success: false,
      error: {
        code: 'SEND_FAILED',
        message: 'Failed to send message',
      },
    });
  }
});

/**
 * Pause/resume automation for a conversation
 */
router.patch('/conversations/:contactId/automation', async (req: Request, res: Response<ApiResponse<{ status: string }>>) => {
  try {
    const { contactId } = req.params;
    const { paused, human_owner } = req.body;

    if (typeof paused !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Paused flag must be a boolean',
        },
      });
    }

    await db.query(
      `UPDATE contacts SET human_owner = $1, updated_at = NOW() WHERE id = $2`,
      [paused ? (human_owner || 'manual') : null, contactId]
    );

    // Log action
    await db.query(
      `INSERT INTO audit_logs (contact_id, event_type, details)
       VALUES ($1, $2, $3)`,
      [contactId, paused ? 'AUTOMATION_PAUSED' : 'AUTOMATION_RESUMED', JSON.stringify({ human_owner })]
    );

    return res.json({
      success: true,
      data: {
        status: paused ? 'paused' : 'active',
      },
    });
  } catch (error) {
    logger.error({ error, contactId: req.params.contactId }, 'Failed to update automation status');
    return res.status(500).json({
      success: false,
      error: {
        code: 'UPDATE_FAILED',
        message: 'Failed to update automation status',
      },
    });
  }
});

/**
 * Get analytics/metrics for a client
 */
router.get('/metrics', async (req: Request, res: Response<ApiResponse<Record<string, number>>>) => {
  try {
    const { client_id, start_date, end_date } = req.query;

    const clientId = client_id as string;
    const startDate = start_date ? new Date(start_date as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = end_date ? new Date(end_date as string) : new Date();

    // Get conversation counts by state
    const stateCounts = await db.query<{ state: string; count: number }>(
      `SELECT state, COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
       AND created_at BETWEEN $2 AND $3
       GROUP BY state`,
      [clientId, startDate, endDate]
    );

    // Get analytics events
    const eventCounts = await db.query<{ event_type: string; count: number }>(
      `SELECT event_type, COUNT(*) as count
       FROM analytics_events
       WHERE client_id = $1
       AND created_at BETWEEN $2 AND $3
       GROUP BY event_type`,
      [clientId, startDate, endDate]
    );

    // Get booking stats
    const bookingStats = await db.queryOne<{ total: number; confirmed: number; attended: number }>(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN confirmed = true THEN 1 ELSE 0 END) as confirmed,
         SUM(CASE WHEN attended = true THEN 1 ELSE 0 END) as attended
       FROM bookings
       WHERE client_id = $1
       AND created_at BETWEEN $2 AND $3`,
      [clientId, startDate, endDate]
    );

    const metrics: Record<string, number> = {
      total_conversations: stateCounts.reduce((sum, s) => sum + Number(s.count), 0),
      ...Object.fromEntries(stateCounts.map(s => [`conversations_${s.state}`, Number(s.count)])),
      ...Object.fromEntries(eventCounts.map(e => [`events_${e.event_type}`, Number(e.count)])),
      total_bookings: Number(bookingStats?.total || 0),
      confirmed_bookings: Number(bookingStats?.confirmed || 0),
      attended_bookings: Number(bookingStats?.attended || 0),
    };

    // Calculate conversion rates
    if (metrics.total_conversations > 0) {
      metrics.booking_rate = Number(((metrics.total_bookings / metrics.total_conversations) * 100).toFixed(2));
    }

    if (metrics.total_bookings > 0) {
      metrics.show_up_rate = Number(((metrics.attended_bookings / metrics.total_bookings) * 100).toFixed(2));
    }

    res.json({
      success: true,
      data: metrics,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch metrics');
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch metrics',
      },
    });
  }
});

/**
 * Get all bookings
 */
router.get('/bookings', async (req: Request, res: Response<ApiResponse<{ bookings: Booking[] }>>) => {
  try {
    const { client_id, upcoming } = req.query;

    let whereClause = '1=1';
    const params: unknown[] = [];

    if (client_id) {
      params.push(client_id);
      whereClause += ` AND client_id = $${params.length}`;
    }

    if (upcoming === 'true') {
      whereClause += ' AND scheduled_at > NOW()';
    }

    const bookings = await db.query<Booking>(
      `SELECT * FROM bookings WHERE ${whereClause} ORDER BY scheduled_at ASC`,
      params
    );

    res.json({
      success: true,
      data: {
        bookings: bookings,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch bookings');
    res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch bookings',
      },
    });
  }
});

/**
 * Check onboarding status for authenticated user
 */
router.get('/onboarding/status', async (req: Request, res: Response<ApiResponse<{ completed: boolean; client?: Client }>>) => {
  try {
    const { user_id } = req.query;

    if (!user_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_USER_ID',
          message: 'user_id query parameter is required',
        },
      });
    }

    // Check if user has a client record
    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE user_id = $1`,
      [user_id]
    );

    if (!client) {
      return res.json({
        success: true,
        data: {
          completed: false,
        },
      });
    }

    // Check if onboarding is complete
    // Onboarding is complete if user has Instagram connected AND offer configured
    const isCompleted = !!(
      client.onboarding_completed_at ||
      (client.access_token && client.offer_name)
    );

    return res.json({
      success: true,
      data: {
        completed: isCompleted,
        client: isCompleted ? client : undefined,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to check onboarding status');
    return res.status(500).json({
      success: false,
      error: {
        code: 'CHECK_FAILED',
        message: 'Failed to check onboarding status',
      },
    });
  }
});

/**
 * Mark onboarding as completed
 */
router.post('/onboarding/complete', async (req: Request, res: Response<ApiResponse<{ completed: boolean }>>) => {
  try {
    const { user_id } = req.body;

    if (!user_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_USER_ID',
          message: 'user_id is required',
        },
      });
    }

    // Mark onboarding as completed
    await db.query(
      `UPDATE clients
       SET onboarding_completed_at = NOW(), updated_at = NOW()
       WHERE user_id = $1 AND onboarding_completed_at IS NULL`,
      [user_id]
    );

    logger.info({ userId: user_id }, 'Onboarding marked as completed');

    return res.json({
      success: true,
      data: {
        completed: true,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to mark onboarding as complete');
    return res.status(500).json({
      success: false,
      error: {
        code: 'COMPLETE_FAILED',
        message: 'Failed to mark onboarding as complete',
      },
    });
  }
});

/**
 * Get client settings
 */
router.get('/settings', async (req: Request, res: Response<ApiResponse<Client>>) => {
  try {
    const { client_id, user_id } = req.query;

    if (!client_id && !user_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_PARAMETER',
          message: 'Either client_id or user_id query parameter is required',
        },
      });
    }

    let client: Client | null = null;

    if (user_id) {
      // Lookup by user_id (prefer this for authenticated users)
      client = await db.queryOne<Client>(
        `SELECT * FROM clients WHERE user_id = $1 AND is_active = true ORDER BY updated_at DESC LIMIT 1`,
        [user_id]
      );
    } else if (client_id) {
      // Fallback to client_id lookup
      client = await db.queryOne<Client>(
        `SELECT * FROM clients WHERE id = $1`,
        [client_id]
      );
    }

    if (!client) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Client not found',
        },
      });
    }

    return res.json({
      success: true,
      data: client,
    });
  } catch (error) {
    logger.error({ error }, 'Failed to fetch client settings');
    return res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch client settings',
      },
    });
  }
});

/**
 * Update client settings
 */
router.patch('/settings', async (req: Request, res: Response<ApiResponse<{ updated: boolean }>>) => {
  try {
    const { client_id, user_id } = req.query;
    const {
      offer_name,
      calendly_link,
      time_zone,
      settings,
    } = req.body;

    if (!client_id && !user_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_PARAMETER',
          message: 'Either client_id or user_id query parameter is required',
        },
      });
    }

    // Validate required fields
    if (offer_name !== undefined && (!offer_name || typeof offer_name !== 'string')) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'offer_name must be a non-empty string',
        },
      });
    }

    // Validate Calendly link URL format if provided
    if (calendly_link !== undefined && calendly_link) {
      try {
        new URL(calendly_link);
        if (!calendly_link.includes('calendly.com')) {
          return res.status(400).json({
            success: false,
            error: {
              code: 'INVALID_CALENDLY_LINK',
              message: 'Calendly link must be a valid calendly.com URL',
            },
          });
        }
      } catch {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_CALENDLY_LINK',
            message: 'Calendly link must be a valid URL',
          },
        });
      }
    }

    // Validate timezone if provided
    if (time_zone !== undefined && time_zone) {
      // Basic timezone validation - check if it looks like a valid IANA timezone
      if (typeof time_zone !== 'string' || !/^[A-Za-z_\/]+$/.test(time_zone)) {
        return res.status(400).json({
          success: false,
          error: {
            code: 'INVALID_TIMEZONE',
            message: 'Invalid timezone format',
          },
        });
      }
    }

    // Look up client by user_id or client_id
    let currentClient: Client | null = null;

    if (user_id) {
      // Lookup by user_id (prefer this for authenticated users)
      currentClient = await db.queryOne<Client>(
        `SELECT * FROM clients WHERE user_id = $1 AND is_active = true ORDER BY updated_at DESC LIMIT 1`,
        [user_id]
      );
    } else if (client_id) {
      // Fallback to client_id lookup
      currentClient = await db.queryOne<Client>(
        `SELECT * FROM clients WHERE id = $1`,
        [client_id]
      );
    }

    if (!currentClient) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Client not found',
        },
      });
    }

    // Use the actual client_id for the update
    const actualClientId = currentClient.id;

    // Merge settings (preserve existing settings, override with new ones)
    const mergedSettings = {
      ...(currentClient.settings || {}),
      ...(settings || {}),
    };

    // Build dynamic update query
    const updates: string[] = [];
    const values: unknown[] = [];
    let paramIndex = 1;

    if (offer_name !== undefined) {
      updates.push(`offer_name = $${paramIndex++}`);
      values.push(offer_name);
    }

    if (calendly_link !== undefined) {
      updates.push(`calendly_link = $${paramIndex++}`);
      values.push(calendly_link);
    }

    if (time_zone !== undefined) {
      updates.push(`time_zone = $${paramIndex++}`);
      values.push(time_zone);
    }

    if (settings !== undefined) {
      updates.push(`settings = $${paramIndex++}`);
      values.push(JSON.stringify(mergedSettings));
    }

    if (updates.length === 0) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_UPDATES',
          message: 'No valid fields provided for update',
        },
      });
    }

    // Add client_id to end of values array
    values.push(actualClientId);

    await db.query(
      `UPDATE clients SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramIndex}`,
      values
    );

    logger.info({ clientId: actualClientId }, 'Client settings updated');

    return res.json({
      success: true,
      data: {
        updated: true,
      },
    });
  } catch (error) {
    logger.error({ error, clientId: req.query.client_id, userId: req.query.user_id }, 'Failed to update client settings');
    return res.status(500).json({
      success: false,
      error: {
        code: 'UPDATE_FAILED',
        message: 'Failed to update client settings',
      },
    });
  }
});

/**
 * Backfill profile information for existing contacts
 */
router.post('/admin/backfill-profiles', async (req: Request, res: Response<ApiResponse<{ updated: number; failed: number }>>) => {
  try {
    const { client_id } = req.query;

    if (!client_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_CLIENT_ID',
          message: 'client_id is required',
        },
      });
    }

    // Get client to access token
    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [client_id]
    );

    if (!client) {
      return res.status(404).json({
        success: false,
        error: {
          code: 'CLIENT_NOT_FOUND',
          message: 'Client not found',
        },
      });
    }

    // Get all contacts without profile info
    const contacts = await db.query<Contact>(
      `SELECT * FROM contacts
       WHERE client_id = $1
         AND (username IS NULL OR full_name IS NULL)
       LIMIT 50`,
      [client_id]
    );

    let updated = 0;
    let failed = 0;

    for (const contact of contacts) {
      try {
        const profileInfo = await instagramService.getUserProfile(
          contact.instagram_user_id,
          client.access_token
        );

        if (profileInfo) {
          await db.query(
            `UPDATE contacts
             SET username = COALESCE($1, username),
                 full_name = COALESCE($2, full_name),
                 updated_at = NOW()
             WHERE id = $3`,
            [
              profileInfo.username,
              profileInfo.name,
              contact.id,
            ]
          );
          updated++;
        } else {
          failed++;
        }
      } catch (error) {
        logger.error({ error, contactId: contact.id }, 'Failed to fetch profile for contact');
        failed++;
      }
    }

    return res.json({
      success: true,
      data: {
        updated,
        failed,
      },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to backfill profiles');
    return res.status(500).json({
      success: false,
      error: {
        code: 'BACKFILL_FAILED',
        message: 'Failed to backfill profiles',
      },
    });
  }
});

/**
 * Get analytics data
 * GET /api/analytics?client_id={id}&period={7d|30d|90d|1y}
 */
router.get('/analytics', async (req: Request, res: Response<ApiResponse<any>>) => {
  try {
    const { client_id, period = '30d' } = req.query;

    if (!client_id) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_CLIENT_ID',
          message: 'client_id is required',
        },
      });
    }

    // Calculate date range based on period
    const now = new Date();
    let startDate = new Date();

    switch (period) {
      case '7d':
        startDate.setDate(now.getDate() - 7);
        break;
      case '30d':
        startDate.setDate(now.getDate() - 30);
        break;
      case '90d':
        startDate.setDate(now.getDate() - 90);
        break;
      case '1y':
        startDate.setFullYear(now.getFullYear() - 1);
        break;
      default:
        startDate.setDate(now.getDate() - 30);
    }

    // Get conversation trends (contacts created over time)
    const conversationTrends = await db.query<{ date: string; count: string }>(
      `SELECT
        DATE(created_at) as date,
        COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
         AND created_at >= $2
       GROUP BY DATE(created_at)
       ORDER BY date ASC`,
      [client_id, startDate]
    );

    // Get messages sent over time (all messages, not just bot)
    const messagesTrends = await db.query<{ date: string; count: string }>(
      `SELECT
        DATE(m.timestamp) as date,
        COUNT(*) as count
       FROM messages m
       JOIN contacts c ON m.contact_id = c.id
       WHERE c.client_id = $1
         AND m.timestamp >= $2
       GROUP BY DATE(m.timestamp)
       ORDER BY date ASC`,
      [client_id, startDate]
    );

    // Get conversion funnel data
    const funnelData = await db.query<{ state: string; count: string }>(
      `SELECT state, COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
       GROUP BY state`,
      [client_id]
    );

    const conversationsStarted = await db.queryOne<{ count: string }>(
      `SELECT COUNT(*) as count FROM contacts WHERE client_id = $1`,
      [client_id]
    );

    const leadsGenerated = await db.queryOne<{ count: string }>(
      `SELECT COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
         AND (state IN ('qualifying', 'qualified', 'booked') OR lead_score >= 25)`,
      [client_id]
    );

    const meetingsBooked = await db.queryOne<{ count: string }>(
      `SELECT COUNT(*) as count
       FROM bookings
       WHERE client_id = $1`,
      [client_id]
    );

    // Calculate response times
    const responseTimeData = await db.query<{ avg_response_seconds: string }>(
      `SELECT
        AVG(EXTRACT(EPOCH FROM (bot_msg.timestamp - user_msg.timestamp))) as avg_response_seconds
       FROM messages bot_msg
       JOIN messages user_msg ON bot_msg.contact_id = user_msg.contact_id
       JOIN contacts c ON bot_msg.contact_id = c.id
       WHERE c.client_id = $1
         AND bot_msg.sender = 'bot'
         AND user_msg.sender = 'user'
         AND bot_msg.timestamp > user_msg.timestamp
         AND bot_msg.timestamp >= $2
         AND NOT EXISTS (
           SELECT 1 FROM messages m2
           WHERE m2.contact_id = bot_msg.contact_id
             AND m2.sender = 'bot'
             AND m2.timestamp > user_msg.timestamp
             AND m2.timestamp < bot_msg.timestamp
         )`,
      [client_id, startDate]
    );

    const avgResponseSeconds = parseFloat(responseTimeData[0]?.avg_response_seconds || '0');
    let avgResponseTime = '< 1 min';
    if (avgResponseSeconds >= 3600) {
      avgResponseTime = `${Math.round(avgResponseSeconds / 3600)}h`;
    } else if (avgResponseSeconds >= 60) {
      avgResponseTime = `${Math.round(avgResponseSeconds / 60)}m`;
    } else if (avgResponseSeconds > 0) {
      avgResponseTime = `${Math.round(avgResponseSeconds)}s`;
    }

    // Get lead score distribution
    const leadScoreDistribution = await db.query<{ score_range: string; count: string }>(
      `SELECT
        CASE
          WHEN lead_score >= 75 THEN 'Hot (75-100)'
          WHEN lead_score >= 50 THEN 'Warm (50-74)'
          WHEN lead_score >= 25 THEN 'Cold (25-49)'
          ELSE 'New (0-24)'
        END as score_range,
        COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
       GROUP BY score_range
       ORDER BY MIN(lead_score) DESC`,
      [client_id]
    );

    // Get top states by message count
    const topStates = await db.query<{ state: string; message_count: string; contact_count: string }>(
      `SELECT
        c.state,
        COUNT(DISTINCT c.id) as contact_count,
        COUNT(m.id) as message_count
       FROM contacts c
       LEFT JOIN messages m ON m.contact_id = c.id
       WHERE c.client_id = $1
       GROUP BY c.state
       ORDER BY COUNT(m.id) DESC
       LIMIT 5`,
      [client_id]
    );

    // Fill in missing dates with zero values for continuous timeline
    const fillDateGaps = (
      data: Array<{ date: Date | string; count: string }>,
      start: Date,
      end: Date
    ): { labels: string[]; values: number[] } => {
      const dateMap = new Map<string, number>();

      // Add existing data to map - normalize the date format from database
      data.forEach(row => {
        // Database returns dates as Date objects or strings
        // Convert to YYYY-MM-DD format
        const dateStr = row.date instanceof Date
          ? row.date.toISOString().split('T')[0]
          : row.date.split('T')[0];
        dateMap.set(dateStr, parseInt(row.count));
      });

      // Generate all dates in range
      const labels: string[] = [];
      const values: number[] = [];
      const current = new Date(start);
      current.setHours(0, 0, 0, 0);

      while (current <= end) {
        // Format as YYYY-MM-DD to match database format
        const year = current.getFullYear();
        const month = String(current.getMonth() + 1).padStart(2, '0');
        const day = String(current.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;

        labels.push(dateStr);
        values.push(dateMap.get(dateStr) || 0);
        current.setDate(current.getDate() + 1);
      }

      return { labels, values };
    };

    const conversationTrendsData = fillDateGaps(conversationTrends, startDate, now);
    const messagesTrendsData = fillDateGaps(messagesTrends, startDate, now);

    return res.json({
      success: true,
      data: {
        conversationTrends: conversationTrendsData,
        messagesTrends: messagesTrendsData,
        conversionFunnel: {
          conversationsStarted: parseInt(conversationsStarted?.count || '0'),
          leadsGenerated: parseInt(leadsGenerated?.count || '0'),
          meetingsBooked: parseInt(meetingsBooked?.count || '0'),
        },
        responseMetrics: {
          avgResponseTime,
          avgResponseSeconds,
        },
        leadScoreDistribution: leadScoreDistribution.map(row => ({
          range: row.score_range,
          count: parseInt(row.count),
        })),
        topStates: topStates.map(row => ({
          state: row.state,
          contactCount: parseInt(row.contact_count),
          messageCount: parseInt(row.message_count),
        })),
        stateBreakdown: funnelData.map(row => ({
          state: row.state,
          count: parseInt(row.count),
        })),
      },
    });
  } catch (error) {
    logger.error({ error, clientId: req.query.client_id }, 'Failed to fetch analytics data');
    return res.status(500).json({
      success: false,
      error: {
        code: 'ANALYTICS_FETCH_FAILED',
        message: 'Failed to fetch analytics data',
      },
    });
  }
});

/**
 * Join waitlist - Add email to waitlist
 * POST /api/waitlist
 */
router.post('/waitlist', async (req: Request, res: Response<ApiResponse<{ email: string }>>) => {
  try {
    const { email } = req.body;

    // Validate email
    if (!email || typeof email !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EMAIL',
          message: 'Valid email is required',
        },
      });
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EMAIL_FORMAT',
          message: 'Invalid email format',
        },
      });
    }

    // Check if email already exists
    const existingEmail = await db.queryOne<{ email: string }>(
      'SELECT email FROM waitlist WHERE email = $1',
      [email.toLowerCase()]
    );

    if (existingEmail) {
      // Return success anyway to prevent email enumeration
      return res.json({
        success: true,
        data: { email: email.toLowerCase() },
      });
    }

    // Insert into waitlist
    await db.query(
      'INSERT INTO waitlist (email) VALUES ($1)',
      [email.toLowerCase()]
    );

    logger.info({ email: email.toLowerCase() }, 'New waitlist signup');

    return res.json({
      success: true,
      data: { email: email.toLowerCase() },
    });
  } catch (error) {
    logger.error({ error, email: req.body?.email }, 'Failed to add email to waitlist');
    return res.status(500).json({
      success: false,
      error: {
        code: 'WAITLIST_FAILED',
        message: 'Failed to join waitlist',
      },
    });
  }
});

/**
 * Contact form submission - Send email via Resend
 * POST /api/contact
 */
router.post('/contact', async (req: Request, res: Response<ApiResponse<{ submitted: boolean }>>) => {
  try {
    const { name, email, phone, restaurantName, message } = req.body;

    // Validate required fields
    if (!name || typeof name !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_NAME',
          message: 'Valid name is required',
        },
      });
    }

    if (!email || typeof email !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EMAIL',
          message: 'Valid email is required',
        },
      });
    }

    if (!restaurantName || typeof restaurantName !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_RESTAURANT_NAME',
          message: 'Restaurant name is required',
        },
      });
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_EMAIL_FORMAT',
          message: 'Invalid email format',
        },
      });
    }

    // Initialize Resend with API key
    const resend = new Resend(process.env.RESEND_API_KEY);

    // Build email HTML
    const emailHtml = `
      <h2>New Contact Form Submission</h2>
      <p><strong>Name:</strong> ${name}</p>
      <p><strong>Email:</strong> ${email}</p>
      ${phone ? `<p><strong>Phone:</strong> ${phone}</p>` : ''}
      <p><strong>Restaurant Name:</strong> ${restaurantName}</p>
      ${message ? `<p><strong>Message:</strong></p><p>${message.replace(/\n/g, '<br>')}</p>` : ''}
      <hr>
      <p><small>Submitted from Settro website</small></p>
    `;

    // Send email using Resend
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'Settro Contact <onboarding@resend.dev>',
      to: ['support@settro.net'],
      subject: `New Contact: ${restaurantName} - ${name}`,
      html: emailHtml,
      reply_to: email,
    });

    if (error) {
      logger.error({ error }, 'Failed to send contact email via Resend');
      return res.status(500).json({
        success: false,
        error: {
          code: 'EMAIL_SEND_FAILED',
          message: 'Failed to send contact email',
        },
      });
    }

    logger.info({ name, email, restaurantName }, 'Contact form submitted successfully');

    // Optionally store in database
    await db.query(
      `INSERT INTO contact_submissions (name, email, phone, restaurant_name, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [name, email, phone || null, restaurantName, message || null]
    ).catch(err => {
      // Log but don't fail if database insert fails
      logger.warn({ error: err }, 'Failed to store contact submission in database');
    });

    return res.json({
      success: true,
      data: { submitted: true },
    });
  } catch (error) {
    logger.error({ error }, 'Failed to process contact form submission');
    return res.status(500).json({
      success: false,
      error: {
        code: 'CONTACT_FAILED',
        message: 'Failed to process contact form',
      },
    });
  }
});

export default router;
