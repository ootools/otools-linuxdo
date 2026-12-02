import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runVerificationPoll, type VerifyResult } from './verify-poll.ts';

const ok: VerifyResult = { ok: true, blocked: false, permission: false, unsupported: false, status: 200 };
const blocked: VerifyResult = { ok: false, blocked: true, permission: false, unsupported: false, status: 403 };
const failed: VerifyResult = { ok: false, blocked: false, permission: false, unsupported: false, status: 0 };
const permission: VerifyResult = { ok: false, blocked: false, permission: true, unsupported: false, status: 0 };
const unsupported: VerifyResult = { ok: false, blocked: false, permission: false, unsupported: true, status: 0 };

type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };
const clock = (): Clock => {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms: number) => {
      time += ms;
    },
  };
};

test('ok 立即结束并把结果（含 status）带回来', async () => {
  const { now, sleep } = clock();
  const ticks: number[] = [];
  const result = await runVerificationPoll({
    test: async () => ok,
    now,
    sleep,
    onTick: (ms) => ticks.push(ms),
  });
  assert.equal(result.outcome, 'ok');
  assert.equal(result.result?.status, 200);
  assert.deepEqual(ticks, [3000]);
});

test('blocked / 偶发失败继续重试，直到通过', async () => {
  const { now, sleep } = clock();
  const responses = [blocked, failed, blocked, ok];
  let calls = 0;
  const result = await runVerificationPoll({
    test: async () => responses[calls++] ?? failed,
    now,
    sleep,
  });
  assert.equal(result.outcome, 'ok');
  assert.equal(calls, 4);
});

test('抛错的探测按可重试失败处理', async () => {
  const { now, sleep } = clock();
  let calls = 0;
  const result = await runVerificationPoll({
    test: async () => {
      calls += 1;
      if (calls === 1) throw new Error('transient');
      return ok;
    },
    now,
    sleep,
  });
  assert.equal(result.outcome, 'ok');
  assert.equal(calls, 2);
});

test('权限拒绝与宿主不支持会停止轮询', async () => {
  for (const [response, expected] of [
    [permission, 'permission'],
    [unsupported, 'unsupported'],
  ] as const) {
    const { now, sleep } = clock();
    let calls = 0;
    const result = await runVerificationPoll({
      test: async () => {
        calls += 1;
        return response;
      },
      now,
      sleep,
    });
    assert.equal(result.outcome, expected);
    assert.equal(calls, 1);
  }
});

test('shouldStop 在等待与请求后都能中止', async () => {
  const { now, sleep } = clock();
  let stop = false;
  const stoppedDuringSleep = await runVerificationPoll({
    test: async () => ok,
    now,
    sleep: async (ms) => {
      await sleep(ms);
      stop = true;
    },
    shouldStop: () => stop,
  });
  assert.equal(stoppedDuringSleep.outcome, 'stopped');

  stop = false;
  let calls = 0;
  const stoppedAfterTest = await runVerificationPoll({
    test: async () => {
      calls += 1;
      stop = true;
      return blocked;
    },
    now,
    sleep,
    shouldStop: () => stop,
  });
  assert.equal(stoppedAfterTest.outcome, 'stopped');
  assert.equal(calls, 1);
});

test('超时返回 timeout，onTick 的 elapsed 递增', async () => {
  const { now, sleep } = clock();
  const ticks: number[] = [];
  const result = await runVerificationPoll({
    test: async () => blocked,
    now,
    sleep,
    onTick: (ms) => ticks.push(ms),
    pollMs: 3000,
    maxWaitMs: 10_000,
  });
  assert.equal(result.outcome, 'timeout');
  assert.deepEqual(ticks, [3000, 6000, 9000, 10_000]);
});
