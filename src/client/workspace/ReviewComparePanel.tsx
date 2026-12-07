import { useEffect, useState } from 'react'
import type {
  CanvasListItem,
  SelectionReplayPlan,
  SelectionReviewChoice,
  SelectionReviewCompareOutcome,
} from '../api.js'

const CHOICE_LABELS: Record<SelectionReviewChoice, string> = {
  keep: '保留',
  switch: '切换',
  defer: '暂缓',
  custom: '自由方案',
  undo: '撤销',
  sync: '回放',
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
  plan,
  planBusy,
  replayBusy,
  replayError,
  onCompare,
  onPlan,
  onReplay,
  onClose,
}: {
  canvases: CanvasListItem[]
  currentCanvasId: string
  outcome: SelectionReviewCompareOutcome | undefined
  busy: boolean
  error: string | undefined
  plan: SelectionReplayPlan | undefined
  planBusy: boolean
  replayBusy: boolean
  replayError: string | undefined
  onCompare: (canvasId: string) => void
  onPlan: (canvasId: string) => void
  onReplay: (canvasId: string, cardIds?: string[]) => void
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
  const activePlan = plan?.sourceCanvasId === target ? plan : undefined
  const copyable = activePlan?.actions.filter((action) => action.action === 'copy') ?? []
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
        <button
          type="button"
          className="hermod-button"
          disabled={planBusy || target === ''}
          onClick={() => onPlan(target)}
        >
          {planBusy ? '预览中…' : '预览回放'}
        </button>
        <button type="button" className="hermod-tree-edge-remove" onClick={onClose}>
          收起
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {outcome === undefined ? (
        <p className="hermod-tree-hint">
          选择另一画布，对比同名卡片的主选型与最近一次复核结果；预览回放会按目标卡片的硬约束跳过不可回放项。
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
      {replayError === undefined ? null : <p className="hermod-banner">{replayError}</p>}
      {activePlan === undefined ? null : (
        <div className="hermod-replay-plan">
          <p className="hermod-tree-hint">
            回放预览：{activePlan.summary.copyable} 张可回放 ·{' '}
            {activePlan.summary.skipped} 张跳过（源 r{activePlan.sourceRevision} → 目标 r
            {activePlan.targetRevision}）
          </p>
          {activePlan.actions.length === 0 ? (
            <p className="hermod-empty">源画布没有可回放的主选型。</p>
          ) : (
            <ul className="hermod-review-compare-list">
              {activePlan.actions.map((action) => (
                <li key={action.key} data-kind={action.action}>
                  <header>
                    <strong>{action.title}</strong>
                    <span>{action.action === 'copy' ? '可回放' : '跳过'}</span>
                  </header>
                  <p className="hermod-tree-hint">
                    {action.previousMpn ?? '无主选型'} → {action.sourceMpn}
                    {action.reason === undefined ? '' : ` · ${action.reason}`}
                  </p>
                  {action.action === 'copy' ? (
                    <button
                      type="button"
                      className="hermod-button"
                      disabled={replayBusy}
                      onClick={() => onReplay(target, [action.cardId])}
                    >
                      回放到此卡
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="hermod-button"
            disabled={replayBusy || copyable.length === 0}
            onClick={() => onReplay(target)}
          >
            {replayBusy ? '回放中…' : `回放全部（${copyable.length} 张）`}
          </button>
        </div>
      )}
    </section>
  )
}
