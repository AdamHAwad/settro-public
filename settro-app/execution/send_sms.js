/**
 * Execution Tool: send_sms
 *
 * Sends an SMS message via Twilio.
 *
 * Input (JSON via stdin):
 *   - to: string (E.164 format recipient phone)
 *   - from: string (E.164 format Settro/Twilio number)
 *   - body: string (Message content)
 *   - statusCallback: string (optional, URL for delivery status webhook)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - messageSid: string (Twilio message SID)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import twilio from 'twilio';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { to, from, body, statusCallback } = JSON.parse(input);

    if (!to || !from || !body) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: to, from, body' }));
      process.exit(1);
    }

    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;

    if (!accountSid || !authToken) {
      console.log(JSON.stringify({ success: false, error: 'Twilio credentials not configured' }));
      process.exit(1);
    }

    const client = twilio(accountSid, authToken);

    const messageOptions = {
      to,
      from,
      body,
    };

    if (statusCallback) {
      messageOptions.statusCallback = statusCallback;
    }

    const message = await client.messages.create(messageOptions);

    console.log(JSON.stringify({
      success: true,
      messageSid: message.sid,
      status: message.status,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  }
}

main();
