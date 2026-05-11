const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

function getMinLevel() {
  const level = getLogLevel();
  return LOG_LEVELS[level] ?? LOG_LEVELS.info;
}

export function getLogLevel() {
  const level = String(process.env.AGENCY_LOG_LEVEL || 'info').toLowerCase();
  return Object.keys(LOG_LEVELS).includes(level) ? level : 'info';
}

export function getLogLevelValue() {
  return LOG_LEVELS[getLogLevel()] ?? LOG_LEVELS.info;
}

function sanitizeMeta(meta = {}) {
  const safe = { ...meta };
  const sensitiveKeys = [
    'authtoken',
    'token',
    'authorization',
    'password',
    'apikey',
    'api_key',
    'secret',
    'access_token',
    'accessToken',
    'x-api-key',
    'authorizationheader',
    'twilio_auth_token',
  ];
  for (const key of Object.keys(safe)) {
    const normalizedKey = String(key).toLowerCase();
    if (sensitiveKeys.includes(normalizedKey) && safe[key] !== undefined) {
      safe[key] = '[REDACTED]';
    }
    if (typeof safe[key] === 'string' && safe[key].length > 5000) {
      safe[key] = `${safe[key].slice(0, 4990)}...[truncated]`;
    }
    if (typeof safe[key] === 'string' && normalizedKey.includes('authorization') && safe[key].includes('Basic ')) {
      safe[key] = '[REDACTED_AUTH_HEADER]';
    }
  }
  return safe;
}

function buildEntry(level, message, meta = {}) {
  const event = meta.workflow_event || meta.event || null;
  const sanitizedMeta = sanitizeMeta(meta);
  return {
    timestamp: new Date().toISOString(),
    service: '@settro/agency',
    env: process.env.NODE_ENV || 'development',
    level,
    message,
    event,
    ...sanitizedMeta,
  };
}

function log(level, message, meta = {}) {
  if (LOG_LEVELS[level] > getLogLevelValue()) return;
  const entry = buildEntry(level, message, meta);
  const line = JSON.stringify(entry);
  if (level === 'error' || level === 'warn') {
    // eslint-disable-next-line no-console
    console.error(line);
  } else {
    // eslint-disable-next-line no-console
    console.log(line);
  }
}

function isAxiosLikeError(error) {
  if (!error || typeof error !== 'object') return false;
  return Boolean(error.status);
}

const logger = {
  error(message, meta = {}) {
    const safeMeta = isAxiosLikeError(meta) ? { error: { status: meta.status, message: meta.message } } : meta;
    if (meta?.stack) {
      safeMeta.error = {
        ...(safeMeta.error || {}),
        stack: meta.stack,
      };
    }
    log('error', message, safeMeta);
  },
  warn(message, meta = {}) {
    log('warn', message, meta);
  },
  info(message, meta = {}) {
    log('info', message, meta);
  },
  debug(message, meta = {}) {
    log('debug', message, meta);
  },
};

export function newCorrelationId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function withCorrelation(meta = {}, correlationId) {
  const safeCorrelationId = correlationId || newCorrelationId();
  return {
    correlation_id: safeCorrelationId,
    ...meta,
  };
};

export default logger;
