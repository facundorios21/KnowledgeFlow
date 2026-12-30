import * as Joi from 'joi';

const DEV_SECRET = 'change_this_internal_shared_secret_for_dev_mode';

export const environmentValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test', 'provision')
    .default('development'),
  PORT: Joi.number().default(3000),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:5173'),

  // MongoDB
  MONGO_URI: Joi.string()
    .uri()
    .default('mongodb://localhost:27017/knowledgeflow'),

  // Redis
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_URL: Joi.string().optional(),

  // Keycloak OIDC
  KEYCLOAK_BASE_URL: Joi.string().uri().default('http://localhost:8080'),
  KEYCLOAK_REALM: Joi.string().default('KnowledgeFlow'),
  KEYCLOAK_CLIENT_ID_BACKEND: Joi.string().default('knowledgeflow-backend'),
  KEYCLOAK_CLIENT_ID_FRONTEND: Joi.string().default('knowledgeflow-frontend'),
  KEYCLOAK_ISSUER_URL: Joi.string()
    .uri()
    .default('http://localhost:8080/realms/KnowledgeFlow'),
  // Expected `aud` claim. Falls back to KEYCLOAK_CLIENT_ID_BACKEND when omitted.
  KEYCLOAK_AUDIENCE: Joi.string().optional(),
  KEYCLOAK_JWKS_URI: Joi.string()
    .uri()
    .default('http://localhost:8080/realms/KnowledgeFlow/protocol/openid-connect/certs'),

  // AI Service & Gemini
  AI_SERVICE_URL: Joi.string().uri().default('http://localhost:8000'),
  INTERNAL_SERVICE_SECRET: Joi.string()
    .min(16)
    .default(DEV_SECRET)
    // The development value is public, in this repository
    .when('NODE_ENV', { is: 'production', then: Joi.invalid(DEV_SECRET).required() }),
  AI_SERVICE_TIMEOUT_MS: Joi.number().integer().positive().default(120000),

  // Processing defaults
  MAX_FILE_SIZE_MB: Joi.number().default(15),
  CHUNK_SIZE: Joi.number().default(500),
  CHUNK_OVERLAP: Joi.number().default(50),
  TOP_K: Joi.number().integer().min(1).max(50).default(5),
  RATE_LIMIT_API_PER_MINUTE: Joi.number().integer().min(1).default(300),
  RATE_LIMIT_AI_PER_MINUTE: Joi.number().integer().min(1).default(10),
  RATE_LIMIT_AI_PER_DAY: Joi.number().integer().min(1).default(200),
  RATE_LIMIT_UPLOADS_PER_HOUR: Joi.number().integer().min(1).default(30),
  AGENT_MAX_STEPS: Joi.number().integer().min(1).max(10).default(4),
  CHAT_HISTORY_MESSAGES: Joi.number().integer().min(0).max(50).default(6),
});
