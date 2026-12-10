import type { WorkspaceNode } from '../api.js'
import type { LayoutNode } from './layout.js'

const STATUS_LABELS: Record<string, string> = {
  Proposed: '待确认',
  Accepted: '已接受',
  Ready: '就绪',
  InDesign: '设计中',
  Designed: '已设计',
  Verified: '已验证',
  Frozen: '已冻结',
  Blocked: '阻塞',
  Rejected: '已拒绝',
  Reopened: '已重开',
  planned: '待生成',
  ready: '已生成',
  failed: '失败',
}

const KIND_LABELS: Record<string, string> = {
  product: '产品',
  domain: '域',
  card: '功能卡',
  artifact: '产物',
}

const KIND_CODES: Record<string, string> = {
  product: 'P',
  domain: 'D',
  card: 'C',
  artifact: 'A',
}

function progressText(node: WorkspaceNode): string | undefined {
  const progress = node.readiness?.progress
  if (progress === undefined) return undefined
  return `${progress.settled}/${progress.total} 就绪`
}

export function GraphNodeView({
  layout,
  selected,
  onSelect,
  onNavigate,
  onToggleDomain,
  onDropCard,
}: {
  layout: LayoutNode
  selected: boolean
  onSelect: (nodeId: string) => void
  onNavigate: (nodeId: string, key: string) => void
  onToggleDomain?: (nodeId: string) => void
  onDropCard?: ((cardId: string, targetCardId: string) => void) | undefined
}) {
  const { node } = layout
  const badges = node.badges
  const failedEvidence = badges.evidence.failed
  const riskCount =
    badges.risks.critical + badges.risks.warning + badges.risks.info
  return (
    <button
      type="button"
      className="hermod-graph-node"
      data-node-id={node.id}
      data-kind={node.kind}
      data-layer={node.layer}
      data-status={node.status}
      data-stage={node.stages?.join(' ')}
      data-artifact={node.artifactKind}
      data-selected={selected || undefined}
      data-missing={node.missingSelection || undefined}
      data-orphaned={node.orphaned || undefined}
      style={{
        left: layout.x,
        top: layout.y,
        width: layout.width,
        height: layout.height,
      }}
      draggable={node.kind === 'card' && node.cardId !== undefined}
      onClick={() => onSelect(node.id)}
      onDragStart={(event) => {
        if (node.cardId === undefined) return
        event.dataTransfer.setData('text/hermod-card', node.cardId)
        event.dataTransfer.effectAllowed = 'move'
      }}
      onDragOver={(event) => {
        if (node.kind !== 'card' && node.kind !== 'domain') return
        if (event.dataTransfer.types.includes('text/hermod-card')) event.preventDefault()
      }}
      onDrop={(event) => {
        if (node.cardId === undefined || onDropCard === undefined) return
        event.preventDefault()
        const cardId = event.dataTransfer.getData('text/hermod-card')
        if (cardId.length > 0) onDropCard(cardId, node.cardId)
      }}
      onDoubleClick={() => {
        if (node.kind === 'domain') onToggleDomain?.(node.id)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(node.id)
          return
        }
        if (event.key.startsWith('Arrow')) {
          event.preventDefault()
          onNavigate(node.id, event.key)
        }
      }}
    >
      <span className="hermod-graph-node-kind">
        <b>{KIND_CODES[node.kind] ?? '?'}</b>
        {KIND_LABELS[node.kind] ?? node.kind}
        {node.artifactKind === undefined ? '' : ` / ${node.artifactKind}`}
      </span>
      <strong>{node.title}</strong>
      {node.summary === undefined ? null : (
        <small className="hermod-graph-node-summary">{node.summary}</small>
      )}
      <span className="hermod-graph-node-meta">
        <span className="hermod-graph-status">{STATUS_LABELS[node.status] ?? node.status}</span>
        {progressText(node) === undefined ? null : <em>{progressText(node)}</em>}
        {node.missingSelection ? <em data-tone="warn">缺选型</em> : null}
      </span>
      <span className="hermod-graph-badges" aria-label="节点徽标">
        {badges.decisions > 0 ? <b data-tone="decision">{badges.decisions} 决策</b> : null}
        {riskCount > 0 ? <b data-tone={badges.risks.critical > 0 ? 'critical' : 'warn'}>{riskCount} 风险</b> : null}
        {failedEvidence > 0 ? <b data-tone="critical">{failedEvidence} 失败</b> : null}
        {badges.debugCases > 0 ? <b data-tone="warn">{badges.debugCases} 调试</b> : null}
        {badges.upgrades > 0 ? <b data-tone="decision">{badges.upgrades} 升级</b> : null}
        {badges.bomRisks > 0 ? <b data-tone="warn">{badges.bomRisks} BOM</b> : null}
      </span>
    </button>
  )
}
