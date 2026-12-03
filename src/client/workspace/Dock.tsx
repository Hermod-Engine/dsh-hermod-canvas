import type { DrawingArtifact } from '../api.js'

export interface DrawingTask {
  artifact: DrawingArtifact
  status: 'pending' | 'running' | 'done' | 'failed'
  error?: string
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
}: {
  tasks: DrawingTask[]
  batchBusy: boolean
  error: string | undefined
  onRunAll: () => void
  onRetry: (artifact: DrawingArtifact) => void
  onSelect: (artifact: DrawingArtifact) => void
}) {
  return (
    <section className="hermod-dock" aria-label="图纸任务">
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
