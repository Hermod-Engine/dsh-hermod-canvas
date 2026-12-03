import { describe, expect, it } from 'vitest'
import type { GateCheck } from '../../src/client/api.js'
import {
  checkSchematicTargets,
  collectAnnotations,
  geometryFocusForCheck,
  hasSchematicTargets,
  type SceneAnnotations,
} from '../../src/client/features/visual/types.js'

const NOW = '2026-12-03T00:00:00.000Z'

function check(details: Record<string, unknown>): GateCheck {
  return {
    executor: 'magni',
    check: 'geometry',
    tool: 'magni_geometry_check',
    passed: false,
    library_version: 'magni@0.1.0',
    errors: [],
    evidence: [],
    details,
  }
}

const annotations: SceneAnnotations = {
  regions: [
    {
      a: 'A',
      b: 'B',
      min: [0, 0, 0],
      max: [10, 10, 2],
      source: { stage: 'mechanical', executor: 'magni', check: 'geometry', tool: 't' },
    },
  ],
  drcPoints: [
    {
      x: 3,
      y: 4,
      code: 'shorting_items',
      source: { stage: 'electrical', executor: 'thor', check: 'drc', tool: 't' },
    },
  ],
}

describe('visual focus helpers', () => {
  it('maps interference regions and DRC points to annotations', () => {
    expect(
      geometryFocusForCheck(
        check({ interferenceRegions: [{ min: [0, 0, 0], max: [10, 10, 2] }] }),
        annotations,
      ),
    ).toEqual({ kind: 'region', index: 0 })

    expect(
      geometryFocusForCheck(
        { ...check({}), executor: 'thor', check: 'drc', details: { violations: [{ items: [{ pos: { x: 3, y: 4 } }] }] } },
        annotations,
      ),
    ).toEqual({ kind: 'drc', index: 0 })

    expect(geometryFocusForCheck(check({}), annotations)).toBeUndefined()
  })

  it('extracts schematic targets and annotations from gate reports', () => {
    const erc = {
      ...check({
        violations: [
          { severity: 'error', refs: ['R1'], nets: ['GND'], items: [{ uuid: 'u1', ref: 'R1' }] },
        ],
      }),
      executor: 'thor',
      check: 'erc',
    }
    expect(hasSchematicTargets(erc)).toBe(true)
    expect(checkSchematicTargets(erc)).toMatchObject({ refs: ['R1'], nets: ['GND'] })

    const canvas = {
      gateReports: [
        {
          stage: 'mechanical',
          at: NOW,
          passed: false,
          blockingKind: 'executor_failed',
          checks: [check({ interferenceRegions: [{ min: [0, 0, 0], max: [10, 10, 2] }] })],
          evidence: [],
        },
        {
          stage: 'electrical',
          at: NOW,
          passed: false,
          blockingKind: 'executor_failed',
          checks: [
            {
              ...check({ violations: [{ type: 'shorting_items', items: [{ pos: { x: 3, y: 4 } }] }] }),
              executor: 'thor',
              check: 'drc',
            },
          ],
          evidence: [],
        },
      ],
    }
    const collected = collectAnnotations(canvas as never)
    expect(collected.regions).toHaveLength(1)
    expect(collected.drcPoints).toHaveLength(1)
    expect(collected.drcPoints[0]?.code).toBe('shorting_items')
  })
})
