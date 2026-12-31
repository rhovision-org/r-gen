import { failureOf } from "./api";

const MAX_ATTEMPTS = 4;
const MIN_GAP_MS = 250;
const MAX_QUEUE_WAIT_MS = 30_000;
const MAX_READ_AGE_MS = 45_000;

interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

function retryDelay(error: unknown, attempt: number): number | null {
  const failure = failureOf(error);
  // A deploy id/receipt is never a read retry; refuse mutation replay even if
  // someone incorrectly passes an unresolved signed outcome to this helper.
  if (failure?.code !== "chain" || failure.deployId || failure.deploy ||
      failure.retryAfterSeconds === undefined) return null;
  return Math.max(failure.retryAfterSeconds * 1_000, 1_000 * 2 ** attempt);
}

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Read cancelled", "AbortError");
}

/** A single serial explore lane. A limited attempt releases its place and
 * re-enters at the tail, allowing queued peers their turn after the shared
 * cooldown. No request begins before Retry-After, even on another card. */
export function createReadBudget(clock: Clock = realClock) {
  let tail: Promise<void> = Promise.resolve();
  let notBefore = 0;
  let limitedBy: unknown;

  function turn<T>(work: () => Promise<T>, attempt: number, deadline: number, signal?: AbortSignal): Promise<T> {
    const result = tail.then(async () => {
      checkAbort(signal);
      if (clock.now() >= deadline) throw new Error("read queue deadline expired");
      const wait = Math.max(0, notBefore - clock.now());
      // Do not shorten a long server cooldown. Return unavailable instead of
      // waiting indefinitely or probing early; later readers share the fence.
      if (wait > MAX_QUEUE_WAIT_MS || clock.now() + wait >= deadline)
        throw limitedBy ?? new Error("read budget cooling down");
      if (wait) await clock.sleep(wait);
      checkAbort(signal);
      if (clock.now() >= deadline) throw new Error("read queue deadline expired");
      try {
        const value = await work();
        notBefore = Math.max(notBefore, clock.now() + MIN_GAP_MS);
        checkAbort(signal);
        if (clock.now() >= deadline) throw new Error("read queue deadline expired");
        return value;
      } catch (error) {
        const delay = retryDelay(error, attempt);
        notBefore = Math.max(notBefore, clock.now() + (delay ?? MIN_GAP_MS));
        if (delay !== null) limitedBy = error;
        throw error;
      }
    });
    tail = result.then(() => {}, () => {});
    return result;
  }

  return async function read<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const deadline = clock.now() + MAX_READ_AGE_MS;
    for (let attempt = 0; ; attempt++) {
      try {
        return await turn(work, attempt, deadline, signal);
      } catch (error) {
        if (signal?.aborted || attempt + 1 >= MAX_ATTEMPTS || retryDelay(error, attempt) === null ||
            notBefore - clock.now() > MAX_QUEUE_WAIT_MS || notBefore >= deadline ||
            clock.now() >= deadline) throw error;
      }
    }
  };
}

const lanes = new WeakMap<object, ReturnType<typeof createReadBudget>>();

/** Used only by read queries, never by any signed write or journal operation. */
export function budgetedRead<T>(client: object, work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  let lane = lanes.get(client);
  if (!lane) {
    lane = createReadBudget();
    lanes.set(client, lane);
  }
  return lane(work, signal);
}
