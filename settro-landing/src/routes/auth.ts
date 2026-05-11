import express, { Request, Response } from 'express';
import axios from 'axios';
import crypto from 'crypto';
import { config } from '../config';
import { db } from '../lib/db';
import { logger } from '../lib/logger';
import type { Client } from '../types';
import { instagramService } from '../services/instagram';

const router = express.Router();

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_SEPARATOR = '.';

const signStateFragment = (fragment: string) =>
  crypto
    .createHmac('sha256', config.security.encryptionKey)
    .update(fragment)
    .digest('base64url');

const generateOAuthState = (params: { userId?: string | null; clientId?: string | null }) => {
  const payload = {
    userId: params.userId && uuidRegex.test(params.userId) ? params.userId : undefined,
    clientId: params.clientId && uuidRegex.test(params.clientId) ? params.clientId : undefined,
    ts: Date.now(),
    nonce: crypto.randomBytes(10).toString('hex'),
  };

  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = signStateFragment(encoded);
  return `${encoded}${STATE_SEPARATOR}${signature}`;
};

const parseOAuthState = (
  stateValue: unknown
): {
  raw: string | null;
  userId?: string;
  clientId?: string;
} => {
  if (!stateValue || typeof stateValue !== 'string') {
    return { raw: stateValue && typeof stateValue === 'string' ? stateValue : null };
  }

  const [encoded, signature] = stateValue.split(STATE_SEPARATOR);

  if (!encoded || !signature) {
    return { raw: stateValue };
  }

  try {
    const expected = signStateFragment(encoded);
    if (expected.length !== signature.length) {
      return { raw: stateValue };
    }

    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      return { raw: stateValue };
    }

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      userId?: string;
      clientId?: string;
    };

    return {
      raw: stateValue,
      userId: decoded.userId && uuidRegex.test(decoded.userId) ? decoded.userId : undefined,
      clientId: decoded.clientId && uuidRegex.test(decoded.clientId) ? decoded.clientId : undefined,
    };
  } catch (error) {
    logger.warn({ error }, 'Failed to parse OAuth state payload - falling back to raw value');
    return { raw: stateValue };
  }
};

/**
 * Instagram OAuth - Step 1: Redirect to Instagram OAuth Dialog
 *
 * Using Instagram Login (new API) instead of Facebook Login
 *
 * Required scopes for Instagram Messaging:
 * - instagram_business_basic: Read Instagram profile info
 * - instagram_business_manage_messages: Send/receive Instagram DMs
 * - instagram_business_manage_comments: Manage comments
 * - instagram_business_content_publish: Publish content
 *
 * In Development Mode: Only works for app roles (Admin, Developer, Tester)
 * In Production Mode (after App Review): Works for all users
 */
router.get('/instagram/connect', (req: Request, res: Response) => {
  const userIdParam = typeof req.query.user_id === 'string' ? req.query.user_id : undefined;
  const clientIdParam = typeof req.query.client_id === 'string' ? req.query.client_id : undefined;

  const redirectUri = `${config.app.baseUrl}/auth/instagram/callback`;

  const scopes = [
    'instagram_business_basic',
    'instagram_business_manage_messages',
    'instagram_business_manage_comments',
    'instagram_business_content_publish',
  ];

  const authUrl = `https://www.instagram.com/oauth/authorize?` +
    `client_id=${config.instagram.appId}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=code` +
    `&scope=${scopes.join(',')}` +
    `&state=${generateOAuthState({ userId: userIdParam, clientId: clientIdParam })}`;

  logger.info({ userId: userIdParam, clientId: clientIdParam, redirectUri }, 'Redirecting to Instagram OAuth');

  res.redirect(authUrl);
});

/**
 * Instagram OAuth - Step 2: Handle OAuth Callback
 *
 * After user approves, Instagram redirects here with:
 * - code: Authorization code to exchange for access token
 * - state: The user_id we passed earlier
 */
router.get('/instagram/callback', async (req: Request, res: Response) => {
  try {
    const { code } = req.query;

    if (!code || typeof code !== 'string') {
      logger.error('No authorization code received');
      return res.status(400).send('Authorization failed: No code received');
    }

    const stateInfo = parseOAuthState(req.query.state);
    const validUserId = stateInfo.userId ?? null;

    logger.info(
      { stateUserId: stateInfo.userId, stateClientId: stateInfo.clientId },
      'Received Instagram OAuth callback'
    );

    const tokenUrl = `https://api.instagram.com/oauth/access_token`;
    const formData = new URLSearchParams({
      client_id: config.instagram.appId,
      client_secret: config.instagram.appSecret,
      grant_type: 'authorization_code',
      redirect_uri: `${config.app.baseUrl}/auth/instagram/callback`,
      code,
    });

    const tokenResponse = await axios.post(tokenUrl, formData, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    logger.info({ responseData: tokenResponse.data }, 'Received token response from Instagram');

    let shortLivedToken: string | undefined;
    let instagramUserId: string | undefined;

    if (tokenResponse.data?.data && Array.isArray(tokenResponse.data.data)) {
      ({ access_token: shortLivedToken, user_id: instagramUserId } = tokenResponse.data.data[0]);
    } else {
      ({ access_token: shortLivedToken, user_id: instagramUserId } = tokenResponse.data);
    }

    if (!shortLivedToken || !instagramUserId) {
      logger.error({ tokenResponse: tokenResponse.data }, 'Token response missing access_token or user_id');
      return res.status(500).send('OAuth error: Missing access token or user identifier');
    }

    instagramUserId = instagramUserId.toString();

    const longLivedResponse = await axios.get(`https://graph.instagram.com/access_token`, {
      params: {
        grant_type: 'ig_exchange_token',
        client_secret: config.instagram.appSecret,
        access_token: shortLivedToken,
      },
    });

    const { access_token: longLivedToken, expires_in } = longLivedResponse.data;
    const expiresAt = new Date(Date.now() + (Number(expires_in) || 0) * 1000);

    logger.info(
      { stateUserId: stateInfo.userId, instagramUserId, expiresIn: expires_in },
      'Received long-lived Instagram token'
    );

    const accountDetails = await instagramService.getAccountDetails(longLivedToken);

    const instagramAccountId = accountDetails?.instagramAccountId ?? null;
    const appScopedId = accountDetails?.appScopedId ?? instagramUserId;
    const instagramUsername = accountDetails?.username ?? `ig_user_${instagramAccountId ?? instagramUserId}`;

    logger.info(
      {
        instagramAccountId,
        appScopedId,
        instagramUsername,
        accountType: accountDetails?.accountType,
      },
      'Resolved Instagram account details'
    );

    let existingClient: Client | null = null;

    const tryFindClient = async (query: string, params: unknown[], reason: string) => {
      if (existingClient) return;
      const result = await db.queryOne<Client>(query, params);
      if (result) {
        existingClient = result;
        logger.info({ clientId: result.id, reason }, 'Matched existing client during OAuth');
      }
    };

    if (stateInfo.clientId) {
      await tryFindClient(
        `SELECT * FROM clients WHERE id = $1`,
        [stateInfo.clientId],
        'client_id_state'
      );
    }

    if (instagramAccountId) {
      await tryFindClient(
        `SELECT * FROM clients WHERE instagram_account_id = $1`,
        [instagramAccountId],
        'instagram_account_id'
      );
    }

    if (appScopedId) {
      await tryFindClient(
        `SELECT * FROM clients WHERE instagram_scoped_user_id = $1`,
        [appScopedId],
        'instagram_scoped_user_id'
      );
    }

    await tryFindClient(
      `SELECT * FROM clients WHERE instagram_id = $1`,
      [instagramUserId],
      'instagram_id'
    );

    if (validUserId) {
      await tryFindClient(
        `SELECT * FROM clients WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1`,
        [validUserId],
        'user_id'
      );
    }

    if (!existingClient && stateInfo.raw && uuidRegex.test(stateInfo.raw)) {
      await tryFindClient(
        `SELECT * FROM clients WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1`,
        [stateInfo.raw],
        'legacy_state_user_id'
      );
    }

    const resolvedUserId =
      validUserId ??
      (((existingClient as Client | null)?.user_id) ?? null);
    const primaryIdentifier = instagramAccountId ?? appScopedId ?? instagramUserId;
    const scopedIdentifier = appScopedId ?? instagramUserId;

    if (!primaryIdentifier) {
      logger.error('Unable to resolve primary Instagram identifier');
      return res.status(500).send('OAuth error: Unable to resolve Instagram account');
    }

    const upsertedClient = await db.transaction<Client>(async (query) => {
      if (existingClient) {
        await query(
          `UPDATE clients SET
            user_id = COALESCE($1, user_id),
            instagram_id = $2,
            instagram_account_id = COALESCE($3, instagram_account_id),
            instagram_scoped_user_id = $4,
            instagram_username = $5,
            access_token = $6,
            long_lived_token = $6,
            token_expires_at = $7,
            token_last_refreshed_at = NOW(),
            is_active = true,
            updated_at = NOW()
           WHERE id = $8`,
          [
            resolvedUserId,
            primaryIdentifier,
            instagramAccountId,
            scopedIdentifier,
            instagramUsername,
            longLivedToken,
            expiresAt,
            existingClient.id,
          ]
        );

        const [refreshed] = await query<Client>(
          `SELECT * FROM clients WHERE id = $1`,
          [existingClient.id]
        );
        return refreshed;
      }

      const inserted = await query<Client>(
        `INSERT INTO clients (
          user_id,
          instagram_id,
          instagram_scoped_user_id,
          instagram_account_id,
          instagram_username,
          access_token,
          long_lived_token,
          token_expires_at,
          token_last_refreshed_at,
          created_at,
          updated_at,
          is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $6, $7, NOW(), NOW(), NOW(), TRUE)
        RETURNING *`,
        [
          resolvedUserId,
          primaryIdentifier,
          scopedIdentifier,
          instagramAccountId,
          instagramUsername,
          longLivedToken,
          expiresAt,
        ]
      );

      return inserted[0];
    });

    if (!upsertedClient) {
      logger.error('Failed to persist Instagram client record');
      return res.status(500).send('OAuth error: Unable to persist account');
    }

    if (instagramAccountId) {
      await db.query(
        `UPDATE clients
         SET is_active = false,
             updated_at = NOW()
         WHERE id <> $1
           AND (
             instagram_account_id = $2
             OR instagram_scoped_user_id = $3
             OR instagram_id = $4
             OR (user_id = $5 AND $5 IS NOT NULL)
           )`,
        [
          upsertedClient.id,
          instagramAccountId,
          scopedIdentifier,
          primaryIdentifier,
          resolvedUserId,
        ]
      );
    }

    // Step 2e: Automatically enable webhook subscriptions when we have the Instagram account id
    if (instagramAccountId) {
      try {
        const subscribeResponse = await axios.post(
          `https://graph.instagram.com/v24.0/${instagramAccountId}/subscribed_apps`,
          null,
          {
            params: {
              subscribed_fields: 'messages,message_reactions,messaging_postbacks,messaging_seen',
              access_token: longLivedToken,
            },
          }
        );

        logger.info(
          { instagramAccountId, response: subscribeResponse.data },
          'Automatically enabled webhook subscriptions'
        );
      } catch (webhookError: any) {
        logger.warn(
          {
            error: webhookError.message,
            response: webhookError.response?.data,
            instagramAccountId,
          },
          'Failed to automatically enable webhook subscriptions - user can enable manually'
        );
      }
    } else {
      logger.info('Skipping webhook subscription (accountId unavailable) - will rely on self-healing');
    }

    const frontendUrl = config.app.env === 'production'
      ? 'https://settro.net'
      : 'http://localhost:5173';

    const redirectUrl = `${frontendUrl}/onboarding?oauth=success&step=2&username=${encodeURIComponent(instagramUsername)}`;
    return res.redirect(redirectUrl);

  } catch (error: any) {
    logger.error({ error, message: error.message, response: error.response?.data }, 'Instagram OAuth callback error');
    return res.status(500).send(`OAuth error: ${error.message}`);
  }
});

/**
 * Refresh long-lived token (should be called before it expires)
 * Long-lived tokens last 60 days and can be refreshed
 * Tokens must be at least 24 hours old to be refreshed
 */
router.post('/instagram/refresh-token', async (req: Request, res: Response) => {
  try {
    const { client_id } = req.body;

    if (!client_id) {
      return res.status(400).json({ error: 'client_id required' });
    }

    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [client_id]
    );

    if (!client || !client.long_lived_token) {
      return res.status(404).json({ error: 'Client not found or no token available' });
    }

    // Refresh the long-lived token using Instagram Login API
    const refreshUrl = `https://graph.instagram.com/refresh_access_token`;
    const refreshResponse = await axios.get(refreshUrl, {
      params: {
        grant_type: 'ig_refresh_token',
        access_token: client.long_lived_token,
      },
    });

    const { access_token: newToken, expires_in } = refreshResponse.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    // Update token in database
    await db.query(
      `UPDATE clients SET
        access_token = $1,
        long_lived_token = $2,
        token_expires_at = $3,
        token_last_refreshed_at = NOW(),
        updated_at = NOW()
       WHERE id = $4`,
      [newToken, newToken, expiresAt, client_id]
    );

    logger.info({ clientId: client_id, expiresAt }, 'Refreshed Instagram OAuth token');

    return res.json({
      success: true,
      expires_at: expiresAt,
    });

  } catch (error: any) {
    logger.error({ error }, 'Failed to refresh Instagram token');
    return res.status(500).json({ error: 'Failed to refresh token' });
  }
});

/**
 * Enable webhook subscriptions for Instagram account
 * Required step: After OAuth, you must call this to enable webhook notifications
 *
 * Reference: https://developers.facebook.com/docs/instagram-platform/webhooks#enable-subscriptions
 */
router.post('/instagram/enable-webhooks', async (req: Request, res: Response) => {
  try {
    const { client_id } = req.body;

    if (!client_id) {
      return res.status(400).json({ error: 'client_id required' });
    }

    const client = await db.queryOne<Client>(
      `SELECT * FROM clients WHERE id = $1`,
      [client_id]
    );

    if (!client || !client.access_token) {
      return res.status(404).json({ error: 'Client not found or no access token available' });
    }

    // Enable webhook subscriptions using Instagram Login API
    // Base URL: graph.instagram.com (not graph.facebook.com)
    const subscribeUrl = `https://graph.instagram.com/v24.0/${client.instagram_account_id}/subscribed_apps`;
    const subscribeResponse = await axios.post(subscribeUrl, null, {
      params: {
        subscribed_fields: 'messages,message_reactions,messaging_postbacks,messaging_seen',
        access_token: client.access_token,
      },
    });

    logger.info({ clientId: client_id, response: subscribeResponse.data }, 'Enabled webhook subscriptions for Instagram account');

    return res.json({
      success: true,
      data: subscribeResponse.data,
    });

  } catch (error: any) {
    logger.error({
      error,
      message: error.message,
      response: error.response?.data
    }, 'Failed to enable webhook subscriptions');
    return res.status(500).json({
      error: 'Failed to enable webhook subscriptions',
      details: error.response?.data
    });
  }
});

/**
 * Disconnect Instagram account
 */
router.post('/instagram/disconnect', async (req: Request, res: Response) => {
  try {
    const { client_id } = req.body;

    if (!client_id) {
      return res.status(400).json({ error: 'client_id required' });
    }

    // Clear OAuth tokens
    await db.query(
      `UPDATE clients SET
        access_token = NULL,
        long_lived_token = NULL,
        token_expires_at = NULL,
        token_last_refreshed_at = NULL,
        updated_at = NOW()
       WHERE id = $1`,
      [client_id]
    );

    logger.info({ clientId: client_id }, 'Disconnected Instagram account');

    return res.json({ success: true });

  } catch (error) {
    logger.error({ error }, 'Failed to disconnect Instagram');
    return res.status(500).json({ error: 'Failed to disconnect' });
  }
});

export default router;
