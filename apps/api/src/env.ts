import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.url().default('redis://localhost:6379'),
  PORT: z.coerce.number().int().default(3001),
  API_BASE_URL: z.url().default('http://localhost:3001'),
  WEB_BASE_URL: z.url().default('http://localhost:3000'),
  // S3_ENDPOINT is intentionally optional: it's only for S3-compatible endpoints
  // (e.g. MinIO). When unset (the AWS-native case) the SDK derives the regional
  // AWS S3 endpoint from S3_REGION automatically.
  S3_ENDPOINT: z.url().optional().or(z.literal('')),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string(),
  // Static credentials are optional — with an IAM role / FullAccess policy the
  // AWS SDK resolves credentials automatically from its default provider chain.
  // Only set these for dev/MinIO or when not running on an instance with a role.
  S3_ACCESS_KEY: z.string().default(''),
  S3_SECRET_KEY: z.string().default(''),
  // Path-style addressing is a MinIO / S3-compatible need. AWS S3 uses
  // virtual-hosted addressing, so this stays false unless S3_ENDPOINT is set.
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(false),
  // Gotenberg wraps LibreOffice in its own container; the API posts Office/CSV files here to
  // get a PDF for thumbnail rendering. Unreachable in prod via the Compose service name only.
  GOTENBERG_URL: z.url().default('http://localhost:3005'),
  OPENAI_API_KEY: z.string().default(''),
  DEEPSEEK_API_KEY: z.string().default(''),
  ANTHROPIC_API_KEY: z.string().default(''),
  AI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  AI_KICKOFF_MODEL: z.string().default('deepseek-v4-flash'),
  AI_KICKOFF_MODE: z.string().default('deep'),
  // The research-prompt builder is a small, cheap call; the heavy lifting is Tavily's.
  AI_RESEARCH_MODEL: z.string().default('deepseek-v4-flash'),
  // Offline judge defaults: comma-separated `provider:model` specs, so one run can compare
  // several judges. The judge script's repeatable `--model` flag overrides this list.
  AI_JUDGE_MODELS: z.string().default('deepseek:deepseek-v4-pro'),
  // Hard wall-clock ceiling for a single AI run (measured from its first start, across
  // BullMQ retries). Also used as the per-request timeout so a hung provider call can't
  // sit for the SDK's default. 5 minutes gives the finer kickoff plan headroom to finish
  // both generation stages without tripping the ceiling.
  AI_RUN_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(5 * 60 * 1000),
  AI_TRANSCRIPTION_MODEL: z.string().default('gpt-transcribe'),
  // Separate from AI_RUN_TIMEOUT_MS: a 25 MB recording can legitimately take several minutes
  // to transcribe, which the general run ceiling would cut off.
  AI_TRANSCRIPTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 60 * 1000),
  BETTER_AUTH_SECRET: z.string().default('dev-only-secret-change-me'),
  BETTER_AUTH_URL: z.url().default('http://localhost:3001/api/auth'),
  GOOGLE_CLIENT_ID: z.string().default(''),
  GOOGLE_CLIENT_SECRET: z.string().default(''),
  TAVILY_API_KEY: z.string().default(''),
  // Optional GitHub token; raises the REST API rate limit. Public reads work without it.
  GITHUB_TOKEN: z.string().default(''),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment — check apps/api/.env');
}

export const env = parsed.data;
export type AppEnv = typeof env;
