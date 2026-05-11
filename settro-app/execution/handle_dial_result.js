/**
 * Execution Tool: handle_dial_result
 *
 * Analyzes a Twilio dial result to determine if the call was missed.
 *
 * Input (JSON via stdin):
 *   - dialCallStatus: string (Twilio DialCallStatus: completed, busy, no-answer, failed, canceled)
 *   - dialCallDuration: number (optional, duration in seconds)
 *
 * Output (JSON to stdout):
 *   - missed: boolean (true if call was missed/unanswered)
 *   - status: string (original status)
 *   - reason: string (human-readable reason)
 *
 * Exit codes:
 *   0 = success (regardless of missed status)
 *   1 = error
 */

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { dialCallStatus, dialCallDuration } = JSON.parse(input);

    if (!dialCallStatus) {
      console.log(JSON.stringify({ error: 'Missing required field: dialCallStatus' }));
      process.exit(1);
    }

    // Map Twilio dial statuses to missed/answered
    // completed = answered
    // busy, no-answer, failed, canceled = missed
    const missedStatuses = ['busy', 'no-answer', 'failed', 'canceled'];
    const missed = missedStatuses.includes(dialCallStatus.toLowerCase());

    const reasons = {
      'completed': 'Call was answered',
      'busy': 'Line was busy',
      'no-answer': 'No answer within timeout',
      'failed': 'Call failed to connect',
      'canceled': 'Call was canceled',
    };

    const reason = reasons[dialCallStatus.toLowerCase()] || 'Unknown status';

    console.log(JSON.stringify({
      missed,
      status: dialCallStatus,
      duration: dialCallDuration || 0,
      reason,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ error: error.message }));
    process.exit(1);
  }
}

main();
