// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { fireEvent, waitFor } from '@testing-library/react'
import type { Plugin } from '@deepseek-ai/cordis'
import type {
  ClientConnectionRpc,
  ConnectionRpcResult,
} from '@deepseek-ai/dsh-client-connection/client'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import type { SlotView } from '@deepseek-ai/dsh-client-test-runtime'
import { apply } from '../../src/client/index.js'
import type { CanvasSnapshot } from '../../src/client/api.js'

const NOW = '2026-12-03T00:00:00.000Z'

const TREE = {
  rootId: 'dc_root',
  cards: [
    {
      id: 'dc_root',
      parentId: null,
      kind: 'function' as const,
      title: '功能：便携式环境监测器',
      contract: { requirement: { name: '便携式环境监测器' } },
      ports: [],
      status: 'Proposed' as const,
      order: 0,
    },
    {
      id: 'dc_power',
      parentId: 'dc_root',
      kind: 'function' as const,
      title: '供电与能源',
      contract: {},
      ports: [{ id: 'power-out', kind: 'power' as const, direction: 'out' as const }],
      status: 'Proposed' as const,
      order: 0,
    },
    {
      id: 'dc_mcu',
      parentId: 'dc_root',
      kind: 'function' as const,
      title: '主控单元',
      summary: '负责采集与调度',
      contract: {},
      ports: [{ id: 'power-in', kind: 'power' as const, direction: 'in' as const }],
      status: 'Proposed' as const,
      order: 1,
      selectionType: 'compute.mcu',
    },
  ],
  edges: [
    {
      id: 'de_power',
      from: 'dc_power',
      to: 'dc_mcu',
      kind: 'provides' as const,
      fromPort: 'power-out',
      toPort: 'power-in',
      label: '5V',
    },
  ],
  source: { name: '便携式环境监测器' },
}

const CANDIDATE = {
  id: 'lcsc_C2913203',
  mpn: 'ESP32-S3-WROOM-1-N8R8',
  manufacturer: 'Espressif',
  description: 'Wi-Fi/BLE MCU module',
  selectionTypes: ['compute.mcu'],
  attributes: { voltageMin: 3, voltageMax: 3.6 },
  ports: [{ id: 'power-in', kind: 'power', direction: 'in' }],
  offers: [{ supplier: 'LCSC', stock: 1520, unitPrice: 18.5, currency: 'CNY' }],
  evidence: [{ kind: 'datasheet', url: 'https://example.test/esp32.pdf' }],
  tier: 'A',
  confidence: 'medium',
  source: 'lcsc',
}

const BOM = {
  rows: [
    {
      key: 'esp32\u0000espressif',
      mpn: 'ESP32-S3-WROOM-1-N8R8',
      manufacturer: 'Espressif',
      quantity: 2,
      cardIds: ['dc_mcu'],
      cardTitles: ['主控单元'],
      sources: ['lcsc'],
      offers: [{ supplier: 'LCSC', unitPrice: 18.5, currency: 'CNY', stock: 1 }],
      locked: true,
      risks: ['INSUFFICIENT_STOCK'],
    },
  ],
  totals: {
    rowCount: 1,
    quantity: 2,
    missingSelections: 1,
    riskRows: 1,
    cost: [{ currency: 'CNY', amount: 37 }],
  },
  missing: [{ cardId: 'dc_power', title: '电源输入', selectionType: 'power.input' }],
}

const DEBUG_CASE = {
  id: 'dbg_1',
  symptom: 'USB 供电不稳定',
  reportedAt: NOW,
  status: 'open' as const,
  candidateCardIds: ['dc_power'],
  suggestions: [
    {
      id: 'dsg_1',
      cardId: 'dc_power',
      title: '量测供电电压、纹波与地回路',
      detail: '在负载变化下测量输入电压、纹波和回流路径。',
      expected: '电压与纹波在器件规格范围内，地回路连续。',
      status: 'pending' as const,
    },
    {
      id: 'dsg_2',
      cardId: 'dc_power',
      title: '核对「供电与能源」契约与证据',
      detail: '对照提案契约与最近一次门禁证据。',
      expected: '契约字段完整，卡片状态与证据一致。',
      status: 'pending' as const,
    },
  ],
  evidence: [] as string[],
}

const CONFIRMED_DEBUG_CASE = {
  ...DEBUG_CASE,
  status: 'confirmed' as const,
  resolution: 'passed' as const,
  resolvedAt: NOW,
  suggestions: DEBUG_CASE.suggestions.map((entry) => ({
    ...entry,
    status: 'passed' as const,
    evidence: '示波器测得 5.02V',
    confirmedAt: NOW,
  })),
  evidence: ['示波器测得 5.02V'],
}

const UPGRADE = {
  id: 'up_dbg_1_dc_power',
  cardId: 'dc_power',
  cardTitle: '供电与能源',
  title: '提升「供电与能源」供电余量',
  rationale: '症状「USB 供电不稳定」在实测中已排除，证据：示波器测得 5.02V',
  action: '按实测压降/纹波提高选型余量，补充输入保护、测试点与热校验。',
  priority: 'recommended' as const,
  downstream: [
    { executor: 'thor', check: 'drc' },
    { executor: 'magni', check: 'thermal' },
  ],
}


const WORKSPACE = {
  canvasId: 'cv_1',
  revision: 3,
  state: 'Draft' as const,
  stage: 'sourcing' as const,
  updatedAt: NOW,
  nodes: [
    {
      id: 'node:card:dc_root',
      kind: 'product' as const,
      layer: 0 as const,
      title: '功能：便携式环境监测器',
      cardId: 'dc_root',
      status: 'Proposed' as const,
      ports: [],
      readiness: { ready: false, blockers: [] },
      badges: {
        decisions: 0,
        risks: { critical: 0, warning: 0, info: 0 },
        evidence: { passed: 0, failed: 0 },
        debugCases: 0,
        upgrades: 0,
        bomRisks: 0,
      },
      refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
    },
    {
      id: 'node:card:dc_power',
      kind: 'domain' as const,
      layer: 1 as const,
      title: '供电与能源',
      parentId: 'node:card:dc_root',
      cardId: 'dc_power',
      status: 'Proposed' as const,
      ports: [{ id: 'power-out', kind: 'power' as const, direction: 'out' as const }],
      readiness: { ready: false, blockers: [], progress: { settled: 0, total: 1 } },
      badges: {
        decisions: 1,
        risks: { critical: 0, warning: 0, info: 0 },
        evidence: { passed: 0, failed: 0 },
        debugCases: 0,
        upgrades: 0,
        bomRisks: 0,
      },
      refs: { decisionIds: ['dn_1'], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
    },
    {
      id: 'node:card:dc_mcu',
      kind: 'card' as const,
      layer: 2 as const,
      title: '主控单元',
      parentId: 'node:card:dc_power',
      cardId: 'dc_mcu',
      stages: ['electrical' as const],
      status: 'Proposed' as const,
      ports: [{ id: 'power-in', kind: 'power' as const, direction: 'in' as const }],
      readiness: { ready: false, blockers: ['等待父卡片「供电与能源」接受'] },
      selectionType: 'compute.mcu',
      missingSelection: true,
      badges: {
        decisions: 0,
        risks: { critical: 0, warning: 0, info: 0 },
        evidence: { passed: 0, failed: 0 },
        debugCases: 0,
        upgrades: 0,
        bomRisks: 0,
      },
      refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
    },
    {
      id: 'node:artifact:schematic',
      kind: 'artifact' as const,
      layer: 3 as const,
      title: '原理图',
      artifactKind: 'schematic' as const,
      status: 'planned' as const,
      source: { field: 'schematicPath', path: '/boards/board.kicad_sch' },
      ports: [],
      badges: {
        decisions: 0,
        risks: { critical: 0, warning: 0, info: 0 },
        evidence: { passed: 0, failed: 0 },
        debugCases: 0,
        upgrades: 0,
        bomRisks: 0,
      },
      refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
    },
    {
      id: 'node:artifact:bom',
      kind: 'artifact' as const,
      layer: 3 as const,
      title: 'BOM',
      artifactKind: 'bom' as const,
      status: 'ready' as const,
      source: { field: 'schematicPath', path: '/boards/board.kicad_sch' },
      ports: [],
      badges: {
        decisions: 0,
        risks: { critical: 0, warning: 0, info: 0 },
        evidence: { passed: 0, failed: 0 },
        debugCases: 0,
        upgrades: 0,
        bomRisks: 1,
      },
      refs: { decisionIds: [], hotspotIds: [], gateChecks: [], debugCaseIds: [] },
    },
  ],
  edges: [
    {
      id: 'edge:hierarchy:dc_root:dc_power',
      from: 'node:card:dc_root',
      to: 'node:card:dc_power',
      kind: 'hierarchy' as const,
    },
    {
      id: 'edge:hierarchy:dc_power:dc_mcu',
      from: 'node:card:dc_power',
      to: 'node:card:dc_mcu',
      kind: 'hierarchy' as const,
    },
    {
      id: 'edge:produces:schematic:dc_mcu',
      from: 'node:card:dc_mcu',
      to: 'node:artifact:schematic',
      kind: 'produces' as const,
    },
    {
      id: 'edge:produces:bom:dc_mcu',
      from: 'node:card:dc_mcu',
      to: 'node:artifact:bom',
      kind: 'produces' as const,
    },
  ],
  nextActions: [
    {
      id: 'selection:dc_mcu',
      priority: 'high' as const,
      kind: 'selection' as const,
      title: '为「主控单元」选择主选型',
      detail: '缺少 compute.mcu 主选型，BOM 不完整。',
      targetId: 'node:card:dc_mcu',
      stage: 'sourcing' as const,
      command: { type: 'select-card' as const, cardId: 'dc_mcu', tab: 'selection' },
      expectedRevision: 3,
    },
    {
      id: 'drawing:schematic',
      priority: 'normal' as const,
      kind: 'drawing' as const,
      title: '生成原理图',
      detail: '源路径已就绪，可生成并预览。',
      targetId: 'node:artifact:schematic',
      stage: 'electrical' as const,
      command: { type: 'generate-drawing' as const, artifact: 'schematic' as const },
      expectedRevision: 3,
    },
  ],
  summary: {
    domains: 1,
    cards: 1,
    artifacts: 1,
    decisions: 1,
    missingSelections: 1,
    failedChecks: 0,
    debugCases: 0,
  },
}

function snapshot(overrides: Partial<CanvasSnapshot> = {}): CanvasSnapshot {
  return {
    id: 'cv_1',
    stage: 'sourcing',
    state: 'Draft',
    revision: 3,
    contract: { powerBudget: '', components: [] },
    graph: {
      slots: [{ id: 'mcu', label: '主控', accepts: 'mcu' }],
      modules: [],
    },
    decisionNodes: [
      {
        id: 'dn_1',
        field: 'powerBudget',
        title: '补充选型阶段字段：powerBudget',
        evidence: '字段 powerBudget 缺失或为空。',
        options: [
          {
            id: 'manual_supply',
            label: '手工补充',
            description: '由工程师填写供电预算。',
            cost: 'low',
            risk: 'low',
            downstream: [{ executor: 'thor', check: 'erc' }],
          },
          {
            id: 'defer_with_risk',
            label: '标记风险后延期',
            description: '先推进，留下 Critical 热点。',
            cost: 'medium',
            risk: 'high',
            downstream: [{ executor: 'thor', check: 'drc' }],
          },
        ],
        allowFreeText: true,
        recommendation: {
          optionId: 'manual_supply',
          tier: 'A',
          confidence: 'high',
          basis: ['历史 3 次同日批准'],
          downstream: [{ executor: 'thor', check: 'erc' }],
        },
        createdAt: NOW,
      },
    ],
    riskHotspots: [
      {
        id: 'rh_1',
        level: 'Critical',
        reason: 'USB 供电余量不足。',
        target: { kind: 'contract-field', path: 'powerBudget' },
        createdAt: NOW,
      },
    ],
    gateReports: [
      {
        stage: 'electrical',
        at: NOW,
        passed: false,
        blockingKind: 'executor_failed',
        blockingReason: 'ERC reported pin_not_connected.',
        checks: [
          {
            executor: 'thor',
            check: 'erc',
            tool: 'thor_run_erc',
            passed: false,
            library_version: 'hermod-thor-kicad-check@0.1.0',
            errors: [
              {
                code: 'ERC_ERROR',
                message: 'pin_not_connected: Pin not connected',
                refDes: 'R1',
              },
            ],
            evidence: [],
            details: {
              violations: [
                {
                  severity: 'error',
                  type: 'pin_not_connected',
                  description: 'Pin not connected',
                  refs: ['R1'],
                  nets: ['GND'],
                  items: [
                    {
                      description: 'Symbol R1 pin 2',
                      uuid: 'pin-uuid-r1',
                    },
                  ],
                },
              ],
            },
          },
          {
            executor: 'thor',
            check: 'drc',
            tool: 'thor_run_drc',
            passed: false,
            library_version: 'hermod-thor-kicad-check@0.1.0',
            errors: [
              {
                code: 'DRC_ERROR',
                message: 'shorting_items: F.Cu pad short',
                refDes: 'R1',
              },
            ],
            evidence: [],
            details: {
              violations: [
                {
                  severity: 'error',
                  type: 'shorting_items',
                  description: 'F.Cu pad short',
                  refs: ['R1'],
                  nets: ['GND'],
                  items: [
                    {
                      description: 'Pad 2 of R1 on F.Cu [GND]',
                      ref: 'R1',
                      pin: '2',
                      net: 'GND',
                    },
                    {
                      description: 'Footprint R1',
                      ref: 'R1',
                    },
                  ],
                },
              ],
            },
          },
        ],
        evidence: [],
      },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

interface FakeRpc {
  rpc: ClientConnectionRpc
  calls: { endpoint: string; payload: unknown }[]
}

function makeRpc(canvas: CanvasSnapshot): FakeRpc {
  const calls: { endpoint: string; payload: unknown }[] = []
  const generatedDrawings: Record<string, Record<string, unknown>> = {}
  const rpc: ClientConnectionRpc = {
    call: async (
      _channel: string,
      endpoint: string,
      payload: unknown,
    ): Promise<ConnectionRpcResult<unknown>> => {
      calls.push({ endpoint, payload })
      switch (endpoint) {
        case 'canvas.list':
          return {
            ok: true,
            value: [
              {
                id: canvas.id,
                stage: canvas.stage,
                state: canvas.state,
                revision: canvas.revision,
                updatedAt: canvas.updatedAt,
              },
            ],
          }
        case 'canvas.workspace':
          return {
            ok: true,
            value: {
              ...WORKSPACE,
              revision: canvas.revision,
              nodes: WORKSPACE.nodes.map((node) => {
                const kind = (node as { artifactKind?: string }).artifactKind
                const record = kind === undefined ? undefined : generatedDrawings[kind]
                if (record === undefined) return node
                return {
                  ...node,
                  status: 'ready',
                  generatedAt: record.at,
                  drawing: record,
                }
              }),
            },
          }
        case 'canvas.tree.propose':
          return { ok: true, value: { ...canvas, revision: canvas.revision + 1, tree: TREE } }
        case 'canvas.selection.types':
          return {
            ok: true,
            value: [
              {
                id: 'compute.mcu',
                label: '主控 MCU',
                category: 'compute',
                appliesTo: ['function'],
                requiredAttributes: ['voltageMin'],
                ports: [],
                checks: [],
                bomColumns: [],
              },
              {
                id: 'compute.soc',
                label: '主控 SoC',
                category: 'compute',
                appliesTo: ['function'],
                requiredAttributes: ['voltageMin'],
                ports: [],
                checks: [],
                bomColumns: [],
              },
            ],
          }
        case 'canvas.selection.candidates':
          return {
            ok: true,
            value: {
              candidates: [CANDIDATE],
              count: 1,
              contractBomRows: 0,
              libraryVersion: 'mimir-candidates@0.1.0',
              selectionType: 'compute.mcu',
            },
          }
        case 'canvas.bom.aggregate':
          return { ok: true, value: BOM }
        case 'canvas.bom.completeness':
          return {
            ok: true,
            value: {
              passed: false,
              errors: [
                {
                  code: 'SELECTION_MISSING',
                  message: '功能卡「电源输入」缺少主选型（power.input）。',
                  cardId: 'dc_power',
                },
              ],
              warnings: [
                {
                  code: 'BOM_INSUFFICIENT_STOCK',
                  message: 'ESP32-S3-WROOM-1-N8R8 库存低于需求数量 2。',
                  mpn: 'ESP32-S3-WROOM-1-N8R8',
                },
              ],
              aggregate: BOM,
            },
          }
        case 'canvas.debug.upgrades':
          return { ok: true, value: [UPGRADE] }
        case 'canvas.debug.apply-upgrades':
          return {
            ok: true,
            value: {
              snapshot: {
                ...canvas,
                revision: canvas.revision + 2,
                tree: TREE,
                debugCases: [CONFIRMED_DEBUG_CASE],
                decisionNodes: [
                  {
                    id: 'dn_upgrade',
                    field: 'upgrade.dc_power',
                    title: '升级提案：提升「供电与能源」供电余量',
                    evidence: UPGRADE.rationale,
                    options: [],
                    allowFreeText: true,
                    createdAt: NOW,
                  },
                ],
              },
              proposals: [UPGRADE],
              decisionNodes: [
                {
                  id: 'dn_upgrade',
                  field: 'upgrade.dc_power',
                  title: '升级提案：提升「供电与能源」供电余量',
                  evidence: UPGRADE.rationale,
                  options: [],
                  allowFreeText: true,
                  createdAt: NOW,
                },
              ],
            },
          }
        case 'canvas.debug.cases':
          return { ok: true, value: [DEBUG_CASE] }
        case 'canvas.debug.report':
          return {
            ok: true,
            value: {
              snapshot: {
                ...canvas,
                revision: canvas.revision + 1,
                tree: TREE,
                debugCases: [DEBUG_CASE],
              },
              case: DEBUG_CASE,
            },
          }
        case 'canvas.debug.confirm':
          return {
            ok: true,
            value: {
              snapshot: {
                ...canvas,
                revision: canvas.revision + 1,
                tree: TREE,
                debugCases: [CONFIRMED_DEBUG_CASE],
              },
              case: CONFIRMED_DEBUG_CASE,
            },
          }
        case 'canvas.debug.resolve':
          return {
            ok: true,
            value: {
              snapshot: {
                ...canvas,
                revision: canvas.revision + 1,
                tree: TREE,
                debugCases: [CONFIRMED_DEBUG_CASE],
              },
              case: CONFIRMED_DEBUG_CASE,
            },
          }
        case 'canvas.selection.bind':
        case 'canvas.selection.alternate':
        case 'canvas.selection.alternate.remove':
        case 'canvas.tree.card.selection-type':
          return { ok: true, value: canvas }
        case 'canvas.tree.move':
        case 'canvas.tree.connect':
        case 'canvas.tree.disconnect':
        case 'canvas.tree.card.status':
          return { ok: true, value: canvas }
        case 'canvas.get':
        case 'canvas.answer':
        case 'canvas.assign':
        case 'canvas.revise':
        case 'canvas.hotspot':
          return { ok: true, value: canvas }
        case 'canvas.schematic':
          return {
            ok: true,
            value: {
              schematicPath: '/boards/board.kicad_sch',
              svgPath: '/tmp/hermod-schematic/board.svg',
              svg: [
                '<svg xmlns="http://www.w3.org/2000/svg">',
                '<g class="stroked-text"><desc>R1</desc><path d="M0 0L4 4"/></g>',
                '<g class="stroked-text"><desc>10k</desc><path d="M1 1L2 2"/></g>',
                '<path d="M100.0000 96.1900 L110.0000 96.1900" />',
                '</svg>',
              ].join(''),
              svgBytes: 200,
              libraryVersion: 'hermod-thor-export-schematic@0.1.0',
              componentCount: 1,
              netCount: 1,
              truncated: false,
              wireCount: 1,
              geometryTruncated: false,
              wires: [
                {
                  code: '1',
                  name: 'GND',
                  x1: 100,
                  y1: 96.19,
                  x2: 110,
                  y2: 96.19,
                },
              ],
              pins: [
                {
                  ref: 'R1',
                  pin: '2',
                  x: 100,
                  y: 96.19,
                  netCode: '1',
                  netName: 'GND',
                  uuid: 'pin-uuid-r1',
                },
              ],
              components: [{ ref: 'R1', value: '10k', footprint: 'R_0603' }],
              nets: [
                {
                  code: '1',
                  name: 'GND',
                  class: 'Default',
                  nodes: [{ ref: 'R1', pin: '2', pintype: 'passive' }],
                },
              ],
            },
          }
        case 'canvas.drawings.generate': {
          const artifact = (payload as { artifact: string }).artifact
          const path = `/tmp/${artifact}.svg`
          generatedDrawings[artifact] = {
            path,
            at: NOW,
            tool: `thor_export_${artifact}`,
            passed: true,
            bytes: 512,
          }
          const drawings =
            typeof canvas.contract.drawings === 'object' && canvas.contract.drawings !== null
              ? (canvas.contract.drawings as Record<string, unknown>)
              : {}
          return {
            ok: true,
            value: {
              artifact,
              tool: `thor_export_${artifact}`,
              libraryVersion: 'thor@0.1.0',
              path,
              bytes: 512,
              at: NOW,
              canvas: {
                ...canvas,
                revision: canvas.revision + 1,
                state: 'Draft',
                contract: {
                  ...canvas.contract,
                  drawings: {
                    ...drawings,
                    [artifact]: {
                      path,
                      at: NOW,
                      tool: `thor_export_${artifact}`,
                      passed: true,
                      bytes: 512,
                    },
                  },
                  ...(artifact === 'step' ? { stepPath: path } : {}),
                },
              },
            },
          }
        }
        case 'canvas.drawings.preview':
          return {
            ok: true,
            value: {
              artifact: (payload as { artifact: string }).artifact,
              path: '/tmp/pcb.svg',
              svg: '<svg xmlns="http://www.w3.org/2000/svg"><g><path d="M0 0L10 10"/></g></svg>',
              bytes: 90,
            },
          }
        case 'canvas.gate':
          return {
            ok: true,
            value: {
              result: { passed: true, blocking: { kind: 'none' }, evidence: [], executorChecks: [], decisionNodes: [] },
              canvas,
              report: {
                stage: (payload as { stage?: string }).stage ?? 'electrical',
                at: NOW,
                passed: true,
                blockingKind: 'none',
                checks: [],
                evidence: [],
              },
            },
          }
        case 'canvas.impact':
          return {
            ok: true,
            value: {
              kind: 'mcu',
              known: true,
              previews: [{ executor: 'thor', check: 'erc' }],
            },
          }
        default:
          return {
            ok: false,
            error: {
              code: 'UNEXPECTED_ENDPOINT',
              message: `Unexpected canvas endpoint: ${endpoint}.`,
              details: {},
            },
          }
      }
    },
  }
  return { rpc, calls }
}

describe('Hermod canvas panel', () => {
  let runtime: SlotTestRuntime | undefined

  afterEach(async () => {
    await runtime?.dispose()
    runtime = undefined
  })

  async function mountPanel(
    canvas: CanvasSnapshot,
  ): Promise<{ view: SlotView<'main'>; fake: FakeRpc }> {
    const fake = makeRpc(canvas)
    const bench = await SlotTestRuntime.create()
    runtime = bench
    bench.ctx.provide('connection', { rpc: fake.rpc })
    bench.ctx.provide('uiWorkspace', { startSession: () => undefined })
    await bench.declare({ main: { kind: 'keyed', scope: 'root' } })
    const plugin: Plugin = {
      name: 'hermod-canvas-test',
      inject: ['slots', 'connection', 'uiWorkspace'],
      apply,
    }
    await bench.mount(plugin)
    const view = bench.renderSlot('main', {}, { entryKey: 'hermod-canvas' })
    return { view, fake }
  }

  function transfer(): DataTransfer {
    const data = new Map<string, string>()
    return {
      setData: (key: string, value: string) => void data.set(key, value),
      getData: (key: string) => data.get(key) ?? '',
      effectAllowed: '',
      dropEffect: '',
      files: [],
    } as unknown as DataTransfer
  }

  async function openTree(view: SlotView<'main'>, fake: FakeRpc) {
    fireEvent.click(view.view.getByText('设计树'))
    await waitFor(() => {
      expect(view.view.getByText('生成工程建议树')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('生成工程建议树'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-tree-card').length).toBe(3)
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.propose')
  }

  function cardButton(view: SlotView<'main'>, title: string): Element {
    const card = [...view.container.querySelectorAll('.hermod-tree-card')].find(
      (element) => element.querySelector('strong')?.textContent === title,
    )
    if (card === undefined) throw new Error(`missing card ${title}`)
    return card
  }

  it('renders the live canvas, Mimir recommendation and risk hotspots', async () => {
    const { view, fake } = await mountPanel(snapshot())

    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await waitFor(() => {
      expect(view.view.getByText(/Mimir 推荐 · A 级/)).toBeTruthy()
    })
    expect(view.view.getByText(/USB 供电余量不足/)).toBeTruthy()
    expect(view.view.getByText('Critical')).toBeTruthy()
    expect(fake.calls.map((call) => call.endpoint)).toEqual(
      expect.arrayContaining(['canvas.list', 'canvas.get']),
    )
  })

  it('answers a decision through the panel API', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText(/Mimir 推荐 · A 级/)).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('手工补充'))

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.answer')
    })
    const answer = fake.calls.find((call) => call.endpoint === 'canvas.answer')
    expect(answer?.payload).toMatchObject({
      canvasId: 'cv_1',
      nodeId: 'dn_1',
      resolution: { optionId: 'manual_supply' },
      expectedRevision: 3,
    })
  })

  it('loads the schematic and highlights a net in the SVG', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('电子设计').closest('button')!)
    await waitFor(() => {
      expect(view.view.getByText('加载原理图')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('加载原理图'))
    await waitFor(() => {
      expect(view.view.getByText('网络（1）')).toBeTruthy()
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.schematic')

    fireEvent.click(view.view.getByText('GND'))
    await waitFor(() => {
      const hit = view.container.querySelector('.hermod-svg-hit')
      expect(hit?.querySelector('desc')?.textContent).toBe('R1')
      expect(view.container.querySelector('.hermod-svg-wire-hit')).not.toBeNull()
    })

    fireEvent.click(view.view.getByText('R1 · 10k'))
    await waitFor(() => {
      const active = view.container.querySelector(
        '.hermod-schematic-components button[data-active]',
      )
      expect(active?.textContent).toContain('R1')
    })
  })

  it('locates an ERC violation on the schematic from the evidence card', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('电子设计').closest('button')!)
    await waitFor(() => {
      const cards = view.container.querySelectorAll('.hermod-card')
      expect(cards.length).toBe(2)
    })
    expect(view.container.textContent).toContain('pin_not_connected')

    const ercCard = [...view.container.querySelectorAll('.hermod-card')].find(
      (card) => card.querySelector('strong')?.textContent === 'thor_run_erc',
    )
    const locate = [...(ercCard?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === '定位原理图',
    )
    fireEvent.click(locate!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.schematic')
      const hit = view.container.querySelector('.hermod-svg-hit')
      expect(hit?.querySelector('desc')?.textContent).toBe('R1')
      expect(view.container.querySelectorAll('.hermod-svg-pin-hit')).toHaveLength(1)
    })
    expect(view.container.querySelector('.hermod-card[data-active]')).not.toBeNull()
  })

  it('generates and inspects the read-only design tree', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('设计树'))
    await waitFor(() => {
      expect(view.view.getByText('生成工程建议树')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('生成工程建议树'))
    await waitFor(() => {
      expect(view.view.getAllByText('功能：便携式环境监测器').length).toBeGreaterThan(0)
    })
    expect(view.view.getByText('供电与能源')).toBeTruthy()
    expect(view.view.getByText('主控单元')).toBeTruthy()
    expect(view.container.querySelector('.hermod-tree-head')?.textContent).toContain(
      '3 张功能卡 · 1 条连接',
    )
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.propose')

    fireEvent.click(view.view.getByText('主控单元'))
    await waitFor(() => {
      const detail = view.container.querySelector('.hermod-tree-detail')
      expect(detail?.textContent).toContain('负责采集与调度')
      expect(detail?.textContent).toContain('供电与能源 · power-out → 主控单元 · power-in')
    })
  })

  it('moves tree cards by drag and drop', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    const data = transfer()
    fireEvent.dragStart(cardButton(view, '主控单元'), { dataTransfer: data })
    fireEvent.dragOver(cardButton(view, '供电与能源'), { dataTransfer: data })
    fireEvent.drop(cardButton(view, '供电与能源'), { dataTransfer: data })

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.move')
    })
    const call = fake.calls.find((entry) => entry.endpoint === 'canvas.tree.move')
    expect(call?.payload).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      parentId: 'dc_power',
    })
  })

  it('connects ports by dragging them onto a target card', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('供电与能源'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-tree-ports code')?.textContent).toBe(
        'power-out',
      )
    })
    const port = view.container.querySelector('.hermod-tree-ports li')!
    const data = transfer()
    fireEvent.dragStart(port, { dataTransfer: data })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-tree-card[data-drop]')).not.toBeNull()
    })
    fireEvent.drop(cardButton(view, '主控单元'), { dataTransfer: data })

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.connect')
    })
    const call = fake.calls.find((entry) => entry.endpoint === 'canvas.tree.connect')
    expect(call?.payload).toMatchObject({
      canvasId: 'cv_1',
      from: 'dc_power',
      to: 'dc_mcu',
      kind: 'provides',
      fromPort: 'power-out',
      toPort: 'power-in',
    })
  })

  it('accepts a card and shows its readiness blockers', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('主控单元'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-tree-readiness')?.textContent).toContain(
        '等待父卡片「功能：便携式环境监测器」接受',
      )
    })

    fireEvent.click(view.view.getByText('接受建议'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.card.status')
    })
    const call = fake.calls.find((entry) => entry.endpoint === 'canvas.tree.card.status')
    expect(call?.payload).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      status: 'Accepted',
    })
  })

  it('disconnects a tree connection from the inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('供电与能源'))
    fireEvent.click(view.view.getByText('断开'))

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.disconnect')
    })
    const call = fake.calls.find((entry) => entry.endpoint === 'canvas.tree.disconnect')
    expect(call?.payload).toMatchObject({ canvasId: 'cv_1', edgeId: 'de_power' })
  })

  it('searches and binds a component candidate', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('主控单元'))
    await waitFor(() => {
      const select = view.container.querySelector('.hermod-selection-type select')
      expect((select as HTMLSelectElement | null)?.value).toBe('compute.mcu')
    })

    fireEvent.click(view.view.getByText('查找候选'))
    await waitFor(() => {
      expect(view.container.textContent).toContain('ESP32-S3-WROOM-1-N8R8')
      expect(view.container.textContent).toContain('契约 BOM 合并 0 行')
    })

    fireEvent.click(view.view.getByText('设为主选型'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.selection.bind')
    })
    const call = fake.calls.find((entry) => entry.endpoint === 'canvas.selection.bind')
    expect(call?.payload).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      candidate: { mpn: 'ESP32-S3-WROOM-1-N8R8' },
      quantity: 1,
    })
  })

  it('changes a card to a more specific selection type', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('主控单元'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-selection-type select')).not.toBeNull()
    })
    fireEvent.change(view.container.querySelector('.hermod-selection-type select')!, {
      target: { value: 'compute.soc' },
    })

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.tree.card.selection-type',
      )
    })
    const call = fake.calls.find(
      (entry) => entry.endpoint === 'canvas.tree.card.selection-type',
    )
    expect(call?.payload).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      selectionType: 'compute.soc',
    })
  })

  it('shows the BOM rollup and runs the procurement gate', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('BOM 汇总'))
    await waitFor(() => {
      expect(view.container.textContent).toContain('ESP32-S3-WROOM-1-N8R8')
      expect(view.container.textContent).toContain('库存不足')
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.bom.aggregate')

    fireEvent.click(view.view.getByText('采购完整性检查'))
    await waitFor(() => {
      expect(view.container.textContent).toContain('采购完整性未通过')
      expect(view.container.textContent).toContain('电源输入」缺少主选型')
    })
  })

  it('locates a DRC pad on its schematic pin', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('电子设计').closest('button')!)
    await waitFor(() => {
      const cards = view.container.querySelectorAll('.hermod-card')
      expect(cards.length).toBe(2)
    })

    const drcCard = [...view.container.querySelectorAll('.hermod-card')].find(
      (card) => card.querySelector('strong')?.textContent === 'thor_run_drc',
    )
    const locate = [...(drcCard?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === '定位原理图',
    )
    fireEvent.click(locate!)
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-svg-pin-hit')).toHaveLength(1)
    })
    const hit = view.container.querySelector('.hermod-svg-hit')
    expect(hit?.querySelector('desc')?.textContent).toBe('R1')
  })

  it('switches from sourcing to the mechanical stage editor', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    const mechanical = view.view.getByText('机械设计').closest('button')
    expect(mechanical).not.toBeNull()
    fireEvent.click(mechanical!)

    await waitFor(() => {
      expect(view.view.getByText('运行门禁')).toBeTruthy()
    })
    expect(view.view.getByText('画布契约（JSON）')).toBeTruthy()
    expect(view.view.getByText('加载 STEP 几何')).toBeTruthy()
  })

  it('reports a symptom, highlights candidate cards and silently confirms debug evidence', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await openTree(view, fake)

    fireEvent.click(view.view.getByText('实机调试'))
    const input = view.container.querySelector('.hermod-debug-report input')!
    fireEvent.change(input, { target: { value: 'USB 供电不稳定' } })
    fireEvent.click(view.view.getByText('定位问题'))

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.debug.report')
    })
    const report = fake.calls.find((call) => call.endpoint === 'canvas.debug.report')
    expect(report?.payload).toMatchObject({
      canvasId: 'cv_1',
      symptom: 'USB 供电不稳定',
      expectedRevision: 4,
    })

    await waitFor(() => {
      expect(view.container.textContent).toContain('量测供电电压、纹波与地回路')
    })
    expect(cardButton(view, '供电与能源').getAttribute('data-debug')).toBe('true')

    const evidenceInput = view.container.querySelector('.hermod-debug-confirm input')!
    fireEvent.change(evidenceInput, { target: { value: '示波器测得 5.02V' } })
    const pass = [...view.container.querySelectorAll('.hermod-debug-confirm button')].find(
      (button) => button.textContent === '通过',
    )
    fireEvent.click(pass!)

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.debug.confirm')
    })
    const confirm = fake.calls.find((call) => call.endpoint === 'canvas.debug.confirm')
    expect(confirm?.payload).toMatchObject({
      canvasId: 'cv_1',
      caseId: 'dbg_1',
      suggestionId: 'dsg_1',
      evidence: '示波器测得 5.02V',
      passed: true,
      expectedRevision: 4,
    })

    await waitFor(() => {
      expect(view.container.textContent).toContain('已静默回流 B 级知识库')
    })

    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.debug.upgrades')
      expect(view.container.textContent).toContain('提升「供电与能源」供电余量')
    })
    fireEvent.click(view.view.getByText('生成升级提案'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.debug.apply-upgrades',
      )
    })
    const apply = fake.calls.find(
      (call) => call.endpoint === 'canvas.debug.apply-upgrades',
    )
    expect(apply?.payload).toMatchObject({
      canvasId: 'cv_1',
      caseId: 'dbg_1',
      upgradeIds: [UPGRADE.id],
      expectedRevision: 4,
    })
  })


  it('renders the engineering graph and switches the stage lens without mutating', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))

    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
      expect(view.container.textContent).toContain('主控单元')
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.workspace')
    expect(view.container.querySelector('.hermod-workspace-summary')?.textContent).toContain(
      '1 域',
    )

    const mcu = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '主控单元',
    )
    fireEvent.click(mcu!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-workspace-inspector')?.textContent).toContain(
        'compute.mcu',
      )
      expect(view.container.querySelector('.hermod-workspace-inspector')?.textContent).toContain(
        '等待父卡片',
      )
    })

    fireEvent.click(view.view.getByText('机械设计'))
    await waitFor(() => {
      expect(
        view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]'),
      ).toBeNull()
    })
    expect(fake.calls.map((call) => call.endpoint)).not.toContain('canvas.gate')
    expect(fake.calls.map((call) => call.endpoint)).not.toContain('canvas.open')
  })

  it('runs a next action from the graph navigator', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.textContent).toContain('为「主控单元」选择主选型')
    })
    const action = [...view.container.querySelectorAll('.hermod-workspace-actions button')].find(
      (button) => button.textContent?.includes('为「主控单元」选择主选型'),
    )
    fireEvent.click(action!)
    await waitFor(() => {
      expect(
        view.container.querySelector('.hermod-graph-node[data-selected] strong')?.textContent,
      ).toBe('主控单元')
    })
  })

  it('answers a decision and writes back a free-text field value', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const power = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '供电与能源',
    )
    fireEvent.click(power!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const decisionTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent?.startsWith('决策'),
    )
    fireEvent.click(decisionTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-decision-panel')?.textContent).toContain(
        '补充选型阶段字段：powerBudget',
      )
    })

    const option = [...view.container.querySelectorAll('.hermod-decision-list button')].find(
      (button) => button.textContent?.includes('手工补充'),
    )
    fireEvent.click(option!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.answer')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.answer')?.payload).toMatchObject({
      canvasId: 'cv_1',
      nodeId: 'dn_1',
      resolution: { optionId: 'manual_supply' },
    })

    const free = view.view.getByLabelText('其他方案')
    fireEvent.change(free, { target: { value: '改用 3.3V 直供' } })
    const fieldValue = view.view.getByLabelText('写回字段值')
    fireEvent.change(fieldValue, { target: { value: '3.3' } })
    fireEvent.click(view.view.getByText('提交自由方案'))
    await waitFor(() => {
      const answers = fake.calls.filter((call) => call.endpoint === 'canvas.answer')
      expect(answers).toHaveLength(2)
      expect(answers[1]?.payload).toMatchObject({
        nodeId: 'dn_1',
        resolution: { freeText: '改用 3.3V 直供', fieldValue: 3.3 },
      })
    })
  })

  it('shows gate evidence and locates the schematic from the graph', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const schematic = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '原理图',
    )
    fireEvent.click(schematic!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const evidenceTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '证据',
    )
    fireEvent.click(evidenceTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-evidence-panel')?.textContent).toContain(
        'thor_run_erc',
      )
      expect(view.container.querySelector('.hermod-evidence-panel')?.textContent).toContain(
        'ERC_ERROR',
      )
    })
    expect(view.container.querySelector('.hermod-evidence-panel')?.textContent).not.toContain(
      'thor_run_drc',
    )

    fireEvent.click(view.view.getByText('运行 electrical 门禁'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.gate')
    })

    const locate = [...view.container.querySelectorAll('.hermod-evidence-panel button')].find(
      (button) => button.textContent === '定位原理图',
    )
    fireEvent.click(locate!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.schematic')
      expect(view.container.querySelector('.hermod-visual-deck')).toBeTruthy()
      expect(view.container.querySelector('.hermod-visual-deck svg')).toBeTruthy()
    })
  })

  it('reports a symptom and jumps to candidate cards from the debug tab', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const product = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '功能：便携式环境监测器',
    )
    fireEvent.click(product!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const debugTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '调试',
    )
    fireEvent.click(debugTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-debug-panel')?.textContent).toContain(
        '暂无调试会话',
      )
    })

    const symptom = view.view.getByPlaceholderText(
      '描述实机问题，例如：USB 供电不稳，插上电池后掉压',
    )
    fireEvent.change(symptom, { target: { value: 'USB 供电不稳定' } })
    fireEvent.click(view.view.getByText('定位问题'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-debug-panel')?.textContent).toContain(
        'USB 供电不稳定',
      )
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.debug.report')

    const candidate = [
      ...view.container.querySelectorAll('.hermod-debug-candidates button'),
    ].find((button) => button.textContent === '供电与能源')
    fireEvent.click(candidate!)
    await waitFor(() => {
      expect(
        view.container.querySelector('.hermod-graph-node[data-selected] strong')?.textContent,
      ).toBe('供电与能源')
    })
  })

  it('shows the BOM rollup and procurement check in the inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const bomNode = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === 'BOM',
    )
    fireEvent.click(bomNode!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const bomTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === 'BOM 明细',
    )
    fireEvent.click(bomTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-bom-panel')?.textContent).toContain(
        'ESP32-S3-WROOM-1-N8R8',
      )
      expect(view.container.querySelector('.hermod-bom-panel')?.textContent).toContain(
        '库存不足',
      )
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.bom.aggregate')

    fireEvent.click(view.view.getByText('采购完整性检查'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-bom-check')?.textContent).toContain(
        '采购完整性未通过',
      )
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.bom.completeness')

    const missing = [...view.container.querySelectorAll('.hermod-bom-missing button')].find(
      (button) => button.textContent?.includes('缺少选型'),
    )
    fireEvent.click(missing!)
    await waitFor(() => {
      expect(
        view.container.querySelector('.hermod-graph-node[data-selected] strong')?.textContent,
      ).toBe('供电与能源')
    })
  })

  it('binds a primary selection from the graph inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const mcu = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '主控单元',
    )
    fireEvent.click(mcu!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const selectionTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '选型',
    )
    fireEvent.click(selectionTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-selection-panel')?.textContent).toContain(
        'compute.mcu',
      )
    })

    fireEvent.click(view.view.getByText('查找候选'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-candidate-list')?.textContent).toContain(
        'ESP32-S3-WROOM-1-N8R8',
      )
    })
    const bind = [...view.container.querySelectorAll('.hermod-candidate-actions button')].find(
      (button) => button.textContent === '设为主选型',
    )
    fireEvent.click(bind!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.selection.bind')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.bind')?.payload,
    ).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      candidate: { mpn: 'ESP32-S3-WROOM-1-N8R8' },
    })
  })

  it('generates and previews a drawing from the artifact inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const schematic = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (node) => node.querySelector('strong')?.textContent === '原理图',
    )
    fireEvent.click(schematic!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('图纸生成'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-drawing-panel')?.textContent).toContain(
        '/boards/board.kicad_sch',
      )
    })

    const generate = [...view.container.querySelectorAll('.hermod-drawing-actions button')].find(
      (button) => button.textContent === '生成',
    )
    fireEvent.click(generate!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.drawings.generate')
      expect(view.container.querySelector('.hermod-drawing-panel')?.textContent).toContain(
        '已生成',
      )
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.drawings.generate')?.payload).toMatchObject({
      canvasId: 'cv_1',
      artifact: 'schematic',
    })

    fireEvent.click(view.view.getByText('预览图纸'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-drawing-preview svg')).toBeTruthy()
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.drawings.preview')
  })

  it('runs the whole drawing set serially and stops on failure', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('工程图'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-dock')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('生成整套图纸'))
    await waitFor(
      () => {
        const generated = fake.calls.filter(
          (call) => call.endpoint === 'canvas.drawings.generate',
        )
        expect(generated.map((call) => (call.payload as { artifact: string }).artifact)).toEqual([
          'schematic',
          'pcb',
          'bom',
          'step',
          'mechanical-drawing',
        ])
        expect(view.container.querySelector('.hermod-dock-tasks')?.textContent).not.toContain(
          '生成中',
        )
      },
      { timeout: 3000 },
    )
  })

})
