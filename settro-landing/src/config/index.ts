import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  // Application
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.string().default('3000'),
  BASE_URL: z.string().url(),
  FRONTEND_URL: z.string().url(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Database
  DATABASE_URL: z.string().url(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_KEY: z.string().optional(),

  // Redis
  REDIS_URL: z.string().url(),

  // Instagram
  IG_APP_ID: z.string().min(1),
  IG_APP_SECRET: z.string().min(1),
  WEBHOOK_VERIFY_TOKEN: z.string().min(20),

  // OpenAI
  OPENAI_API_KEY: z.string().startsWith('sk-'),
  OPENAI_MODEL: z.string().default('gpt-4-turbo-preview'),
  OPENAI_MAX_TOKENS: z.string().default('1000'),
  OPENAI_TEMPERATURE: z.string().default('0.7'),

  // OpenRouter (Alternative LLM Provider)
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_MODEL: z.string().default('openai/gpt-4o'),
  USE_OPENROUTER: z.string().default('false'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.string().default('3600000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().default('200'),
  IG_MESSAGE_DELAY_MS: z.string().default('200'),
  MAX_MESSAGES_PER_DAY: z.string().default('50'),

  // Security
  JWT_SECRET: z.string().min(32),
  ENCRYPTION_KEY: z.string().length(32),

  // Feature Flags
  ENABLE_LLM_MOCK_MODE: z.string().default('false'),
  ENABLE_HUMAN_REVIEW_MODE: z.string().default('false'),
  ENABLE_ANALYTICS: z.string().default('true'),

  // Monitoring
  SENTRY_DSN: z.string().url().or(z.literal('')).optional(),

  // Polar (Payments)
  POLAR_ACCESS_TOKEN: z.string().min(1),
  POLAR_WEBHOOK_SECRET: z.string().min(1),
  POLAR_SERVER: z.enum(['sandbox', 'production']).default('sandbox'),
  POLAR_ORGANIZATION_ID: z.string(),
  POLAR_STARTER_PRODUCT_ID: z.string(),
  POLAR_GROWTH_PRODUCT_ID: z.string(),
  POLAR_SCALE_PRODUCT_ID: z.string(),
  POLAR_ENTERPRISE_PRODUCT_ID: z.string(),
});

const parsedEnv = envSchema.parse(process.env);

export const config = {
  app: {
    env: parsedEnv.NODE_ENV,
    port: parseInt(parsedEnv.PORT, 10),
    baseUrl: parsedEnv.BASE_URL,
    frontendUrl: parsedEnv.FRONTEND_URL,
    logLevel: parsedEnv.LOG_LEVEL,
  },
  database: {
    url: parsedEnv.DATABASE_URL,
  },
  supabase: {
    url: parsedEnv.SUPABASE_URL,
    anonKey: parsedEnv.SUPABASE_ANON_KEY,
    serviceKey: parsedEnv.SUPABASE_SERVICE_KEY,
  },
  redis: {
    url: parsedEnv.REDIS_URL,
  },
  instagram: {
    appId: parsedEnv.IG_APP_ID,
    appSecret: parsedEnv.IG_APP_SECRET,
    webhookVerifyToken: parsedEnv.WEBHOOK_VERIFY_TOKEN,
  },
  openai: {
    apiKey: parsedEnv.OPENAI_API_KEY,
    model: parsedEnv.OPENAI_MODEL,
    maxTokens: parseInt(parsedEnv.OPENAI_MAX_TOKENS, 10),
    temperature: parseFloat(parsedEnv.OPENAI_TEMPERATURE),
  },
  openrouter: {
    apiKey: parsedEnv.OPENROUTER_API_KEY,
    model: parsedEnv.OPENROUTER_MODEL,
    useOpenRouter: parsedEnv.USE_OPENROUTER === 'true',
  },
  rateLimit: {
    windowMs: parseInt(parsedEnv.RATE_LIMIT_WINDOW_MS, 10),
    maxRequests: parseInt(parsedEnv.RATE_LIMIT_MAX_REQUESTS, 10),
    igMessageDelayMs: parseInt(parsedEnv.IG_MESSAGE_DELAY_MS, 10),
    maxMessagesPerDay: parseInt(parsedEnv.MAX_MESSAGES_PER_DAY, 10),
  },
  security: {
    jwtSecret: parsedEnv.JWT_SECRET,
    encryptionKey: parsedEnv.ENCRYPTION_KEY,
  },
  features: {
    llmMockMode: parsedEnv.ENABLE_LLM_MOCK_MODE === 'true',
    humanReviewMode: parsedEnv.ENABLE_HUMAN_REVIEW_MODE === 'true',
    analytics: parsedEnv.ENABLE_ANALYTICS === 'true',
  },
  monitoring: {
    sentryDsn: parsedEnv.SENTRY_DSN,
  },
  polar: {
    accessToken: parsedEnv.POLAR_ACCESS_TOKEN,
    webhookSecret: parsedEnv.POLAR_WEBHOOK_SECRET,
    server: parsedEnv.POLAR_SERVER as 'sandbox' | 'production',
    organizationId: parsedEnv.POLAR_ORGANIZATION_ID,
    products: {
      starter: parsedEnv.POLAR_STARTER_PRODUCT_ID,
      growth: parsedEnv.POLAR_GROWTH_PRODUCT_ID,
      scale: parsedEnv.POLAR_SCALE_PRODUCT_ID,
      enterprise: parsedEnv.POLAR_ENTERPRISE_PRODUCT_ID,
    },
  },
} as const;

export type Config = typeof config;
