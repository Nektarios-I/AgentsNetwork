type Redis = {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<unknown>;
  eval?(script: string, key_count: number, ...args: Array<string | number>): Promise<unknown>;
};

/** Adds the amount only if the total stays within the limit. A negative limit means none. */
const ADD_WITHIN_LIMIT = `
local total = tonumber(redis.call('GET', KEYS[1]) or '0')
local amount = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
if limit >= 0 and total + amount > limit then return {0, total} end
total = math.max(0, total + amount)
redis.call('SET', KEYS[1], string.format('%d', total), 'EX', 7776000)
return {1, total}`;

const MICRO = 1_000_000;

export interface SpendReservation {
  day: string;
  amount_usd: number;
}

function local_day(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * What all runs together spend per local day. Money is reserved before a paid call and
 * corrected when its cost is known, so a crash can only make the total too high.
 */
export class SpendStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  /** Undefined when the amount does not fit into the day's limit. */
  async reserve(amount_usd: number, limit_usd: number, now = new Date()): Promise<SpendReservation | undefined> {
    const day = local_day(now);
    return (await this.add(day, amount_usd, limit_usd)) ? { day, amount_usd } : undefined;
  }

  async settle(reservation: SpendReservation, actual_usd: number): Promise<void> {
    await this.add(reservation.day, actual_usd - reservation.amount_usd);
  }

  async total(now = new Date()): Promise<number> {
    return Number((await this.redis.get(this.key(local_day(now)))) ?? 0) / MICRO;
  }

  private async add(day: string, amount_usd: number, limit_usd = -1): Promise<boolean> {
    const amount = Math.round(amount_usd * MICRO);
    const limit = limit_usd < 0 ? -1 : Math.round(limit_usd * MICRO);
    if (this.redis.eval) {
      const [added] = (await this.redis.eval(ADD_WITHIN_LIMIT, 1, this.key(day), amount, limit)) as [number];
      return added === 1;
    }

    const total = Number((await this.redis.get(this.key(day))) ?? 0) + amount;
    if (limit >= 0 && total > limit) {
      return false;
    }
    await this.redis.set(this.key(day), String(Math.max(0, total)));
    return true;
  }

  private key(day: string): string {
    return `spend:${day}`;
  }
}
