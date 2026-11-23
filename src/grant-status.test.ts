import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grantFailureI18nKey } from './grant-status.ts';

test('permission_denied 映射为「清理未完成」的可行动提示', () => {
  // 宿主撤销后清理未完成会把 owner 置为 blocked，重试申请授权返回
  // permission_denied——此时该提示用户先重试「撤销授权」或重启宿主。
  assert.equal(grantFailureI18nKey('permission_denied'), 'settingsGrantCleanupPending');
});

test('unsupported_host 沿用宿主版本提示', () => {
  assert.equal(grantFailureI18nKey('unsupported_host'), 'errorUnsupportedHost');
});

test('其余错误码（含未知）回落到通用失败文案', () => {
  for (const code of [
    'permission_required',
    'interaction_required',
    'unsupported_platform',
    'timeout',
    'http_error',
    'invalid_json',
    'response_too_large',
    'session_unavailable',
    'something-new-from-host',
    undefined,
  ]) {
    assert.equal(grantFailureI18nKey(code), 'settingsGrantRequestFail');
  }
});
