/**
 * Waiting for a human challenge in the host window is an external, user-driven
 * condition: the plugin can only find out by quietly retrying the JSON request.
 * The loop is kept free of Vue/SDK dependencies (sleep/now/test are injected) so
 * it can be unit tested with `node --test`.
 */

export type VerifyResult = {
  ok: boolean;
  blocked: boolean;
  permission: boolean;
  unsupported: boolean;
  status: number;
};

export type VerifyOutcome = 'ok' | 'permission' | 'unsupported' | 'timeout' | 'stopped';

export type VerifyPollResult = {
  outcome: VerifyOutcome;
  result?: VerifyResult;
};

export interface VerifyPollOptions {
  test: () => Promise<VerifyResult>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  shouldStop?: () => boolean;
  onTick?: (elapsedMs: number) => void;
  pollMs?: number;
  maxWaitMs?: number;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function terminalOutcome(result: VerifyResult): VerifyOutcome | null {
  if (result.ok) return 'ok';
  if (result.permission) return 'permission';
  if (result.unsupported) return 'unsupported';
  // blocked (challenge still required) or a transient failure: keep waiting.
  return null;
}

/**
 * Poll until verification succeeds, access is denied/unsupported, the caller
 * stops, or the deadline passes. A throwing `test` is treated as a retryable
 * failure; the deadline is always enforced against the injected clock.
 */
export async function runVerificationPoll({
  test,
  sleep = defaultSleep,
  now = Date.now,
  shouldStop = () => false,
  onTick,
  pollMs = 3000,
  maxWaitMs = 120_000,
}: VerifyPollOptions): Promise<VerifyPollResult> {
  const startedAt = now();
  for (;;) {
    if (shouldStop()) return { outcome: 'stopped' };
    const elapsed = now() - startedAt;
    if (elapsed >= maxWaitMs) return { outcome: 'timeout' };

    await sleep(Math.min(pollMs, maxWaitMs - elapsed));
    if (shouldStop()) return { outcome: 'stopped' };

    const current = now() - startedAt;
    onTick?.(current);
    if (current >= maxWaitMs) return { outcome: 'timeout' };

    let result: VerifyResult;
    try {
      result = await test();
    } catch {
      continue;
    }
    if (shouldStop()) return { outcome: 'stopped' };

    const outcome = terminalOutcome(result);
    if (outcome) return { outcome, result };
  }
}
