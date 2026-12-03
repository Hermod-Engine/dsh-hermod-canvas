/**
 * Deterministic layered layout for the engineering workspace.
 *
 * This module deliberately does no DOM measurement: jsdom has zero-sized
 * rects, and the graph is small enough for fixed node sizes. Every position
 * is a pure function of the projection and the collapsed-domain set.
 */

import type {
  WorkspaceEdge,
  WorkspaceNode,
  WorkspaceProjection,
} from '../api.js'

export interface LayoutNode {
  node: WorkspaceNode
  x: number
  y: number
  width: number
  height: number
}

export interface LayoutEdge {
  edge: WorkspaceEdge
  path: string
}

export interface WorkspaceLayout {
  nodes: LayoutNode[]
  edges: LayoutEdge[]
  bounds: { width: number; height: number }
}

export const NODE_SIZES: Record<WorkspaceNode['layer'], { width: number; height: number }> = {
  0: { width: 220, height: 78 },
  1: { width: 220, height: 66 },
  2: { width: 220, height: 68 },
  3: { width: 200, height: 62 },
}

export const COLUMN_X: Record<WorkspaceNode['layer'], number> = {
  0: 40,
  1: 320,
  2: 600,
  3: 880,
}

const ROW_GAP = 14
const DOMAIN_GAP = 24
const TOP = 32

function centerOf(layout: LayoutNode): { x: number; y: number } {
  return { x: layout.x + layout.width, y: layout.y + layout.height / 2 }
}

function elbowPath(from: LayoutNode, to: LayoutNode): string {
  const start = centerOf(from)
  const endY = to.y + to.height / 2
  if (to.x >= start.x) {
    const mid = start.x + Math.max(24, (to.x - start.x) / 2)
    return `M ${start.x} ${start.y} H ${mid} V ${endY} H ${to.x}`
  }
  const back = start.x + 26
  const mid = to.x - 26
  return `M ${start.x} ${start.y} H ${back} V ${endY} H ${mid} V ${endY} H ${to.x}`
}

/**
 * Lay out product -> domain -> card in the first three columns and the fixed
 * artifact set in the fourth. Collapsed domains hide their descendants.
 */
export function layoutWorkspace(
  projection: WorkspaceProjection,
  collapsedDomains: ReadonlySet<string> = new Set(),
): WorkspaceLayout {
  const product = projection.nodes.find((node) => node.kind === 'product')
  const domains = projection.nodes.filter((node) => node.kind === 'domain')
  const cards = projection.nodes.filter((node) => node.kind === 'card')
  const artifacts = projection.nodes.filter((node) => node.kind === 'artifact')

  const placed = new Map<string, LayoutNode>()
  const visible = new Set<string>()

  const place = (node: WorkspaceNode, x: number, y: number): LayoutNode => {
    const size = NODE_SIZES[node.layer]
    const layout = { node, x, y, width: size.width, height: size.height }
    placed.set(node.id, layout)
    visible.add(node.id)
    return layout
  }

  const byId = new Map(projection.nodes.map((node) => [node.id, node]))
  const childrenOf = new Map<string, WorkspaceNode[]>()
  for (const card of cards) {
    if (card.parentId === undefined) continue
    const list = childrenOf.get(card.parentId) ?? []
    list.push(card)
    childrenOf.set(card.parentId, list)
  }
  const collectCardIds = (rootId: string): Set<string> => {
    const ids = new Set<string>()
    const seen = new Set<string>()
    const stack = [...(childrenOf.get(rootId) ?? [])]
    while (stack.length > 0) {
      const node = stack.shift()!
      if (seen.has(node.id)) continue
      seen.add(node.id)
      if (node.kind === 'card') ids.add(node.id)
      stack.push(...(childrenOf.get(node.id) ?? []))
    }
    return ids
  }
  const depthOf = (card: WorkspaceNode): number => {
    let depth = 0
    let parentId = card.parentId
    while (parentId !== undefined) {
      const parent = byId.get(parentId)
      if (parent === undefined || parent.kind !== 'card') break
      depth += 1
      parentId = parent.parentId
    }
    return depth
  }

  const groups: { domain?: WorkspaceNode; cards: WorkspaceNode[] }[] = []
  const claimed = new Set<string>()
  for (const domain of domains) {
    const ids = collectCardIds(domain.id)
    for (const id of ids) claimed.add(id)
    groups.push({ domain, cards: cards.filter((card) => ids.has(card.id)) })
  }
  const leftover = cards.filter((card) => !claimed.has(card.id))
  if (leftover.length > 0) groups.push({ cards: leftover })

  let cursor = TOP
  const domainBottoms: number[] = []

  for (const group of groups) {
    const collapsed =
      group.domain !== undefined && collapsedDomains.has(group.domain.id)
    const shown = collapsed ? [] : group.cards
    const blockHeight =
      Math.max(1, shown.length) * NODE_SIZES[2].height +
      Math.max(0, shown.length - 1) * ROW_GAP
    if (group.domain !== undefined) {
      const domainLayout = place(
        group.domain,
        COLUMN_X[1],
        cursor + Math.max(0, (blockHeight - NODE_SIZES[1].height) / 2),
      )
      domainBottoms.push(domainLayout.y + domainLayout.height)
    }
    if (!collapsed) {
      let cardY = cursor
      for (const card of shown) {
        const indent = Math.min(depthOf(card), 2) * 12
        place(card, COLUMN_X[2] + indent, cardY)
        cardY += NODE_SIZES[2].height + ROW_GAP
      }
    }
    cursor += blockHeight + DOMAIN_GAP
  }

  const contentBottom = Math.max(cursor, TOP + NODE_SIZES[0].height)
  if (product !== undefined) {
    const first = domains[0] === undefined ? undefined : placed.get(domains[0].id)
    const last = domains.at(-1) === undefined ? undefined : placed.get(domains.at(-1)!.id)
    const center =
      first === undefined || last === undefined
        ? TOP
        : (first.y + last.y + last.height) / 2
    place(product, COLUMN_X[0], center - NODE_SIZES[0].height / 2)
  }

  let artifactY = TOP
  for (const artifact of artifacts) {
    place(artifact, COLUMN_X[3], artifactY)
    artifactY += NODE_SIZES[3].height + ROW_GAP
  }

  const edges: LayoutEdge[] = []
  for (const edge of projection.edges) {
    const from = placed.get(edge.from)
    const to = placed.get(edge.to)
    if (from === undefined || to === undefined) continue
    edges.push({ edge, path: elbowPath(from, to) })
  }

  const bottom = Math.max(
    contentBottom,
    artifactY,
    ...domainBottoms,
    ...projection.nodes
      .map((node) => placed.get(node.id))
      .filter((entry): entry is LayoutNode => entry !== undefined)
      .map((entry) => entry.y + entry.height),
  )
  const right = Math.max(
    COLUMN_X[3] + NODE_SIZES[3].width + 40,
    COLUMN_X[2] + NODE_SIZES[2].width + 40,
  )

  return {
    nodes: [...placed.values()],
    edges,
    bounds: { width: right, height: bottom + 40 },
  }
}

/** Filter the projection for a stage lens; root/domain always stay visible. */
export function filterWorkspace(
  projection: WorkspaceProjection,
  stage: WorkspaceProjection['stage'] | 'all',
): WorkspaceProjection {
  if (stage === 'all') return projection
  const matches = (node: WorkspaceNode): boolean =>
    node.kind === 'product' ||
    node.kind === 'domain' ||
    node.stages === undefined ||
    node.stages.includes(stage)
  const visible = new Set(
    projection.nodes.filter(matches).map((node) => node.id),
  )
  // Keep the path from a visible card/artifact back to its domain parent.
  for (const node of projection.nodes) {
    if (!visible.has(node.id)) continue
    let parentId = node.parentId
    while (parentId !== undefined && !visible.has(parentId)) {
      visible.add(parentId)
      parentId = projection.nodes.find((entry) => entry.id === parentId)?.parentId
    }
  }
  return {
    ...projection,
    nodes: projection.nodes.filter((node) => visible.has(node.id)),
    edges: projection.edges.filter(
      (edge) => visible.has(edge.from) && visible.has(edge.to),
    ),
  }
}
