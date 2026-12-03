import { describe, expect, it } from 'vitest'
import type { WorkspaceProjection } from '../../src/client/api.js'
import { searchWorkspace } from '../../src/client/graph/search.js'

const NOW = '2026-12-03T00:00:00.000Z'

function projection(): WorkspaceProjection {
  const badges = {
    decisions: 0,
    risks: { critical: 0, warning: 0, info: 0 },
    evidence: { passed: 0, failed: 0 },
    debugCases: 0,
    upgrades: 0,
    bomRisks: 0,
  }
  return {
    canvasId: 'cv_1',
    revision: 4,
    state: 'Draft',
    stage: 'sourcing',
    updatedAt: NOW,
    nodes: [
      {
        id: 'node:card:root',
        kind: 'product',
        layer: 0,
        title: '便携式环境监测器',
        cardId: 'root',
        status: 'Proposed',
        ports: [],
        badges,
        refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
      },
      {
        id: 'node:card:power',
        kind: 'domain',
        layer: 1,
        title: '供电与能源',
        parentId: 'node:card:root',
        cardId: 'power',
        status: 'Proposed',
        ports: [{ id: 'power-out', kind: 'power', direction: 'out' }],
        badges,
        refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
      },
      {
        id: 'node:card:mcu',
        kind: 'card',
        layer: 2,
        title: '主控单元',
        parentId: 'node:card:power',
        cardId: 'mcu',
        stages: ['electrical'],
        status: 'Proposed',
        ports: [{ id: 'i2c', kind: 'data', direction: 'bidir' }],
        selectionType: 'compute.mcu',
        selection: {
          candidateId: 'cand_esp32',
          mpn: 'ESP32-S3-WROOM',
          manufacturer: 'Espressif',
          selectionType: 'compute.mcu',
          source: 'contract',
          quantity: 1,
          locked: false,
          offers: [],
          evidence: [],
          boundAt: NOW,
        },
        badges,
        refs: {
          decisionIds: [],
          hotspotIds: [],
          gateChecks: [
            { stage: 'electrical', check: 'erc', tool: 'thor_run_erc', passed: false, at: NOW },
          ],
          debugCaseIds: [],
        },
      },
      {
        id: 'node:artifact:schematic',
        kind: 'artifact',
        layer: 3,
        title: '原理图',
        artifactKind: 'schematic',
        status: 'planned',
        ports: [],
        badges,
        refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
      },
    ],
    edges: [
      {
        id: 'edge:provides:power:mcu',
        from: 'node:card:power',
        to: 'node:card:mcu',
        kind: 'provides',
        fromPort: 'power-out',
        status: 'ok',
      },
    ],
    nextActions: [
      {
        id: 'selection:mcu',
        priority: 'normal',
        kind: 'selection',
        title: '为「主控单元」选择主选型',
        detail: '缺失主选型',
        targetId: 'node:card:mcu',
        command: { type: 'select-card', cardId: 'mcu', tab: 'selection' },
        expectedRevision: 4,
      },
    ],
    summary: {
      domains: 1,
      cards: 1,
      artifacts: 1,
      decisions: 0,
      missingSelections: 1,
      failedChecks: 1,
      debugCases: 0,
    },
  }
}

describe('searchWorkspace', () => {
  it('returns no hits for blank queries', () => {
    expect(searchWorkspace(projection(), '   ')).toEqual([])
  })

  it('matches node titles and ranks title matches first', () => {
    const hits = searchWorkspace(projection(), '主控')
    expect(hits[0]?.id).toBe('node:card:mcu')
    expect(hits[0]?.reason).toBe('title')
  })

  it('matches selection MPNs, stages and gate checks', () => {
    expect(searchWorkspace(projection(), 'esp32')[0]).toMatchObject({
      id: 'node:card:mcu',
      reason: 'selection',
    })
    expect(searchWorkspace(projection(), 'erc')[0]).toMatchObject({
      id: 'node:card:mcu',
      reason: 'stage',
    })
  })

  it('matches edges by kind and ports', () => {
    const hits = searchWorkspace(projection(), 'provides')
    expect(hits.some((hit) => hit.kind === 'edge' && hit.id === 'edge:provides:power:mcu')).toBe(
      true,
    )
  })

  it('falls back to next-action text and respects the limit', () => {
    const actions = searchWorkspace(projection(), '选择主选型')
    expect(actions.some((hit) => hit.id === 'node:card:mcu' && hit.reason === 'action')).toBe(
      true,
    )
    expect(searchWorkspace(projection(), '主控', 1)).toHaveLength(1)
  })
})
