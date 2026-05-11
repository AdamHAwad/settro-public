-- Add conversation metadata for phase-aware progressive prompting
-- This enables tracking conversation phase, discovery progress, and qualification signals

ALTER TABLE contacts
ADD COLUMN IF NOT EXISTS conversation_metadata JSONB DEFAULT jsonb_build_object(
  'phase', 'opening',
  'discovery_checklist', jsonb_build_object(
    'current_situation', false,
    'desired_outcome', false,
    'timeline', false,
    'obstacles_tried', false,
    'urgency', false,
    'resources', false
  ),
  'qualification_signals', jsonb_build_object(
    'positive', '[]'::jsonb,
    'negative', '[]'::jsonb,
    'score', 0
  ),
  'message_count', 0
);

-- Create index for querying by conversation phase
CREATE INDEX IF NOT EXISTS idx_contacts_conversation_phase
ON contacts ((conversation_metadata->>'phase'));

-- Create index for querying by qualification score
CREATE INDEX IF NOT EXISTS idx_contacts_qualification_score
ON contacts (((conversation_metadata->'qualification_signals'->>'score')::int));

-- Add comment explaining the structure
COMMENT ON COLUMN contacts.conversation_metadata IS 'Phase-aware conversation tracking including: phase (opening|discovery|challenge|decision_required|offering|booking|disqualified), discovery_checklist (6 boolean flags), qualification_signals (positive/negative arrays + score -10 to +10), message_count, last_phase_transition_at, phase_history';
