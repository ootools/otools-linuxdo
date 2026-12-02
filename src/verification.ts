/**
 * 共享的「重新过盾」流程：打开宿主站点窗口 → 静默轮询 JSON 请求 → 广播状态。
 * App.vue 在 403 时用它自动续盾，设置面板的「打开站点验证」也走同一实例，
 * 避免两个组件各自持有一个轮询器互相打架。
 */
import { testConnection, type TestConnectionResult } from './api.ts';
import { createLinuxdoSiteSession } from './site-session.ts';
import { runVerificationPoll } from './verify-poll.ts';

export type VerificationStatus =
  | 'idle'
  | 'opening'
  | 'waiting'
  | 'ok'
  | 'permission'
  | 'unsupported'
  | 'timeout'
  | 'failed';

export type VerificationState = {
  status: VerificationStatus;
  elapsedMs: number;
  result?: TestConnectionResult;
};

type Listener = (state: VerificationState) => void;

const listeners = new Set<Listener>();
const session = createLinuxdoSiteSession();
let state: VerificationState = { status: 'idle', elapsedMs: 0 };
let cancelled = false;
let pollCancel: (() => void) | null = null;

function publish(patch: Partial<VerificationState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener(state);
}

/** 立即收到当前状态，返回取消订阅函数。 */
export function subscribeVerification(listener: Listener): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function getVerificationState(): VerificationState {
  return state;
}

export function cancelVerification(): void {
  cancelled = true;
  if (pollCancel) {
    const cancel = pollCancel;
    pollCancel = null;
    cancel();
  }
  if (state.status === 'opening' || state.status === 'waiting') {
    publish({ status: 'idle', elapsedMs: 0 });
  }
}

export async function startVerification(): Promise<void> {
  cancelVerification();
  cancelled = false;
  publish({ status: 'opening', elapsedMs: 0, result: undefined });

  try {
    await session.open();
  } catch (error) {
    if (cancelled) return;
    const code = (error as { code?: string }).code;
    const status: VerificationStatus =
      code === 'unsupported_host' || code === 'unsupported_platform'
        ? 'unsupported'
        : code === 'permission_required' || code === 'permission_denied'
          ? 'permission'
          : 'failed';
    publish({ status });
    return;
  }
  if (cancelled) return;
  publish({ status: 'waiting', elapsedMs: 0 });

  let stop = false;
  pollCancel = () => {
    stop = true;
  };
  const { outcome, result } = await runVerificationPoll({
    test: () => testConnection({ silent: true }),
    shouldStop: () => cancelled || stop,
    onTick: (elapsedMs) => {
      if (!cancelled && !stop) publish({ elapsedMs });
    },
  });
  if (pollCancel) pollCancel = null;
  if (cancelled || stop) return;

  const status: VerificationStatus =
    outcome === 'ok'
      ? 'ok'
      : outcome === 'permission'
        ? 'permission'
        : outcome === 'unsupported'
          ? 'unsupported'
          : outcome === 'timeout'
            ? 'timeout'
            : 'failed';
  publish({ status, result });
}
