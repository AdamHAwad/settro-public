// Whether to use real Twilio or simulation mode
export const SIMULATION_MODE = process.env.SIMULATION_MODE === 'true';

// Skip business hours check for testing
export const SKIP_BUSINESS_HOURS = process.env.SKIP_BUSINESS_HOURS === 'true';

// NOTE: conversation expiry is no longer configured globally.
// state_expires_at remains available for explicit, opt-in use only.
