import type { CanvasStage, WorkspaceProjection } from '../api.js'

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
  onExitClassic,
  loading,
}: {
  projection: WorkspaceProjection | undefined
  lens: CanvasStage | 'all'
  onLens: (stage: CanvasStage | 'all') => void
  onRefresh: () => void
  onExitClassic: () => void
  loading: boolean
}) {
  return (
    <header className="hermod-workspace-head">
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
        <button type="button" className="hermod-button hermod-button--ghost" onClick={onExitClassic}>
          经典面板
        </button>
      </div>
    </header>
  )
}
