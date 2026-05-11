-- Create admin_audit_log table for tracking all admin actions
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_username text NOT NULL,
  action_type text NOT NULL CHECK (action_type IN (
    'login',
    'login_failed',
    'logout',
    'data_access',
    'settings_change',
    'account_create',
    'restaurant_update',
    'restaurant_download',
    'restaurant_regenerate',
    'impersonate'
  )),
  resource_type text,
  resource_id text,
  ip_address inet,
  user_agent text,
  details jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

-- Add comment describing the table
COMMENT ON TABLE admin_audit_log IS 'Stores security audit logs for all admin panel actions';

-- Create indexes for efficient querying
CREATE INDEX idx_admin_audit_log_admin_username ON admin_audit_log(admin_username);
CREATE INDEX idx_admin_audit_log_action_type ON admin_audit_log(action_type);
CREATE INDEX idx_admin_audit_log_created_at ON admin_audit_log(created_at DESC);
CREATE INDEX idx_admin_audit_log_resource ON admin_audit_log(resource_type, resource_id);

-- RLS is disabled for this table since it's only accessed by admin service role;
