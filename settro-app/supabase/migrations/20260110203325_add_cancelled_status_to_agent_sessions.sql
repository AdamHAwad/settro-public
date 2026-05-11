-- Update agent_sessions status check to include 'cancelled'
ALTER TABLE agent_sessions DROP CONSTRAINT IF EXISTS agent_sessions_status_check;
ALTER TABLE agent_sessions ADD CONSTRAINT agent_sessions_status_check 
  CHECK (status = ANY (ARRAY[
    'running'::text, 
    'completed'::text, 
    'failed'::text, 
    'timeout'::text,
    'cancelled'::text
  ]));;
