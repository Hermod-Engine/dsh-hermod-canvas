import { useEffect, useState } from 'react'
import type {
  CanvasListItem,
  SelectionReviewChoice,
  SelectionReviewCompareOutcome,
} from '../api.js'

const CHOICE_LABELS: Record<SelectionReviewChoice, string> = {
  keep: '保留',
  switch: '切换',
  defer: '暂缓',
  custom: '自由方案',
  undo: '撤销',
}

const KIND_LABELS: Record<
  SelectionReviewCompareOutcome['differences'][number]['kind'],
  string
> = {
  selection: '选型不同',
  history: '复核历史不同',
  missing: '仅部分画布存在',
}

/** Cross-canvas comparison of primary selections and latest review outcomes. */
export function ReviewComparePanel({
  canvases,
  currentCanvasId,
  outcome,
  busy,
  error,
  onCompare,
  onClose,
}: {
  canvases: CanvasListItem[]
  currentCanvasId: string
  outcome: SelectionReviewCompareOutcome | undefined
  busy: boolean
  error: string | undefined
  onCompare: (canvasId: string) => void
  onClose: () => void
}) {
  const others = canvases.filter((entry) => entry.id !== currentCanvasId)
  const [target, setTarget] = useState(others[0]?.id ?? '')

  useEffect(() => {
    if (!others.some((entry) => entry.id === target)) {
      setTarget(others[0]?.id ?? '')
    }
  }, [others, target])

  const titles = new Map(
    (outcome?.canvases ?? []).map((entry) => [entry.canvasId, entry.title]),
  )
  return (
    <section className="hermod-review-compare" aria-label="跨画布复核对比">
      <header>
        <strong>跨画布复核对比</strong>
        <select
          aria-label="对比画布"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          {others.length === 0 ? <option value="">暂无其他画布</option> : null}
          {others.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.title} · r{entry.revision}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="hermod-button"
          disabled={busy || target === ''}
          onClick={() => onCompare(target)}
        >
          {busy ? '对比中…' : '开始对比'}
        </button>
        <button type="button" className="hermod-tree-edge-remove" onClick={onClose}>
          收起
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {outcome === undefined ? (
        <p className="hermod-tree-hint">
          选择另一画布，对比同名卡片的主选型与最近一次复核结果；只读，不修改任何画布。
        </p>
      ) : (
        <>
          <p className="hermod-tree-hint">
            {outcome.summary.canvasCount} 个画布 · {outcome.summary.cardCount} 张卡 ·{' '}
            {outcome.summary.differingCards} 处差异
          </p>
          {outcome.differences.length === 0 ? (
            <p className="hermod-empty">主选型与最近复核结果一致。</p>
          ) : (
            <ul className="hermod-review-compare-list">
              {outcome.differences.map((difference) => (
                <li key={difference.key} data-kind={difference.kind}>
                  <header>
                    <strong>{difference.title}</strong>
                    <span>{KIND_LABELS[difference.kind]}</span>
                  </header>
                  <ul>
                    {difference.values.map((value) => (
                      <li key={value.canvasId}>
                        <span>{titles.get(value.canvasId) ?? value.canvasId}</span>
                        <code>{value.mpn ?? '—'}</code>
                        <em>
                          {value.latestChoice === undefined
                            ? '无复核'
                            : CHOICE_LABELS[value.latestChoice]}
                        </em>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
