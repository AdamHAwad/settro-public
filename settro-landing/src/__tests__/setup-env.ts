const defaults: Record<string, string> = {
  NODE_ENV: 'test',
  BASE_URL: 'http://localhost:3000',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/settro_test',
  REDIS_URL: 'redis://localhost:6379',
  IG_APP_ID: 'test-instagram-app',
  IG_APP_SECRET: 'test-instagram-secret',
  WEBHOOK_VERIFY_TOKEN: 'replace-with-long-webhook-token',
  OPENAI_API_KEY: ['sk', 'test-placeholder'].join('-'),
  JWT_SECRET: 'replace-with-a-32-character-jwt-secret',
  ENCRYPTION_KEY: '12345678901234567890123456789012',
  POLAR_ACCESS_TOKEN: 'test-polar-token',
  POLAR_WEBHOOK_SECRET: 'test-polar-webhook',
  POLAR_ORGANIZATION_ID: 'test-org',
  POLAR_STARTER_PRODUCT_ID: 'test-starter',
  POLAR_GROWTH_PRODUCT_ID: 'test-growth',
  POLAR_SCALE_PRODUCT_ID: 'test-scale',
  POLAR_ENTERPRISE_PRODUCT_ID: 'test-enterprise',
};

for (const [key, value] of Object.entries(defaults)) {
  process.env[key] ||= value;
}
