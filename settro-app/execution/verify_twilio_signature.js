/**
 * Execution Tool: verify_twilio_signature
 *
 * Verifies that an incoming webhook request is authentically from Twilio.
 *
 * Input (JSON via stdin):
 *   - signature: string (X-Twilio-Signature header)
 *   - url: string (Full webhook URL)
 *   - params: object (Request body parameters)
 *
 * Output (JSON to stdout):
 *   - valid: boolean
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = validation failed or error
 */

import twilio from 'twilio';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { signature, url, params } = JSON.parse(input);

    if (!signature || !url || !params) {
      console.log(JSON.stringify({ valid: false, error: 'Missing required fields: signature, url, params' }));
      process.exit(1);
    }

    const authToken = process.env.TWILIO_AUTH_TOKEN;
    if (!authToken) {
      console.log(JSON.stringify({ valid: false, error: 'TWILIO_AUTH_TOKEN not configured' }));
      process.exit(1);
    }

    const valid = twilio.validateRequest(authToken, signature, url, params);

    console.log(JSON.stringify({ valid }));
    process.exit(valid ? 0 : 1);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ valid: false, error: error.message }));
    process.exit(1);
  }
}

main();
