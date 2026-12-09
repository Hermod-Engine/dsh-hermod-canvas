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
      </div>
      <div className="hermod-lens" role="group" aria-label="阶段镜头">
        {LENSES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            data-active={entry.id === lens || undefined}
            onClick={() => onLens(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div className="hermod-workspace-summary">
        {projection === undefined ? (
          <span>{loading ? '正在构建工程图…' : '暂无工程图'}</span>
        ) : (
          <>
            <span>{projection.summary.domains} 域</span>
            <span>{projection.summary.cards} 卡</span>
            <span>{projection.summary.artifacts} 产物</span>
            <span>{projection.summary.decisions} 决策</span>
            <span>{projection.summary.failedChecks} 失败检查</span>
            <span>r{projection.revision}</span>
          </>
        )}
        <button type="button" className="hermod-button" onClick={onRefresh}>
          刷新工程图
        </button>
      </div>
    </header>
  )
}
