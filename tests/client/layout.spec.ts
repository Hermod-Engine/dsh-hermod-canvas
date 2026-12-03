import { describe, expect, it } from 'vitest'
import type { WorkspaceProjection } from '../../src/client/api.js'
import { filterWorkspace, layoutWorkspace } from '../../src/client/graph/layout.js'

const NOW = '2026-12-03T00:00:00.000Z'

function projection(): WorkspaceProjection {
  const empty = {
    decisions: 0,
    risks: { critical: 0, warning: 0, info: 0 },
    evidence: { passed: 0, failed: 0 },
    debugCases: 0,
    upgrades: 0,
    bomRisks: 0,
  }
  const refs = { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] }
  return {
    canvasId: 'cv_1',
    revision: 1,
    state: 'Draft',
    stage: 'sourcing',
    updatedAt: NOW,
    nodes: [
      {
        id: 'node:card:root',
        kind: 'product',
        layer: 0,
        title: '产品',
        cardId: 'root',
        status: 'Proposed',
        ports: [],
        badges: empty,
        refs,
      },
      {
        id: 'node:card:power',
        kind: 'domain',
        layer: 1,
        title: '供电',
        parentId: 'node:card:root',
        cardId: 'power',
        status: 'Proposed',
        ports: [],
        badges: empty,
        refs,
      },
      {
        id: 'node:card:mcu',
        kind: 'card',
        layer: 2,
        title: '主控',
        parentId: 'node:card:power',
        cardId: 'mcu',
        status: 'Proposed',
        stages: ['electrical'],
        ports: [],
        badges: empty,
        refs,
      },
      {
        id: 'node:artifact:schematic',
        kind: 'artifact',
        layer: 3,
        title: '原理图',
        artifactKind: 'schematic',
        stages: ['electrical'],
        status: 'planned',
        ports: [],
        badges: empty,
        refs,
      },
    ],
    edges: [
      { id: 'e1', from: 'node:card:root', to: 'node:card:power', kind: 'hierarchy' },
      { id: 'e2', from: 'node:card:power', to: 'node:card:mcu', kind: 'hierarchy' },
      {
        id: 'e3',
        from: 'node:card:mcu',
        to: 'node:artifact:schematic',
        kind: 'produces',
      },
    ],
    nextActions: [],
    summary: {
      domains: 1,
      cards: 1,
      artifacts: 1,
      decisions: 0,
      missingSelections: 0,
      failedChecks: 0,
      debugCases: 0,
    },
  }
}

describe('workspace layout', () => {
  it('is deterministic and orders columns by layer', () => {
    const first = layoutWorkspace(projection())
    const second = layoutWorkspace(projection())
    expect(second).toEqual(first)
    const x = (id: string) => first.nodes.find((node) => node.node.id === id)!.x
    expect(x('node:card:root')).toBeLessThan(x('node:card:power'))
    expect(x('node:card:power')).toBeLessThan(x('node:card:mcu'))
    expect(x('node:card:mcu')).toBeLessThan(x('node:artifact:schematic'))
    expect(first.bounds.width).toBeGreaterThan(1000)
    expect(first.bounds.height).toBeGreaterThan(0)
    expect(first.edges).toHaveLength(3)
    expect(first.edges.every((edge) => edge.path.startsWith('M '))).toBe(true)
  })

  it('hides descendants of collapsed domains', () => {
    const collapsed = layoutWorkspace(projection(), new Set(['node:card:power']))
    expect(
      collapsed.nodes.some((node) => node.node.id === 'node:card:mcu'),
    ).toBe(false)
    expect(
      collapsed.edges.some((edge) => edge.edge.id === 'e2'),
    ).toBe(false)
  })

  it('keeps cards nested under other cards visible and indents them', () => {
    const base = projection()
    const mcu = base.nodes.find((node) => node.id === 'node:card:mcu')
    if (mcu === undefined) throw new Error('missing mcu fixture')
    base.nodes.push({
      ...mcu,
      id: 'node:card:sensor',
      title: '传感器',
      cardId: 'sensor',
      parentId: 'node:card:mcu',
      ports: [],
    })
    const nested = layoutWorkspace(base)
    const mcuLayout = nested.nodes.find((node) => node.node.id === 'node:card:mcu')
    const sensorLayout = nested.nodes.find((node) => node.node.id === 'node:card:sensor')
    expect(sensorLayout).toBeDefined()
    expect(sensorLayout!.x).toBeGreaterThan(mcuLayout!.x)

    const collapsed = layoutWorkspace(base, new Set(['node:card:power']))
    expect(collapsed.nodes.some((node) => node.node.id === 'node:card:sensor')).toBe(false)
  })

  it('filters by stage while keeping product and domain paths', () => {
    const filtered = filterWorkspace(projection(), 'mechanical')
    expect(filtered.nodes.map((node) => node.id)).toEqual([
      'node:card:root',
      'node:card:power',
    ])
    expect(filtered.edges).toHaveLength(1)
  })
})
