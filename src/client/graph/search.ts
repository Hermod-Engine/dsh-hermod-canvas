import type { WorkspaceProjection } from '../api.js'

export type WorkspaceSearchReason =
  | 'title'
  | 'selection'
  | 'summary'
  | 'stage'
  | 'edge'
  | 'action'

export interface WorkspaceSearchHit {
  /** Node id or edge id to select. */
  id: string
  kind: 'node' | 'edge'
  title: string
  detail: string
  reason: WorkspaceSearchReason
}

const REASON_ORDER: WorkspaceSearchReason[] = [
  'title',
  'selection',
  'summary',
  'stage',
  'edge',
  'action',
]

function text(value: string | undefined): string {
  return (value ?? '').toLocaleLowerCase()
}

function bestReason(
  candidates: { reason: WorkspaceSearchReason; matches: boolean }[],
): WorkspaceSearchReason | undefined {
  let best: WorkspaceSearchReason | undefined
  for (const candidate of candidates) {
    if (!candidate.matches) continue
    if (
      best === undefined ||
      REASON_ORDER.indexOf(candidate.reason) < REASON_ORDER.indexOf(best)
    ) {
      best = candidate.reason
    }
  }
  return best
}

/**
 * Deterministic workspace search over the projection: node titles, selections,
 * summaries, stages, ports, gate checks, edges and next actions. Read-only.
 */
export function searchWorkspace(
  projection: WorkspaceProjection,
  query: string,
  limit = 12,
): WorkspaceSearchHit[] {
  const needle = query.trim().toLocaleLowerCase()
  if (needle === '') return []
  const hits = new Map<string, WorkspaceSearchHit>()
  const actionsByTarget = new Map<string, string[]>()
  for (const action of projection.nextActions) {
    const list = actionsByTarget.get(action.targetId) ?? []
    list.push(`${action.title} ${action.detail}`)
    actionsByTarget.set(action.targetId, list)
  }

  const consider = (
    key: string,
    build: (reason: WorkspaceSearchReason) => WorkspaceSearchHit,
    candidates: { reason: WorkspaceSearchReason; matches: boolean }[],
  ): void => {
    const reason = bestReason(candidates)
    if (reason === undefined) return
    const existing = hits.get(key)
    if (existing !== undefined) return
    hits.set(key, build(reason))
  }

  for (const node of projection.nodes) {
    const selectionText = [
      node.selectionType,
      node.selection?.mpn,
      node.selection?.manufacturer,
    ]
      .filter((entry): entry is string => entry !== undefined)
      .join(' ')
    const stageText = (node.stages ?? []).join(' ')
    const checkText = node.refs.gateChecks
      .map((check) => `${check.stage} ${check.check} ${check.tool}`)
      .join(' ')
    const portText = node.ports.map((port) => `${port.id} ${port.kind}`).join(' ')
    const actionText = (actionsByTarget.get(node.id) ?? []).join(' ')
    const candidates = [
      { reason: 'title' as const, matches: text(node.title).includes(needle) },
      { reason: 'selection' as const, matches: text(selectionText).includes(needle) },
      { reason: 'summary' as const, matches: text(node.summary).includes(needle) },
      {
        reason: 'stage' as const,
        matches:
          text(stageText).includes(needle) ||
          text(checkText).includes(needle) ||
          text(portText).includes(needle) ||
          text(node.artifactKind).includes(needle),
      },
      { reason: 'action' as const, matches: text(actionText).includes(needle) },
    ]
    consider(
      node.id,
      (reason) => ({
        id: node.id,
        kind: 'node',
        title: node.title,
        detail:
          reason === 'selection'
            ? `${node.selection?.mpn ?? node.selectionType ?? '选型'} · ${node.status}`
            : reason === 'action'
              ? '此节点有待处理的下一动作'
              : `${node.kind} · ${node.status}`,
        reason,
      }),
      candidates,
    )
  }

  const titleOf = (nodeId: string): string =>
    projection.nodes.find((node) => node.id === nodeId)?.title ?? nodeId
  for (const edge of projection.edges) {
    const title = `${titleOf(edge.from)} → ${titleOf(edge.to)}`
    const haystack = [edge.kind, edge.label, edge.fromPort, edge.toPort, edge.status]
      .filter((entry): entry is string => entry !== undefined)
      .join(' ')
    consider(
      edge.id,
      () => ({
        id: edge.id,
        kind: 'edge',
        title,
        detail: `${edge.kind}${edge.status === undefined ? '' : ` · ${edge.status}`}`,
        reason: 'edge',
      }),
      [{ reason: 'edge', matches: text(haystack).includes(needle) }],
    )
  }

  return [...hits.values()]
    .sort((left, right) => {
      const rank = REASON_ORDER.indexOf(left.reason) - REASON_ORDER.indexOf(right.reason)
      if (rank !== 0) return rank
      return left.title.localeCompare(right.title, 'zh-Hans')
    })
    .slice(0, limit)
}
