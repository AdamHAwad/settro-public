import express, { Request, Response } from 'express';
import { db } from '../lib/db';
import { logger } from '../lib/logger';
import type { ApiResponse } from '../types';

const router = express.Router();

/**
 * Dashboard statistics endpoint
 * Returns overview metrics for the dashboard
 */
router.get('/stats', async (req: Request, res: Response<ApiResponse<{
  totalConversations: number;
  activeLeads: number;
  bookedMeetings: number;
  messagesThisMonth: number;
  conversionRate: number;
  avgResponseTime: string;
}>>) => {
  try {
    const { client_id } = req.query;

    if (!client_id || typeof client_id !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_CLIENT_ID',
          message: 'client_id query parameter is required',
        },
      });
    }

    // Get total conversations count
    const totalConversationsResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count FROM contacts WHERE client_id = $1`,
      [client_id]
    );
    const totalConversations = Number(totalConversationsResult?.count || 0);

    // Get active leads (contacts with lead_score > 0 and not in disqualified/booked states)
    const activeLeadsResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM contacts
       WHERE client_id = $1
       AND lead_score > 0
       AND state NOT IN ('disqualified', 'booked')`,
      [client_id]
    );
    const activeLeads = Number(activeLeadsResult?.count || 0);

    // Get booked meetings count
    const bookedMeetingsResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM bookings
       WHERE client_id = $1`,
      [client_id]
    );
    const bookedMeetings = Number(bookedMeetingsResult?.count || 0);

    // Get messages sent this month
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const messagesThisMonthResult = await db.queryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM messages m
       JOIN contacts c ON m.contact_id = c.id
       WHERE c.client_id = $1
       AND m.timestamp >= $2
       AND m.sender = 'bot'`,
      [client_id, startOfMonth]
    );
    const messagesThisMonth = Number(messagesThisMonthResult?.count || 0);

    // Calculate conversion rate (bookings / conversations * 100)
    const conversionRate = totalConversations > 0
      ? Number(((bookedMeetings / totalConversations) * 100).toFixed(1))
      : 0;

    // Calculate average response time
    // Get time between user messages and next bot messages
    const avgResponseResult = await db.queryOne<{ avg_seconds: number }>(
      `WITH response_times AS (
        SELECT
          EXTRACT(EPOCH FROM (
            LEAD(m1.timestamp) OVER (PARTITION BY m1.contact_id ORDER BY m1.timestamp) - m1.timestamp
          )) as seconds
        FROM messages m1
        JOIN contacts c ON m1.contact_id = c.id
        WHERE c.client_id = $1
        AND m1.sender = 'user'
        AND EXISTS (
          SELECT 1 FROM messages m2
          WHERE m2.contact_id = m1.contact_id
          AND m2.timestamp > m1.timestamp
          AND m2.sender = 'bot'
          ORDER BY m2.timestamp ASC
          LIMIT 1
        )
      )
      SELECT AVG(seconds) as avg_seconds
      FROM response_times
      WHERE seconds IS NOT NULL`,
      [client_id]
    );

    const avgSeconds = Number(avgResponseResult?.avg_seconds || 0);
    let avgResponseTime: string;

    if (avgSeconds < 60) {
      avgResponseTime = '< 1 min';
    } else if (avgSeconds < 120) {
      avgResponseTime = '< 2 min';
    } else if (avgSeconds < 300) {
      avgResponseTime = '< 5 min';
    } else if (avgSeconds < 600) {
      avgResponseTime = '< 10 min';
    } else {
      const minutes = Math.round(avgSeconds / 60);
      avgResponseTime = `~${minutes} min`;
    }

    return res.json({
      success: true,
      data: {
        totalConversations,
        activeLeads,
        bookedMeetings,
        messagesThisMonth,
        conversionRate,
        avgResponseTime,
      },
    });
  } catch (error) {
    logger.error({ error, clientId: req.query.client_id }, 'Failed to fetch dashboard stats');
    return res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch dashboard statistics',
      },
    });
  }
});

/**
 * Recent activity feed endpoint
 * Returns recent events like bookings, new leads, and conversations
 */
router.get('/activity', async (req: Request, res: Response<ApiResponse<Array<{
  id: string;
  type: 'booking' | 'new_lead' | 'conversation' | 'reply';
  message: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}>>>) => {
  try {
    const { client_id } = req.query;
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 50);

    if (!client_id || typeof client_id !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_CLIENT_ID',
          message: 'client_id query parameter is required',
        },
      });
    }

    // Get recent bookings
    const recentBookings = await db.query<{
      id: string;
      scheduled_at: Date;
      created_at: Date;
      contact_id: string;
      username: string;
    }>(
      `SELECT
        b.id,
        b.scheduled_at,
        b.created_at,
        c.id as contact_id,
        c.username
       FROM bookings b
       JOIN contacts c ON b.contact_id = c.id
       WHERE b.client_id = $1
       ORDER BY b.created_at DESC
       LIMIT $2`,
      [client_id, Math.ceil(limit / 3)]
    );

    // Get recent high-scoring leads (contacts with lead_score increase)
    const recentLeads = await db.query<{
      id: string;
      username: string;
      lead_score: number;
      created_at: Date;
      state: string;
    }>(
      `SELECT
        id,
        username,
        lead_score,
        created_at,
        state
       FROM contacts
       WHERE client_id = $1
       AND lead_score >= 50
       AND state NOT IN ('disqualified', 'booked')
       ORDER BY created_at DESC
       LIMIT $2`,
      [client_id, Math.ceil(limit / 3)]
    );

    // Get recent conversations (new contacts)
    const recentConversations = await db.query<{
      id: string;
      username: string;
      created_at: Date;
    }>(
      `SELECT
        id,
        username,
        created_at
       FROM contacts
       WHERE client_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [client_id, Math.ceil(limit / 3)]
    );

    // Combine and format activity items
    const activityItems: Array<{
      id: string;
      type: 'booking' | 'new_lead' | 'conversation' | 'reply';
      message: string;
      timestamp: Date;
      metadata?: Record<string, unknown>;
    }> = [];

    // Add bookings
    for (const booking of recentBookings) {
      activityItems.push({
        id: booking.id,
        type: 'booking',
        message: `New booking scheduled with ${booking.username ? '@' + booking.username : 'a contact'}`,
        timestamp: booking.created_at,
        metadata: {
          contact_id: booking.contact_id,
          scheduled_at: booking.scheduled_at,
        },
      });
    }

    // Add leads
    for (const lead of recentLeads) {
      activityItems.push({
        id: lead.id,
        type: 'new_lead',
        message: `New qualified lead: ${lead.username ? '@' + lead.username : 'a contact'} (score: ${lead.lead_score})`,
        timestamp: lead.created_at,
        metadata: {
          contact_id: lead.id,
          lead_score: lead.lead_score,
          state: lead.state,
        },
      });
    }

    // Add conversations
    for (const conversation of recentConversations) {
      activityItems.push({
        id: conversation.id,
        type: 'conversation',
        message: `New conversation started with ${conversation.username ? '@' + conversation.username : 'a contact'}`,
        timestamp: conversation.created_at,
        metadata: {
          contact_id: conversation.id,
        },
      });
    }

    // Sort by timestamp (most recent first) and limit
    activityItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const limitedItems = activityItems.slice(0, limit);

    return res.json({
      success: true,
      data: limitedItems,
    });
  } catch (error) {
    logger.error({ error, clientId: req.query.client_id }, 'Failed to fetch recent activity');
    return res.status(500).json({
      success: false,
      error: {
        code: 'FETCH_FAILED',
        message: 'Failed to fetch recent activity',
      },
    });
  }
});

export default router;
