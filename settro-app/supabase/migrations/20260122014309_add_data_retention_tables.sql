-- Create archived_orders table to store order data older than 7 years
CREATE TABLE IF NOT EXISTS archived_orders (
  id uuid PRIMARY KEY,
  restaurant_id uuid NOT NULL,
  conversation_id uuid,
  contact_id uuid,
  customer_name text,
  status text,
  order_text text,
  cart_summary jsonb,
  total_cents integer,
  pos_confirmation text,
  estimated_pickup_time text,
  fulfillment_type text,
  delivery_address text,
  created_at timestamptz NOT NULL,
  completed_at timestamptz,
  archived_at timestamptz NOT NULL DEFAULT now(),
  original_data jsonb NOT NULL
);

-- Add comments
COMMENT ON TABLE archived_orders IS 'Stores archived order data after 7 years for compliance and legal requirements';
COMMENT ON COLUMN archived_orders.original_data IS 'Full original order row as JSON for compliance';

-- Create index for efficient querying by restaurant and date
CREATE INDEX idx_archived_orders_restaurant_id ON archived_orders(restaurant_id);
CREATE INDEX idx_archived_orders_archived_at ON archived_orders(archived_at);
CREATE INDEX idx_archived_orders_created_at ON archived_orders(created_at);

-- Create data_retention_logs table to track retention job executions
CREATE TABLE IF NOT EXISTS data_retention_logs (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  job_type varchar(50) NOT NULL CHECK (job_type IN ('conversation_delete', 'order_archive', 'full_cycle')),
  status varchar(20) NOT NULL CHECK (status IN ('success', 'failure', 'partial')),
  records_processed integer NOT NULL DEFAULT 0,
  records_deleted integer DEFAULT 0,
  records_archived integer DEFAULT 0,
  error_message text,
  details jsonb DEFAULT '{}'::jsonb,
  duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE data_retention_logs IS 'Tracks execution history of data retention jobs';

CREATE INDEX idx_data_retention_logs_created_at ON data_retention_logs(created_at);
CREATE INDEX idx_data_retention_logs_job_type ON data_retention_logs(job_type);

-- Insert default data retention settings
INSERT INTO app_settings (key, value, description)
VALUES 
  ('data_retention_conversation_years', '2', 'Number of years to retain conversation data before deletion'),
  ('data_retention_order_archive_years', '7', 'Number of years before orders are archived')
ON CONFLICT (key) DO NOTHING;;
