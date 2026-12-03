import type { WorkspaceAction, WorkspaceNode, WorkspaceProjection } from '../api.js'

const PRIORITY_LABELS: Record<WorkspaceAction['priority'], string> = {
  critical: '阻断',
  high: '优先',
  normal: '建议',
}

function outlineNodes(projection: WorkspaceProjection): WorkspaceNode[] {
  return projection.nodes.filter(
    (node) => node.kind === 'product' || node.kind === 'domain' || node.kind === 'card',
  )
}

export function Navigator({
  projection,
  selectedNodeId,
  onSelect,
  onAction,
  collapsedDomains,
  onToggleDomain,
}: {
  projection: WorkspaceProjection | undefined
  selectedNodeId: string | undefined
  onSelect: (nodeId: string) => void
  onAction: (action: WorkspaceAction) => void
  collapsedDomains: ReadonlySet<string>
  onToggleDomain: (nodeId: string) => void
}) {
  if (projection === undefined) {
    return (
      <aside className="hermod-workspace-nav" aria-label="工程导航">
        <p className="hermod-tree-hint">暂无投影数据。</p>
      </aside>
    )
  }
  const nodes = outlineNodes(projection)
  return (
    <aside className="hermod-workspace-nav" aria-label="工程导航">
      <section>
        <header>
          <strong>工程结构</strong>
          <span>{nodes.length}</span>
        </header>
        <ul className="hermod-workspace-outline">
          {nodes.map((node) => (
            <li key={node.id} data-kind={node.kind}>
              <button
                type="button"
                data-active={node.id === selectedNodeId || undefined}
                onClick={() => onSelect(node.id)}
              >
                <span>{node.title}</span>
                {node.missingSelection ? <em>缺选型</em> : null}
                {node.kind === 'domain' ? (
                  <i
                    role="presentation"
                    onClick={(event) => {
                      event.stopPropagation()
                      onToggleDomain(node.id)
                    }}
                  >
                    {collapsedDomains.has(node.id) ? '+' : '−'}
                  </i>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <header>
          <strong>下一动作</strong>
          <span>{projection.nextActions.length}</span>
        </header>
        {projection.nextActions.length === 0 ? (
          <p className="hermod-tree-hint">当前没有待处理动作。</p>
        ) : (
          <ul className="hermod-workspace-actions">
            {projection.nextActions.map((entry) => (
              <li key={entry.id} data-priority={entry.priority}>
                <button type="button" onClick={() => onAction(entry)}>
                  <strong>{entry.title}</strong>
                  <small>{entry.detail}</small>
                  <em>{PRIORITY_LABELS[entry.priority]}</em>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  )
}
