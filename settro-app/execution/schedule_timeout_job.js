/**
 * Execution Tool: schedule_timeout_job
 *
 * Schedules a timeout job for a conversation state.
 *
 * Input (JSON via stdin):
 *   - conversationId: string (UUID)
 *   - jobType: string ("state_timeout")
 *   - executeInMinutes: number (minutes from now)
 *
 * Output (JSON to stdout):
 *   - success: boolean
 *   - jobId: string (UUID)
 *   - executeAt: string (ISO timestamp)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error
 */

import { pool } from '../src/db/pool.js';
import { v4 as uuidv4 } from 'uuid';

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { conversationId, jobType, executeInMinutes } = JSON.parse(input);

    if (!conversationId || !jobType || executeInMinutes === undefined) {
      console.log(JSON.stringify({ success: false, error: 'Missing required fields: conversationId, jobType, executeInMinutes' }));
      process.exit(1);
    }

    // Cancel any existing pending jobs for this conversation
    await pool.query(`
      UPDATE scheduled_jobs
      SET cancelled = true
      WHERE conversation_id = $1 AND executed = false AND cancelled = false
    `, [conversationId]);

    // Schedule new job
    const jobId = uuidv4();
    const executeAt = new Date(Date.now() + executeInMinutes * 60 * 1000);

    await pool.query(`
      INSERT INTO scheduled_jobs (id, conversation_id, job_type, execute_at)
      VALUES ($1, $2, $3, $4)
    `, [jobId, conversationId, jobType, executeAt]);

    console.log(JSON.stringify({
      success: true,
      jobId,
      executeAt: executeAt.toISOString(),
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ success: false, error: error.message }));
    process.exit(1);
  }
}

main();
