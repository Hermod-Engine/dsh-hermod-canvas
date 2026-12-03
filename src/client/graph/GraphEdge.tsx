import type { LayoutEdge } from './layout.js'

const EDGE_LABELS: Record<string, string> = {
  hierarchy: '层级',
  depends: '依赖',
  provides: '供电',
  interface: '接口',
  mechanical: '机械',
  produces: '产出',
}

export function GraphEdgeView({
  layout,
  selected,
  onSelect,
}: {
  layout: LayoutEdge
  selected: boolean
  onSelect: (edgeId: string) => void
}) {
  const { edge, path } = layout
  const pathId = `edge_${edge.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
  return (
    <g
      className="hermod-graph-edge"
      data-edge-id={edge.id}
      data-kind={edge.kind}
      data-status={edge.status}
      data-selected={selected || undefined}
      role="button"
      tabIndex={0}
      aria-label={`${EDGE_LABELS[edge.kind] ?? edge.kind}连接：${edge.label ?? edge.id}`}
      onClick={() => onSelect(edge.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(edge.id)
        }
      }}
    >
      <path className="hermod-graph-edge-hit" d={path} />
      <path className="hermod-graph-edge-line" d={path} />
      {edge.label === undefined ? null : (
        <text className="hermod-graph-edge-label" dy="-4">
          <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
            {edge.label}
          </textPath>
        </text>
      )}
      <defs>
        <path id={pathId} d={path} />
      </defs>
    </g>
  )
}
