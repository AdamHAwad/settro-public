/**
 * Execution Tool: respond_with_twiml_dial
 *
 * Generates TwiML response for forwarding an inbound call to a restaurant's phone.
 *
 * Input (JSON via stdin):
 *   - forwardNumber: string (E.164 format phone number to dial)
 *   - actionUrl: string (URL for dial result callback)
 *   - timeout: number (optional, ring timeout in seconds, default 25)
 *   - callerId: string (optional, caller ID to display)
 *
 * Output (JSON to stdout):
 *   - twiml: string (TwiML XML response)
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
    const { forwardNumber, actionUrl, timeout = 25, callerId } = JSON.parse(input);

    if (!forwardNumber || !actionUrl) {
      console.log(JSON.stringify({ error: 'Missing required fields: forwardNumber, actionUrl' }));
      process.exit(1);
    }

    const { VoiceResponse } = twilio.twiml;
    const response = new VoiceResponse();

    // Dial the restaurant's phone with action callback
    const dial = response.dial({
      action: actionUrl,
      timeout: timeout,
      callerId: callerId || undefined,
    });

    dial.number(forwardNumber);

    const twiml = response.toString();

    console.log(JSON.stringify({ twiml }));
    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ error: error.message }));
    process.exit(1);
  }
}

main();
