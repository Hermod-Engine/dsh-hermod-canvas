import type { CanvasListItem, CanvasStage, WorkspaceProjection } from '../api.js'

const LENSES: { id: CanvasStage | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'proposal', label: '提案' },
  { id: 'sourcing', label: '选型' },
  { id: 'electrical', label: '电子设计' },
  { id: 'mechanical', label: '机械设计' },
  { id: 'cross_domain', label: '跨域校验' },
  { id: 'debug', label: '调试回流' },
]

function SummaryCount({ value, label }: { value: number; label: string }) {
  return (
    <span className="hermod-summary-count">
      <b>{value}</b>
      <i> {label}</i>
    </span>
  )
}

export function WorkspaceHeader({
  projection,
  lens,
  onLens,
  onRefresh,
  loading,
  canvases,
  canvasId,
  onOpenCanvas,
  onNewCanvas,
  onSearch,
  onToggleHistory,
  historyOpen,
  onToggleCompare,
  compareOpen,
  onToggleKnowledge,
  knowledgeOpen,
  onDiagnostics,
  diagnosticsBusy,
}: {
  projection: WorkspaceProjection | undefined
  lens: CanvasStage | 'all'
  onLens: (stage: CanvasStage | 'all') => void
  onRefresh: () => void
  onDiagnostics: () => void
  diagnosticsBusy: boolean
  loading: boolean
  canvases: CanvasListItem[]
  canvasId: string | undefined
  onOpenCanvas: (canvasId: string) => void
  onNewCanvas: () => void
  onSearch: () => void
  onToggleHistory: () => void
  historyOpen: boolean
  onToggleCompare: () => void
  compareOpen: boolean
  onToggleKnowledge: () => void
  knowledgeOpen: boolean
}) {
  return (
    <header className="hermod-workspace-head">
      <div className="hermod-workspace-bar">
        <div className="hermod-canvas-picker">
          <label className="hermod-canvas-switch">
            <span>画布</span>
            <select
              aria-label="切换画布"
              value={canvasId ?? ''}
              onChange={(event) => onOpenCanvas(event.target.value)}
            >
              {canvases.length === 0 ? <option value="">暂无画布</option> : null}
              {canvases.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title} · r{entry.revision}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="hermod-button" onClick={onNewCanvas}>
            新建画布
          </button>
        </div>
        <div className="hermod-workspace-tools" role="group" aria-label="工作区工具">
          <button type="button" className="hermod-button" onClick={onSearch}>
            搜索 ⌘K
          </button>
          <button
            type="button"
            className="hermod-button"
            data-active={historyOpen || undefined}
            onClick={onToggleHistory}
          >
            历史
          </button>
          <button
            type="button"
            className="hermod-button"
            data-active={compareOpen || undefined}
            onClick={onToggleCompare}
          >
            复核对比
          </button>
          <button
            type="button"
            className="hermod-button"
            data-active={knowledgeOpen || undefined}
            onClick={onToggleKnowledge}
          >
            知识飞轮
          </button>
          <button
            type="button"
            className="hermod-button"
            data-active={diagnosticsBusy || undefined}
            disabled={diagnosticsBusy}
            onClick={onDiagnostics}
          >
            {diagnosticsBusy ? '打包中…' : '诊断包'}
          </button>
          <button type="button" className="hermod-button" onClick={onRefresh}>
            刷新工程图
          </button>
        </div>
      </div>
      <div className="hermod-workspace-context">
        <nav className="hermod-lens" role="group" aria-label="阶段镜头">
          {LENSES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              data-active={entry.id === lens || undefined}
              onClick={() => onLens(entry.id)}
            >
              <i>{entry.id === 'all' ? '00' : String(LENSES.indexOf(entry)).padStart(2, '0')}</i>
              <span>{entry.label}</span>
            </button>
          ))}
        </nav>
        <div className="hermod-workspace-summary">
          {projection === undefined ? (
            <span className="hermod-workspace-summary-empty">
              {loading ? '正在构建工程图…' : '暂无工程图'}
            </span>
          ) : (
            <>
              <SummaryCount value={projection.summary.domains} label="域" />
              <SummaryCount value={projection.summary.cards} label="卡" />
              <SummaryCount value={projection.summary.artifacts} label="产物" />
              <SummaryCount value={projection.summary.decisions} label="决策" />
              <SummaryCount value={projection.summary.failedChecks} label="失败" />
              <span className="hermod-revision-tag">r{projection.revision}</span>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
