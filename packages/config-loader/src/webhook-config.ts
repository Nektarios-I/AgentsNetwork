export interface WebhookDeliveryConfiguration {
  dedupTtlSeconds: number;
  envelopeTtlSeconds: number;
  maxIndexEntries: number;
}

const DEFAULT_DEDUP_TTL_SECONDS = 7 * 24 * 60 * 60;
const MIN_TTL_SECONDS = 60 * 60;
const MAX_TTL_SECONDS = 30 * 24 * 60 * 60;
const DEFAULT_MAX_INDEX_ENTRIES = 500;
const MIN_MAX_INDEX_ENTRIES = 10;
const MAX_MAX_INDEX_ENTRIES = 5000;

function readPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function resolveWebhookDeliveryConfiguration(
  env: NodeJS.ProcessEnv = process.env
): WebhookDeliveryConfiguration {
  const dedupTtlSeconds = clamp(
    readPositiveInt(env.ACP_WEBHOOK_DELIVERY_TTL_SECONDS, DEFAULT_DEDUP_TTL_SECONDS),
    MIN_TTL_SECONDS,
    MAX_TTL_SECONDS
  );

  const envelopeTtlSeconds = clamp(
    readPositiveInt(env.ACP_WEBHOOK_ENVELOPE_TTL_SECONDS, dedupTtlSeconds),
    MIN_TTL_SECONDS,
    MAX_TTL_SECONDS
  );

  const maxIndexEntries = clamp(
    readPositiveInt(env.ACP_WEBHOOK_DELIVERY_MAX_INDEX, DEFAULT_MAX_INDEX_ENTRIES),
    MIN_MAX_INDEX_ENTRIES,
    MAX_MAX_INDEX_ENTRIES
  );

  return {
    dedupTtlSeconds,
    envelopeTtlSeconds,
    maxIndexEntries
  };
}
