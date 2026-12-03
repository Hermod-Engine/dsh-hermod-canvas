import type { CanvasHistoryEntry } from '../api.js'

const REASON_LABELS: Record<string, string> = {
  created: '创建',
  opened: '打开',
  'stage-updated': '阶段更新',
  'tree-updated': '设计树更新',
  'graph-updated': '模块图更新',
  'debug-updated': '调试更新',
  'selection-updated': '选型更新',
  'bom-updated': 'BOM 更新',
  accepted: '接受',
  rejected: '拒绝',
  reopened: '打回草稿',
  revised: '契约修订',
  'decision-resolved': '决策解答',
  'hotspot-marked': '风险热点',
  'module-assigned': '模块放置',
  'module-removed': '模块移除',
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-Hans', { hour12: false })
}

/** Persisted lifecycle timeline, newest first. Read-only. */
export function HistoryPanel({
  history,
  onClose,
}: {
  history: CanvasHistoryEntry[]
  onClose: () => void
}) {
  const entries = [...history].reverse()
  return (
    <section className="hermod-history-panel" aria-label="画布历史">
      <header>
        <strong>画布历史</strong>
        <span className="hermod-tree-hint">{entries.length} 条记录</span>
        <button type="button" className="hermod-button hermod-button--ghost" onClick={onClose}>
          收起
        </button>
      </header>
      {entries.length === 0 ? (
        <p className="hermod-tree-hint">暂无历史记录。</p>
      ) : (
        <ol className="hermod-history-list">
          {entries.map((entry, index) => (
            <li key={`${entry.at}.${index}`}>
              <time dateTime={entry.at}>{formatTime(entry.at)}</time>
              <strong>{REASON_LABELS[entry.reason] ?? entry.reason}</strong>
              <span>
                {entry.from ?? '—'} → {entry.to}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
