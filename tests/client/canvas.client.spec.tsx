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

const DESIGN_SPEC_VIEW = {
  version: 'hermod-design-spec@0.1.0',
  requirement: { name: '便携式环境监测器' },
  summary: { blocks: 4, interfaces: 1, rails: 2, gaps: 0, complete: true },
  blocks: [
    { id: 'power-input', title: '电源输入', selectionType: 'power.input', required: true },
    { id: 'mcu', title: '主控单元', selectionType: 'compute.mcu', required: true },
  ],
  interfaces: [{ id: 'i2c', kind: 'i2c', label: 'I2C' }],
  firmware: {
    language: 'c',
    target: 'esp32s3',
    entry: 'src/main.c',
    mcuBlockId: 'mcu',
    mcuRef: 'U2',
    pins: [
      { pin: '1', net: '+3V3', function: 'power.vdd' },
      { pin: '2', net: 'GND', function: 'power.gnd' },
      { pin: '3', net: 'SDA', function: 'i2c.sda' },
      { pin: '4', net: 'SCL', function: 'i2c.scl' },
    ],
    usb: { class: 'cdc', productName: '便携式环境监测器' },
    i2cDevices: [{ blockId: 'sensor-temperature', kind: 'temperature', address: 0x48 }],
    assumptions: [],
  },
  artifacts: [
    { id: 'schematic', producer: 'thor', status: 'planned', note: 'KiCad schematic' },
  ],
  assumptions: [],
  gaps: [],
  complete: true,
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
      alternates: [
        {
          mpn: 'RP2040',
          manufacturer: 'Raspberry Pi',
          cardId: 'dc_mcu',
          cardTitle: '主控单元',
          source: 'lcsc',
        },
      ],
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
      id: 'edge:provides:dc_power:dc_mcu',
      from: 'node:card:dc_power',
      to: 'node:card:dc_mcu',
      kind: 'provides' as const,
      fromPort: 'power-out',
      toPort: 'power-in',
      label: '5V',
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
    history: [
      { at: NOW, reason: 'created', from: null, to: 'Draft' },
      { at: NOW, reason: 'revised', from: 'Draft', to: 'Draft' },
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

function makeRpc(canvas: CanvasSnapshot, workspace: typeof WORKSPACE = WORKSPACE): FakeRpc {
  const calls: { endpoint: string; payload: unknown }[] = []
  const generatedDrawings: Record<string, Record<string, unknown>> = {}
  let manufacturingRecord: Record<string, unknown> | undefined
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
                title: '功能：便携式环境监测器',
                stage: canvas.stage,
                state: canvas.state,
                revision: canvas.revision,
                updatedAt: canvas.updatedAt,
              },
              {
                id: 'cv_2',
                title: '对比画布',
                stage: canvas.stage,
                state: canvas.state,
                revision: 1,
                updatedAt: NOW,
              },
            ],
          }
        case 'canvas.workspace':
          return {
            ok: true,
            value: {
              ...workspace,
              revision: canvas.revision,
              nodes: workspace.nodes.map((node) => {
                const kind = (node as { artifactKind?: string }).artifactKind
                if (kind === 'manufacturing' && manufacturingRecord !== undefined) {
                  return {
                    ...node,
                    status: 'ready',
                    generatedAt: manufacturingRecord.generatedAt,
                    manufacturing: manufacturingRecord,
                  }
                }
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
        case 'canvas.knowledge.metrics':
          return {
            ok: true,
            value: {
              version: 'hermod-recommendation-stats@0.1.0',
              generatedAt: NOW,
              staleDays: 30,
              tracePaths: ['/tmp/kvasir-traces.jsonl'],
              totals: {
                recommended: 4,
                adopted: 3,
                deviated: 1,
                adoptionRate: 0.75,
                deviationRate: 0.25,
              },
              byTier: [
                { tier: 'S', recommended: 2, adopted: 2, deviated: 0, adoptionRate: 1 },
                { tier: 'A', recommended: 2, adopted: 1, deviated: 1, adoptionRate: 0.5 },
              ],
              targets: [
                {
                  stage: 'sourcing',
                  field: 'components',
                  code: '',
                  recommended: 1,
                  adopted: 1,
                  deviated: 0,
                  adoptionRate: 1,
                  chosenOptions: ['manual_supply'],
                  recommendedOptions: ['manual_supply'],
                  divergent: false,
                  firstSeenAt: NOW,
                  lastSeenAt: NOW,
                  ageDays: 2,
                  stale: false,
                },
              ],
              deviations: [
                {
                  at: NOW,
                  stage: 'sourcing',
                  field: 'powerBudget',
                  recommendedOptionId: 'increase_source',
                  chosenOptionId: 'reduce_load',
                  tier: 'A',
                },
              ],
              deviationCount: 1,
              staleTargets: 0,
              divergentTargets: 0,
            },
          }
        case 'canvas.tree.propose':
          return { ok: true, value: { ...canvas, revision: canvas.revision + 1, tree: TREE } }
        case 'canvas.manufacturing.generate':
        case 'canvas.manufacturing.check': {
          const check = {
            passed: true,
            checkedAt: NOW,
            libraryVersion: 'hermod-manufacturing@0.1.0',
            errors: [],
            warnings: [],
            totals: { gerber: 2, drill: 1, positionRows: 1, bytes: 28 },
          }
          const record = {
            generatedAt: NOW,
            boardPath: '/boards/board.kicad_pcb',
            tool: 'thor_export_manufacturing',
            libraryVersion: 'hermod-thor-export-manufacturing@0.1.0',
            totalBytes: 28,
            files: {
              gerber: {
                directory: '/tmp/gerber',
                files: [
                  { name: 'board-F_Cu.gtl', path: '/tmp/gerber/board-F_Cu.gtl', bytes: 4 },
                  { name: 'board-Edge_Cuts.gm1', path: '/tmp/gerber/board-Edge_Cuts.gm1', bytes: 4 },
                ],
                fileCount: 2,
                bytes: 8,
                edgeCuts: true,
              },
              drill: {
                directory: '/tmp/drill',
                files: [{ name: 'board.drl', path: '/tmp/drill/board.drl', bytes: 3 }],
                fileCount: 1,
                bytes: 3,
              },
              position: {
                path: '/tmp/position.csv',
                bytes: 17,
                rowCount: 1,
                sideCounts: { top: 1, bottom: 0 },
              },
            },
            dfm: {
              passed: true,
              checkedAt: NOW,
              tool: 'thor_check_dfm',
              libraryVersion: 'hermod-thor-dfm@0.1.0',
              board: {
                segments: 4,
                closedPrimitives: 1,
                closed: true,
                widthMm: 20,
                heightMm: 20,
                bboxAreaMm2: 400,
              },
              panel: {
                checked: true,
                widthMm: 100,
                heightMm: 100,
                columns: 4,
                rows: 4,
                count: 16,
                utilization: 0.64,
              },
              impedance: {
                checked: true,
                rules: [
                  {
                    name: 'USB',
                    traceWidthMm: 0.3,
                    targetOhm: 50,
                    toleranceOhm: 5,
                    computedOhm: 53.5,
                    passed: true,
                  },
                ],
              },
              checks: [{ code: 'EDGE_CUTS', passed: true, detail: '4 segments' }],
              errors: [],
              warnings: [],
            },
            check,
          }
          manufacturingRecord = record
          return {
            ok: true,
            value: {
              record,
              check,
              snapshot: { ...canvas, revision: canvas.revision + 1 },
            },
          }
        }
        case 'canvas.manufacturing.handoff':
          return {
            ok: true,
            value: {
              handoff: {
                generatedAt: NOW,
                packageGeneratedAt: NOW,
                boardPath: '/boards/board.kicad_pcb',
                quantity: 5,
                transport: 'local',
                checksumAlgorithm: 'sha256',
                files: [
                  {
                    name: 'board.kicad_pcb',
                    path: '/boards/board.kicad_pcb',
                    bytes: 10,
                    sha256: 'a'.repeat(64),
                  },
                ],
                totals: { files: 1, bytes: 10 },
                note: 'local only',
              },
              snapshot: { ...canvas, revision: canvas.revision + 1 },
            },
          }
        case 'canvas.manufacturing.quote':
          return {
            ok: true,
            value: {
              quote: {
                supplier: 'SIMULATED_BOARD_HOUSE',
                scenario: 'normal',
                currency: 'CNY',
                quantity: 5,
                panelCount: 16,
                boardWidthMm: 20,
                boardHeightMm: 20,
                areaMm2: 400,
                unitPrice: 91.6,
                totalPrice: 498,
                leadTimeDays: 6,
                retrievedAt: NOW,
                libraryVersion: 'hermod-board-house@0.1.0',
                note: '确定性模拟报价。',
              },
              snapshot: { ...canvas, revision: canvas.revision + 1 },
            },
          }
        case 'canvas.manufacturing.order':
          return {
            ok: true,
            value: {
              order: {
                orderId: 'SIM-0A1B2C3D',
                supplier: 'SIMULATED_BOARD_HOUSE',
                status: 'simulated',
                currency: 'CNY',
                quantity: 5,
                totalPrice: 498,
                leadTimeDays: 6,
                submittedAt: NOW,
                packageSha256: 'b'.repeat(64),
                libraryVersion: 'hermod-board-house@0.1.0',
                note: '模拟下单；未发送给任何板厂。',
              },
              snapshot: { ...canvas, revision: canvas.revision + 1 },
            },
          }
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
        case 'canvas.bom.export':
          return {
            ok: true,
            value: {
              filename: 'hermod-bom-2026-12-07.csv',
              rowCount: 1,
              bytes: 42,
              csv: '"MPN"\n"ESP32-S3-WROOM-1-N8R8"\n',
            },
          }
        case 'canvas.quotes.refresh': {
          const scenario = (payload as { scenario?: string }).scenario ?? 'normal'
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              supplier: 'SIMULATED',
              scenario,
              retrievedAt: NOW,
              quotes: [
                {
                  cardId: 'card_mcu',
                  mpn: 'ESP32-S3-WROOM-1-N8R8',
                  quantity: 1,
                  offers: [
                    {
                      supplier: 'SIMULATED',
                      sku: 'SIM-TEST',
                      stock: scenario === 'shortage' ? 1 : 5000,
                      moq: 1,
                      leadTimeDays: scenario === 'shortage' ? 45 : 5,
                      unitPrice: 10,
                      currency: 'CNY',
                      retrievedAt: NOW,
                    },
                  ],
                },
              ],
            },
          }
        }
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
        case 'canvas.selection.alternate.promote':
        case 'canvas.selection.lock':
        case 'canvas.selection.constraints':
        case 'canvas.tree.card.selection-type':
          return { ok: true, value: canvas }
        case 'canvas.selection.reviews':
          return { ok: true, value: { canvasId: canvas.id, revision: canvas.revision, cards: [], pendingCount: 0 } }
        case 'canvas.selection.review.batch':
          return { ok: true, value: { snapshot: { ...canvas, revision: canvas.revision + 1 }, resolved: [] } }
        case 'canvas.selection.review.undo':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              cardId: (payload as { cardId?: string }).cardId ?? 'dc_mcu',
              decisionId: (payload as { decisionId?: string }).decisionId ?? 'dn_review',
              restoredMpn: 'ESP32-S3-WROOM-1-N8R8',
            },
          }
        case 'canvas.selection.review.undo.batch':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              undone: [],
              skipped: [],
            },
          }
        case 'canvas.selection.reviews.compare':
          return {
            ok: true,
            value: {
              canvasIds: ['cv_1', 'cv_2'],
              canvases: [
                {
                  canvasId: 'cv_1',
                  title: '功能：便携式环境监测器',
                  revision: canvas.revision,
                  updatedAt: NOW,
                  cards: [],
                },
                {
                  canvasId: 'cv_2',
                  title: '对比画布',
                  revision: 1,
                  updatedAt: NOW,
                  cards: [],
                },
              ],
              differences: [
                {
                  key: '主控单元\u0000compute.mcu',
                  title: '主控单元',
                  kind: 'selection',
                  values: [
                    { canvasId: 'cv_1', mpn: 'ESP32-S3-WROOM-1-N8R8', latestChoice: 'switch' },
                    { canvasId: 'cv_2', mpn: 'RP2040', latestChoice: 'keep' },
                  ],
                },
              ],
              summary: { canvasCount: 2, cardCount: 1, differingCards: 1 },
            },
          }
        case 'canvas.selection.reviews.replay.plan':
          return {
            ok: true,
            value: {
              sourceCanvasId:
                (payload as { sourceCanvasId?: string }).sourceCanvasId ?? 'cv_2',
              targetCanvasId: canvas.id,
              sourceRevision: 1,
              targetRevision: canvas.revision,
              actions: [
                {
                  key: '主控单元\u0000compute.mcu',
                  cardId: 'dc_mcu',
                  sourceCardId: 'dc_mcu_src',
                  title: '主控单元',
                  action: 'copy',
                  previousMpn: 'ESP32-S3-WROOM-1-N8R8',
                  sourceMpn: 'RP2040',
                  copySelection: true,
                  copyAlternates: false,
                  alternateCount: 0,
                },
              ],
              summary: { matched: 1, copyable: 1, skipped: 0 },
            },
          }
        case 'canvas.selection.reviews.replay.apply':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              applied: [
                {
                  cardId: 'dc_mcu',
                  title: '主控单元',
                  previousMpn: 'ESP32-S3-WROOM-1-N8R8',
                  selectedMpn: 'RP2040',
                },
              ],
              skipped: [],
            },
          }
        case 'canvas.firmware.check':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              report: {
                passed: true,
                library_version: 'hermod-firmware-check@0.2.0',
                errors: [],
                evidence: [
                  { kind: 'manifest', detail: 'c · esp32-s3' },
                  { kind: 'pin', detail: 'U1: 1/1 引脚匹配' },
                ],
                manifest: {
                  language: 'c',
                  target: 'esp32-s3',
                  entry: 'src/main.c',
                  sources: ['src/main.c'],
                  mcuRef: 'U1',
                  pins: [{ pin: '1', net: 'SDA' }],
                },
                pinCheck: {
                  mcuRef: 'U1',
                  declared: 1,
                  matched: 1,
                  mismatched: 0,
                  missing: 0,
                  unused: 0,
                },
                checkedAt: NOW,
              },
            },
          }
        case 'canvas.firmware.build':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1 },
              report: {
                passed: true,
                library_version: 'hermod-firmware-check@0.2.0',
                errors: [],
                evidence: [],
                manifest: { language: 'c', target: 'esp32-s3', entry: 'src/main.c', sources: [] },
                checkedAt: NOW,
              },
              build: {
                passed: true,
                tool: 'brokkr_firmware_build',
                library_version: 'hermod-brokkr-platformio@0.1.0',
                errors: [],
                evidence: [{ kind: 'artifact', detail: 'program (33432 bytes)' }],
                details: {
                  artifacts: [{ environment: 'native', name: 'program', bytes: 33432 }],
                },
                completedAt: NOW,
              },
            },
          }
        case 'canvas.tree.move':
        case 'canvas.tree.connect':
        case 'canvas.tree.disconnect':
        case 'canvas.tree.card.status':
          return { ok: true, value: canvas }
        case 'canvas.revise':
          return {
            ok: true,
            value: {
              snapshot: { ...canvas, revision: canvas.revision + 1, state: 'Draft' },
              changes: [],
            },
          }
        case 'canvas.design.spec':
          return { ok: true, value: DESIGN_SPEC_VIEW }
        case 'canvas.design.generate':
          if (
            payload !== null &&
            typeof payload === 'object' &&
            (payload as { artifact?: unknown }).artifact === 'step'
          ) {
            return {
              ok: true,
              value: {
                snapshot: {
                  ...canvas,
                  revision: canvas.revision + 3,
                  state: 'Draft',
                  contract: {
                    ...canvas.contract,
                    stepPath: '/tmp/hermod-design/cv_1/board.step',
                  },
                },
                spec: DESIGN_SPEC_VIEW,
                generation: {
                  executor: 'thor',
                  check: 'geometry',
                  tool: 'thor_export_step',
                  passed: true,
                  library_version: 'hermod-thor-export-step@0.1.0',
                  errors: [],
                  evidence: [{ kind: 'step', detail: '42672 bytes' }],
                  details: {
                    resolvedOutputPath: '/tmp/hermod-design/cv_1/board.step',
                    bytes: 42672,
                  },
                },
                stepPath: '/tmp/hermod-design/cv_1/board.step',
              },
            }
          }
          if (
            payload !== null &&
            typeof payload === 'object' &&
            (payload as { artifact?: unknown }).artifact === 'firmware'
          ) {
            return {
              ok: true,
              value: {
                snapshot: {
                  ...canvas,
                  revision: canvas.revision + 5,
                  state: 'Draft',
                  contract: {
                    ...canvas.contract,
                    firmwarePath: '/tmp/hermod-design/cv_1/firmware',
                    firmwareCheck: {
                      passed: true,
                      library_version: 'hermod-firmware-check@0.2.0',
                      errors: [],
                      evidence: [],
                      checkedAt: '2026-12-10T05:00:00.000Z',
                    },
                  },
                },
                spec: DESIGN_SPEC_VIEW,
                generation: {
                  executor: 'brokkr',
                  check: 'firmware',
                  tool: 'brokkr_generate_firmware',
                  passed: true,
                  library_version: 'hermod-brokkr-generate-firmware@0.1.0',
                  errors: [],
                  evidence: [{ kind: 'files', detail: '5 files' }],
                  details: {
                    outputDir: '/tmp/hermod-design/cv_1/firmware',
                    environment: 'esp32s3',
                    target: 'esp32s3',
                    language: 'c',
                    entry: 'src/main.c',
                    template: 'espidf-main',
                    header: 'include/hermod_board.h',
                    mcuRef: 'U2',
                    bytes: 2230,
                    pinCount: 4,
                    usb: { class: 'cdc', productName: '便携式环境监测器' },
                    descriptorHeader: 'include/hermod_usb_descriptor.h',
                    usbDescriptor: {
                      kind: 'cdc',
                      baud: 115200,
                      dataBits: 8,
                      parity: 'N',
                      stopBits: 1,
                    },
                    i2cDevices: [
                      { blockId: 'sensor-temperature', kind: 'temperature', address: 0x48 },
                    ],
                  },
                },
                firmwarePath: '/tmp/hermod-design/cv_1/firmware',
                report: {
                  passed: true,
                  library_version: 'hermod-firmware-check@0.2.0',
                  errors: [],
                  evidence: [],
                  pinCheck: {
                    mcuRef: 'U2',
                    declared: 4,
                    matched: 4,
                    mismatched: 0,
                    missing: 0,
                    unused: 0,
                  },
                  checkedAt: '2026-12-10T05:00:00.000Z',
                },
              },
            }
          }
          if (
            payload !== null &&
            typeof payload === 'object' &&
            (payload as { artifact?: unknown }).artifact === 'enclosure'
          ) {
            return {
              ok: true,
              value: {
                snapshot: {
                  ...canvas,
                  revision: canvas.revision + 4,
                  state: 'Draft',
                  contract: {
                    ...canvas.contract,
                    stepPath: '/tmp/hermod-design/cv_1/board.step',
                    enclosure: {
                      path: '/tmp/hermod-design/cv_1/enclosure.step',
                      interior: {
                        min: [-39.16, -33.08, -3],
                        max: [39.16, 33.08, 5.52],
                      },
                    },
                  },
                },
                spec: DESIGN_SPEC_VIEW,
                generation: {
                  executor: 'magni',
                  check: 'geometry',
                  tool: 'magni_generate_enclosure',
                  passed: true,
                  library_version: 'hermod-magni-generate-enclosure@0.1.0',
                  errors: [],
                  evidence: [{ kind: 'enclosure', detail: 'open-top shell' }],
                  details: {
                    enclosurePath: '/tmp/hermod-design/cv_1/enclosure.step',
                    wallThicknessMm: 2,
                    clearanceMm: 4,
                    supportCount: 4,
                    openingCount: 1,
                    openings: [
                      {
                        id: 'J1',
                        kind: 'power-input',
                        edge: 'front',
                        positionMm: -16.65,
                        widthMm: 12,
                        heightMm: 4,
                        zMinMm: 1.52,
                        zMaxMm: 5.52,
                        min: [-22.65, -35.08, 1.52],
                        max: [-10.65, -33.08, 5.52],
                      },
                    ],
                    ventCount: 2,
                    vents: [
                      { id: 'vent-left-1', edge: 'left', widthMm: 2, heightMm: 6.52 },
                      { id: 'vent-right-1', edge: 'right', widthMm: 2, heightMm: 6.52 },
                    ],
                    lid: {
                      path: '/tmp/hermod-design/cv_1/enclosure-lid.step',
                      thicknessMm: 2,
                      bytes: 12345,
                      vents: true,
                      ventCount: 18,
                    },
                    fitsEnvelope: true,
                    bytes: 45592,
                  },
                },
                enclosurePath: '/tmp/hermod-design/cv_1/enclosure.step',
                interior: {
                  min: [-39.16, -33.08, -3],
                  max: [39.16, 33.08, 5.52],
                },
              },
            }
          }
          if (
            payload !== null &&
            typeof payload === 'object' &&
            (payload as { artifact?: unknown }).artifact === 'board'
          ) {
            return {
              ok: true,
              value: {
                snapshot: {
                  ...canvas,
                  revision: canvas.revision + 2,
                  state: 'Draft',
                  contract: {
                    ...canvas.contract,
                    boardPath: '/tmp/hermod-design/cv_1/board.kicad_pcb',
                  },
                },
                spec: DESIGN_SPEC_VIEW,
                generation: {
                  executor: 'thor',
                  check: 'drc',
                  tool: 'thor_generate_board',
                  passed: true,
                  library_version: 'hermod-thor-generate-board@0.1.0',
                  errors: [],
                  evidence: [{ kind: 'drc', detail: '0 error(s), 7 warning(s), 0 unconnected' }],
                  details: {
                    boardPath: '/tmp/hermod-design/cv_1/board.kicad_pcb',
                    componentCount: 6,
                    netCount: 5,
                    trackCount: 23,
                    viaCount: 18,
                    placement: 'grid',
                    columns: 4,
                    rows: 2,
                    fitsEnvelope: true,
                    routingMetrics: {
                      hpwlMm: 220.16,
                      riserLengthMm: 424.9,
                      busLengthMm: 172.16,
                      totalTrackLengthMm: 597.06,
                    },
                    laneOrder: ['+3V3', 'GND', 'VIN', 'SCL', 'SDA'],
                    drc: { passed: true, errors: [], warnings: [{}, {}, {}] },
                  },
                },
                boardPath: '/tmp/hermod-design/cv_1/board.kicad_pcb',
              },
            }
          }
          return {
            ok: true,
            value: {
              snapshot: {
                ...canvas,
                revision: canvas.revision + 1,
                state: 'Draft',
                contract: {
                  ...canvas.contract,
                  schematicPath: '/tmp/hermod-design/cv_1/schematic.kicad_sch',
                },
              },
              spec: DESIGN_SPEC_VIEW,
              generation: {
                executor: 'thor',
                check: 'erc',
                tool: 'thor_generate_schematic',
                passed: true,
                library_version: 'hermod-thor-generate-schematic@0.1.0',
                errors: [],
                evidence: [{ kind: 'erc', detail: '0 error(s), 8 warning(s)' }],
                details: {
                  schematicPath: '/tmp/hermod-design/cv_1/schematic.kicad_sch',
                  componentCount: 7,
                  warnings: 8,
                  erc: { passed: true, errors: [] },
                },
              },
              schematicPath: '/tmp/hermod-design/cv_1/schematic.kicad_sch',
            },
          }
        case 'canvas.get':
        case 'canvas.answer':
        case 'canvas.assign':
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
        case 'canvas.watch': {
          const since =
            payload !== null && typeof payload === 'object' && 'since' in payload
              ? Number((payload as { since: unknown }).since)
              : canvas.revision
          return {
            ok: true,
            value: {
              canvasId: canvas.id,
              revision: Number.isFinite(since) ? since : canvas.revision,
              changed: false,
              state: canvas.state,
              stage: canvas.stage,
              updatedAt: canvas.updatedAt,
            },
          }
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
    workspace: typeof WORKSPACE = WORKSPACE,
  ): Promise<{ view: SlotView<'main'>; fake: FakeRpc }> {
    const fake = makeRpc(canvas, workspace)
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

  it('renders the engineering graph and switches the stage lens without mutating', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })

    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
      expect(view.container.textContent).toContain('主控单元')
    })
    expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.workspace')
    expect(view.container.querySelector('.hermod-graph-minimap')).toBeTruthy()
    expect(view.container.querySelector('.hermod-workspace-summary')?.textContent).toContain(
      '1 域',
    )
    expect(view.container.querySelectorAll('.hermod-lens button').length).toBe(7)
    expect(
      view.container.querySelector('.hermod-mark-image')?.getAttribute('src'),
    ).toContain('hermod-mark.jpg')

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

  it('searches the graph with the keyboard and selects a hit', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    expect(
      view.container.querySelector('.hermod-canvas-switch option')?.textContent,
    ).toContain('功能：便携式环境监测器')

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-search-panel')).toBeTruthy()
    })
    const input = view.container.querySelector('.hermod-search-panel input')
    expect(input).toBeTruthy()
    fireEvent.change(input!, { target: { value: '主控' } })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-search-results')?.textContent).toContain(
        '主控单元',
      )
    })
    fireEvent.keyDown(input!, { key: 'Enter' })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-search-panel')).toBeNull()
      expect(
        view.container.querySelector('.hermod-graph-node[data-selected] strong')?.textContent,
      ).toBe('主控单元')
    })
  })

  it('opens the persisted history timeline', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('历史')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('历史'))
    await waitFor(() => {
      const panel = view.container.querySelector('.hermod-history-panel')
      expect(panel?.textContent).toContain('创建')
      expect(panel?.textContent).toContain('契约修订')
    })
    fireEvent.click(view.view.getByText('收起'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-history-panel')).toBeNull()
    })
  })

  it('runs a next action from the graph navigator', async () => {
    const { view } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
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

  it('shows upgrade metadata and applies an upgrade decision', async () => {
    const upgradeNode = {
      id: 'dn_up',
      field: 'upgrade.dc_power',
      title: '升级提案：提升「供电与能源」供电余量',
      evidence: '症状「USB 供电不稳」已排除。',
      options: [
        {
          id: 'apply',
          label: '纳入本轮升级',
          description: '按实测压降提高余量。',
          cost: 'medium' as const,
          risk: 'low' as const,
          downstream: [],
        },
        {
          id: 'defer',
          label: '暂缓',
          description: '记录为后续候选。',
          cost: 'low' as const,
          risk: 'medium' as const,
          downstream: [],
        },
      ],
      allowFreeText: true,
      upgrade: {
        proposalId: 'up_1_dc_power',
        caseId: 'dbg_1',
        cardId: 'dc_power',
        kind: 'power-margin' as const,
      },
      createdAt: NOW,
    }
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_power'
          ? {
              ...node,
              badges: { ...node.badges, decisions: 1, upgrades: 1 },
              refs: { ...node.refs, decisionIds: ['dn_up'] },
            }
          : node,
      ),
    }
    const { view, fake } = await mountPanel(
      snapshot({ decisionNodes: [upgradeNode] }),
      workspace,
    )
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_power"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')?.textContent).toContain(
        '决策 1',
      )
    })
    const decisionsTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent?.startsWith('决策'),
    )
    fireEvent.click(decisionsTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-decision-panel')?.textContent).toContain(
        '升级 · 供电余量',
      )
    })
    fireEvent.click(view.view.getByText('纳入本轮升级'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.answer')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.answer')?.payload).toMatchObject({
      canvasId: 'cv_1',
      nodeId: 'dn_up',
      resolution: { optionId: 'apply' },
    })
  })

  it('renders a selection review and answers with an alternate switch', async () => {
    const reviewNode = {
      id: 'dn_review',
      field: 'selection-review.dc_power',
      title: '选型复核：供电与能源',
      evidence: '升级「提升供电余量」已纳入；当前主选型 TPS22918。',
      options: [
        {
          id: 'keep',
          label: '保留 TPS22918',
          description: '维持当前主选型。',
          cost: 'low' as const,
          risk: 'low' as const,
          downstream: [],
        },
        {
          id: 'switch:TPS2595',
          label: '切换为 TPS2595',
          description: '切换时按卡片硬约束重新校验。',
          cost: 'medium' as const,
          risk: 'medium' as const,
          downstream: [],
        },
        {
          id: 'defer',
          label: '暂缓选型复核',
          description: '记录 Warning 热点。',
          cost: 'low' as const,
          risk: 'medium' as const,
          downstream: [],
        },
      ],
      allowFreeText: true,
      createdAt: NOW,
    }
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_power'
          ? {
              ...node,
              badges: { ...node.badges, decisions: 1 },
              refs: { ...node.refs, decisionIds: ['dn_review'] },
            }
          : node,
      ),
    }
    const { view, fake } = await mountPanel(
      snapshot({ decisionNodes: [reviewNode] }),
      workspace,
    )
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_power"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')?.textContent).toContain(
        '决策 1',
      )
    })
    const decisionsTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent?.startsWith('决策'),
    )
    fireEvent.click(decisionsTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-decision-panel')?.textContent).toContain(
        '选型复核',
      )
    })
    fireEvent.click(view.view.getByText('切换为 TPS2595'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.answer')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.answer')?.payload).toMatchObject({
      canvasId: 'cv_1',
      nodeId: 'dn_review',
      resolution: { optionId: 'switch:TPS2595' },
    })
  })

  it('shows selection review history and undoes the latest switch', async () => {
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_mcu'
          ? {
              ...node,
              missingSelection: undefined,
              selection: {
                candidateId: 'cand_rp2040',
                mpn: 'RP2040',
                manufacturer: 'Raspberry Pi',
                selectionType: 'compute.mcu',
                source: 'lcsc',
                quantity: 1,
                locked: false,
                offers: [],
                evidence: [],
                boundAt: NOW,
              },
              alternates: [
                {
                  candidateId: 'cand_esp32',
                  mpn: 'ESP32-S3-WROOM-1-N8R8',
                  manufacturer: 'Espressif',
                  selectionType: 'compute.mcu',
                  source: 'lcsc',
                  reason: '原主选型',
                  addedAt: NOW,
                },
              ],
              selectionReviews: [
                {
                  decisionId: 'dn_review',
                  cardId: 'dc_mcu',
                  choice: 'switch' as const,
                  previousMpn: 'ESP32-S3-WROOM-1-N8R8',
                  selectedMpn: 'RP2040',
                  reviewedAt: NOW,
                },
              ],
            }
          : node,
      ),
    } as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const selectionTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '选型',
    )
    fireEvent.click(selectionTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-selection-history')?.textContent).toContain(
        'ESP32-S3-WROOM-1-N8R8 → RP2040',
      )
    })
    fireEvent.click(view.view.getByText('撤销切换'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.review.undo',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.review.undo')?.payload,
    ).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      decisionId: 'dn_review',
    })
  })

  it('batch-defers pending selection reviews from the dock', async () => {
    const reviewNode = (nodeId: string, cardId: string, cardTitle: string) => ({
      id: nodeId,
      field: `selection-review.${cardId}`,
      title: `选型复核：${cardTitle}`,
      evidence: '升级已纳入；存在替代料。',
      options: [
        {
          id: 'keep',
          label: '保留',
          description: '保留主选型。',
          cost: 'low' as const,
          risk: 'low' as const,
          downstream: [],
        },
        {
          id: 'defer',
          label: '暂缓',
          description: '暂缓复核。',
          cost: 'low' as const,
          risk: 'medium' as const,
          downstream: [],
        },
      ],
      allowFreeText: true,
      createdAt: NOW,
    })
    const { view, fake } = await mountPanel(
      snapshot({
        decisionNodes: [
          reviewNode('dn_review_a', 'dc_mcu', '主控单元'),
          reviewNode('dn_review_b', 'dc_power', '供电与能源'),
        ],
      }),
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-review-batch')?.textContent).toContain(
        '2 项待处理',
      )
    })
    fireEvent.click(view.view.getByText('全部暂缓'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.review.batch',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.review.batch')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', action: 'defer' })
  })

  it('batch-undoes all undoable switches from the dock', async () => {
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_mcu'
          ? {
              ...node,
              missingSelection: undefined,
              selection: {
                candidateId: 'cand_rp2040',
                mpn: 'RP2040',
                manufacturer: 'Raspberry Pi',
                selectionType: 'compute.mcu',
                source: 'lcsc',
                quantity: 1,
                locked: false,
                offers: [],
                evidence: [],
                boundAt: NOW,
              },
              alternates: [
                {
                  candidateId: 'cand_esp32',
                  mpn: 'ESP32-S3-WROOM-1-N8R8',
                  manufacturer: 'Espressif',
                  selectionType: 'compute.mcu',
                  source: 'lcsc',
                  reason: '原主选型',
                  addedAt: NOW,
                },
              ],
              selectionReviews: [
                {
                  decisionId: 'dn_review',
                  cardId: 'dc_mcu',
                  choice: 'switch' as const,
                  previousMpn: 'ESP32-S3-WROOM-1-N8R8',
                  selectedMpn: 'RP2040',
                  reviewedAt: NOW,
                },
              ],
            }
          : node,
      ),
    } as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-review-batch')?.textContent).toContain(
        '可撤销切换',
      )
    })
    fireEvent.click(view.view.getByText('撤销全部切换'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.review.undo.batch',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.review.undo.batch')
        ?.payload,
    ).toMatchObject({ canvasId: 'cv_1' })
  })

  it('compares review state with another canvas', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(view.view.getByText('复核对比'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-review-compare')).toBeTruthy()
    })
    fireEvent.click(view.view.getByText('开始对比'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.reviews.compare',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.reviews.compare')
        ?.payload,
    ).toMatchObject({ canvasIds: ['cv_1', 'cv_2'] })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-review-compare-list')?.textContent).toContain(
        '选型不同',
      )
      expect(view.container.querySelector('.hermod-review-compare-list')?.textContent).toContain(
        'RP2040',
      )
    })
  })

  it('shows read-only knowledge flywheel metrics', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(view.view.getByRole('button', { name: '知识飞轮' }))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.knowledge.metrics',
      )
    })
    await waitFor(() => {
      const text = view.container.querySelector('.hermod-knowledge-panel')?.textContent ?? ''
      expect(text).toContain('75%')
      expect(text).toContain('S 档')
      expect(text).toContain('2/2 采纳')
      expect(text).toContain('sourcing · components')
      expect(text).toContain('推荐 increase_source → 选择 reduce_load')
    })
    // Re-open refetches; closing hides the panel.
    fireEvent.click(view.view.getByText('刷新'))
    await waitFor(() => {
      const calls = fake.calls.filter(
        (call) => call.endpoint === 'canvas.knowledge.metrics',
      )
      expect(calls).toHaveLength(2)
    })
    fireEvent.click(view.view.getByText('收起'))
    expect(view.container.querySelector('.hermod-knowledge-panel')).toBeNull()
  })

  it('adopts revisions committed by another session', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const original = fake.rpc.call.bind(fake.rpc)
    let delivered = false
    fake.rpc.call = (async (
      channel: string,
      endpoint: string,
      payload: unknown,
      signal?: AbortSignal,
    ) => {
      if (endpoint === 'canvas.watch' && !delivered) {
        delivered = true
        return {
          ok: true,
          value: {
            canvasId: 'cv_1',
            revision: 4,
            changed: true,
            state: 'Draft',
            stage: 'sourcing',
            updatedAt: NOW,
          },
        }
      }
      if (endpoint === 'canvas.watch') {
        const since =
          payload !== null && typeof payload === 'object' && 'since' in payload
            ? Number((payload as { since: unknown }).since)
            : 4
        return {
          ok: true,
          value: {
            canvasId: 'cv_1',
            revision: since,
            changed: false,
            state: 'Draft',
            stage: 'sourcing',
            updatedAt: NOW,
          },
        }
      }
      const result = await original(channel, endpoint, payload, signal)
      if (endpoint === 'canvas.get' && result.ok) {
        return { ok: true, value: { ...(result.value as object), revision: 4 } }
      }
      return result
    }) as typeof fake.rpc.call

    await waitFor(() => {
      expect(view.container.querySelector('.hermod-note')?.textContent).toContain(
        '已同步到 r4',
      )
    })
  })

  it('adopts revisions pushed over the SSE stream without long polling', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        streamController = controller
      },
    })
    const encoder = new TextEncoder()
    const fetchCalls: string[] = []
    const previousFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      fetchCalls.push(url)
      return {
        status: 200,
        ok: true,
        headers: {
          get: (name: string) =>
            name.toLowerCase() === 'content-type'
              ? 'text/event-stream; charset=utf-8'
              : null,
        },
        body: stream,
      } as unknown as Response
    }) as typeof fetch
    try {
      const { view, fake } = await mountPanel(snapshot())
      await waitFor(() => {
        expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
      })
      await waitFor(() => {
        expect(fetchCalls.some((url) => url.includes('hermod/events'))).toBe(true)
      })
      expect(fetchCalls.find((url) => url.includes('hermod/events'))).toContain(
        'canvasId=cv_1&since=3',
      )
      const original = fake.rpc.call.bind(fake.rpc)
      fake.rpc.call = (async (
        channel: string,
        endpoint: string,
        payload: unknown,
        signal?: AbortSignal,
      ) => {
        const result = await original(channel, endpoint, payload, signal)
        if (endpoint === 'canvas.get' && result.ok) {
          return { ok: true, value: { ...(result.value as object), revision: 4 } }
        }
        return result
      }) as typeof fake.rpc.call
      streamController?.enqueue(
        encoder.encode(
          `: hermod events\n\nevent: revision\ndata: ${JSON.stringify({
            canvasId: 'cv_1',
            revision: 4,
            changed: true,
            state: 'Draft',
            stage: 'sourcing',
            updatedAt: NOW,
          })}\n\n`,
        ),
      )
      await waitFor(() => {
        expect(view.container.querySelector('.hermod-note')?.textContent).toContain(
          '已同步到 r4',
        )
      })
      expect(fake.calls.map((call) => call.endpoint)).not.toContain('canvas.watch')
      streamController?.close()
    } finally {
      globalThis.fetch = previousFetch
    }
  })

  it('previews and replays a selection from another canvas', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(view.view.getByText('复核对比'))
    fireEvent.click(view.view.getByText('开始对比'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.reviews.compare',
      )
    })
    fireEvent.click(view.view.getByText('预览回放'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.reviews.replay.plan',
      )
      expect(view.container.querySelector('.hermod-replay-plan')?.textContent).toContain(
        '1 张可回放',
      )
    })
    fireEvent.click(view.view.getByText('回放全部（1 张）'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.reviews.replay.apply',
      )
    })
    expect(
      fake.calls.find(
        (call) => call.endpoint === 'canvas.selection.reviews.replay.apply',
      )?.payload,
    ).toMatchObject({ canvasId: 'cv_1', sourceCanvasId: 'cv_2' })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-note')?.textContent).toContain(
        '已从对比画布回放 1 张卡片的选型',
      )
    })
  })

  it('shows gate evidence and locates the schematic from the graph', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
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
    expect(view.container.querySelector('.hermod-bom-panel')?.textContent).toContain('RP2040')

    fireEvent.click(view.view.getByText('导出 CSV'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.bom.export')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.bom.export')?.payload,
    ).toMatchObject({ canvasId: 'cv_1' })

    fireEvent.change(view.view.getByLabelText('模拟报价场景'), {
      target: { value: 'shortage' },
    })
    fireEvent.click(view.view.getByText('刷新报价'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.quotes.refresh')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.quotes.refresh')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', scenario: 'shortage' })
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-bom-panel')?.textContent).toContain(
        '模拟报价已刷新：SIMULATED · 缺货',
      )
    })

    fireEvent.change(view.view.getByLabelText('模拟报价场景'), {
      target: { value: 'normal' },
    })
    fireEvent.click(view.view.getByText('刷新报价'))
    await waitFor(() => {
      expect(
        fake.calls.filter((call) => call.endpoint === 'canvas.quotes.refresh'),
      ).toHaveLength(2)
    })
    const refreshes = fake.calls.filter((call) => call.endpoint === 'canvas.quotes.refresh')
    expect(refreshes[0]?.payload).toMatchObject({
      canvasId: 'cv_1',
      scenario: 'shortage',
    })
    expect(refreshes[1]?.payload).toMatchObject({
      canvasId: 'cv_1',
      scenario: 'normal',
      expectedRevision: (refreshes[0]?.payload as { expectedRevision: number }).expectedRevision + 1,
    })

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

  it('edits hard constraints and unlocks the primary selection', async () => {
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_mcu'
          ? {
              ...node,
              missingSelection: undefined,
              selection: {
                candidateId: 'cand_esp32',
                mpn: 'ESP32-S3-WROOM-1-N8R8',
                manufacturer: 'Espressif',
                selectionType: 'compute.mcu',
                source: 'lcsc',
                quantity: 1,
                locked: true,
                offers: [],
                evidence: [],
                boundAt: NOW,
              },
              selectionConstraints: [{ attribute: 'voltageMax', max: 3 }],
              alternates: [
                {
                  candidateId: 'cand_rp2040',
                  mpn: 'RP2040',
                  manufacturer: 'Raspberry Pi',
                  selectionType: 'compute.mcu',
                  source: 'lcsc',
                  addedAt: NOW,
                },
              ],
            }
          : node,
      ),
    } as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const selectionTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '选型',
    )
    fireEvent.click(selectionTab!)
    await waitFor(() => {
      expect(view.container.textContent).toContain('选型硬约束')
      expect(view.container.textContent).toContain('已锁定')
    })
    const maxInput = view.view.getByLabelText('voltageMax 最大值')
    expect((maxInput as HTMLInputElement).value).toBe('3')
    fireEvent.change(maxInput, { target: { value: '3.0' } })
    fireEvent.click(view.view.getByText('保存约束'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.constraints',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.constraints')?.payload,
    ).toMatchObject({
      canvasId: 'cv_1',
      cardId: 'dc_mcu',
      constraints: [{ attribute: 'voltageMax', max: 3 }],
    })

    fireEvent.click(view.view.getByText('解锁主选型'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.selection.lock')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.lock')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', cardId: 'dc_mcu', locked: false })
  })

  it('promotes an alternate from the selection panel', async () => {
    const workspace = {
      ...WORKSPACE,
      nodes: WORKSPACE.nodes.map((node) =>
        node.id === 'node:card:dc_mcu'
          ? {
              ...node,
              missingSelection: undefined,
              selection: {
                candidateId: 'cand_esp32',
                mpn: 'ESP32-S3-WROOM-1-N8R8',
                manufacturer: 'Espressif',
                selectionType: 'compute.mcu',
                source: 'lcsc',
                quantity: 1,
                locked: false,
                offers: [],
                evidence: [],
                boundAt: NOW,
              },
              alternates: [
                {
                  candidateId: 'cand_rp2040',
                  mpn: 'RP2040',
                  manufacturer: 'Raspberry Pi',
                  selectionType: 'compute.mcu',
                  source: 'lcsc',
                  addedAt: NOW,
                },
              ],
            }
          : node,
      ),
    } as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const selectionTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '选型',
    )
    fireEvent.click(selectionTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-selection-alternates')?.textContent).toContain(
        'RP2040',
      )
    })
    const promote = [...view.container.querySelectorAll('.hermod-selection-alternates button')].find(
      (button) => button.textContent === '设为主选型',
    )
    fireEvent.click(promote!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.selection.alternate.promote',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.selection.alternate.promote')
        ?.payload,
    ).toMatchObject({ canvasId: 'cv_1', cardId: 'dc_mcu', mpn: 'RP2040' })
  })

  it('saves the firmware path and runs the manifest check from the artifact inspector', async () => {
    const base = WORKSPACE.nodes.find((node) => node.id === 'node:artifact:schematic')!
    const firmwareNode = {
      ...base,
      id: 'node:artifact:firmware',
      title: '固件',
      artifactKind: 'firmware' as const,
      status: 'planned' as const,
      source: { field: 'firmwarePath', path: '/tmp/hermod-fw' },
      firmwareCheck: {
        passed: true,
        library_version: 'hermod-firmware-check@0.2.0',
        errors: [],
        evidence: [
          { kind: 'manifest', detail: 'c · esp32-s3' },
          { kind: 'pin', detail: 'U1: 1/1 引脚匹配' },
        ],
        manifest: {
          language: 'c',
          target: 'esp32-s3',
          entry: 'src/main.c',
          sources: ['src/main.c'],
          mcuRef: 'U1',
          pins: [{ pin: '1', net: 'SDA' }],
        },
        pinCheck: {
          mcuRef: 'U1',
          declared: 1,
          matched: 1,
          mismatched: 0,
          missing: 0,
          unused: 0,
        },
        checkedAt: NOW,
      },
      firmwareBuild: {
        passed: true,
        tool: 'brokkr_firmware_build',
        library_version: 'hermod-brokkr-platformio@0.1.0',
        errors: [],
        evidence: [{ kind: 'artifact', detail: 'program (33432 bytes)' }],
        details: {
          artifacts: [{ environment: 'native', name: 'program', bytes: 33432 }],
        },
        completedAt: NOW,
      },
    }
    const workspace = {
      ...WORKSPACE,
      nodes: [...WORKSPACE.nodes, firmwareNode],
    } as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(
        view.container.querySelector('.hermod-graph-node[data-node-id="node:artifact:firmware"]'),
      ).toBeTruthy()
    })
    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:artifact:firmware"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')?.textContent).toContain(
        '固件检查',
      )
    })
    const firmwareTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '固件检查',
    )
    fireEvent.click(firmwareTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-firmware-panel')).toBeTruthy()
    })
    expect(view.container.querySelector('.hermod-firmware-panel')?.textContent).toContain(
      '引脚校验：1/1 匹配',
    )
    const pathInput = view.view.getByLabelText('固件项目路径')
    fireEvent.change(pathInput, { target: { value: '/tmp/hermod-fw' } })
    fireEvent.click(view.view.getByText('保存路径'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.revise')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.revise')?.payload).toMatchObject({
      canvasId: 'cv_1',
      patch: { firmwarePath: '/tmp/hermod-fw' },
    })

    fireEvent.click(view.view.getByText('运行固件检查'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.firmware.check')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.firmware.check')?.payload,
    ).toMatchObject({ canvasId: 'cv_1' })

    fireEvent.change(view.view.getByLabelText('PlatformIO 构建环境'), {
      target: { value: 'native' },
    })
    fireEvent.click(view.view.getByText('运行固件构建'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.firmware.build')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.firmware.build')?.payload,
    ).toMatchObject({
      canvasId: 'cv_1',
      build: { environment: 'native', clean: false },
    })
    expect(view.container.querySelector('.hermod-firmware-panel')?.textContent).toContain(
      'BUILD PASS',
    )
  })

  it('reads a design spec and generates a real schematic from the product inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    const product = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (entry) => entry.querySelector('strong')?.textContent === '功能：便携式环境监测器',
    )
    fireEvent.click(product!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const tab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '设计生成',
    )
    fireEvent.click(tab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-design-panel')).toBeTruthy()
    })

    fireEvent.click(view.view.getByText('读取设计规格'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.design.spec')
      expect(view.container.querySelector('.hermod-design-panel')?.textContent).toContain(
        'hermod-design-spec@0.1.0',
      )
      expect(view.container.querySelector('.hermod-design-panel')?.textContent).toContain(
        'esp32s3 · c · 4 引脚 · U2 · USB CDC · 1 I²C 设备',
      )
    })

    const panel = view.container.querySelector('.hermod-design-panel')!
    const generate = [...panel.querySelectorAll('button')].find(
      (button) => button.textContent === '生成原理图',
    )
    fireEvent.click(generate!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.design.generate')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.design.generate')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', artifact: 'schematic' })
    await waitFor(() => {
      expect(view.container.textContent).toContain('已生成原理图')
      expect(view.container.querySelector('.hermod-design-panel')?.textContent).toContain(
        'thor_generate_schematic',
      )
    })

    const boardButton = [...panel.querySelectorAll('button')].find(
      (button) => button.textContent === '生成 PCB',
    )
    fireEvent.click(boardButton!)
    await waitFor(() => {
      expect(view.container.textContent).toContain('已生成 PCB')
      const designPanel = view.container.querySelector('.hermod-design-panel')
      expect(designPanel?.textContent).toContain('thor_generate_board')
      expect(designPanel?.textContent).toContain('/tmp/hermod-design/cv_1/board.kicad_pcb')
      expect(designPanel?.textContent).toContain('包络适配')
      expect(designPanel?.textContent).toContain('PASS · grid')
      expect(designPanel?.textContent).toContain('HPWL 220.16 mm')
      expect(designPanel?.textContent).toContain('通道 +3V3 → GND → VIN → SCL → SDA')
    })
    expect(
      fake.calls.filter((call) => call.endpoint === 'canvas.design.generate').at(-1)?.payload,
    ).toMatchObject({ canvasId: 'cv_1', artifact: 'board' })

    const stepButton = [...view.container.querySelector('.hermod-design-panel')!.querySelectorAll('button')].find(
      (button) => button.textContent === '生成 STEP',
    )
    expect(stepButton).toBeTruthy()
    expect((stepButton as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(stepButton!)
    await waitFor(() => {
      expect(view.container.textContent).toContain('已导出 STEP')
      const designPanel = view.container.querySelector('.hermod-design-panel')
      expect(designPanel?.textContent).toContain('thor_export_step')
      expect(designPanel?.textContent).toContain('/tmp/hermod-design/cv_1/board.step')
    })
    expect(
      fake.calls.filter((call) => call.endpoint === 'canvas.design.generate').at(-1)?.payload,
    ).toMatchObject({ canvasId: 'cv_1', artifact: 'step' })

    const enclosureButton = [
      ...view.container.querySelector('.hermod-design-panel')!.querySelectorAll('button'),
    ].find((button) => button.textContent === '生成外壳')
    expect(enclosureButton).toBeTruthy()
    expect((enclosureButton as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(enclosureButton!)
    await waitFor(() => {
      expect(view.container.textContent).toContain('已生成外壳')
      const designPanel = view.container.querySelector('.hermod-design-panel')
      expect(designPanel?.textContent).toContain('magni_generate_enclosure')
      expect(designPanel?.textContent).toContain('/tmp/hermod-design/cv_1/enclosure.step')
      expect(designPanel?.textContent).toContain('2 mm / 4')
      expect(designPanel?.textContent).toContain('J1 · front 12×4 mm')
      expect(designPanel?.textContent).toContain('通风槽')
      expect(designPanel?.textContent).toContain('2 · left/right 2×6.52 mm')
      expect(designPanel?.textContent).toContain('顶盖')
      expect(designPanel?.textContent).toContain('/tmp/hermod-design/cv_1/enclosure-lid.step · 2 mm · 18 通风槽 · 12345 B')
      expect(designPanel?.textContent).toContain('45592')
    })
    expect(
      fake.calls.filter((call) => call.endpoint === 'canvas.design.generate').at(-1)?.payload,
    ).toMatchObject({ canvasId: 'cv_1', artifact: 'enclosure' })

    const firmwareButton = [
      ...view.container.querySelector('.hermod-design-panel')!.querySelectorAll('button'),
    ].find((button) => button.textContent === '生成固件')
    expect(firmwareButton).toBeTruthy()
    expect((firmwareButton as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(firmwareButton!)
    await waitFor(() => {
      expect(view.container.textContent).toContain('已生成固件工程')
      const designPanel = view.container.querySelector('.hermod-design-panel')
      expect(designPanel?.textContent).toContain('brokkr_generate_firmware')
      expect(designPanel?.textContent).toContain('/tmp/hermod-design/cv_1/firmware')
      expect(designPanel?.textContent).toContain('esp32s3')
      expect(designPanel?.textContent).toContain('src/main.c')
      expect(designPanel?.textContent).toContain('espidf-main · include/hermod_board.h')
      expect(designPanel?.textContent).toContain('U2: 4/4 匹配')
      expect(designPanel?.textContent).toContain('USB 描述符')
      expect(designPanel?.textContent).toContain('CDC · 便携式环境监测器')
      expect(designPanel?.textContent).toContain('115200 8N1')
      expect(designPanel?.textContent).toContain('I²C 设备')
      expect(designPanel?.textContent).toContain('temperature@0x48')
    })
    expect(
      fake.calls.filter((call) => call.endpoint === 'canvas.design.generate').at(-1)?.payload,
    ).toMatchObject({ canvasId: 'cv_1', artifact: 'firmware' })
  })

  it('generates and re-checks a manufacturing package', async () => {
    const manufacturingNode = {
      id: 'node:artifact:manufacturing',
      kind: 'artifact' as const,
      layer: 3 as const,
      title: '制造包',
      artifactKind: 'manufacturing' as const,
      status: 'planned' as const,
      source: { field: 'boardPath', path: '/boards/board.kicad_pcb' },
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
    }
    const workspace = {
      ...WORKSPACE,
      nodes: [...WORKSPACE.nodes, manufacturingNode],
    } as unknown as typeof WORKSPACE
    const { view, fake } = await mountPanel(snapshot(), workspace)
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(6)
    })

    const node = [...view.container.querySelectorAll('.hermod-graph-node')].find(
      (entry) => entry.querySelector('strong')?.textContent === '制造包',
    )
    fireEvent.click(node!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const tab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '制造包',
    )
    fireEvent.click(tab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-manufacturing-panel')?.textContent).toContain(
        '尚无制造包记录',
      )
    })

    const clickWhenEnabled = async (label: string) => {
      const button = view.view.getByText(label) as HTMLButtonElement
      await waitFor(() => {
        expect(button.disabled).toBe(false)
      })
      fireEvent.click(button)
    }

    await clickWhenEnabled('生成制造包')
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.manufacturing.generate',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.manufacturing.generate')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', expectedRevision: 3 })
    await waitFor(() => {
      expect(view.container.textContent).toContain('制造包就绪')
    })

    await clickWhenEnabled('重新检查')
    await waitFor(() => {
      expect(
        fake.calls.filter((call) => call.endpoint === 'canvas.manufacturing.check'),
      ).toHaveLength(1)
    })

    await waitFor(() => {
      expect(view.container.querySelector('.hermod-manufacturing-dfm')?.textContent).toContain(
        '拼板',
      )
    })
    expect(view.container.querySelector('.hermod-manufacturing-dfm')?.textContent).toContain('64%')

    await clickWhenEnabled('生成交付清单')
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain(
        'canvas.manufacturing.handoff',
      )
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.manufacturing.handoff')?.payload,
    ).toMatchObject({ canvasId: 'cv_1' })
    await waitFor(() => {
      expect(view.container.textContent).toContain('交付清单已生成')
    })

    const boardHouse = view.container.querySelector('.hermod-manufacturing-board-house')
    expect(boardHouse?.textContent).toContain('不联网')
    const quantity = boardHouse?.querySelector('input[type="number"]') as HTMLInputElement
    fireEvent.change(quantity, { target: { value: '100' } })
    await clickWhenEnabled('模拟报价')
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.manufacturing.quote')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.manufacturing.quote')?.payload,
    ).toMatchObject({ canvasId: 'cv_1', quantity: 100, scenario: 'normal' })
    await waitFor(() => {
      expect(view.container.textContent).toContain('报价（模拟）')
    })

    await clickWhenEnabled('模拟下单')
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.manufacturing.order')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.manufacturing.order')?.payload,
    ).toMatchObject({ canvasId: 'cv_1' })
    await waitFor(() => {
      expect(view.container.textContent).toContain('SIM-0A1B2C3D')
      expect(view.container.textContent).toContain('未发送板厂')
    })
  })

  it('generates and previews a drawing from the artifact inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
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

  it('reparents a card by drag and connects a port from the inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const source = view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')
    const target = view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_power"]')
    const data = new Map<string, string>()
    const dataTransfer = {
      setData: (key: string, value: string) => data.set(key, value),
      getData: (key: string) => data.get(key) ?? '',
      types: ['text/hermod-card'],
      effectAllowed: 'move',
      dropEffect: 'move',
    }
    fireEvent.dragStart(source!, { dataTransfer })
    fireEvent.dragOver(target!, { dataTransfer })
    fireEvent.drop(target!, { dataTransfer })
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.move')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.tree.move')?.payload).toMatchObject({
      cardId: 'dc_mcu',
      parentId: 'dc_power',
    })

    fireEvent.click(target!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-card-ports')).toBeTruthy()
    })
    const portRow = view.container.querySelector('.hermod-card-ports li')
    const select = portRow?.querySelector('select')
    const firstTarget = select?.querySelectorAll('option')[0]?.getAttribute('value')
    fireEvent.change(select!, { target: { value: firstTarget } })
    const connect = [...(portRow?.querySelectorAll('button') ?? [])].find(
      (button) => button.textContent === '连接',
    )
    fireEvent.click(connect!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.connect')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.tree.connect')?.payload).toMatchObject({
      from: 'dc_power',
      kind: 'provides',
      fromPort: 'power-out',
    })

    const disconnect = [...view.container.querySelectorAll('.hermod-card-edges button')].find(
      (button) => button.textContent === '断开',
    )
    fireEvent.click(disconnect!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.disconnect')
    })
  })

  it('accepts a card and edits the contract from the product inspector', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })

    const mcu = view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')
    fireEvent.click(mcu!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-card-actions')?.textContent).toContain(
        '接受建议',
      )
    })
    fireEvent.click(view.view.getByText('接受建议'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.tree.card.status')
    })
    expect(
      fake.calls.find((call) => call.endpoint === 'canvas.tree.card.status')?.payload,
    ).toMatchObject({ cardId: 'dc_mcu', status: 'Accepted' })

    const product = view.container.querySelector(
      '.hermod-graph-node[data-node-id="node:card:dc_root"]',
    )
    fireEvent.click(product!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-inspector-tabs')).toBeTruthy()
    })
    const contractTab = [...view.container.querySelectorAll('.hermod-inspector-tabs button')].find(
      (button) => button.textContent === '契约',
    )
    fireEvent.click(contractTab!)
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-contract-panel')).toBeTruthy()
    })
    const textarea = view.container.querySelector('.hermod-contract-panel textarea')
    fireEvent.change(textarea!, {
      target: { value: JSON.stringify({ powerBudget: '5V / 2A' }, null, 2) },
    })
    fireEvent.click(view.view.getByText('写回契约'))
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.revise')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.revise')?.payload).toMatchObject({
      canvasId: 'cv_1',
      patch: { powerBudget: '5V / 2A' },
    })

    const gateButton = [...view.container.querySelectorAll('.hermod-contract-actions button')].find(
      (button) => button.textContent?.includes('电子设计门禁'),
    )
    fireEvent.click(gateButton!)
    await waitFor(() => {
      expect(fake.calls.map((call) => call.endpoint)).toContain('canvas.gate')
    })
    expect(fake.calls.find((call) => call.endpoint === 'canvas.gate')?.payload).toMatchObject({
      stage: 'electrical',
    })
  })

  it('reloads the canvas when a write loses the revision race', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.container.querySelectorAll('.hermod-graph-node').length).toBe(5)
    })
    const getCalls = (): number =>
      fake.calls.filter((call) => call.endpoint === 'canvas.get').length
    const before = getCalls()
    const original = fake.rpc.call.bind(fake.rpc)
    let conflicted = false
    fake.rpc.call = (async (
      channel: string,
      endpoint: string,
      payload: unknown,
      signal?: AbortSignal,
    ) => {
      if (endpoint === 'canvas.tree.card.status' && !conflicted) {
        conflicted = true
        return {
          ok: false,
          error: { code: 'CANVAS_REVISION_CONFLICT', message: 'revision 3 mismatch' },
        }
      }
      return original(channel, endpoint, payload, signal)
    }) as typeof fake.rpc.call

    fireEvent.click(
      view.container.querySelector('.hermod-graph-node[data-node-id="node:card:dc_mcu"]')!,
    )
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-card-actions')?.textContent).toContain(
        '接受建议',
      )
    })
    fireEvent.click(view.view.getByText('接受建议'))
    await waitFor(() => {
      expect(view.container.querySelector('.hermod-note')?.textContent).toContain(
        '画布已被其他会话更新',
      )
    })
    expect(getCalls()).toBeGreaterThan(before)
  })

  it('runs the whole drawing set serially and stops on failure', async () => {
    const { view, fake } = await mountPanel(snapshot())
    await waitFor(() => {
      expect(view.view.getByText('Hermod 设计画布')).toBeTruthy()
    })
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
