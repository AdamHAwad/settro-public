import { Settings, Key, Database, Server, ExternalLink } from "lucide-react";

export default function AdminSettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Admin Settings</h1>
        <p className="text-text-secondary mt-1">
          System configuration and external services
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* External Services */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <Server className="w-5 h-5 text-text-muted" />
            External Services
          </h3>
          <div className="space-y-4">
            <a
              href="https://supabase.com/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Database className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    Supabase Dashboard
                  </p>
                  <p className="text-xs text-text-muted">
                    Database, Auth, Storage
                  </p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-text-muted" />
            </a>

            <a
              href="https://dashboard.stripe.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Key className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    Stripe Dashboard
                  </p>
                  <p className="text-xs text-text-muted">Billing & Payments</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-text-muted" />
            </a>

            <a
              href="https://console.twilio.com"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Settings className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    Twilio Console
                  </p>
                  <p className="text-xs text-text-muted">Voice & SMS</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-text-muted" />
            </a>

            <a
              href="https://railway.app/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 rounded-xl bg-surface-light hover:bg-surface-light/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Server className="w-5 h-5 text-primary" />
                <div>
                  <p className="text-sm font-medium text-text-primary">
                    Railway Dashboard
                  </p>
                  <p className="text-xs text-text-muted">Deployments & Logs</p>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-text-muted" />
            </a>
          </div>
        </div>

        {/* Environment Info */}
        <div className="card">
          <h3 className="text-lg font-semibold text-text-primary mb-4 flex items-center gap-2">
            <Key className="w-5 h-5 text-text-muted" />
            Environment
          </h3>
          <div className="space-y-3">
            <div className="flex justify-between py-2 border-b border-border">
              <span className="text-sm text-text-muted">Environment</span>
              <span className="text-sm text-text-primary font-mono">
                {process.env.NODE_ENV || "development"}
              </span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span className="text-sm text-text-muted">Supabase</span>
              <span className="badge badge-success text-xs">Connected</span>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <span className="text-sm text-text-muted">Stripe</span>
              <span className="badge badge-success text-xs">Configured</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-sm text-text-muted">Admin Auth</span>
              <span className="badge badge-success text-xs">Active</span>
            </div>
          </div>
        </div>
      </div>

      {/* Security Note */}
      <div className="card bg-surface-light border-primary/20">
        <h3 className="text-sm font-medium text-text-primary mb-2">
          Security Information
        </h3>
        <ul className="text-sm text-text-secondary space-y-1">
          <li>
            Admin sessions expire after 24 hours and require re-authentication.
          </li>
          <li>
            All admin actions are performed using the Supabase service role key,
            bypassing RLS.
          </li>
          <li>
            Admin credentials are stored as environment variables and should be
            rotated periodically.
          </li>
        </ul>
      </div>
    </div>
  );
}
