# Facebook Messenger Setup Guide

This guide covers setting up Facebook Messenger integration for Settro to receive and respond to customer messages through Facebook Pages.

## Overview

The Facebook Messenger integration allows restaurants to:
- Receive customer messages from their Facebook Page
- Process messages through the Settro AI conversation pipeline
- Send automated responses back to customers

## Prerequisites

1. A [Facebook Developer Account](https://developers.facebook.com/)
2. A Facebook Page for your restaurant (or test page)
3. Admin access to both the Developer account and the Facebook Page

## Step 1: Create a Facebook App

1. Go to [Facebook Developer Portal](https://developers.facebook.com/)
2. Click **My Apps** > **Create App**
3. Select **Other** as the app type, then **Business**
4. Fill in the app details:
   - **App Name**: "Settro Messenger" (or your preferred name)
   - **App Contact Email**: Your email
   - **Business Account**: Select or create one
5. Click **Create App**

## Step 2: Add the Messenger Product

1. In your app dashboard, click **Add Product**
2. Find **Messenger** and click **Set Up**
3. You'll be taken to the Messenger settings page

## Step 3: Generate a Page Access Token

1. In Messenger settings, scroll to **Access Tokens**
2. Click **Add or Remove Pages**
3. Follow the prompts to connect your Facebook Page
4. Grant the following permissions when prompted:
   - `pages_messaging`
   - `pages_manage_metadata`
5. After connecting, click **Generate Token** next to your page
6. Copy and save this token as `FACEBOOK_PAGE_ACCESS_TOKEN`

**Important**: This token does not expire but should be kept secure. If compromised, regenerate it immediately.

## Step 4: Get Your App Credentials

1. Go to **Settings** > **Basic** in the left sidebar
2. Copy the following values:
   - **App ID** → `FACEBOOK_APP_ID`
   - **App Secret** → `FACEBOOK_APP_SECRET` (click "Show" to reveal)
   - If your app uses **Facebook Login for Business** configurations, copy the
     **Configuration ID** → `FACEBOOK_LOGIN_CONFIG_ID`

## Step 5: Configure the Webhook

1. In Messenger settings, scroll to **Webhooks**
2. Click **Add Callback URL**
3. Enter the following:
   - **Callback URL**: `https://your-domain.com/api/webhooks/facebook`
   - **Verify Token**: Create a random secure string (e.g., generate with `openssl rand -hex 32`)
4. Save this verify token as `FACEBOOK_VERIFY_TOKEN`
5. Click **Verify and Save**

### Webhook Subscriptions

After verification, subscribe to the following webhook fields:
- `messages` - Text messages from users
- `messaging_postbacks` - Button click events
- `messaging_optins` - User opt-in events (optional)
- `message_deliveries` - Delivery confirmations (optional)
- `message_reads` - Read receipts (optional)

## Step 6: Configure Environment Variables

Add the following to your `web/.env.local` file:

```bash
# Facebook Messenger Integration
FACEBOOK_APP_ID=your-app-id
FACEBOOK_APP_SECRET=your-app-secret
FACEBOOK_LOGIN_CONFIG_ID=your-facebook-login-for-business-config-id
FACEBOOK_VERIFY_TOKEN=your-custom-verify-token
FACEBOOK_PAGE_ACCESS_TOKEN=your-page-access-token
```

### Environment Variable Reference

| Variable | Description | Where to Find |
|----------|-------------|---------------|
| `FACEBOOK_APP_ID` | Your Facebook App ID | App Dashboard > Settings > Basic |
| `FACEBOOK_APP_SECRET` | Your Facebook App Secret | App Dashboard > Settings > Basic |
| `FACEBOOK_LOGIN_CONFIG_ID` | Facebook Login for Business Configuration ID used to request the configured Page permissions | App Dashboard > Facebook Login for Business > Configurations |
| `FACEBOOK_VERIFY_TOKEN` | Custom token for webhook verification | You create this (any secure random string) |
| `FACEBOOK_PAGE_ACCESS_TOKEN` | Token to send messages on behalf of your Page | Messenger Settings > Access Tokens |

## Step 7: Test the Integration

### Test Webhook Verification (Local Development)

```bash
curl "http://localhost:3000/api/webhooks/facebook?hub.mode=subscribe&hub.verify_token=YOUR_VERIFY_TOKEN&hub.challenge=CHALLENGE_TEST"
```

Expected response: `CHALLENGE_TEST`

### Test Webhook Payload (Local Development)

```bash
curl -X POST http://localhost:3000/api/webhooks/facebook \
  -H "Content-Type: application/json" \
  -H "X-Hub-Signature-256: sha256=YOUR_COMPUTED_SIGNATURE" \
  -d '{
    "object": "page",
    "entry": [{
      "id": "PAGE_ID",
      "time": 1234567890,
      "messaging": [{
        "sender": { "id": "USER_PSID" },
        "recipient": { "id": "PAGE_ID" },
        "timestamp": 1234567890,
        "message": {
          "mid": "mid.123",
          "text": "Hello!"
        }
      }]
    }]
  }'
```

### Send a Test Message

1. Go to your Facebook Page
2. Click **Message** or use Messenger to send a message to your page
3. Check your server logs for the incoming message

## Security Considerations

### Signature Verification

All incoming webhook payloads are verified using HMAC-SHA256 with your App Secret. This ensures:
- Payloads actually come from Facebook
- Payloads haven't been tampered with

The webhook endpoint automatically rejects requests with invalid signatures.

### Token Security

- **Never commit** access tokens to version control
- Use environment variables or a secrets manager
- Rotate tokens if they may have been exposed
- The Page Access Token has full messaging permissions for your page

### HTTPS Required

Facebook requires all webhook endpoints to use HTTPS with a valid SSL certificate. Self-signed certificates are not supported.

## App Review (Production)

For production use with users other than app admins/developers:

1. Go to **App Review** > **Permissions and Features**
2. Request the following permissions:
   - `pages_messaging` - Required to send/receive messages
   - `pages_manage_metadata` - Required for webhook subscriptions
3. Submit your app for review with:
   - A detailed description of how you use Messenger
   - Video demonstration of the integration
   - Privacy policy URL

**Note**: During development, you can test with any page where you're an admin without app review.

## Webhook Event Types

The webhook endpoint handles the following event types:

| Event | Description | Use Case |
|-------|-------------|----------|
| `message` | User sent a text message | Process order requests, questions |
| `message.attachments` | User sent an image, video, etc. | Handle menu photos, receipts |
| `message.quick_reply` | User clicked a quick reply button | Handle menu selections |
| `postback` | User clicked a button in a template | Handle "Get Started", menu items |
| `reaction` | User reacted to a message | Track engagement |
| `read` | User read your message | Track message delivery |
| `delivery` | Message was delivered | Track message delivery |

## Troubleshooting

### Webhook Verification Fails

1. Ensure `FACEBOOK_VERIFY_TOKEN` matches exactly what you entered in the Facebook dashboard
2. Check that your endpoint returns the challenge as plain text, not JSON
3. Verify your endpoint is accessible from the internet (use ngrok for local development)

### Messages Not Being Received

1. Check webhook subscriptions are enabled for `messages`
2. Verify your Page Access Token is valid and for the correct page
3. Check server logs for any errors
4. Ensure signature verification isn't failing (check `FACEBOOK_APP_SECRET`)

### Signature Verification Fails

1. Verify `FACEBOOK_APP_SECRET` is correct
2. Ensure you're using the raw request body for verification (not parsed JSON)
3. Check that the `X-Hub-Signature-256` header is present

### "This Message Was Sent Outside the Allowed Window"

Facebook has a 24-hour messaging window policy. You can only send messages to users who have messaged your page in the last 24 hours, unless you use:
- Message tags for specific use cases
- One-time notification requests

## Local Development with ngrok

For local development, use [ngrok](https://ngrok.com/) to expose your local server:

```bash
# Start your Next.js dev server
npm run dev

# In another terminal, start ngrok
ngrok http 3000
```

Use the ngrok HTTPS URL as your webhook callback URL in the Facebook dashboard.

## Additional Resources

- [Messenger Platform Documentation](https://developers.facebook.com/docs/messenger-platform/)
- [Webhook Reference](https://developers.facebook.com/docs/messenger-platform/webhooks)
- [Send API Reference](https://developers.facebook.com/docs/messenger-platform/reference/send-api/)
- [Messenger Policy](https://developers.facebook.com/docs/messenger-platform/policy/)
