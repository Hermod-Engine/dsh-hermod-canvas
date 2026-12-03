import { useState } from 'react'
import type {
  DesignCardStatus,
  DesignEdgeKind,
  DesignPortKind,
  WorkspaceNode,
  WorkspaceProjection,
} from '../../api.js'

export interface TreeController {
  busy: boolean
  onStatus: (cardId: string, status: DesignCardStatus) => void
  onConnect: (input: {
    from: string
    to: string
    kind: DesignEdgeKind
    fromPort?: string
  }) => void
  onDisconnect: (edgeId: string) => void
}

function edgeKindForPort(kind: DesignPortKind): DesignEdgeKind {
  if (kind === 'power') return 'provides'
  if (kind === 'data') return 'interface'
  return 'mechanical'
}

/** Card status and typed connection editing for the graph inspector. */
export function CardActions({
  node,
  projection,
  controller,
}: {
  node: WorkspaceNode
  projection: WorkspaceProjection
  controller: TreeController
}) {
  const [targets, setTargets] = useState<Record<string, string>>({})
  const cardId = node.cardId
  if (cardId === undefined) return null

  const edges = projection.edges.filter(
    (edge) =>
      edge.kind !== 'hierarchy' &&
      edge.kind !== 'produces' &&
      (edge.from === node.id || edge.to === node.id),
  )
  const targetNodes = projection.nodes
    .filter(
      (entry) =>
        entry.cardId !== undefined &&
        entry.id !== node.id &&
        (entry.kind === 'card' || entry.kind === 'domain'),
    )
    .sort((left, right) => left.title.localeCompare(right.title, 'zh-Hans'))
  const outputPorts = node.ports.filter((port) => port.direction !== 'in')
  const canAccept = node.status === 'Proposed'
  const canWithdraw = node.status === 'Accepted'
  const canRestore = node.status === 'Rejected'

  const titleOf = (nodeId: string): string =>
    projection.nodes.find((entry) => entry.id === nodeId)?.title ?? nodeId

  return (
    <section className="hermod-card-actions" aria-label="卡片操作">
      <div className="hermod-card-actions-row">
        {canAccept ? (
          <>
            <button
              type="button"
              className="hermod-button hermod-button--primary"
              disabled={controller.busy}
              onClick={() => controller.onStatus(cardId, 'Accepted')}
            >
              接受建议
            </button>
            <button
              type="button"
              className="hermod-button"
              disabled={controller.busy}
              onClick={() => controller.onStatus(cardId, 'Rejected')}
            >
              拒绝
            </button>
          </>
        ) : null}
        {canWithdraw ? (
          <button
            type="button"
            className="hermod-button"
            disabled={controller.busy}
            onClick={() => controller.onStatus(cardId, 'Proposed')}
          >
            撤回接受
          </button>
        ) : null}
        {canRestore ? (
          <button
            type="button"
            className="hermod-button"
            disabled={controller.busy}
            onClick={() => controller.onStatus(cardId, 'Proposed')}
          >
            恢复建议
          </button>
        ) : null}
      </div>

      <section className="hermod-inspector-section">
        <strong>连接</strong>
        {edges.length === 0 ? (
          <p className="hermod-tree-hint">暂无类型化连接。</p>
        ) : (
          <ul className="hermod-card-edges">
            {edges.map((edge) => (
              <li key={edge.id}>
                <span>
                  {titleOf(edge.from)} → {titleOf(edge.to)}
                  <small>{edge.kind}</small>
                </span>
                <button
                  type="button"
                  className="hermod-tree-edge-remove"
                  disabled={controller.busy}
                  onClick={() => controller.onDisconnect(edge.id)}
                >
                  断开
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {outputPorts.length === 0 ? null : (
        <section className="hermod-inspector-section">
          <strong>输出端口</strong>
          <ul className="hermod-card-ports">
            {outputPorts.map((port) => {
              const target = targets[port.id] ?? targetNodes[0]?.cardId ?? ''
              return (
                <li key={port.id}>
                  <code>{port.id}</code>
                  <select
                    aria-label={`${port.id} 目标卡片`}
                    value={target}
                    onChange={(event) =>
                      setTargets((previous) => ({ ...previous, [port.id]: event.target.value }))
                    }
                  >
                    {targetNodes.map((entry) => (
                      <option key={entry.cardId} value={entry.cardId}>
                        {entry.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="hermod-button"
                    disabled={controller.busy || target === ''}
                    onClick={() =>
                      controller.onConnect({
                        from: cardId,
                        to: target,
                        kind: edgeKindForPort(port.kind),
                        fromPort: port.id,
                      })
                    }
                  >
                    连接
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </section>
  )
}
