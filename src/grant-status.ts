/**
 * 设置面板授权操作的失败文案映射：宿主错误码 → i18n key。
 *
 * `permission_denied` 在撤销清理未完成时也会出现（宿主在数据删除成功前把
 * owner 置为 blocked，重试申请授权一律 permission_denied），必须给出
 * 「重试撤销授权 / 重启宿主」的可行动提示，而不是笼统的「稍后重试」。
 */

export type GrantFailureI18nKey =
  | 'errorUnsupportedHost'
  | 'settingsGrantCleanupPending'
  | 'settingsGrantRequestFail';

export function grantFailureI18nKey(code: string | undefined): GrantFailureI18nKey {
  if (code === 'unsupported_host') return 'errorUnsupportedHost';
  if (code === 'permission_denied') return 'settingsGrantCleanupPending';
  return 'settingsGrantRequestFail';
}
