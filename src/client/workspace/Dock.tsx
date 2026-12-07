import type { DrawingArtifact } from '../api.js'
import type { UndoableReviewSummary } from '../features/selection/reviews.js'

export interface DrawingTask {
  artifact: DrawingArtifact
  status: 'pending' | 'running' | 'done' | 'failed'
  error?: string
}

export interface PendingSelectionReview {
  nodeId: string
  cardId: string
  cardTitle: string
  title: string
}

export const DRAWING_ORDER: readonly DrawingArtifact[] = [
  'schematic',
  'pcb',
  'bom',
  'step',
  'mechanical-drawing',
]

const LABELS: Record<DrawingArtifact, string> = {
  schematic: '原理图',
  pcb: 'PCB 图纸',
  bom: 'BOM',
  step: 'STEP',
  'mechanical-drawing': '机械图纸',
}

const STATUS_LABELS: Record<DrawingTask['status'], string> = {
  pending: '等待',
  running: '生成中',
  done: '完成',
  failed: '失败',
}

export function Dock({
  tasks,
  batchBusy,
  error,
  onRunAll,
  onRetry,
  onSelect,
  reviewQueue,
  reviewBusy,
  reviewError,
  onReviewBatch,
  undoableReviews,
  undoBusy,
  undoError,
  onUndoAll,
}: {
  tasks: DrawingTask[]
  batchBusy: boolean
  error: string | undefined
  onRunAll: () => void
  onRetry: (artifact: DrawingArtifact) => void
  onSelect: (artifact: DrawingArtifact) => void
  reviewQueue: PendingSelectionReview[]
  reviewBusy: 'keep' | 'defer' | undefined
  reviewError: string | undefined
  onReviewBatch: (action: 'keep' | 'defer') => void
  undoableReviews: UndoableReviewSummary[]
  undoBusy: boolean
  undoError: string | undefined
  onUndoAll: () => void
}) {
  return (
    <section className="hermod-dock" aria-label="图纸任务">
      {reviewQueue.length === 0 && undoableReviews.length === 0 ? null : (
        <section className="hermod-review-batch" aria-label="选型复核队列">
          {reviewQueue.length === 0 ? null : (
            <header>
              <strong>选型复核</strong>
              <span className="hermod-dock-hint">
                {reviewQueue.length} 项待处理；切换替代料需逐卡决策。
              </span>
              <button
                type="button"
                className="hermod-button"
                disabled={reviewBusy !== undefined}
                onClick={() => onReviewBatch('keep')}
              >
                {reviewBusy === 'keep' ? '处理中…' : '全部保留'}
              </button>
              <button
                type="button"
                className="hermod-button hermod-button--ghost"
                disabled={reviewBusy !== undefined}
                onClick={() => onReviewBatch('defer')}
              >
                {reviewBusy === 'defer' ? '处理中…' : '全部暂缓'}
              </button>
            </header>
          )}
          {reviewError === undefined ? null : <p className="hermod-banner">{reviewError}</p>}
          {reviewQueue.length === 0 ? null : (
            <ul>
              {reviewQueue.map((entry) => (
                <li key={entry.nodeId}>
                  <strong>{entry.cardTitle}</strong>
                  <span>{entry.title}</span>
                </li>
              ))}
            </ul>
          )}
          {undoableReviews.length === 0 ? null : (
            <>
              <header className="hermod-review-batch-undo">
                <strong>可撤销切换</strong>
                <span className="hermod-dock-hint">
                  {undoableReviews.length} 项；将恢复上一主选型并重新校验约束。
                </span>
                <button
                  type="button"
                  className="hermod-button hermod-button--ghost"
                  disabled={undoBusy}
                  onClick={onUndoAll}
                >
                  {undoBusy ? '撤销中…' : '撤销全部切换'}
                </button>
              </header>
              {undoError === undefined ? null : <p className="hermod-banner">{undoError}</p>}
              <ul>
                {undoableReviews.map((entry) => (
                  <li key={`${entry.cardId}:${entry.decisionId}`}>
                    <strong>{entry.cardTitle}</strong>
                    <span>
                      {entry.selectedMpn} → {entry.previousMpn}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      <header>
        <strong>图纸任务</strong>
        <span className="hermod-dock-hint">
          {tasks.length === 0 ? '按 原理图 → PCB → BOM → STEP → 机械图纸 顺序串行生成。' : `${tasks.filter((task) => task.status === 'done').length}/${tasks.length} 完成`}
        </span>
        <button
          type="button"
          className="hermod-button"
          disabled={batchBusy}
          onClick={onRunAll}
        >
          {batchBusy ? '正在生成整套图纸…' : '生成整套图纸'}
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {tasks.length === 0 ? null : (
        <ol className="hermod-dock-tasks">
          {tasks.map((task) => (
            <li key={task.artifact} data-status={task.status}>
              <button type="button" onClick={() => onSelect(task.artifact)}>
                <strong>{LABELS[task.artifact]}</strong>
                <small>{STATUS_LABELS[task.status]}</small>
              </button>
              {task.error === undefined ? null : <span className="hermod-dock-error">{task.error}</span>}
              {task.status === 'failed' ? (
                <button
                  type="button"
                  className="hermod-button hermod-button--ghost"
                  onClick={() => onRetry(task.artifact)}
                >
                  重试
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
