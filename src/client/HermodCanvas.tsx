import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { CanvasPanelInjected } from './api.js'
import { GraphWorkspace } from './workspace/GraphWorkspace.js'
import { sanitizeSchematicSvg } from './features/svg.js'
export { sanitizeSchematicSvg } from './features/svg.js'
import type {
  BomAggregate,
  BomCompleteness,
  CanvasCandidate,
  CanvasCandidateOutcome,
  CanvasGateOutcome,
  CanvasMeshOutcome,
  DebugCase,
  UpgradeProposal,
  CanvasSchematicOutcome,
  CanvasModule,
  CanvasSnapshot,
  CanvasStage,
  DecisionNode,
  DesignCard,
  DesignCardKind,
  DesignCardStatus,
  DesignEdgeKind,
  DesignPortDirection,
  DesignPortKind,
  DesignTree,
  DesignTreeEdge,
  GateCheck,
  GateReport,
  ImpactLevel,
  ModuleImpactPreview,
  RiskHotspot,
  RiskLevel,
  SelectionTypeSpec,
} from './api.js'

type StageId = CanvasStage

interface Stage {
  id: StageId
  label: string
  hint: string
  status: 'done' | 'active' | 'pending'
}

const STAGES: readonly Stage[] = [
  { id: 'proposal', label: '提案', hint: '需求表单', status: 'done' },
  { id: 'sourcing', label: '选型', hint: '拖拽模块', status: 'active' },
  { id: 'electrical', label: '电子设计', hint: 'Thor 门禁', status: 'pending' },
  { id: 'mechanical', label: '机械设计', hint: 'Magni 门禁', status: 'pending' },
  { id: 'cross_domain', label: '跨域校验', hint: '证据矩阵', status: 'pending' },
  { id: 'debug', label: '调试回流', hint: '知识飞轮', status: 'pending' },
]

interface ModuleChip {
  id: string
  kind: string
  label: string
  detail: string
}

const PALETTE: readonly ModuleChip[] = [
  { id: 'mcu', kind: 'mcu', label: 'MCU', detail: 'ESP32-S3 / 240 MHz' },
  { id: 'power', kind: 'power', label: '电源', detail: 'USB-C PD 20 W' },
  { id: 'usb', kind: 'usb', label: 'USB 接口', detail: 'USB-C 16P' },
  { id: 'sensor', kind: 'sensor', label: '传感器', detail: 'IMU 6 轴' },
  { id: 'storage', kind: 'storage', label: '存储', detail: 'microSD' },
]

const DEFAULT_SLOTS = [
  { id: 'cpu', label: '主控', accepts: 'mcu' },
  { id: 'rail', label: '供电', accepts: 'power' },
  { id: 'io', label: '接口', accepts: 'usb' },
]

interface Requirement {
  name: string
  form: string
  power: string
  interfaces: string
  environment: string
  cost: string
}

const DEFAULT_REQUIREMENT: Requirement = {
  name: '便携式环境监测器',
  form: '掌上设备，100 × 60 × 20 mm',
  power: 'USB-C 供电，电池可拆',
  interfaces: 'USB-C × 1，调试串口 × 1',
  environment: '室内 0–40 °C',
  cost: '样机 BOM ≤ ¥300',
}

const RISK_ORDER: Record<RiskLevel, number> = { Critical: 0, Warning: 1, Info: 2 }

const IMPACT_LABELS: Record<ImpactLevel, string> = { low: '低', medium: '中', high: '高' }

function formatChecks(previews: readonly { executor: string; check: string }[]): string {
  return previews.length === 0
    ? '无额外校验'
    : previews.map((preview) => `${preview.executor}/${preview.check}`).join('、')
}

interface AnnotationSource {
  stage: CanvasStage
  executor: string
  check: string
  tool: string
}

interface DrcPoint {
  x: number
  y: number
  code?: string
  source: AnnotationSource
}

interface InterferenceRegion {
  a?: string
  b?: string
  volume?: number
  min: [number, number, number]
  max: [number, number, number]
  source: AnnotationSource
}

interface SceneAnnotations {
  drcPoints: DrcPoint[]
  regions: InterferenceRegion[]
}

type GeometryFocus =
  | { kind: 'region'; index: number }
  | { kind: 'drc'; index: number }
  | undefined

interface SchematicItemTarget {
  uuid?: string
  ref?: string
  pin?: string
}

interface SchematicViolation {
  code: string
  severity: string
  message: string
  refs: string[]
  nets: string[]
  items: SchematicItemTarget[]
}

interface SchematicFocus {
  refs: string[]
  nets: string[]
  items: SchematicItemTarget[]
  nonce: number
}

function itemTargets(value: unknown): SchematicItemTarget[] {
  if (!Array.isArray(value)) return []
  const targets: SchematicItemTarget[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const target: SchematicItemTarget = {
      ...(typeof item.uuid === 'string' ? { uuid: item.uuid } : {}),
      ...(typeof item.ref === 'string' ? { ref: item.ref } : {}),
      ...(typeof item.pin === 'string' ? { pin: item.pin } : {}),
    }
    if (target.uuid !== undefined || target.ref !== undefined) targets.push(target)
  }
  return targets
}

function pinTargetsFor(
  schematic: CanvasSchematicOutcome | undefined,
  items: SchematicItemTarget[],
): { ref: string; pin: string; x: number; y: number }[] {
  if (schematic === undefined) return []
  const result: { ref: string; pin: string; x: number; y: number }[] = []
  for (const pin of schematic.pins) {
    const matched = items.some(
      (item) =>
        (item.uuid !== undefined && pin.uuid === item.uuid) ||
        (item.ref === pin.ref && item.pin === pin.pin),
    )
    if (!matched) continue
    if (result.some((entry) => entry.ref === pin.ref && entry.pin === pin.pin)) continue
    result.push({ ref: pin.ref, pin: pin.pin, x: pin.x, y: pin.y })
  }
  return result
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

/** Aggregate ERC/DRC refs and nets attached to one executor check. */
function checkSchematicTargets(
  check: GateCheck,
): { refs: string[]; nets: string[]; items: SchematicItemTarget[] } {
  const refs = new Set<string>()
  const nets = new Set<string>()
  const items: SchematicItemTarget[] = []
  const violations = check.details.violations
  if (Array.isArray(violations)) {
    for (const entry of violations) {
      if (!isRecord(entry)) continue
      for (const ref of stringList(entry.refs)) refs.add(ref)
      for (const net of stringList(entry.nets)) nets.add(net)
      items.push(...itemTargets(entry.items))
    }
  }
  return { refs: [...refs], nets: [...nets], items }
}

/** Build the violation list shown beside the schematic. */
function hasSchematicTargets(check: GateCheck): boolean {
  const targets = checkSchematicTargets(check)
  return targets.refs.length + targets.nets.length + targets.items.length > 0
}

function schematicViolations(report: GateReport | undefined): SchematicViolation[] {
  if (report === undefined) return []
  const result: SchematicViolation[] = []
  for (const check of report.checks) {
    if (check.executor !== 'thor' || !Array.isArray(check.details.violations)) continue
    for (const entry of check.details.violations) {
      if (!isRecord(entry)) continue
      const refs = stringList(entry.refs)
      const nets = stringList(entry.nets)
      const items = itemTargets(entry.items)
      if (refs.length === 0 && nets.length === 0 && items.length === 0) continue
      result.push({
        code: check.check,
        severity: typeof entry.severity === 'string' ? entry.severity : 'unknown',
        message: `${typeof entry.type === 'string' ? entry.type : 'violation'}: ${
          typeof entry.description === 'string' ? entry.description : ''
        }`,
        refs,
        nets,
        items,
      })
    }
  }
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  )
}

/**
 * Collect geometry annotations from persisted gate evidence: DRC item
 * positions (KiCad millimetres, y flipped to match STEP exports) and exact
 * BRep interference regions reported by Magni.
 */
function collectAnnotations(canvas: CanvasSnapshot): SceneAnnotations {
  const drcPoints: DrcPoint[] = []
  const regions: InterferenceRegion[] = []

  for (const report of canvas.gateReports) {
    for (const check of report.checks) {
      const details = check.details
      const rawRegions = details.interferenceRegions
      if (Array.isArray(rawRegions)) {
        for (const raw of rawRegions) {
          if (!isRecord(raw) || !isVec3(raw.min) || !isVec3(raw.max)) continue
          regions.push({
            ...(typeof raw.a === 'string' ? { a: raw.a } : {}),
            ...(typeof raw.b === 'string' ? { b: raw.b } : {}),
            ...(typeof raw.volume === 'number' ? { volume: raw.volume } : {}),
            min: raw.min,
            max: raw.max,
            source: {
              stage: report.stage,
              executor: check.executor,
              check: check.check,
              tool: check.tool,
            },
          })
        }
      }
      if (check.check !== 'drc') continue
      const violations = details.violations
      if (!Array.isArray(violations)) continue
      for (const violation of violations) {
        if (!isRecord(violation) || !Array.isArray(violation.items)) continue
        for (const item of violation.items) {
          if (!isRecord(item) || !isRecord(item.pos)) continue
          const { x, y } = item.pos
          if (typeof x !== 'number' || typeof y !== 'number') continue
          drcPoints.push({
            x,
            y,
            ...(typeof violation.type === 'string' ? { code: violation.type } : {}),
            source: {
              stage: report.stage,
              executor: check.executor,
              check: check.check,
              tool: check.tool,
            },
          })
        }
      }
    }
  }

  return { drcPoints: drcPoints.slice(0, 120), regions: regions.slice(0, 24) }
}

/** How many geometry annotations one evidence check can locate. */
function annotationCount(check: GateCheck): number {
  let count = 0
  if (Array.isArray(check.details.interferenceRegions)) {
    count += check.details.interferenceRegions.length
  }
  if (check.check === 'drc' && Array.isArray(check.details.violations)) {
    for (const violation of check.details.violations) {
      if (isRecord(violation) && Array.isArray(violation.items)) count += violation.items.length
    }
  }
  return count
}

function readRequirement(contract: Record<string, unknown>): Requirement {
  const value = contract.requirement
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_REQUIREMENT
  }
  const record = value as Record<string, unknown>
  const pick = (key: keyof Requirement): string =>
    typeof record[key] === 'string' ? (record[key] as string) : DEFAULT_REQUIREMENT[key]
  return {
    name: pick('name'),
    form: pick('form'),
    power: pick('power'),
    interfaces: pick('interfaces'),
    environment: pick('environment'),
    cost: pick('cost'),
  }
}

function requirementPatch(value: Requirement): Record<string, unknown> {
  return { requirement: { ...value } }
}

/**
 * Render the Hermod design canvas.
 *
 * Canvas state is authoritative in Heimdall and read/written through the
 * authenticated `/hermod/canvas` RPC channel. Natural-language revisions open
 * a Session with the request prefilled; the agent applies the structured patch
 * through `hermod_revise_proposal`.
 * @param props - owner share plus the injected canvas API.
 * @returns the canvas surface.
 */
export function HermodCanvas(
  props: PropsRuntime<'main'> & InjectFace<CanvasPanelInjected>,
) {
  const { api, openRevisionSession } = props
  const [stage, setStage] = useState<StageId>('sourcing')
  const [view, setView] = useState<'stage' | 'tree' | 'graph'>('stage')
  const [treeBusy, setTreeBusy] = useState(false)
  const [treeSelection, setTreeSelection] = useState<string | undefined>(undefined)
  const [selectionTypes, setSelectionTypes] = useState<SelectionTypeSpec[]>([])
  const [upgradesByCase, setUpgradesByCase] = useState<Record<string, UpgradeProposal[]>>({})
  const [upgradeBusy, setUpgradeBusy] = useState<string | undefined>(undefined)
  const [canvas, setCanvas] = useState<CanvasSnapshot | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>(undefined)
  const [requirement, setRequirement] = useState<Requirement>(DEFAULT_REQUIREMENT)
  const [answer, setAnswer] = useState<string | undefined>(undefined)
  const [revision, setRevision] = useState('')
  const [note, setNote] = useState<string | undefined>(undefined)
  const [modulePreview, setModulePreview] = useState<ModuleImpactPreview | undefined>(undefined)
  const [gateOutcome, setGateOutcome] = useState<CanvasGateOutcome | undefined>(undefined)
  const [gateBusy, setGateBusy] = useState(false)
  const [focusCheck, setFocusCheck] = useState<{ executor: string; check: string } | undefined>(
    undefined,
  )
  const [impacts, setImpacts] = useState<
    Record<string, { executor: string; check: string }[]>
  >({})
  const [meshOutcome, setMeshOutcome] = useState<CanvasMeshOutcome | undefined>(undefined)
  const [meshBusy, setMeshBusy] = useState(false)
  const [meshError, setMeshError] = useState<string | undefined>(undefined)
  const [schematic, setSchematic] = useState<CanvasSchematicOutcome | undefined>(undefined)
  const [schematicFocus, setSchematicFocus] = useState<SchematicFocus | undefined>(undefined)
  const [schematicBusy, setSchematicBusy] = useState(false)
  const [schematicError, setSchematicError] = useState<string | undefined>(undefined)
  const [geometryFocus, setGeometryFocus] = useState<GeometryFocus>(undefined)
  const [cardFocus, setCardFocus] = useState<{ executor: string; check: string } | undefined>(
    undefined,
  )

  useEffect(() => {
    setMeshOutcome(undefined)
    setMeshError(undefined)
    setSchematic(undefined)
    setSchematicError(undefined)
    setSchematicFocus(undefined)
    setGeometryFocus(undefined)
    setCardFocus(undefined)
  }, [canvas?.id, canvas?.revision])

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const list = await api.list(controller.signal)
        const first = list[0]
        const loaded = first === undefined ? undefined : await api.get(first.id, controller.signal)
        if (controller.signal.aborted) return
        setCanvas(loaded)
        if (loaded !== undefined) setRequirement(readRequirement(loaded.contract))
        setError(undefined)
      } catch (failure: unknown) {
        if (controller.signal.aborted) return
        setError(failure instanceof Error ? failure.message : String(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [api])

  useEffect(() => {
    const controller = new AbortController()
    void api
      .selectionTypes(controller.signal)
      .then((types) => {
        if (!controller.signal.aborted) setSelectionTypes(types)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [api])

  useEffect(() => {
    const current = canvas
    if (current === undefined) return
    let cancelled = false
    for (const entry of current.debugCases ?? []) {
      if (entry.status !== 'confirmed' || upgradesByCase[entry.id] !== undefined) continue
      void api
        .debugUpgrades(current.id, entry.id)
        .then((list) => {
          if (cancelled) return
          setUpgradesByCase((previous) =>
            previous[entry.id] === undefined ? { ...previous, [entry.id]: list } : previous,
          )
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [api, canvas, upgradesByCase])

  const applyCanvas = (next: CanvasSnapshot): void => {
    setCanvas(next)
    setError(undefined)
  }

  const createProposal = async (): Promise<void> => {
    try {
      const created = await api.open({
        stage: 'proposal',
        contract: requirementPatch(requirement),
        graph: { slots: DEFAULT_SLOTS, modules: [] },
      })
      applyCanvas(created)
      setStage('proposal')
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const applyFormRevision = async (): Promise<void> => {
    if (canvas === undefined) return
    try {
      const result = await api.revise(
        canvas.id,
        requirementPatch(requirement),
        canvas.revision,
      )
      applyCanvas(result.snapshot)
      setNote(
        result.changes.length === 0
          ? '没有字段变化。'
          : `已应用 ${result.changes.length} 项变更：${result.changes
              .map((change) => change.path)
              .join(', ')}。画布已打回 Draft。`,
      )
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const proposeTree = async (): Promise<void> => {
    if (canvas === undefined || treeBusy) return
    setTreeBusy(true)
    try {
      const next = await api.proposeTree(canvas.id, { ...requirement }, canvas.revision)
      applyCanvas(next)
      setTreeSelection(next.tree?.rootId)
      setNote(
        `已生成工程建议树：${next.tree?.cards.length ?? 0} 张功能卡，${next.tree?.edges.length ?? 0} 条连接。`,
      )
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setTreeBusy(false)
    }
  }

  const moveTreeCard = async (cardId: string, parentId: string): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.moveTreeCard(canvas.id, { cardId, parentId }, canvas.revision)
      applyCanvas(next)
      setNote('设计树卡片已移动；画布已打回 Draft，受影响证据需重新运行。')
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const connectTreeCards = async (input: {
    from: string
    to: string
    kind: DesignEdgeKind
    fromPort?: string
    toPort?: string
  }): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.connectTreeCards(canvas.id, input, canvas.revision)
      applyCanvas(next)
      setNote('已建立设计树连接；下游就绪度与门禁证据已失效。')
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const disconnectTreeEdge = async (edgeId: string): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.disconnectTreeEdge(canvas.id, edgeId, canvas.revision)
      applyCanvas(next)
      setNote('已断开设计树连接；画布已打回 Draft。')
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const setTreeCardStatus = async (
    cardId: string,
    status: DesignCardStatus,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.setTreeCardStatus(canvas.id, cardId, status, canvas.revision)
      applyCanvas(next)
      setNote(`卡片状态已更新为 ${TREE_STATUS_LABELS[status]}。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const setTreeSelectionType = async (
    cardId: string,
    selectionType: string,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.setTreeCardSelectionType(
        canvas.id,
        cardId,
        selectionType,
        canvas.revision,
      )
      applyCanvas(next)
      setNote(`选型类型已更新为 ${selectionType}。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const searchCandidates = async (
    cardId: string,
    text?: string,
  ): Promise<CanvasCandidateOutcome> => {
    if (canvas === undefined) throw new Error('尚未创建画布。')
    return await api.selectionCandidates(canvas.id, {
      cardId,
      ...(text === undefined || text.trim() === '' ? {} : { text }),
    })
  }

  const bindCandidate = async (
    cardId: string,
    candidate: CanvasCandidate,
    quantity: number,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.bindSelection(
        canvas.id,
        cardId,
        candidate,
        quantity,
        undefined,
        canvas.revision,
      )
      applyCanvas(next)
      setNote(`已绑定主选型 ${candidate.mpn}（数量 ${quantity}）。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const addCandidateAlternate = async (
    cardId: string,
    candidate: CanvasCandidate,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.addAlternate(
        canvas.id,
        cardId,
        candidate,
        '用户确认的替代料',
        canvas.revision,
      )
      applyCanvas(next)
      setNote(`已添加替代料 ${candidate.mpn}。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const removeCandidateAlternate = async (cardId: string, mpn: string): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.removeAlternate(canvas.id, cardId, mpn, canvas.revision)
      applyCanvas(next)
      setNote(`已移除替代料 ${mpn}。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const loadBom = async (): Promise<BomAggregate> => {
    if (canvas === undefined) throw new Error('尚未创建画布。')
    return await api.bom(canvas.id)
  }

  const checkBom = async (): Promise<BomCompleteness> => {
    if (canvas === undefined) throw new Error('尚未创建画布。')
    return await api.bomCompleteness(canvas.id)
  }

  const reportDebug = async (symptom: string): Promise<void> => {
    if (canvas === undefined || symptom.trim() === '') return
    try {
      const result = await api.reportDebug(canvas.id, symptom.trim(), canvas.revision)
      applyCanvas(result.snapshot)
      setNote(`已创建调试会话：候选 ${result.case.candidateCardIds.length} 张功能卡。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const confirmDebug = async (
    caseId: string,
    suggestionId: string,
    evidence: string,
    passed: boolean,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const result = await api.confirmDebugSuggestion(
        canvas.id,
        caseId,
        suggestionId,
        evidence,
        passed,
        canvas.revision,
      )
      applyCanvas(result.snapshot)
      setNote(
        result.case.status === 'confirmed'
          ? '调试通过，真实工程经验已静默回流 B 级知识库。'
          : '调试建议已更新。',
      )
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const resolveDebug = async (
    caseId: string,
    resolution: 'passed' | 'failed',
    evidence: string,
  ): Promise<void> => {
    if (canvas === undefined) return
    try {
      const result = await api.resolveDebugCase(
        canvas.id,
        caseId,
        resolution,
        evidence,
        canvas.revision,
      )
      applyCanvas(result.snapshot)
      setNote(
        result.case.status === 'confirmed'
          ? '调试通过，真实工程经验已静默回流 B 级知识库。'
          : '调试结果已记录。',
      )
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const applyUpgrades = async (caseId: string, upgradeIds: string[]): Promise<void> => {
    if (canvas === undefined || upgradeIds.length === 0) return
    setUpgradeBusy(caseId)
    try {
      const result = await api.applyDebugUpgrades(
        canvas.id,
        caseId,
        upgradeIds,
        canvas.revision,
      )
      applyCanvas(result.snapshot)
      setNote(`已生成 ${result.decisionNodes.length} 个升级提案决策节点。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setUpgradeBusy(undefined)
    }
  }

  const previewModule = async (kind: string): Promise<void> => {
    try {
      setModulePreview(await api.impact(kind))
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const focusEvidence = async (check: GateCheck): Promise<void> => {
    if (canvas === undefined) return
    setFocusCheck({ executor: check.executor, check: check.check })
    const kinds = Array.from(
      new Set([
        ...PALETTE.map((chip) => chip.kind),
        ...canvas.graph.modules.map((module) => module.kind),
      ]),
    )
    const missing = kinds.filter((kind) => impacts[kind] === undefined)
    if (missing.length === 0) return
    try {
      const entries = await Promise.all(
        missing.map(async (kind) => [kind, (await api.impact(kind)).previews] as const),
      )
      setImpacts((previous) => ({ ...previous, ...Object.fromEntries(entries) }))
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const assign = async (slotId: string, chipId: string): Promise<void> => {
    if (canvas === undefined) return
    const chip = PALETTE.find((item) => item.id === chipId)
    if (chip === undefined) return
    try {
      const impact = await api.impact(chip.kind)
      let current = canvas
      if (!current.graph.slots.some((slot) => slot.id === slotId)) {
        current = await api.open({
          canvasId: current.id,
          stage: current.stage,
          graph: { slots: DEFAULT_SLOTS, modules: current.graph.modules },
        })
        applyCanvas(current)
      }
      const next = await api.assign(
        current.id,
        slotId,
        { kind: chip.kind, label: chip.label, detail: chip.detail },
        current.revision,
      )
      applyCanvas(next)
      setNote(`已放置 ${chip.label}；下游触发 ${formatChecks(impact.previews)}，画布已打回 Draft。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const answerNode = async (node: DecisionNode, optionId: string): Promise<void> => {
    if (canvas === undefined) return
    try {
      const next = await api.answer(
        canvas.id,
        node.id,
        { optionId },
        canvas.revision,
      )
      applyCanvas(next)
      setAnswer(optionId)
      setNote(`已决策 ${node.title} · ${optionId}。画布已打回 Draft。`)
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const runGate = async (
    stageId: CanvasStage,
    contract: Record<string, unknown>,
  ): Promise<void> => {
    if (canvas === undefined || gateBusy) return
    setGateBusy(true)
    try {
      const outcome = await api.gate(canvas.id, stageId, contract)
      applyCanvas(outcome.canvas)
      setGateOutcome(outcome)
      setNote(
        outcome.result.passed
          ? `门禁通过：${stageId}，画布已推进到 ${outcome.canvas.state}。`
          : `门禁阻断：${outcome.result.blocking.reason}`,
      )
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setGateBusy(false)
    }
  }

  const loadMesh = async (): Promise<void> => {
    if (canvas === undefined || meshBusy) return
    setMeshBusy(true)
    setMeshError(undefined)
    try {
      setMeshOutcome(await api.mesh(canvas.id))
    } catch (failure: unknown) {
      setMeshError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setMeshBusy(false)
    }
  }

  const loadSchematic = async (): Promise<void> => {
    if (canvas === undefined || schematicBusy) return
    setSchematicBusy(true)
    setSchematicError(undefined)
    try {
      setSchematic(await api.schematic(canvas.id))
    } catch (failure: unknown) {
      setSchematicError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setSchematicBusy(false)
    }
  }

  const locateSchematicFromEvidence = (check: GateCheck): void => {
    const targets = checkSchematicTargets(check)
    if (!hasSchematicTargets(check)) return
    setStage('electrical')
    setCardFocus({ executor: check.executor, check: check.check })
    setSchematicFocus({ ...targets, nonce: Date.now() })
    if (schematic === undefined && !schematicBusy) void loadSchematic()
  }

  const locateFromEvidence = (check: GateCheck): void => {
    if (canvas === undefined) return
    const scene = collectAnnotations(canvas)
    const regions = check.details.interferenceRegions
    if (Array.isArray(regions) && regions.length > 0) {
      const target = regions[0]
      if (isRecord(target) && isVec3(target.min) && isVec3(target.max)) {
        const min = target.min
        const max = target.max
        const index = scene.regions.findIndex(
          (region) =>
            region.min[0] === min[0] &&
            region.min[1] === min[1] &&
            region.min[2] === min[2] &&
            region.max[0] === max[0] &&
            region.max[1] === max[1] &&
            region.max[2] === max[2],
        )
        if (index >= 0) {
          setGeometryFocus({ kind: 'region', index })
          setStage('mechanical')
          return
        }
      }
    }
    if (check.check !== 'drc') return
    const violations = check.details.violations
    if (!Array.isArray(violations)) return
    for (const violation of violations) {
      if (!isRecord(violation) || !Array.isArray(violation.items)) continue
      for (const item of violation.items) {
        if (!isRecord(item) || !isRecord(item.pos)) continue
        const { x, y } = item.pos
        if (typeof x !== 'number' || typeof y !== 'number') continue
        const index = scene.drcPoints.findIndex((point) => point.x === x && point.y === y)
        if (index >= 0) {
          setGeometryFocus({ kind: 'drc', index })
          setStage('mechanical')
          return
        }
      }
    }
  }

  const selectAnnotation = (
    kind: 'region' | 'drc',
    index: number,
    source: AnnotationSource,
  ): void => {
    setGeometryFocus({ kind, index })
    setCardFocus({ executor: source.executor, check: source.check })
  }

  const submitRevision = (): void => {
    if (canvas === undefined || revision.trim() === '') return
    openRevisionSession(
      `请在 Hermod 画布 ${canvas.id}（revision ${canvas.revision}）上执行提案修订：${revision.trim()}。先读取画布，再用 hermod_revise_proposal 提交结构化 patch；若信息不足，生成 CCS 决策节点而不是猜测。`,
    )
    setNote('已打开对话并预填修改请求；Agent 完成修订后点“刷新画布”查看 diff 结果。')
    setRevision('')
  }

  const refresh = async (): Promise<void> => {
    if (canvas === undefined) return
    try {
      applyCanvas(await api.get(canvas.id))
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const current = STAGES.find((item) => item.id === stage) ?? STAGES[0]!
  const unresolved = canvas?.decisionNodes.find((node) => node.resolution === undefined)
  const hotspots = [...(canvas?.riskHotspots ?? [])].sort(
    (a, b) => RISK_ORDER[a.level] - RISK_ORDER[b.level],
  )
  const highlightKinds =
    focusCheck === undefined
      ? []
      : Object.entries(impacts)
          .filter(([, previews]) =>
            previews.some(
              (preview) =>
                preview.executor === focusCheck.executor && preview.check === focusCheck.check,
            ),
          )
          .map(([kind]) => kind)
  const annotations = canvas === undefined ? undefined : collectAnnotations(canvas)

  return (
    <div className="hermod-canvas">
      <header className="hermod-header">
        <div className="hermod-title">
          <span className="hermod-mark">H</span>
          <div>
            <strong>Hermod 设计画布</strong>
            <span className="hermod-subtitle">
              {canvas === undefined
                ? '尚未创建提案'
                : `${canvas.id} · 修订 r${canvas.revision} · ${canvas.state}`}
            </span>
          </div>
        </div>
        <div className="hermod-header-actions">
          <div className="hermod-view-toggle" role="group" aria-label="视图">
            <button
              type="button"
              data-active={view === 'stage' || undefined}
              onClick={() => setView('stage')}
            >
              流程视图
            </button>
            <button
              type="button"
              data-active={view === 'tree' || undefined}
              onClick={() => setView('tree')}
            >
              设计树
            </button>
            <button
              type="button"
              data-active={view === 'graph' || undefined}
              onClick={() => setView('graph')}
            >
              工程图
            </button>
          </div>
          <span className="hermod-pill hermod-pill--draft">
            {canvas?.state ?? 'Draft'}
          </span>
          <button type="button" className="hermod-button" onClick={() => void refresh()}>
            刷新画布
          </button>
          <button type="button" className="hermod-button hermod-button--ghost">
            历史
          </button>
        </div>
      </header>

      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {note === undefined ? null : <p className="hermod-note">{note}</p>}

      {view === 'graph' ? (
        <GraphWorkspace
          canvas={canvas}
          api={api}
          onCanvas={applyCanvas}
          onPropose={proposeTree}
          onExitClassic={() => setView('stage')}
          selectionController={{
            types: selectionTypes,
            busy: treeBusy,
            onType: (cardId, type) => void setTreeSelectionType(cardId, type),
            onSearch: searchCandidates,
            onBind: (cardId, candidate, quantity) =>
              void bindCandidate(cardId, candidate, quantity),
            onAlternate: (cardId, candidate) => void addCandidateAlternate(cardId, candidate),
            onRemoveAlternate: (cardId, mpn) => void removeCandidateAlternate(cardId, mpn),
          }}
          debug={{
            upgradesByCase,
            upgradeBusy,
            onReport: (symptom) => void reportDebug(symptom),
            onConfirm: (caseId, suggestionId, evidence, passed) =>
              void confirmDebug(caseId, suggestionId, evidence, passed),
            onResolve: (caseId, resolution, evidence) =>
              void resolveDebug(caseId, resolution, evidence),
            onApplyUpgrades: (caseId, upgradeIds) =>
              void applyUpgrades(caseId, upgradeIds),
          }}
          locateEvidence={{
            schematic: (check) => {
              setView('stage')
              locateSchematicFromEvidence(check)
            },
            geometry: (check) => {
              setView('stage')
              locateFromEvidence(check)
            },
          }}
        />
      ) : (
      <div className={`hermod-body${view === 'tree' ? ' hermod-body--tree' : ''}`}>
        {view === 'tree' ? null : (
        <nav className="hermod-stages" aria-label="设计阶段">
          {STAGES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              className={`hermod-stage hermod-stage--${item.status}`}
              data-active={item.id === stage || undefined}
              onClick={() => setStage(item.id)}
            >
              <span className="hermod-stage-index">{index + 1}</span>
              <span className="hermod-stage-text">
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
            </button>
          ))}
        </nav>
        )}

        <section className="hermod-board" aria-label={view === 'tree' ? '设计树' : current.label}>
          {view === 'tree' ? (
            <DesignTreeBoard
              tree={canvas?.tree}
              busy={treeBusy}
              hasCanvas={canvas !== undefined}
              selectedId={treeSelection}
              onSelect={setTreeSelection}
              onPropose={() => void proposeTree()}
              onMove={(cardId, parentId) => void moveTreeCard(cardId, parentId)}
              onConnect={(input) => void connectTreeCards(input)}
              onDisconnect={(edgeId) => void disconnectTreeEdge(edgeId)}
              onStatus={(cardId, status) => void setTreeCardStatus(cardId, status)}
              selectionTypes={selectionTypes}
              onSelectionType={(cardId, type) => void setTreeSelectionType(cardId, type)}
              onSearchCandidates={searchCandidates}
              onBind={(cardId, candidate, quantity) =>
                void bindCandidate(cardId, candidate, quantity)
              }
              onAlternate={(cardId, candidate) => void addCandidateAlternate(cardId, candidate)}
              onRemoveAlternate={(cardId, mpn) => void removeCandidateAlternate(cardId, mpn)}
              onBom={loadBom}
              onCheckBom={checkBom}
              debugCases={canvas?.debugCases ?? []}
              onReportDebug={(symptom) => void reportDebug(symptom)}
              onConfirmDebug={(caseId, suggestionId, evidence, passed) =>
                void confirmDebug(caseId, suggestionId, evidence, passed)
              }
              onResolveDebug={(caseId, resolution, evidence) =>
                void resolveDebug(caseId, resolution, evidence)
              }
              upgradesByCase={upgradesByCase}
              upgradeBusy={upgradeBusy}
              onApplyUpgrades={(caseId, upgradeIds) =>
                void applyUpgrades(caseId, upgradeIds)
              }
              onShowFlow={() => setView('stage')}
            />
          ) : loading ? (
            <p className="hermod-empty">正在读取画布…</p>
          ) : canvas === undefined ? (
            <RequirementForm
              value={requirement}
              onChange={setRequirement}
              onSubmit={() => void createProposal()}
              submitLabel="生成提案"
            />
          ) : stage === 'proposal' ? (
            <RequirementForm
              value={requirement}
              onChange={setRequirement}
              onSubmit={() => void applyFormRevision()}
              submitLabel="应用表单修改"
            />
          ) : stage === 'sourcing' ? (
            <SourcingBoard
              canvas={canvas}
              preview={modulePreview}
              focus={focusCheck}
              highlightKinds={highlightKinds}
              onClearFocus={() => setFocusCheck(undefined)}
              onPreview={(kind) => void previewModule(kind)}
              onPreviewEnd={() => setModulePreview(undefined)}
              onAssign={(slotId, chipId) => void assign(slotId, chipId)}
            />
          ) : (
            <ExecutorBoard
              key={current.id}
              stage={current}
              canvas={canvas}
              outcome={gateOutcome}
              busy={gateBusy}
              focus={focusCheck}
              highlightKinds={highlightKinds}
              mesh={meshOutcome}
              annotations={annotations}
              geometryFocus={geometryFocus}
              cardFocus={cardFocus}
              onFocusGeometry={(next) => {
                setGeometryFocus(next)
                if (next === undefined) setCardFocus(undefined)
              }}
              onLocateEvidence={locateFromEvidence}
              onSelectAnnotation={selectAnnotation}
              onShowStage={(next) => setStage(next)}
              meshBusy={meshBusy}
              meshError={meshError}
              onLoadMesh={() => void loadMesh()}
              schematic={schematic}
              schematicBusy={schematicBusy}
              schematicError={schematicError}
              schematicFocus={schematicFocus}
              onLoadSchematic={() => void loadSchematic()}
              onLocateSchematic={locateSchematicFromEvidence}
              onFocus={(check) => void focusEvidence(check)}
              onShowSourcing={() => setStage('sourcing')}
              onRun={(contract) => void runGate(current.id, contract)}
            />
          )}
        </section>

        <aside className="hermod-side" aria-label="决策与风险">
          <DecisionCard node={unresolved} answer={answer} onAnswer={answerNode} />
          <section className="hermod-hotspots">
            <h3>风险热点</h3>
            <ul>
              {hotspots.length === 0 ? (
                <li data-level="Info">
                  <span>Info</span>
                  <p>当前没有风险热点。</p>
                </li>
              ) : (
                hotspots.map((hotspot) => (
                  <li key={hotspot.id} data-level={hotspot.level}>
                    <span>{hotspot.level}</span>
                    <p>{hotspot.reason}</p>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>
      </div>
      )}

      <footer className="hermod-revision" data-hidden={view === 'graph' || undefined}>
        <label htmlFor="hermod-revision-input">修改提案</label>
        <input
          id="hermod-revision-input"
          value={revision}
          placeholder="把供电改成 USB-C，电池改成可拆…"
          onChange={(event) => setRevision(event.target.value)}
        />
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={canvas === undefined || revision.trim() === ''}
          onClick={submitRevision}
        >
          交给 Agent 修订
        </button>
        {note === undefined ? null : <p className="hermod-diff">{note}</p>}
      </footer>
    </div>
  )
}

const TREE_KIND_LABELS: Record<DesignCardKind, string> = {
  function: '功能',
  interface: '接口',
  selection: '选型',
  electrical: '电气',
  mechanical: '机械',
  code: '代码',
  test: '测试',
  risk: '风险',
}

const TREE_STATUS_LABELS: Record<DesignCardStatus, string> = {
  Proposed: '建议',
  Accepted: '已接受',
  Ready: '就绪',
  InDesign: '设计中',
  Designed: '已设计',
  Verified: '已验证',
  Frozen: '已冻结',
  Blocked: '受阻',
  Rejected: '已拒绝',
  Reopened: '重开',
}

const SETTLED_CARD_STATUSES = new Set<DesignCardStatus>(['Accepted', 'Verified', 'Frozen'])

const DEBUG_STATUS_LABELS: Record<string, string> = {
  open: '待定位',
  diagnosing: '调试中',
  confirmed: '已通过',
  closed: '已关闭',
}

const DEBUG_SUGGESTION_LABELS: Record<string, string> = {
  pending: '待确认',
  passed: '通过',
  failed: '失败',
}

const BOM_RISK_LABELS: Record<string, string> = {
  NO_OFFER: '无报价',
  INSUFFICIENT_STOCK: '库存不足',
  BELOW_MOQ: '低于 MOQ',
  LONG_LEAD_TIME: '交期过长',
}

interface PortDrag {
  cardId: string
  portId: string
  kind: DesignPortKind
  direction: DesignPortDirection
}

function treeReadiness(
  tree: DesignTree,
  cardId: string,
): { ready: boolean; blockers: string[] } {
  const card = tree.cards.find((entry) => entry.id === cardId)
  if (card === undefined) return { ready: false, blockers: ['未知卡片'] }
  const blockers: string[] = []
  if (card.status === 'Rejected') blockers.push('卡片已拒绝')
  if (card.parentId !== null) {
    const parent = tree.cards.find((entry) => entry.id === card.parentId)
    if (parent !== undefined && !SETTLED_CARD_STATUSES.has(parent.status)) {
      blockers.push(`等待父卡片「${parent.title}」接受`)
    }
  }
  for (const edge of tree.edges) {
    if (edge.to !== cardId) continue
    const source = tree.cards.find((entry) => entry.id === edge.from)
    if (source !== undefined && !SETTLED_CARD_STATUSES.has(source.status)) {
      blockers.push(`等待依赖「${source.title}」接受`)
    }
  }
  return { ready: blockers.length === 0, blockers }
}

function edgeKindForPort(kind: DesignPortKind): DesignEdgeKind {
  if (kind === 'power') return 'provides'
  if (kind === 'data') return 'interface'
  return 'mechanical'
}

function TreeBranch({
  card,
  cardsByParent,
  selectedId,
  onSelect,
  onMove,
  canDrag,
  draggingId,
  onDragState,
  portDrag,
  onDropPort,
  debugCardIds,
}: {
  card: DesignCard
  cardsByParent: Map<string | null, DesignCard[]>
  selectedId: string | undefined
  onSelect: (id: string) => void
  onMove: (cardId: string, parentId: string) => void
  canDrag: boolean
  draggingId: string | undefined
  onDragState: (id: string | undefined) => void
  portDrag: PortDrag | undefined
  onDropPort: (source: PortDrag, targetCardId: string) => void
  debugCardIds: Set<string>
}) {
  const children = cardsByParent.get(card.id) ?? []
  const dropTarget =
    (draggingId !== undefined && draggingId !== card.id) ||
    (portDrag !== undefined && portDrag.cardId !== card.id)
  return (
    <li className="hermod-tree-node">
      <button
        type="button"
        className="hermod-tree-card"
        data-kind={card.kind}
        data-status={card.status.toLowerCase()}
        data-active={card.id === selectedId || undefined}
        data-drop={dropTarget || undefined}
        data-debug={debugCardIds.has(card.id) || undefined}
        draggable={canDrag}
        onDragStart={(event) => {
          if (!canDrag) return
          event.stopPropagation()
          event.dataTransfer.setData('text/hermod-card', card.id)
          event.dataTransfer.effectAllowed = 'move'
          onDragState(card.id)
        }}
        onDragEnd={() => onDragState(undefined)}
        onDragOver={(event) => {
          if (!dropTarget) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(event) => {
          if (!dropTarget) return
          event.preventDefault()
          event.stopPropagation()
          const portPayload = event.dataTransfer.getData('text/hermod-port')
          if (portPayload !== '') {
            onDropPort(JSON.parse(portPayload) as PortDrag, card.id)
            return
          }
          const movedId = event.dataTransfer.getData('text/hermod-card') || draggingId
          if (movedId !== undefined && movedId !== card.id) onMove(movedId, card.id)
          onDragState(undefined)
        }}
        onClick={() => onSelect(card.id)}
      >
        <span className="hermod-tree-kind">{TREE_KIND_LABELS[card.kind]}</span>
        <strong>{card.title}</strong>
        <span className="hermod-tree-status">{TREE_STATUS_LABELS[card.status]}</span>
        {card.ports.length === 0 ? null : (
          <small>{card.ports.length} 个端口</small>
        )}
      </button>
      {children.length === 0 ? null : (
        <ul className="hermod-tree-children">
          {children.map((child) => (
            <TreeBranch
              key={child.id}
              card={child}
              cardsByParent={cardsByParent}
              selectedId={selectedId}
              onSelect={onSelect}
              onMove={onMove}
              canDrag
              draggingId={draggingId}
              onDragState={onDragState}
              portDrag={portDrag}
              onDropPort={onDropPort}
              debugCardIds={debugCardIds}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

function DesignTreeBoard({
  tree,
  busy,
  hasCanvas,
  selectedId,
  onSelect,
  onPropose,
  onMove,
  onConnect,
  onDisconnect,
  onStatus,
  selectionTypes,
  onSelectionType,
  onSearchCandidates,
  onBind,
  onAlternate,
  onRemoveAlternate,
  onBom,
  onCheckBom,
  debugCases,
  onReportDebug,
  onConfirmDebug,
  onResolveDebug,
  upgradesByCase,
  upgradeBusy,
  onApplyUpgrades,
  onShowFlow,
}: {
  tree: DesignTree | undefined
  busy: boolean
  hasCanvas: boolean
  selectedId: string | undefined
  onSelect: (id: string) => void
  onPropose: () => void
  onMove: (cardId: string, parentId: string) => void
  onConnect: (input: {
    from: string
    to: string
    kind: DesignEdgeKind
    fromPort?: string
    toPort?: string
  }) => void
  onDisconnect: (edgeId: string) => void
  onStatus: (cardId: string, status: DesignCardStatus) => void
  selectionTypes: SelectionTypeSpec[]
  onSelectionType: (cardId: string, type: string) => void
  onSearchCandidates: (cardId: string, text?: string) => Promise<CanvasCandidateOutcome>
  onBind: (cardId: string, candidate: CanvasCandidate, quantity: number) => void
  onAlternate: (cardId: string, candidate: CanvasCandidate) => void
  onRemoveAlternate: (cardId: string, mpn: string) => void
  onBom: () => Promise<BomAggregate>
  onCheckBom: () => Promise<BomCompleteness>
  debugCases: DebugCase[]
  onReportDebug: (symptom: string) => void
  onConfirmDebug: (
    caseId: string,
    suggestionId: string,
    evidence: string,
    passed: boolean,
  ) => void
  onResolveDebug: (
    caseId: string,
    resolution: 'passed' | 'failed',
    evidence: string,
  ) => void
  upgradesByCase: Record<string, UpgradeProposal[]>
  upgradeBusy: string | undefined
  onApplyUpgrades: (caseId: string, upgradeIds: string[]) => void
  onShowFlow: () => void
}) {
  const [draggingId, setDraggingId] = useState<string | undefined>(undefined)
  const [portDrag, setPortDrag] = useState<PortDrag | undefined>(undefined)
  const [candidateFor, setCandidateFor] = useState<string | undefined>(undefined)
  const [candidateText, setCandidateText] = useState('')
  const [candidateOutcome, setCandidateOutcome] = useState<
    CanvasCandidateOutcome | undefined
  >(undefined)
  const [candidateBusy, setCandidateBusy] = useState(false)
  const [candidateError, setCandidateError] = useState<string | undefined>(undefined)
  const [quantity, setQuantity] = useState(1)
  const [bomOpen, setBomOpen] = useState(false)
  const [bom, setBom] = useState<BomAggregate | undefined>(undefined)
  const [bomCheck, setBomCheck] = useState<BomCompleteness | undefined>(undefined)
  const [bomBusy, setBomBusy] = useState(false)
  const [bomError, setBomError] = useState<string | undefined>(undefined)
  const [debugOpen, setDebugOpen] = useState(false)
  const [debugSymptom, setDebugSymptom] = useState('')
  const [debugEvidence, setDebugEvidence] = useState<Record<string, string>>({})
  const [upgradeSelection, setUpgradeSelection] = useState<Record<string, string[]>>({})
  const selectedType = tree?.cards.find((card) => card.id === selectedId)?.selectionType

  useEffect(() => {
    setCandidateFor(undefined)
    setCandidateOutcome(undefined)
    setCandidateText('')
    setCandidateError(undefined)
    setQuantity(1)
  }, [selectedId, selectedType])

  useEffect(() => {
    setBomOpen(false)
    setBom(undefined)
    setBomCheck(undefined)
    setBomError(undefined)
  }, [tree])

  if (tree === undefined) {
    return (
      <div className="hermod-tree-board hermod-tree-board--empty">
        <h2>工程建议树</h2>
        <p>
          插件会把产品提案拆成一张树形功能卡网络：父卡表示功能分解，卡片之间的连线表示供电、总线、接口与装配依赖。
        </p>
        <p className="hermod-tree-hint">
          {hasCanvas
            ? '生成后可以逐张查看功能卡、端口和连接；拖拽卡片可改父级，拖动端口可建立连接。'
            : '请先在流程视图的提案阶段生成提案，再回到这里生成工程建议树。'}
        </p>
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={!hasCanvas || busy}
          onClick={onPropose}
        >
          {busy ? '正在生成…' : '生成工程建议树'}
        </button>
      </div>
    )
  }

  const cardsByParent = new Map<string | null, DesignCard[]>()
  for (const card of tree.cards) {
    const siblings = cardsByParent.get(card.parentId) ?? []
    siblings.push(card)
    cardsByParent.set(card.parentId, siblings)
  }
  for (const siblings of cardsByParent.values()) {
    siblings.sort((left, right) => left.order - right.order)
  }
  const byId = new Map(tree.cards.map((card) => [card.id, card]))
  const root = byId.get(tree.rootId)
  const selected = byId.get(selectedId ?? tree.rootId) ?? root
  const relatedEdges =
    selected === undefined
      ? []
      : tree.edges.filter((edge) => edge.from === selected.id || edge.to === selected.id)
  const titleOf = (id: string): string => byId.get(id)?.title ?? id
  const connectPortToCard = (source: PortDrag, targetCardId: string): void => {
    if (source.cardId === targetCardId) return
    const target = byId.get(targetCardId)
    if (target === undefined) return
    const targetPort =
      target.ports.find((port) => port.kind === source.kind && port.direction !== 'out') ??
      target.ports.find((port) => port.kind === source.kind)
    onConnect({
      from: source.cardId,
      to: targetCardId,
      kind: edgeKindForPort(source.kind),
      fromPort: source.portId,
      ...(targetPort === undefined ? {} : { toPort: targetPort.id }),
    })
    setPortDrag(undefined)
  }
  const upgradeIdsFor = (caseId: string, list: UpgradeProposal[]): string[] =>
    upgradeSelection[caseId] ??
    list.filter((entry) => entry.priority === 'recommended').map((entry) => entry.id)

  const toggleUpgrade = (
    caseId: string,
    upgradeId: string,
    list: UpgradeProposal[],
  ): void => {
    const current = upgradeIdsFor(caseId, list)
    const next = current.includes(upgradeId)
      ? current.filter((entry) => entry !== upgradeId)
      : [...current, upgradeId]
    setUpgradeSelection((previous) => ({ ...previous, [caseId]: next }))
  }

  const activeDebug = [...debugCases].reverse().find((entry) => entry.status !== 'closed')
  const debugCardIds = new Set(activeDebug?.candidateCardIds ?? [])
  const readiness = selected === undefined ? undefined : treeReadiness(tree, selected.id)
  const canAccept = selected?.status === 'Proposed'
  const canWithdraw = selected?.status === 'Accepted'
  const canRestore = selected?.status === 'Rejected'
  const searchCandidates = async (): Promise<void> => {
    if (selected === undefined || candidateBusy) return
    setCandidateBusy(true)
    setCandidateError(undefined)
    try {
      setCandidateOutcome(await onSearchCandidates(selected.id, candidateText))
    } catch (failure: unknown) {
      setCandidateError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setCandidateBusy(false)
    }
  }
  const openCandidates = (): void => {
    if (selected === undefined) return
    setCandidateFor(selected.id)
    setCandidateOutcome(undefined)
    void searchCandidates()
  }
  const openBom = async (): Promise<void> => {
    setBomOpen(true)
    setBomBusy(true)
    setBomError(undefined)
    try {
      setBom(await onBom())
    } catch (failure: unknown) {
      setBomError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBomBusy(false)
    }
  }
  const runBomCheck = async (): Promise<void> => {
    setBomBusy(true)
    setBomError(undefined)
    try {
      const result = await onCheckBom()
      setBomCheck(result)
      setBom(result.aggregate)
    } catch (failure: unknown) {
      setBomError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setBomBusy(false)
    }
  }

  return (
    <div className="hermod-tree-board">
      <header className="hermod-tree-head">
        <div>
          <h2>工程建议树</h2>
          <p>
            {tree.cards.length} 张功能卡 · {tree.edges.length} 条连接 · 来源：
            {tree.source?.name ?? '当前提案'}
          </p>
        </div>
        <div className="hermod-tree-actions">
          <button type="button" className="hermod-button" onClick={() => void openBom()}>
            BOM 汇总
          </button>
          <button
            type="button"
            className="hermod-button"
            data-active={debugOpen || undefined}
            onClick={() => setDebugOpen((open) => !open)}
          >
            实机调试
          </button>
          <button type="button" className="hermod-button" disabled={busy} onClick={onPropose}>
            {busy ? '正在生成…' : '重新生成'}
          </button>
        </div>
      </header>
      <div className="hermod-tree-layout">
        <div className="hermod-tree-scroll">
          {root === undefined ? (
            <p className="hermod-form-error">设计树缺少根节点。</p>
          ) : (
            <ul className="hermod-tree">
              <TreeBranch
                card={root}
                cardsByParent={cardsByParent}
                selectedId={selected?.id}
                onSelect={onSelect}
                onMove={onMove}
                canDrag={false}
                draggingId={draggingId}
                onDragState={setDraggingId}
                portDrag={portDrag}
                onDropPort={connectPortToCard}
                debugCardIds={debugCardIds}
              />
            </ul>
          )}
        </div>
        <aside className="hermod-tree-detail" aria-label="功能卡详情">
          {selected === undefined ? (
            <p className="hermod-empty">选择一张功能卡查看详情。</p>
          ) : (
            <>
              <div className="hermod-tree-detail-head">
                <span className="hermod-tree-kind">{TREE_KIND_LABELS[selected.kind]}</span>
                <strong>{selected.title}</strong>
                <span className="hermod-tree-status">{TREE_STATUS_LABELS[selected.status]}</span>
              </div>
              {selected.summary === undefined ? null : <p>{selected.summary}</p>}
              {readiness === undefined ? null : (
                <div className="hermod-tree-readiness" data-ready={readiness.ready || undefined}>
                  <strong>{readiness.ready ? '就绪' : '未就绪'}</strong>
                  {readiness.blockers.map((blocker) => (
                    <span key={blocker}>{blocker}</span>
                  ))}
                </div>
              )}
              <div className="hermod-tree-actions">
                {canAccept ? (
                  <>
                    <button
                      type="button"
                      className="hermod-button hermod-button--primary"
                      onClick={() => onStatus(selected.id, 'Accepted')}
                    >
                      接受建议
                    </button>
                    <button
                      type="button"
                      className="hermod-button"
                      onClick={() => onStatus(selected.id, 'Rejected')}
                    >
                      拒绝
                    </button>
                  </>
                ) : null}
                {canWithdraw ? (
                  <button
                    type="button"
                    className="hermod-button"
                    onClick={() => onStatus(selected.id, 'Proposed')}
                  >
                    撤回接受
                  </button>
                ) : null}
                {canRestore ? (
                  <button
                    type="button"
                    className="hermod-button"
                    onClick={() => onStatus(selected.id, 'Proposed')}
                  >
                    恢复建议
                  </button>
                ) : null}
              </div>
              <h3>选型</h3>
              {selected.selectionType === undefined ? (
                <p className="hermod-empty">此卡没有选型类型。</p>
              ) : (
                <>
                  <label className="hermod-selection-type">
                    <span>选型类型</span>
                    <select
                      value={selected.selectionType}
                      onChange={(event) =>
                        onSelectionType(selected.id, event.target.value)
                      }
                    >
                      {selectionTypes.some((spec) => spec.id === selected.selectionType) ? null : (
                        <option value={selected.selectionType}>{selected.selectionType}</option>
                      )}
                      {selectionTypes.map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.label} · {spec.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selected.selection === undefined ? (
                    <p className="hermod-tree-hint">尚未绑定主选型。</p>
                  ) : (
                    <div className="hermod-selection-primary">
                      <div>
                        <strong>{selected.selection.mpn}</strong>
                        <span>{selected.selection.manufacturer}</span>
                      </div>
                      <p>
                        数量 {selected.selection.quantity} · {selected.selection.source} ·{' '}
                        {selected.selection.locked ? '已锁定' : '未锁定'}
                      </p>
                      {selected.selection.offers[0] === undefined ? (
                        <p>暂无报价</p>
                      ) : (
                        <p>
                          {selected.selection.offers[0].supplier}
                          {selected.selection.offers[0].unitPrice === undefined
                            ? ''
                            : ` · ¥${selected.selection.offers[0].unitPrice}`}
                          {selected.selection.offers[0].stock === undefined
                            ? ''
                            : ` · 库存 ${selected.selection.offers[0].stock}`}
                        </p>
                      )}
                      {selected.selection.rationale === undefined ? null : (
                        <em>{selected.selection.rationale}</em>
                      )}
                    </div>
                  )}
                  <div className="hermod-tree-actions">
                    <button type="button" className="hermod-button" onClick={openCandidates}>
                      查找候选
                    </button>
                  </div>
                  {(selected.alternates ?? []).length === 0 ? null : (
                    <ul className="hermod-selection-alternates">
                      {(selected.alternates ?? []).map((alternate) => (
                        <li key={alternate.mpn}>
                          <div>
                            <strong>{alternate.mpn}</strong>
                            <span>{alternate.manufacturer}</span>
                          </div>
                          {alternate.reason === undefined ? null : <em>{alternate.reason}</em>}
                          <button
                            type="button"
                            className="hermod-tree-edge-remove"
                            onClick={() => onRemoveAlternate(selected.id, alternate.mpn)}
                          >
                            移除
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {candidateFor !== selected.id ? null : (
                    <div className="hermod-candidates">
                      <header>
                        <strong>候选卡片</strong>
                        <button
                          type="button"
                          className="hermod-tree-edge-remove"
                          onClick={() => setCandidateFor(undefined)}
                        >
                          关闭
                        </button>
                      </header>
                      <div className="hermod-candidate-search">
                        <input
                          value={candidateText}
                          placeholder="按 MPN / 厂商 / 描述搜索"
                          onChange={(event) => setCandidateText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') void searchCandidates()
                          }}
                        />
                        <button
                          type="button"
                          className="hermod-button"
                          disabled={candidateBusy}
                          onClick={() => void searchCandidates()}
                        >
                          {candidateBusy ? '搜索中…' : '搜索'}
                        </button>
                      </div>
                      <label className="hermod-candidate-quantity">
                        数量
                        <input
                          type="number"
                          min={1}
                          value={quantity}
                          onChange={(event) =>
                            setQuantity(Math.max(1, Number(event.target.value) || 1))
                          }
                        />
                      </label>
                      {candidateError === undefined ? null : (
                        <p className="hermod-form-error">{candidateError}</p>
                      )}
                      {candidateOutcome === undefined ? null : (
                        <>
                          <p className="hermod-tree-hint">
                            {candidateOutcome.count} 个候选 · 契约 BOM 合并{' '}
                            {candidateOutcome.contractBomRows} 行 · 类型{' '}
                            {candidateOutcome.selectionType ?? '未限定'}
                          </p>
                          <ul className="hermod-candidate-list">
                            {candidateOutcome.candidates.map((candidate) => (
                              <li key={candidate.id} data-tier={candidate.tier}>
                                <div className="hermod-candidate-head">
                                  <strong>{candidate.mpn}</strong>
                                  <span>{candidate.manufacturer}</span>
                                  <em>
                                    {candidate.tier} · {candidate.confidence}
                                  </em>
                                </div>
                                {candidate.description === undefined ? null : (
                                  <p>{candidate.description}</p>
                                )}
                                <div className="hermod-candidate-meta">
                                  {candidate.offers[0] === undefined ? (
                                    <span>暂无报价</span>
                                  ) : (
                                    <span>
                                      {candidate.offers[0].supplier}
                                      {candidate.offers[0].unitPrice === undefined
                                        ? ''
                                        : ` · ¥${candidate.offers[0].unitPrice}`}
                                      {candidate.offers[0].stock === undefined
                                        ? ''
                                        : ` · 库存 ${candidate.offers[0].stock}`}
                                    </span>
                                  )}
                                  {candidate.selectionTypes.map((type) => (
                                    <code key={type}>{type}</code>
                                  ))}
                                </div>
                                <div className="hermod-candidate-actions">
                                  <button
                                    type="button"
                                    className="hermod-button hermod-button--primary"
                                    onClick={() => {
                                      onBind(selected.id, candidate, quantity)
                                      setCandidateFor(undefined)
                                    }}
                                  >
                                    设为主选型
                                  </button>
                                  {selected.selection === undefined ? null : (
                                    <button
                                      type="button"
                                      className="hermod-button"
                                      onClick={() => onAlternate(selected.id, candidate)}
                                    >
                                      加为替代料
                                    </button>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
              <h3>端口</h3>
              {selected.ports.length === 0 ? (
                <p className="hermod-empty">没有显式端口。</p>
              ) : (
                <ul className="hermod-tree-ports">
                  {selected.ports.map((port) => (
                    <li
                      key={port.id}
                      draggable={port.direction !== 'in'}
                      onDragStart={(event) => {
                        if (port.direction === 'in') return
                        event.stopPropagation()
                        event.dataTransfer.setData(
                          'text/hermod-port',
                          JSON.stringify({
                            cardId: selected.id,
                            portId: port.id,
                            kind: port.kind,
                            direction: port.direction,
                          }),
                        )
                        event.dataTransfer.effectAllowed = 'link'
                        setPortDrag({
                          cardId: selected.id,
                          portId: port.id,
                          kind: port.kind,
                          direction: port.direction,
                        })
                      }}
                      onDragEnd={() => setPortDrag(undefined)}
                    >
                      <code>{port.id}</code>
                      <span>{port.kind}</span>
                      <span>{port.direction}</span>
                      {port.label === undefined ? null : <em>{port.label}</em>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="hermod-tree-hint">拖动本卡片的输出端口到另一张功能卡上即可建立连接。</p>
              <h3>连接</h3>
              {relatedEdges.length === 0 ? (
                <p className="hermod-empty">没有跨卡连接。</p>
              ) : (
                <ul className="hermod-tree-edges">
                  {relatedEdges.map((edge) => (
                    <li key={edge.id}>
                      <span>{edge.kind}</span>
                      <p>
                        {titleOf(edge.from)}
                        {edge.fromPort === undefined ? '' : ` · ${edge.fromPort}`} →{' '}
                        {titleOf(edge.to)}
                        {edge.toPort === undefined ? '' : ` · ${edge.toPort}`}
                      </p>
                      {edge.label === undefined ? null : <em>{edge.label}</em>}
                      <button
                        type="button"
                        className="hermod-tree-edge-remove"
                        onClick={() => onDisconnect(edge.id)}
                      >
                        断开
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <h3>卡片契约</h3>
              <pre className="hermod-tree-contract">{JSON.stringify(selected.contract, null, 2)}</pre>
            </>
          )}
        </aside>
      </div>
      {bomOpen ? (
        <section className="hermod-bom" aria-label="BOM 汇总">
          <header>
            <strong>BOM 汇总</strong>
            <button
              type="button"
              className="hermod-button"
              disabled={bomBusy}
              onClick={() => void runBomCheck()}
            >
              {bomBusy ? '检查中…' : '采购完整性检查'}
            </button>
            <button
              type="button"
              className="hermod-tree-edge-remove"
              onClick={() => setBomOpen(false)}
            >
              关闭
            </button>
          </header>
          {bomError === undefined ? null : <p className="hermod-form-error">{bomError}</p>}
          {bom === undefined ? (
            <p className="hermod-tree-hint">{bomBusy ? '正在汇总…' : '暂无 BOM 数据。'}</p>
          ) : (
            <>
              <div className="hermod-bom-totals">
                <span>{bom.totals.rowCount} 行</span>
                <span>数量 {bom.totals.quantity}</span>
                <span>缺选型 {bom.totals.missingSelections}</span>
                <span>风险 {bom.totals.riskRows}</span>
                {bom.totals.cost.map((total) => (
                  <span key={total.currency}>
                    {total.currency} {total.amount}
                  </span>
                ))}
              </div>
              <table>
                <thead>
                  <tr>
                    <th>MPN</th>
                    <th>厂商</th>
                    <th>数量</th>
                    <th>引用卡片</th>
                    <th>报价</th>
                    <th>风险</th>
                  </tr>
                </thead>
                <tbody>
                  {bom.rows.map((row) => (
                    <tr key={row.key} data-risk={row.risks.length > 0 || undefined}>
                      <td>
                        <strong>{row.mpn}</strong>
                        {row.locked ? <em>锁定</em> : null}
                      </td>
                      <td>{row.manufacturer}</td>
                      <td>{row.quantity}</td>
                      <td>{row.cardTitles.length === 0 ? '契约 BOM' : row.cardTitles.join('、')}</td>
                      <td>
                        {row.offers[0] === undefined
                          ? '无'
                          : `${row.offers[0].supplier}${
                              row.offers[0].unitPrice === undefined
                                ? ''
                                : ` ¥${row.offers[0].unitPrice}`
                            }`}
                      </td>
                      <td>
                        {row.risks.length === 0
                          ? '—'
                          : row.risks.map((risk) => BOM_RISK_LABELS[risk] ?? risk).join('、')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {bom.missing.length === 0 ? null : (
                <ul className="hermod-bom-missing">
                  {bom.missing.map((entry) => (
                    <li key={entry.cardId}>
                      缺少选型：{entry.title} · {entry.selectionType}
                    </li>
                  ))}
                </ul>
              )}
              {bomCheck === undefined ? null : (
                <div className="hermod-bom-check" data-passed={bomCheck.passed || undefined}>
                  <strong>{bomCheck.passed ? '采购完整性通过' : '采购完整性未通过'}</strong>
                  {bomCheck.errors.length + bomCheck.warnings.length === 0 ? (
                    <span>没有发现问题。</span>
                  ) : (
                    <ul>
                      {bomCheck.errors.map((issue) => (
                        <li key={`e-${issue.code}-${issue.mpn ?? issue.cardId ?? ''}`}>
                          error · {issue.message}
                        </li>
                      ))}
                      {bomCheck.warnings.map((issue) => (
                        <li key={`w-${issue.code}-${issue.mpn ?? issue.cardId ?? ''}`}>
                          warning · {issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      ) : null}
      {debugOpen ? (
        <section className="hermod-debug" aria-label="实机调试">
          <header>
            <strong>实机调试</strong>
            <span className="hermod-tree-hint">症状定位 → 逐项确认 → 静默回流</span>
            <button
              type="button"
              className="hermod-tree-edge-remove"
              onClick={() => setDebugOpen(false)}
            >
              关闭
            </button>
          </header>
          <div className="hermod-debug-report">
            <input
              value={debugSymptom}
              placeholder="描述实机问题，例如：USB 供电不稳，插上电池后掉压"
              onChange={(event) => setDebugSymptom(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && debugSymptom.trim() !== '') {
                  onReportDebug(debugSymptom)
                  setDebugSymptom('')
                }
              }}
            />
            <button
              type="button"
              className="hermod-button hermod-button--primary"
              disabled={debugSymptom.trim() === ''}
              onClick={() => {
                onReportDebug(debugSymptom)
                setDebugSymptom('')
              }}
            >
              定位问题
            </button>
          </div>
          {debugCases.length === 0 ? (
            <p className="hermod-tree-hint">暂无调试会话。提交症状后，插件会在树上高亮候选功能卡。</p>
          ) : (
            <ul className="hermod-debug-cases">
              {debugCases.map((entry) => (
                <li key={entry.id} data-status={entry.status}>
                  <header>
                    <strong>{entry.symptom}</strong>
                    <em>{DEBUG_STATUS_LABELS[entry.status] ?? entry.status}</em>
                  </header>
                  <div className="hermod-debug-candidates">
                    {entry.candidateCardIds.map((cardId) => (
                      <button
                        key={cardId}
                        type="button"
                        onClick={() => onSelect(cardId)}
                      >
                        {titleOf(cardId)}
                      </button>
                    ))}
                  </div>
                  <ul className="hermod-debug-suggestions">
                    {entry.suggestions.map((suggestion) => (
                      <li key={suggestion.id} data-status={suggestion.status}>
                        <div className="hermod-debug-suggestion-head">
                          <strong>{suggestion.title}</strong>
                          <span>
                            {DEBUG_SUGGESTION_LABELS[suggestion.status] ?? suggestion.status}
                          </span>
                        </div>
                        <p>{suggestion.detail}</p>
                        <small>预期：{suggestion.expected}</small>
                        {suggestion.status === 'passed' ? (
                          <em>证据：{suggestion.evidence}</em>
                        ) : (
                          <div className="hermod-debug-confirm">
                            <input
                              value={debugEvidence[suggestion.id] ?? ''}
                              placeholder="实测证据（通过时必填）"
                              onChange={(event) =>
                                setDebugEvidence((previous) => ({
                                  ...previous,
                                  [suggestion.id]: event.target.value,
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="hermod-button"
                              disabled={(debugEvidence[suggestion.id] ?? '').trim() === ''}
                              onClick={() =>
                                onConfirmDebug(
                                  entry.id,
                                  suggestion.id,
                                  debugEvidence[suggestion.id] ?? '',
                                  true,
                                )
                              }
                            >
                              通过
                            </button>
                            <button
                              type="button"
                              className="hermod-button"
                              onClick={() =>
                                onConfirmDebug(
                                  entry.id,
                                  suggestion.id,
                                  debugEvidence[suggestion.id] ?? '',
                                  false,
                                )
                              }
                            >
                              失败
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  {entry.status === 'confirmed' ? (
                    <>
                      <p className="hermod-debug-reflux">
                        调试通过，真实工程经验已静默回流 B 级知识库。
                      </p>
                      <div className="hermod-debug-upgrades">
                        <header>
                          <strong>功能升级提案</strong>
                          <span>基于本次实测证据 · 决定后进入下一轮提案</span>
                        </header>
                        {(upgradesByCase[entry.id] ?? []).length === 0 ? (
                          <p className="hermod-tree-hint">暂无升级建议。</p>
                        ) : (
                          <ul>
                            {(upgradesByCase[entry.id] ?? []).map((proposal) => {
                              const list = upgradesByCase[entry.id] ?? []
                              const checked = upgradeIdsFor(entry.id, list).includes(
                                proposal.id,
                              )
                              return (
                                <li key={proposal.id} data-priority={proposal.priority}>
                                  <label>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        toggleUpgrade(entry.id, proposal.id, list)
                                      }
                                    />
                                    <div>
                                      <strong>{proposal.title}</strong>
                                      <p>{proposal.rationale}</p>
                                      <small>{proposal.action}</small>
                                    </div>
                                    <em>
                                      {proposal.priority === 'recommended' ? '推荐' : '可选'}
                                    </em>
                                  </label>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                        <div className="hermod-debug-upgrade-actions">
                          <button
                            type="button"
                            className="hermod-button hermod-button--primary"
                            disabled={
                              upgradeIdsFor(entry.id, upgradesByCase[entry.id] ?? []).length ===
                                0 || upgradeBusy === entry.id
                            }
                            onClick={() =>
                              onApplyUpgrades(
                                entry.id,
                                upgradeIdsFor(entry.id, upgradesByCase[entry.id] ?? []),
                              )
                            }
                          >
                            {upgradeBusy === entry.id ? '生成中…' : '生成升级提案'}
                          </button>
                          <button
                            type="button"
                            className="hermod-button"
                            onClick={onShowFlow}
                          >
                            到流程视图处理
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="hermod-debug-resolve">
                      <input
                        value={debugEvidence[entry.id] ?? ''}
                        placeholder="整体确认证据（通过时必填）"
                        onChange={(event) =>
                          setDebugEvidence((previous) => ({
                            ...previous,
                            [entry.id]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="hermod-button"
                        disabled={(debugEvidence[entry.id] ?? '').trim() === ''}
                        onClick={() =>
                          onResolveDebug(entry.id, 'passed', debugEvidence[entry.id] ?? '')
                        }
                      >
                        整体确认通过
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      <p className="hermod-tree-hint">
        拖拽卡片到另一张卡片可改父级；拖动端口可建立供电/数据/机械连接；接受卡片后，下游满足依赖的卡片会显示为就绪。
      </p>
    </div>
  )
}


function RequirementForm({
  value,
  onChange,
  onSubmit,
  submitLabel,
}: {
  value: Requirement
  onChange: (next: Requirement) => void
  onSubmit: () => void
  submitLabel: string
}) {
  const field = (key: keyof Requirement) => ({
    value: value[key],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value }),
  })

  return (
    <form
      className="hermod-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <div className="hermod-board-head">
        <h2>产品需求</h2>
        <p>唯一的表单入口；提交后写入画布契约并打回 Draft。</p>
      </div>
      <div className="hermod-form-grid">
        <label>
          产品名称
          <input {...field('name')} placeholder="便携式环境监测器" />
        </label>
        <label>
          形态与尺寸
          <input {...field('form')} />
        </label>
        <label>
          供电
          <input {...field('power')} />
        </label>
        <label>
          接口
          <input {...field('interfaces')} />
        </label>
        <label>
          使用环境
          <input {...field('environment')} />
        </label>
        <label>
          成本目标
          <input {...field('cost')} />
        </label>
      </div>
      <button type="submit" className="hermod-button hermod-button--primary">
        {submitLabel}
      </button>
    </form>
  )
}

function SourcingBoard({
  canvas,
  preview,
  focus,
  highlightKinds,
  onClearFocus,
  onPreview,
  onPreviewEnd,
  onAssign,
}: {
  canvas: CanvasSnapshot
  preview: ModuleImpactPreview | undefined
  focus: { executor: string; check: string } | undefined
  highlightKinds: readonly string[]
  onClearFocus: () => void
  onPreview: (kind: string) => void
  onPreviewEnd: () => void
  onAssign: (slotId: string, chipId: string) => void
}) {
  const slots = canvas.graph.slots.length === 0 ? DEFAULT_SLOTS : canvas.graph.slots
  const assigned = new Map(canvas.graph.modules.map((module) => [module.slotId, module]))
  const isHighlighted = (kind: string): boolean => highlightKinds.includes(kind)

  return (
    <div className="hermod-sourcing">
      <div className="hermod-board-head">
        <h2>选型</h2>
        <p>把模块拖入槽位；每次拖放都写入画布并触发重校验。</p>
      </div>
      {focus === undefined ? null : (
        <div className="hermod-focus" role="status">
          <strong>
            证据联动：{focus.executor}/{focus.check}
          </strong>
          <span>
            {highlightKinds.length === 0
              ? '没有模块类型映射到该检查。'
              : `高亮 ${highlightKinds.join('、')}；共 ${highlightKinds.length} 类模块会受此证据影响。`}
          </span>
          <button type="button" className="hermod-link" onClick={onClearFocus}>
            清除联动
          </button>
        </div>
      )}
      <div className="hermod-palette" aria-label="模块库">
        {PALETTE.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="hermod-chip"
            draggable
            data-highlight={isHighlighted(chip.kind) || undefined}
            onDragStart={(event) => {
              event.dataTransfer.setData('text/hermod-module', chip.id)
              onPreview(chip.kind)
            }}
            onDragEnd={onPreviewEnd}
          >
            <strong>{chip.label}</strong>
            <small>{chip.detail}</small>
          </button>
        ))}
      </div>
      {preview === undefined ? null : (
        <div className="hermod-impact" role="status">
          <strong>下游影响预览</strong>
          <span>
            {preview.known
              ? `${preview.kind} → ${formatChecks(preview.previews)}`
              : `模块 ${preview.kind} 暂无静态影响规则；拖放后仍会经过阶段门禁。`}
          </span>
        </div>
      )}
      <div className="hermod-slots">
        {slots.map((slot) => {
          const module: CanvasModule | undefined = assigned.get(slot.id)
          return (
            <div
              key={slot.id}
              className="hermod-slot"
              data-filled={module === undefined ? undefined : true}
              data-highlight={module === undefined ? undefined : isHighlighted(module.kind) || undefined}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                onAssign(slot.id, event.dataTransfer.getData('text/hermod-module'))
              }}
            >
              <span className="hermod-slot-label">{slot.label}</span>
              {module === undefined ? (
                <span className="hermod-slot-empty">拖入 {slot.accepts}</span>
              ) : (
                <span className="hermod-slot-filled">
                  <strong>{module.label}</strong>
                  <small>{module.detail ?? module.kind}</small>
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const STAGE_HINTS: Partial<Record<CanvasStage, string[]>> = {
  electrical: [
    'schematicPath：KiCad 原理图（.kicad_sch），触发 ERC',
    'boardPath：KiCad PCB（.kicad_pcb），触发 DRC',
    'netlist / bom：本阶段必填契约字段',
  ],
  mechanical: [
    'stepPath：STEP 模型（.step），触发几何/干涉检查',
    'enclosure / mounting：本阶段必填契约字段',
  ],
  cross_domain: [
    'interfaces：本阶段必填契约字段',
    'fea / thermal：可选结构化入参；失败只产生 Warning 热点',
  ],
  debug: ['findings：回流结论与对策'],
}

function ExecutorBoard({
  stage,
  canvas,
  outcome,
  busy,
  focus,
  highlightKinds,
  mesh,
  annotations,
  geometryFocus,
  cardFocus,
  onFocusGeometry,
  onLocateEvidence,
  onSelectAnnotation,
  onShowStage,
  meshBusy,
  meshError,
  onLoadMesh,
  schematic,
  schematicBusy,
  schematicError,
  schematicFocus,
  onLoadSchematic,
  onLocateSchematic,
  onFocus,
  onShowSourcing,
  onRun,
}: {
  stage: Stage
  canvas: CanvasSnapshot
  outcome: CanvasGateOutcome | undefined
  busy: boolean
  focus: { executor: string; check: string } | undefined
  highlightKinds: readonly string[]
  mesh: CanvasMeshOutcome | undefined
  annotations: SceneAnnotations | undefined
  geometryFocus: GeometryFocus
  cardFocus: { executor: string; check: string } | undefined
  onFocusGeometry: (focus: GeometryFocus) => void
  onLocateEvidence: (check: GateCheck) => void
  onSelectAnnotation: (
    kind: 'region' | 'drc',
    index: number,
    source: AnnotationSource,
  ) => void
  onShowStage: (stage: CanvasStage) => void
  meshBusy: boolean
  meshError: string | undefined
  onLoadMesh: () => void
  schematic: CanvasSchematicOutcome | undefined
  schematicBusy: boolean
  schematicError: string | undefined
  schematicFocus: SchematicFocus | undefined
  onLoadSchematic: () => void
  onLocateSchematic: (check: GateCheck) => void
  onFocus: (check: GateCheck) => void
  onShowSourcing: () => void
  onRun: (contract: Record<string, unknown>) => void
}) {
  const [text, setText] = useState(() => JSON.stringify(canvas.contract, null, 2))
  const [parseError, setParseError] = useState<string | undefined>(undefined)

  useEffect(() => {
    setText(JSON.stringify(canvas.contract, null, 2))
  }, [canvas.id, canvas.revision])

  const persisted = canvas.gateReports.find((report) => report.stage === stage.id)
  const report: GateReport | undefined =
    outcome !== undefined && outcome.report.stage === stage.id ? outcome.report : persisted
  const hints = STAGE_HINTS[stage.id] ?? []

  const submit = (): void => {
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('契约必须是 JSON 对象')
      }
      setParseError(undefined)
      onRun(parsed as Record<string, unknown>)
    } catch (failure: unknown) {
      setParseError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <div className="hermod-executor">
      <div className="hermod-board-head">
        <h2>{stage.label}</h2>
        <p>编辑契约后运行确定性门禁；Thor/Magni 结果会以证据卡持久化在画布上。</p>
      </div>
      {hints.length > 0 ? (
        <ul className="hermod-hints">
          {hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
      ) : null}
      <ModuleMap canvas={canvas} highlightKinds={highlightKinds} />
      {stage.id === 'electrical' ? (
        <SchematicView
          schematic={schematic}
          busy={schematicBusy}
          error={schematicError}
          focus={schematicFocus}
          violations={schematicViolations(report)}
          onLoad={onLoadSchematic}
        />
      ) : null}
      {stage.id === 'mechanical' ? (
        <GeometryView
          mesh={mesh}
          annotations={annotations}
          focus={geometryFocus}
          onFocus={onFocusGeometry}
          onSelect={onSelectAnnotation}
          onShowStage={onShowStage}
          busy={meshBusy}
          error={meshError}
          onLoad={onLoadMesh}
        />
      ) : null}
      {focus === undefined ? null : (
        <div className="hermod-focus" role="status">
          <strong>
            证据联动：{focus.executor}/{focus.check}
          </strong>
          <span>
            {highlightKinds.length === 0
              ? '没有模块类型映射到该检查。'
              : `高亮 ${highlightKinds.length} 类模块：${highlightKinds.join('、')}。`}
          </span>
          <button type="button" className="hermod-link" onClick={onShowSourcing}>
            在选型画布中查看
          </button>
        </div>
      )}
      <label className="hermod-contract">
        画布契约（JSON）
        <textarea
          value={text}
          spellCheck={false}
          onChange={(event) => setText(event.target.value)}
          rows={10}
        />
      </label>
      {parseError === undefined ? null : <p className="hermod-form-error">{parseError}</p>}
      <button
        type="button"
        className="hermod-button hermod-button--primary"
        disabled={busy}
        onClick={submit}
      >
        {busy ? '门禁执行中…' : '运行门禁'}
      </button>

      <section className="hermod-evidence-block" aria-label="执行器证据">
        <header>
          <h3>执行器证据</h3>
          {report === undefined ? null : (
            <span
              className={`hermod-pill ${report.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
            >
              {report.passed ? 'PASS' : 'FAIL'} · {report.at}
            </span>
          )}
        </header>
        {report === undefined ? (
          <p className="hermod-evidence">
            尚无门禁报告。填写契约（如 schematicPath / boardPath / stepPath）后运行门禁。
          </p>
        ) : (
          <>
            {report.blockingReason === undefined ? null : (
              <p className="hermod-evidence">{report.blockingReason}</p>
            )}
            <div className="hermod-evidence-cards">
              {report.checks.length === 0 ? (
                <p className="hermod-evidence">该阶段没有执行器检查，仅通过契约门禁。</p>
              ) : (
                report.checks.map((check) => (
                  <EvidenceCard
                    key={`${check.executor}.${check.check}`}
                    check={check}
                    active={
                      (focus !== undefined &&
                        focus.executor === check.executor &&
                        focus.check === check.check) ||
                      (cardFocus !== undefined &&
                        cardFocus.executor === check.executor &&
                        cardFocus.check === check.check)
                    }
                    canLocate={annotationCount(check) > 0}
                    onLocate={onLocateEvidence}
                    canLocateSchematic={hasSchematicTargets(check)}
                    onLocateSchematic={onLocateSchematic}
                    onFocus={onFocus}
                  />
                ))
              )}
            </div>
            {report.evidence.length === 0 ? null : (
              <details className="hermod-gate-evidence">
                <summary>门禁证据（{report.evidence.length}）</summary>
                <ul>
                  {report.evidence.map((item, index) => (
                    <li key={`${item.kind}.${index}`}>
                      <strong>{item.kind}</strong> {item.detail}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </section>
    </div>
  )
}

/**
 * Software rasterizer used when WebGL is unavailable (headless browsers,
 * locked-down GPUs). Projects triangles with a painter's algorithm so the
 * real STEP mesh still renders instead of failing to a blank panel.
 */
function renderFallbackMesh(
  host: HTMLDivElement,
  mesh: CanvasMeshOutcome,
  annotations: SceneAnnotations | undefined,
  focus: GeometryFocus,
  onSelect: (kind: 'region' | 'drc', index: number, source: AnnotationSource) => void,
): () => void {
  const canvasElement = document.createElement('canvas')
  canvasElement.className = 'hermod-geometry-canvas'
  host.appendChild(canvasElement)
  const context = canvasElement.getContext('2d')
  if (context === null) {
    canvasElement.remove()
    return () => undefined
  }

  const width = host.clientWidth > 0 ? host.clientWidth : 520
  const height = host.clientHeight > 0 ? host.clientHeight : 320
  const ratio = Math.min(window.devicePixelRatio, 2)
  canvasElement.width = width * ratio
  canvasElement.height = height * ratio
  context.scale(ratio, ratio)

  const min = mesh.bounds.min
  const max = mesh.bounds.max
  const center = [0, 1, 2].map((axis) => ((min[axis] ?? 0) + (max[axis] ?? 0)) / 2)
  const extent = Math.max(
    Math.hypot(
      (max[0] ?? 0) - (min[0] ?? 0),
      (max[1] ?? 0) - (min[1] ?? 0),
      (max[2] ?? 0) - (min[2] ?? 0),
    ),
    0.001,
  )

  const focusedRegion =
    focus?.kind === 'region' ? annotations?.regions[focus.index] : undefined
  const focusedPoint = focus?.kind === 'drc' ? annotations?.drcPoints[focus.index] : undefined
  const focusCenter: [number, number, number] | undefined =
    focusedRegion !== undefined
      ? [
          (focusedRegion.min[0] + focusedRegion.max[0]) / 2,
          (focusedRegion.min[1] + focusedRegion.max[1]) / 2,
          (focusedRegion.min[2] + focusedRegion.max[2]) / 2,
        ]
      : focusedPoint !== undefined
        ? [focusedPoint.x, -focusedPoint.y, max[2] ?? 0]
        : undefined
  const focusExtent =
    focusedRegion !== undefined
      ? Math.max(
          Math.hypot(
            focusedRegion.max[0] - focusedRegion.min[0],
            focusedRegion.max[1] - focusedRegion.min[1],
            focusedRegion.max[2] - focusedRegion.min[2],
          ),
          extent * 0.08,
        )
      : focusedPoint !== undefined
        ? extent * 0.35
        : undefined

  let rotationX = -0.5
  let rotationY = 0.7
  let zoom = 1

  const triangleLimit = Math.min(mesh.triangleCount, 20_000)
  const partRgb: [number, number, number][] = [
    [106, 166, 255],
    [245, 165, 36],
    [47, 191, 113],
    [192, 132, 252],
    [255, 122, 122],
    [34, 211, 238],
  ]
  const trianglePart = new Array<number>(mesh.triangleCount).fill(-1)
  mesh.parts.forEach((part, partIndex) => {
    const start = Math.floor(part.indexOffset / 3)
    const end = Math.min(mesh.triangleCount, start + part.triangleCount)
    for (let index = start; index < end; index += 1) trianglePart[index] = partIndex
  })

  type Pick = { kind: 'region' | 'drc'; index: number; x: number; y: number }
  let picks: Pick[] = []
  const draw = (): void => {
    context.clearRect(0, 0, width, height)
    const base = (Math.min(width, height) * 0.8 * zoom) / (focusExtent ?? extent)
    const origin = focusCenter ?? center
    picks = []
    const cosY = Math.cos(rotationY)
    const sinY = Math.sin(rotationY)
    const cosX = Math.cos(rotationX)
    const sinX = Math.sin(rotationX)
    const vertices = mesh.vertices
    const project = (x: number, y: number, z: number): [number, number, number] => {
      const x1 = x * cosY + z * sinY
      const z1 = -x * sinY + z * cosY
      const y2 = y * cosX - z1 * sinX
      const z2 = y * sinX + z1 * cosX
      const perspective = 1 / (1 + z2 / (extent * 4))
      return [
        width / 2 + x1 * base * perspective,
        height / 2 - y2 * base * perspective,
        z2,
      ]
    }
    const faces: {
      depth: number
      path: [number, number][]
      shade: number
      rgb: [number, number, number]
    }[] = []

    for (let index = 0; index < triangleLimit; index += 1) {
      const path: [number, number][] = []
      let depth = 0
      const rotated: [number, number, number][] = []
      for (let corner = 0; corner < 3; corner += 1) {
        const vertexIndex = mesh.indices[index * 3 + corner] ?? 0
        const x = (vertices[vertexIndex * 3] ?? 0) - (origin[0] ?? 0)
        const y = (vertices[vertexIndex * 3 + 1] ?? 0) - (origin[1] ?? 0)
        const z = (vertices[vertexIndex * 3 + 2] ?? 0) - (origin[2] ?? 0)
        const x1 = x * cosY + z * sinY
        const z1 = -x * sinY + z * cosY
        const y2 = y * cosX - z1 * sinX
        const z2 = y * sinX + z1 * cosX
        rotated.push([x1, y2, z2])
        const projected = project(x, y, z)
        path.push([projected[0], projected[1]])
        depth += z2
      }
      const [ax, ay, az] = rotated[0] ?? [0, 0, 0]
      const [bx, by, bz] = rotated[1] ?? [0, 0, 0]
      const [cx, cy, cz] = rotated[2] ?? [0, 0, 0]
      const ux = bx - ax
      const uy = by - ay
      const uz = bz - az
      const vx = cx - ax
      const vy = cy - ay
      const vz = cz - az
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const length = Math.hypot(nx, ny, nz) || 1
      const light = Math.abs(ny / length) * 0.65 + Math.abs(nz / length) * 0.35
      const part = trianglePart[index] ?? -1
      const rgb = part >= 0 ? partRgb[part % partRgb.length] ?? partRgb[0]! : partRgb[0]!
      faces.push({ depth: depth / 3, path, shade: light, rgb })
    }

    faces.sort((left, right) => right.depth - left.depth)
    for (const face of faces) {
      const intensity = 0.35 + 0.65 * face.shade
      context.fillStyle = `rgb(${Math.round(face.rgb[0] * intensity)}, ${Math.round(
        face.rgb[1] * intensity,
      )}, ${Math.round(face.rgb[2] * intensity)})`
      context.beginPath()
      face.path.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      })
      context.closePath()
      context.fill()
    }

    // Interference regions: red wireframe boxes from Magni.
    const corners = (region: InterferenceRegion): [number, number, number][] => {
      const result: [number, number, number][] = []
      for (const x of [region.min[0], region.max[0]]) {
        for (const y of [region.min[1], region.max[1]]) {
          for (const z of [region.min[2], region.max[2]]) {
            const projected = project(
              x - (origin[0] ?? 0),
              y - (origin[1] ?? 0),
              z - (origin[2] ?? 0),
            )
            result.push(projected)
          }
        }
      }
      return result
    }
    const edges: [number, number][] = [
      [0, 1], [1, 3], [3, 2], [2, 0],
      [4, 5], [5, 7], [7, 6], [6, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ]
    context.lineWidth = 1.2
    ;(annotations?.regions ?? []).forEach((region, regionIndex) => {
      const focused = focus?.kind === 'region' && focus.index === regionIndex
      const projected = corners(region)
      context.strokeStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 77, 79, 0.9)'
      context.lineWidth = focused ? 2.4 : 1.2
      context.beginPath()
      for (const [from, to] of edges) {
        const start = projected[from]
        const end = projected[to]
        if (start === undefined || end === undefined) continue
        context.moveTo(start[0], start[1])
        context.lineTo(end[0], end[1])
      }
      context.stroke()
      const average = projected.reduce<[number, number]>(
        (accumulator, corner) => [
          accumulator[0] + (corner[0] ?? 0),
          accumulator[1] + (corner[1] ?? 0),
        ],
        [0, 0],
      )
      picks.push({
        kind: 'region',
        index: regionIndex,
        x: average[0] / Math.max(1, projected.length),
        y: average[1] / Math.max(1, projected.length),
      })
    })

    // DRC item positions: red markers, yellow when focused.
    const top = max[2] ?? 0
    ;(annotations?.drcPoints ?? []).forEach((point, pointIndex) => {
      const focused = focus?.kind === 'drc' && focus.index === pointIndex
      const projected = project(
        point.x - (origin[0] ?? 0),
        -point.y - (origin[1] ?? 0),
        top - (origin[2] ?? 0),
      )
      context.fillStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 59, 48, 0.95)'
      context.beginPath()
      context.arc(projected[0], projected[1], focused ? 5.5 : 3.2, 0, Math.PI * 2)
      context.fill()
      picks.push({ kind: 'drc', index: pointIndex, x: projected[0], y: projected[1] })
    })
  }

  let dragging = false
  let lastX = 0
  let lastY = 0
  let moved = 0
  const onPointerDown = (event: PointerEvent): void => {
    dragging = true
    moved = 0
    lastX = event.clientX
    lastY = event.clientY
    canvasElement.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent): void => {
    if (!dragging) return
    moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY)
    rotationY += (event.clientX - lastX) * 0.01
    rotationX += (event.clientY - lastY) * 0.01
    lastX = event.clientX
    lastY = event.clientY
    draw()
  }
  const onPointerUp = (event: PointerEvent): void => {
    const wasClick = dragging && moved < 6
    dragging = false
    try {
      canvasElement.releasePointerCapture(event.pointerId)
    } catch {
      // Pointer may already be released by the browser.
    }
    if (!wasClick || picks.length === 0) return
    const rect = canvasElement.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * width
    const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * height
    let nearest: Pick | undefined
    let nearestDistance = 18
    for (const candidate of picks) {
      const distance = Math.hypot(candidate.x - x, candidate.y - y)
      if (distance < nearestDistance) {
        nearest = candidate
        nearestDistance = distance
      }
    }
    if (nearest === undefined) return
    const source =
      nearest.kind === 'region'
        ? annotations?.regions[nearest.index]?.source
        : annotations?.drcPoints[nearest.index]?.source
    if (source !== undefined) onSelect(nearest.kind, nearest.index, source)
  }
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    zoom = Math.min(8, Math.max(0.2, zoom * Math.exp(-event.deltaY * 0.001)))
    draw()
  }

  canvasElement.addEventListener('pointerdown', onPointerDown)
  canvasElement.addEventListener('pointermove', onPointerMove)
  canvasElement.addEventListener('pointerup', onPointerUp)
  canvasElement.addEventListener('pointercancel', onPointerUp)
  canvasElement.addEventListener('wheel', onWheel, { passive: false })
  draw()

  return () => {
    canvasElement.removeEventListener('pointerdown', onPointerDown)
    canvasElement.removeEventListener('pointermove', onPointerMove)
    canvasElement.removeEventListener('pointerup', onPointerUp)
    canvasElement.removeEventListener('pointercancel', onPointerUp)
    canvasElement.removeEventListener('wheel', onWheel)
    canvasElement.remove()
  }
}


function SchematicView({
  schematic,
  busy,
  error,
  focus,
  violations,
  onLoad,
}: {
  schematic: CanvasSchematicOutcome | undefined
  busy: boolean
  error: string | undefined
  focus: SchematicFocus | undefined
  violations: SchematicViolation[]
  onLoad: () => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [activeNet, setActiveNet] = useState<string | undefined>(undefined)
  const [activeRef, setActiveRef] = useState<string | undefined>(undefined)
  const [activePins, setActivePins] = useState<
    { ref: string; pin: string; x: number; y: number }[]
  >([])
  const [zoom, setZoom] = useState(1)
  const markup = useMemo(
    () => (schematic === undefined ? '' : sanitizeSchematicSvg(schematic.svg)),
    [schematic],
  )
  const activeNetEntry =
    activeNet === undefined ? undefined : schematic?.nets.find((net) => net.code === activeNet)
  const highlighted = new Set<string>(activeNetEntry?.nodes.map((node) => node.ref) ?? [])
  if (activeRef !== undefined) highlighted.add(activeRef)
  const highlightKey = [...highlighted].sort().join('|')
  const activeWires =
    activeNet === undefined
      ? []
      : (schematic?.wires ?? []).filter((wire) => wire.code === activeNet)
  const wireKey = activeWires
    .map((wire) => `${wire.x1},${wire.y1},${wire.x2},${wire.y2}`)
    .join(';')
  const activePinKey = activePins.map((pin) => `${pin.ref}.${pin.pin}`).join('|')

  useEffect(() => {
    if (focus === undefined) return
    setActiveRef(focus.refs[0])
    setActivePins(pinTargetsFor(schematic, focus.items))
    setZoom(2.5)
    const net =
      schematic?.nets.find((entry) => focus.nets.includes(entry.name)) ??
      schematic?.nets.find((entry) =>
        entry.nodes.some((node) => focus.refs.includes(node.ref)),
      )
    setActiveNet(net?.code)
  }, [focus, schematic])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const hit of host.querySelectorAll('.hermod-svg-wire-hit')) {
      hit.classList.remove('hermod-svg-wire-hit')
    }
    if (activeWires.length === 0) return
    const near = (left: number, right: number): boolean => Math.abs(left - right) <= 0.02
    const matches = (x1: number, y1: number, x2: number, y2: number): boolean =>
      activeWires.some(
        (wire) =>
          (near(wire.x1, x1) && near(wire.y1, y1) && near(wire.x2, x2) && near(wire.y2, y2)) ||
          (near(wire.x1, x2) && near(wire.y1, y2) && near(wire.x2, x1) && near(wire.y2, y1)),
      )
    for (const path of host.querySelectorAll('path')) {
      const data = path.getAttribute('d')
      if (data === null) continue
      const numbers = (data.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
      for (let index = 0; index + 3 < numbers.length; index += 2) {
        if (
          matches(
            numbers[index] ?? 0,
            numbers[index + 1] ?? 0,
            numbers[index + 2] ?? 0,
            numbers[index + 3] ?? 0,
          )
        ) {
          path.classList.add('hermod-svg-wire-hit')
          break
        }
      }
    }
  }, [markup, wireKey])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const marker of host.querySelectorAll('.hermod-svg-pin-hit')) marker.remove()
    const svg = host.querySelector('svg')
    if (svg === null || activePins.length === 0) return
    for (const pin of activePins) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      circle.setAttribute('cx', String(pin.x))
      circle.setAttribute('cy', String(pin.y))
      circle.setAttribute('r', '0.9')
      circle.setAttribute('class', 'hermod-svg-pin-hit')
      svg.appendChild(circle)
    }
  }, [markup, activePinKey])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const hit of host.querySelectorAll('.hermod-svg-hit')) {
      hit.classList.remove('hermod-svg-hit')
    }
    if (highlighted.size === 0) return
    let first: Element | undefined
    for (const desc of host.querySelectorAll('desc')) {
      const ref = desc.textContent?.trim()
      if (ref !== undefined && highlighted.has(ref)) {
        const group = desc.closest('g')
        group?.classList.add('hermod-svg-hit')
        first ??= group ?? undefined
      }
    }
    if (focus === undefined || first === undefined) return
    const rect = first.getBoundingClientRect()
    const frame = host.getBoundingClientRect()
    host.scrollLeft += rect.left - frame.left - frame.width / 2 + rect.width / 2
    host.scrollTop += rect.top - frame.top - frame.height / 2 + rect.height / 2
  }, [markup, highlightKey, zoom, focus])

  return (
    <section className="hermod-schematic" aria-label="原理图">
      <header>
        <h3>原理图（SVG + 网表）</h3>
        {schematic === undefined ? null : (
          <span className="hermod-schematic-zoom">
            <button
              type="button"
              aria-label="缩小原理图"
              disabled={zoom <= 1}
              onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
            >
              −
            </button>
            <span>{`${Math.round(zoom * 100)}%`}</span>
            <button
              type="button"
              aria-label="放大原理图"
              disabled={zoom >= 4}
              onClick={() => setZoom((value) => Math.min(4, value + 0.5))}
            >
              +
            </button>
          </span>
        )}
        <button
          type="button"
          className="hermod-button hermod-button--ghost"
          disabled={busy}
          onClick={onLoad}
        >
          {busy
            ? '正在导出…'
            : schematic === undefined
              ? '加载原理图'
              : '重新加载'}
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      {schematic === undefined ? (
        <p className="hermod-evidence">
          将 `schematicPath` 写入契约后加载；Thor 通过 kicad-cli 导出 SVG 并解析 kicadsexpr 网表。
        </p>
      ) : (
        <>
          <div className="hermod-schematic-layout">
            <div
              className="hermod-schematic-svg"
              ref={hostRef}
              style={{ '--hermod-schematic-zoom': String(zoom) } as CSSProperties}
              dangerouslySetInnerHTML={{ __html: markup }}
            />
            <div className="hermod-schematic-nets">
              {violations.length === 0 ? null : (
                <>
                  <header>
                    <strong>{`违规定位（${violations.length}）`}</strong>
                  </header>
                  <ul className="hermod-schematic-violations">
                    {violations.map((violation, index) => (
                      <li key={`${violation.code}.${index}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRef(violation.refs[0])
                            setActivePins(pinTargetsFor(schematic, violation.items))
                            const net =
                              schematic.nets.find((entry) =>
                                violation.nets.includes(entry.name),
                              ) ??
                              schematic.nets.find((entry) =>
                                entry.nodes.some((node) =>
                                  violation.refs.includes(node.ref),
                                ),
                              )
                            setActiveNet(net?.code)
                          }}
                        >
                          <strong>{`${violation.severity} · ${violation.code}`}</strong>
                          <small>{violation.message}</small>
                          {violation.refs.length === 0 ? null : (
                            <small>{`元件：${violation.refs.join(', ')}`}</small>
                          )}
                          {violation.nets.length === 0 ? null : (
                            <small>{`网络：${violation.nets.join(', ')}`}</small>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <header>
                <strong>{`网络（${schematic.netCount}）`}</strong>
                {activeNet === undefined && activeRef === undefined ? null : (
                  <button
                    type="button"
                    className="hermod-link"
                    onClick={() => {
                      setActiveNet(undefined)
                      setActiveRef(undefined)
                      setActivePins([])
                    }}
                  >
                    清除高亮
                  </button>
                )}
              </header>
              <ul>
                {schematic.nets.map((net) => {
                  const active = net.code === activeNet
                  return (
                    <li key={net.code}>
                      <button
                        type="button"
                        data-active={active || undefined}
                        data-related={
                          activeRef !== undefined &&
                          net.nodes.some((node) => node.ref === activeRef)
                            ? true
                            : undefined
                        }
                        onClick={() => {
                          setActiveNet(active ? undefined : net.code)
                          setActiveRef(undefined)
                          setActivePins([])
                        }}
                      >
                        <strong>{net.name}</strong>
                        <small>
                          {`#${net.code} · ${
                            schematic.wires.filter((wire) => wire.code === net.code).length
                          } 段 · ${net.nodes
                            .map((node) => `${node.ref}.${node.pin}`)
                            .join(', ')}`}
                        </small>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <header>
                <strong>{`元件（${schematic.componentCount}）`}</strong>
              </header>
              <div className="hermod-schematic-components">
                {schematic.components.map((component) => (
                  <button
                    key={component.ref}
                    type="button"
                    data-active={activeRef === component.ref || undefined}
                    title={component.footprint}
                    onClick={() =>
                      setActiveRef(activeRef === component.ref ? undefined : component.ref)
                    }
                  >
                    {component.value === undefined
                      ? component.ref
                      : `${component.ref} · ${component.value}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <dl className="hermod-geometry-stats">
            <div>
              <dt>元件</dt>
              <dd>{schematic.componentCount}</dd>
            </div>
            <div>
              <dt>网络</dt>
              <dd>{schematic.netCount}</dd>
            </div>
            <div>
              <dt>导线</dt>
              <dd>{schematic.wireCount}</dd>
            </div>
            <div>
              <dt>SVG</dt>
              <dd>{`${schematic.svgBytes} B`}</dd>
            </div>
            <div>
              <dt>库版本</dt>
              <dd>{schematic.libraryVersion}</dd>
            </div>
            {schematic.truncated || schematic.geometryTruncated ? (
              <div>
                <dt>截断</dt>
                <dd>是</dd>
              </div>
            ) : null}
          </dl>
        </>
      )}
    </section>
  )
}

function GeometryView({
  mesh,
  annotations,
  focus,
  onFocus,
  onSelect,
  onShowStage,
  busy,
  error,
  onLoad,
}: {
  mesh: CanvasMeshOutcome | undefined
  annotations: SceneAnnotations | undefined
  focus: GeometryFocus
  onFocus: (focus: GeometryFocus) => void
  onSelect: (
    kind: 'region' | 'drc',
    index: number,
    source: AnnotationSource,
  ) => void
  onShowStage: (stage: CanvasStage) => void
  busy: boolean
  error: string | undefined
  onLoad: () => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<'assembly' | 'pcb'>('assembly')

  useEffect(() => {
    const host = hostRef.current
    if (mesh === undefined || host === null || view !== 'assembly') return

    const probe = document.createElement('canvas')
    const supported =
      probe.getContext('webgl2') !== null || probe.getContext('webgl') !== null
    if (!supported) {
      return renderFallbackMesh(host, mesh, annotations, focus, onSelect)
    }

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      return renderFallbackMesh(host, mesh, annotations, focus, onSelect)
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const width = host.clientWidth > 0 ? host.clientWidth : 520
    const height = host.clientHeight > 0 ? host.clientHeight : 320
    renderer.setSize(width, height)
    renderer.domElement.className = 'hermod-geometry-canvas'
    host.appendChild(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(45, width / height, 0.001, 1_000_000)

    const min = new Vector3(...mesh.bounds.min)
    const max = new Vector3(...mesh.bounds.max)
    const size = max.clone().sub(min)
    const center = min.clone().add(max).multiplyScalar(0.5)
    const extent = Math.max(size.length(), 1)
    const vertexCount = mesh.vertices.length / 3
    const group = new Group()
    scene.add(group)
    const disposables: { dispose: () => void }[] = []
    const pickables: { object: Mesh; kind: 'region' | 'drc'; index: number }[] = []

    const makeIndex = (slice: number[]): BufferAttribute =>
      new BufferAttribute(
        vertexCount > 65_535 ? new Uint32Array(slice) : new Uint16Array(slice),
        1,
      )

    const palette = [0x6aa6ff, 0xf5a524, 0x2fbf71, 0xc084fc, 0xff7a7a, 0x22d3ee]
    if (mesh.parts.length > 0) {
      mesh.parts.forEach((part, index) => {
        const partGeometry = new BufferGeometry()
        partGeometry.setAttribute(
          'position',
          new BufferAttribute(new Float32Array(mesh.vertices), 3),
        )
        partGeometry.setIndex(
          makeIndex(mesh.indices.slice(part.indexOffset, part.indexOffset + part.indexCount)),
        )
        partGeometry.computeVertexNormals()
        partGeometry.translate(-center.x, -center.y, -center.z)
        const partMaterial = new MeshStandardMaterial({
          color: palette[index % palette.length] ?? 0x6aa6ff,
          metalness: 0.15,
          roughness: 0.55,
          side: DoubleSide,
        })
        group.add(new Mesh(partGeometry, partMaterial))
        disposables.push(partGeometry, partMaterial)
      })
    } else {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(mesh.vertices), 3))
      geometry.setIndex(makeIndex(mesh.indices))
      geometry.computeVertexNormals()
      geometry.translate(-center.x, -center.y, -center.z)
      const material = new MeshStandardMaterial({
        color: 0x6aa6ff,
        metalness: 0.15,
        roughness: 0.55,
        side: DoubleSide,
      })
      group.add(new Mesh(geometry, material))
      disposables.push(geometry, material)
    }

    ;(annotations?.regions ?? []).forEach((region, regionIndex) => {
      const focused = focus?.kind === 'region' && focus.index === regionIndex
      const boxSize: [number, number, number] = [
        region.max[0] - region.min[0],
        region.max[1] - region.min[1],
        region.max[2] - region.min[2],
      ]
      const boxGeometry = new BoxGeometry(...boxSize)
      const boxMaterial = new MeshBasicMaterial({
        color: focused ? 0xffd400 : 0xff4d4f,
        transparent: true,
        opacity: focused ? 0.48 : 0.3,
        depthWrite: false,
      })
      const boxMesh = new Mesh(boxGeometry, boxMaterial)
      boxMesh.position.set(
        (region.min[0] + region.max[0]) / 2 - center.x,
        (region.min[1] + region.max[1]) / 2 - center.y,
        (region.min[2] + region.max[2]) / 2 - center.z,
      )
      group.add(boxMesh)
      const edgeGeometry = new EdgesGeometry(boxGeometry)
      const edgeMaterial = new LineBasicMaterial({
        color: focused ? 0xffd400 : 0xff6b6b,
        linewidth: focused ? 2 : 1,
      })
      const edges = new LineSegments(edgeGeometry, edgeMaterial)
      edges.position.copy(boxMesh.position)
      group.add(edges)
      pickables.push({ object: boxMesh, kind: 'region', index: regionIndex })
      disposables.push(boxGeometry, boxMaterial, edgeGeometry, edgeMaterial)
    })

    const markerRadius = Math.max(extent * 0.012, 0.02)
    ;(annotations?.drcPoints ?? []).forEach((point, pointIndex) => {
      const focused = focus?.kind === 'drc' && focus.index === pointIndex
      const markerGeometry = new SphereGeometry(focused ? markerRadius * 2 : markerRadius, 12, 8)
      const markerMaterial = new MeshBasicMaterial({ color: focused ? 0xffd400 : 0xff3b30 })
      const marker = new Mesh(markerGeometry, markerMaterial)
      marker.position.set(
        point.x - center.x,
        -point.y - center.y,
        max.z - center.z + markerRadius,
      )
      group.add(marker)
      pickables.push({ object: marker, kind: 'drc', index: pointIndex })
      disposables.push(markerGeometry, markerMaterial)
    })

    scene.add(new AmbientLight(0xffffff, 1.1))
    const key = new DirectionalLight(0xffffff, 2.2)
    key.position.set(extent, extent * 1.4, extent)
    scene.add(key)
    const fill = new DirectionalLight(0xffffff, 0.8)
    fill.position.set(-extent, -extent * 0.6, -extent)
    scene.add(fill)

    const focusedRegion =
      focus?.kind === 'region' ? annotations?.regions[focus.index] : undefined
    const focusedPoint = focus?.kind === 'drc' ? annotations?.drcPoints[focus.index] : undefined
    if (focusedRegion !== undefined) {
      const target = new Vector3(
        (focusedRegion.min[0] + focusedRegion.max[0]) / 2 - center.x,
        (focusedRegion.min[1] + focusedRegion.max[1]) / 2 - center.y,
        (focusedRegion.min[2] + focusedRegion.max[2]) / 2 - center.z,
      )
      const diagonal = Math.max(
        Math.hypot(
          focusedRegion.max[0] - focusedRegion.min[0],
          focusedRegion.max[1] - focusedRegion.min[1],
          focusedRegion.max[2] - focusedRegion.min[2],
        ),
        extent * 0.05,
      )
      camera.position.set(
        target.x + diagonal * 1.2,
        target.y + diagonal * 0.9,
        target.z + diagonal * 1.5,
      )
      camera.lookAt(target)
    } else if (focusedPoint !== undefined) {
      const target = new Vector3(
        focusedPoint.x - center.x,
        -focusedPoint.y - center.y,
        max.z - center.z,
      )
      camera.position.set(
        target.x + extent * 0.18,
        target.y + extent * 0.14,
        target.z + extent * 0.28,
      )
      camera.lookAt(target)
    } else {
      camera.position.set(extent * 0.9, extent * 0.65, extent * 1.15)
      camera.lookAt(0, 0, 0)
    }

    const render = (): void => {
      renderer.render(scene, camera)
    }
    render()

    let dragging = false
    let lastX = 0
    let lastY = 0
    let moved = 0
    const canvasElement = renderer.domElement
    const onPointerDown = (event: PointerEvent): void => {
      dragging = true
      moved = 0
      lastX = event.clientX
      lastY = event.clientY
      canvasElement.setPointerCapture(event.pointerId)
    }
    const onPointerMove = (event: PointerEvent): void => {
      if (!dragging) return
      moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY)
      group.rotation.y += (event.clientX - lastX) * 0.01
      group.rotation.x += (event.clientY - lastY) * 0.01
      lastX = event.clientX
      lastY = event.clientY
      render()
    }
    const pick = (event: PointerEvent): void => {
      if (pickables.length === 0) return
      const rect = canvasElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const pointer = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const raycaster = new Raycaster()
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(
        pickables.map((entry) => entry.object),
        false,
      )
      const hit = hits[0]
      if (hit === undefined) return
      const found = pickables.find((entry) => entry.object === hit.object)
      if (found === undefined) return
      const source =
        found.kind === 'region'
          ? annotations?.regions[found.index]?.source
          : annotations?.drcPoints[found.index]?.source
      if (source !== undefined) onSelect(found.kind, found.index, source)
    }
    const onPointerUp = (event: PointerEvent): void => {
      const wasClick = dragging && moved < 6
      dragging = false
      try {
        canvasElement.releasePointerCapture(event.pointerId)
      } catch {
        // Pointer may already be released by the browser.
      }
      if (wasClick) pick(event)
    }
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      camera.position.multiplyScalar(Math.exp(event.deltaY * 0.001))
      render()
    }
    const onResize = (): void => {
      const nextWidth = host.clientWidth > 0 ? host.clientWidth : width
      const nextHeight = host.clientHeight > 0 ? host.clientHeight : height
      renderer.setSize(nextWidth, nextHeight)
      camera.aspect = nextWidth / nextHeight
      camera.updateProjectionMatrix()
      render()
    }

    canvasElement.addEventListener('pointerdown', onPointerDown)
    canvasElement.addEventListener('pointermove', onPointerMove)
    canvasElement.addEventListener('pointerup', onPointerUp)
    canvasElement.addEventListener('pointercancel', onPointerUp)
    canvasElement.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      canvasElement.removeEventListener('pointerdown', onPointerDown)
      canvasElement.removeEventListener('pointermove', onPointerMove)
      canvasElement.removeEventListener('pointerup', onPointerUp)
      canvasElement.removeEventListener('pointercancel', onPointerUp)
      canvasElement.removeEventListener('wheel', onWheel)
      for (const disposable of disposables) disposable.dispose()
      renderer.dispose()
      canvasElement.remove()
    }
  }, [mesh, annotations, focus, onSelect, view])

  const size = mesh === undefined ? undefined : mesh.bounds.max.map((value, index) => value - (mesh.bounds.min[index] ?? 0))
  const selectedSource =
    focus?.kind === 'region'
      ? annotations?.regions[focus.index]?.source
      : focus?.kind === 'drc'
        ? annotations?.drcPoints[focus.index]?.source
        : undefined

  return (
    <section className="hermod-geometry" aria-label="真实几何">
      <header>
        <h3>真实几何（STEP）</h3>
        {mesh === undefined ? null : (
          <div className="hermod-view-tabs">
            <button
              type="button"
              data-active={view === 'assembly' || undefined}
              onClick={() => setView('assembly')}
            >
              3D 装配
            </button>
            <button
              type="button"
              data-active={view === 'pcb' || undefined}
              onClick={() => setView('pcb')}
            >
              PCB 顶视
            </button>
          </div>
        )}
        <button
          type="button"
          className="hermod-button"
          disabled={busy}
          onClick={onLoad}
        >
          {busy ? '正在细分…' : mesh === undefined ? '加载 STEP 几何' : '重新加载'}
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      {selectedSource === undefined ? null : (
        <div className="hermod-focus" role="status">
          <strong>
            标注来源：{selectedSource.stage} / {selectedSource.tool}
          </strong>
          <button type="button" className="hermod-link" onClick={() => onShowStage(selectedSource.stage)}>
            查看证据
          </button>
        </div>
      )}
      {mesh === undefined ? (
        <p className="hermod-evidence">
          将 `stepPath` 写入契约后加载；Magni 通过 CadQuery/OCP 细分真实 BRep 几何。
        </p>
      ) : (
        <>
          {view === 'assembly' ? (
            <div className="hermod-geometry-host" ref={hostRef} />
          ) : (
            <PcbView
              mesh={mesh}
              annotations={annotations}
              focus={focus}
              onSelect={onSelect}
            />
          )}
          {(annotations?.regions.length ?? 0) + (annotations?.drcPoints.length ?? 0) === 0 ? null : (
            <div className="hermod-annotation-list" aria-label="几何标注">
              {annotations?.regions.map((region, index) => (
                <button
                  key={`region-${index}`}
                  type="button"
                  data-active={
                    (focus?.kind === 'region' && focus.index === index) || undefined
                  }
                  onClick={() =>
                    region.source === undefined
                      ? onFocus({ kind: 'region', index })
                      : onSelect('region', index, region.source)
                  }
                >
                  {`干涉 ${region.a ?? '?'} × ${region.b ?? '?'}${
                    region.volume === undefined ? '' : ` · ${region.volume} mm³`
                  }`}
                </button>
              ))}
              {annotations?.drcPoints.map((point, index) => (
                <button
                  key={`drc-${index}`}
                  type="button"
                  data-active={(focus?.kind === 'drc' && focus.index === index) || undefined}
                  onClick={() =>
                    point.source === undefined
                      ? onFocus({ kind: 'drc', index })
                      : onSelect('drc', index, point.source)
                  }
                >
                  {`DRC 点 #${index + 1}${point.code === undefined ? '' : ` · ${point.code}`}`}
                </button>
              ))}
              {focus === undefined ? null : (
                <button type="button" onClick={() => onFocus(undefined)}>
                  清除定位
                </button>
              )}
            </div>
          )}
          <dl className="hermod-geometry-stats">
            <div>
              <dt>部件</dt>
              <dd>{mesh.parts.length === 0 ? 1 : mesh.parts.length}</dd>
            </div>
            <div>
              <dt>三角面</dt>
              <dd>{mesh.triangleCount}</dd>
            </div>
            <div>
              <dt>顶点</dt>
              <dd>{mesh.vertexCount}</dd>
            </div>
            <div>
              <dt>尺寸 mm</dt>
              <dd>{size?.map((value) => value.toFixed(1)).join(' × ')}</dd>
            </div>
            <div>
              <dt>容差</dt>
              <dd>{mesh.tolerance} mm</dd>
            </div>
            <div>
              <dt>库版本</dt>
              <dd>{mesh.libraryVersion}</dd>
            </div>
          </dl>
          {(annotations?.regions.length ?? 0) + (annotations?.drcPoints.length ?? 0) === 0 ? null : (
            <p className="hermod-evidence">
              标注：{annotations?.regions.length ?? 0} 个干涉区域（红色框）、
              {annotations?.drcPoints.length ?? 0} 个 DRC 位置（红点）。
            </p>
          )}
          {mesh.truncatedTriangles > 0 ? (
            <p className="hermod-evidence">
              为控制载荷，已裁剪 {mesh.truncatedTriangles} 个三角面。
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}

function PcbView({
  mesh,
  annotations,
  focus,
  onSelect,
}: {
  mesh: CanvasMeshOutcome
  annotations: SceneAnnotations | undefined
  focus: GeometryFocus
  onSelect: (kind: 'region' | 'drc', index: number, source: AnnotationSource) => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const canvasElement = document.createElement('canvas')
    canvasElement.className = 'hermod-geometry-canvas hermod-pcb-canvas'
    host.appendChild(canvasElement)
    const context = canvasElement.getContext('2d')
    if (context === null) {
      canvasElement.remove()
      return
    }

    const width = host.clientWidth > 0 ? host.clientWidth : 520
    const height = host.clientHeight > 0 ? host.clientHeight : 320
    const ratio = Math.min(window.devicePixelRatio, 2)
    canvasElement.width = width * ratio
    canvasElement.height = height * ratio
    context.scale(ratio, ratio)

    const min = mesh.bounds.min
    const max = mesh.bounds.max
    const centerX = ((min[0] ?? 0) + (max[0] ?? 0)) / 2
    const centerY = ((min[1] ?? 0) + (max[1] ?? 0)) / 2
    const span = Math.max((max[0] ?? 0) - (min[0] ?? 0), (max[1] ?? 0) - (min[1] ?? 0), 0.001)
    const scale = (Math.min(width, height) * 0.86) / span
    const project = (x: number, y: number): [number, number] => [
      width / 2 + (x - centerX) * scale,
      height / 2 - (y - centerY) * scale,
    ]

    const palette: [number, number, number][] = [
      [106, 166, 255],
      [245, 165, 36],
      [47, 191, 113],
      [192, 132, 252],
      [255, 122, 122],
      [34, 211, 238],
    ]
    const trianglePart = new Array<number>(mesh.triangleCount).fill(-1)
    mesh.parts.forEach((part, partIndex) => {
      const start = Math.floor(part.indexOffset / 3)
      const end = Math.min(mesh.triangleCount, start + part.triangleCount)
      for (let index = start; index < end; index += 1) trianglePart[index] = partIndex
    })

    type Pick = { kind: 'region' | 'drc'; index: number; x: number; y: number }
    let picks: Pick[] = []

    const draw = (): void => {
      context.clearRect(0, 0, width, height)
      picks = []
      const vertices = mesh.vertices
      for (let index = 0; index < mesh.triangleCount; index += 1) {
        const path: [number, number][] = []
        for (let corner = 0; corner < 3; corner += 1) {
          const vertexIndex = mesh.indices[index * 3 + corner] ?? 0
          path.push(
            project(vertices[vertexIndex * 3] ?? 0, vertices[vertexIndex * 3 + 1] ?? 0),
          )
        }
        const part = trianglePart[index] ?? -1
        const rgb = part >= 0 ? palette[part % palette.length] ?? palette[0]! : palette[0]!
        context.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.55)`
        context.beginPath()
        path.forEach(([x, y], corner) => {
          if (corner === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        })
        context.closePath()
        context.fill()
      }

      ;(annotations?.regions ?? []).forEach((region, index) => {
        const focused = focus?.kind === 'region' && focus.index === index
        const topLeft = project(region.min[0], region.max[1])
        const bottomRight = project(region.max[0], region.min[1])
        const x = Math.min(topLeft[0], bottomRight[0])
        const y = Math.min(topLeft[1], bottomRight[1])
        const w = Math.abs(bottomRight[0] - topLeft[0])
        const h = Math.abs(bottomRight[1] - topLeft[1])
        context.fillStyle = focused ? 'rgba(255, 212, 0, 0.22)' : 'rgba(255, 77, 79, 0.16)'
        context.fillRect(x, y, Math.max(2, w), Math.max(2, h))
        context.strokeStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 77, 79, 0.9)'
        context.lineWidth = focused ? 2.4 : 1.2
        context.strokeRect(x, y, Math.max(2, w), Math.max(2, h))
        picks.push({ kind: 'region', index, x: x + w / 2, y: y + h / 2 })
      })

      ;(annotations?.drcPoints ?? []).forEach((point, index) => {
        const focused = focus?.kind === 'drc' && focus.index === index
        const [x, y] = project(point.x, point.y)
        context.fillStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 59, 48, 0.95)'
        context.beginPath()
        context.arc(x, y, focused ? 5.5 : 3.2, 0, Math.PI * 2)
        context.fill()
        picks.push({ kind: 'drc', index, x, y })
      })
    }

    let dragging = false
    let moved = 0
    let lastX = 0
    let lastY = 0
    const onPointerDown = (event: PointerEvent): void => {
      dragging = true
      moved = 0
      lastX = event.clientX
      lastY = event.clientY
      canvasElement.setPointerCapture(event.pointerId)
    }
    const onPointerMove = (event: PointerEvent): void => {
      if (!dragging) return
      moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY)
      lastX = event.clientX
      lastY = event.clientY
    }
    const onPointerUp = (event: PointerEvent): void => {
      const wasClick = dragging && moved < 6
      dragging = false
      try {
        canvasElement.releasePointerCapture(event.pointerId)
      } catch {
        // Pointer may already be released by the browser.
      }
      if (!wasClick || picks.length === 0) return
      const rect = canvasElement.getBoundingClientRect()
      const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * width
      const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * height
      let nearest: Pick | undefined
      let nearestDistance = 18
      for (const candidate of picks) {
        const distance = Math.hypot(candidate.x - x, candidate.y - y)
        if (distance < nearestDistance) {
          nearest = candidate
          nearestDistance = distance
        }
      }
      if (nearest === undefined) return
      const source =
        nearest.kind === 'region'
          ? annotations?.regions[nearest.index]?.source
          : annotations?.drcPoints[nearest.index]?.source
      if (source !== undefined) onSelect(nearest.kind, nearest.index, source)
    }

    canvasElement.addEventListener('pointerdown', onPointerDown)
    canvasElement.addEventListener('pointermove', onPointerMove)
    canvasElement.addEventListener('pointerup', onPointerUp)
    canvasElement.addEventListener('pointercancel', onPointerUp)
    draw()

    return () => {
      canvasElement.removeEventListener('pointerdown', onPointerDown)
      canvasElement.removeEventListener('pointermove', onPointerMove)
      canvasElement.removeEventListener('pointerup', onPointerUp)
      canvasElement.removeEventListener('pointercancel', onPointerUp)
      canvasElement.remove()
    }
  }, [mesh, annotations, focus, onSelect])

  return <div className="hermod-geometry-host hermod-pcb-host" ref={hostRef} />
}

function ModuleMap({
  canvas,
  highlightKinds,
}: {
  canvas: CanvasSnapshot
  highlightKinds: readonly string[]
}) {
  const slots = canvas.graph.slots.length === 0 ? DEFAULT_SLOTS : canvas.graph.slots
  const assigned = new Map(canvas.graph.modules.map((module) => [module.slotId, module]))

  return (
    <section className="hermod-module-map" aria-label="模块图">
      <header>
        <h3>模块图</h3>
        <span className="hermod-pill">来自选型画布</span>
      </header>
      <div className="hermod-map-grid">
        {slots.map((slot) => {
          const module: CanvasModule | undefined = assigned.get(slot.id)
          return (
            <div
              key={slot.id}
              className="hermod-map-slot"
              data-filled={module === undefined ? undefined : true}
              data-highlight={
                module === undefined ? undefined : highlightKinds.includes(module.kind) || undefined
              }
            >
              <span>{slot.label}</span>
              <strong>{module?.label ?? '空槽位'}</strong>
              <small>{module?.detail ?? slot.accepts}</small>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function EvidenceCard({
  check,
  active,
  canLocate,
  onLocate,
  canLocateSchematic,
  onLocateSchematic,
  onFocus,
}: {
  check: GateCheck
  active: boolean
  canLocate: boolean
  onLocate: (check: GateCheck) => void
  canLocateSchematic: boolean
  onLocateSchematic: (check: GateCheck) => void
  onFocus: (check: GateCheck) => void
}) {
  return (
    <article className="hermod-card" data-passed={check.passed} data-active={active || undefined}>
      <header>
        <strong>{check.tool}</strong>
        <span
          className={`hermod-pill ${check.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
        >
          {check.passed ? 'PASS' : 'FAIL'}
        </span>
        <button type="button" className="hermod-link" onClick={() => onFocus(check)}>
          关联模块
        </button>
        {canLocate ? (
          <button type="button" className="hermod-link" onClick={() => onLocate(check)}>
            定位几何
          </button>
        ) : null}
        {canLocateSchematic ? (
          <button
            type="button"
            className="hermod-link"
            onClick={() => onLocateSchematic(check)}
          >
            定位原理图
          </button>
        ) : null}
      </header>
      <dl>
        <div>
          <dt>执行器</dt>
          <dd>
            {check.executor}/{check.check}
          </dd>
        </div>
        <div>
          <dt>库版本</dt>
          <dd>{check.library_version}</dd>
        </div>
      </dl>
      {check.errors.length === 0 ? null : (
        <ul className="hermod-errors">
          {check.errors.map((error, index) => (
            <li key={`${error.code}.${index}`}>
              <code>{error.code}</code>
              {error.refDes === undefined ? null : <em>{error.refDes}</em>}
              <span>{error.message}</span>
            </li>
          ))}
        </ul>
      )}
      {check.evidence.length === 0 ? null : (
        <details>
          <summary>证据（{check.evidence.length}）</summary>
          <ul>
            {check.evidence.map((item, index) => (
              <li key={`${item.kind}.${index}`}>
                <strong>{item.kind}</strong> {item.detail}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}

function DecisionCard({
  node,
  answer,
  onAnswer,
}: {
  node: DecisionNode | undefined
  answer: string | undefined
  onAnswer: (node: DecisionNode, optionId: string) => Promise<void>
}) {
  if (node === undefined) {
    return (
      <section className="hermod-decision">
        <header>
          <h3>决策队列</h3>
          <span className="hermod-pill">空闲</span>
        </header>
        <p className="hermod-evidence">当前没有待决策项。门禁发现信息缺失时，决策节点会出现在这里。</p>
      </section>
    )
  }

  const recommendation = node.recommendation
  const recommendedId = recommendation?.optionId ?? node.recommendedOptionId
  const tier = recommendation?.tier ?? node.recommendationTier ?? 'A'
  const confidence = recommendation?.confidence
  const basis = recommendation?.basis ?? node.recommendationBasis ?? []

  return (
    <section className="hermod-decision">
      <header>
        <h3>{node.title}</h3>
        <span className="hermod-pill hermod-pill--warning">待决策</span>
      </header>
      <p className="hermod-evidence">{node.evidence}</p>
      <ul>
        {node.options.map((option) => (
          <li
            key={option.id}
            data-selected={answer === option.id || undefined}
            data-recommended={recommendedId === option.id || undefined}
          >
            <button type="button" onClick={() => void onAnswer(node, option.id)}>
              <strong>
                {option.label}
                {recommendedId === option.id ? (
                  <em>
                    ★ Mimir 推荐 · {tier} 级
                    {confidence === undefined
                      ? ''
                      : ` · ${IMPACT_LABELS[confidence]}置信`}
                  </em>
                ) : null}
              </strong>
              <small>{option.description}</small>
              <span className="hermod-option-meta">
                成本 {IMPACT_LABELS[option.cost]} · 风险 {IMPACT_LABELS[option.risk]} · 下游{' '}
                {formatChecks(option.downstream)}
              </span>
              {recommendedId === option.id && basis.length > 0 ? (
                <span className="hermod-basis">依据：{basis.join('；')}</span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
      <input placeholder="其他方案，自由输入…" aria-label="其他方案" />
      <footer>
        <span>{`字段：${node.field}`}</span>
      </footer>
    </section>
  )
}
