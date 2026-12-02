import { useEffect, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { CanvasPanelInjected } from './api.js'
import type {
  CanvasGateOutcome,
  CanvasModule,
  CanvasSnapshot,
  CanvasStage,
  DecisionNode,
  GateCheck,
  GateReport,
  ImpactLevel,
  ModuleImpactPreview,
  RiskHotspot,
  RiskLevel,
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

      <div className="hermod-body">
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

        <section className="hermod-board" aria-label={current.label}>
          {loading ? (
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

      <footer className="hermod-revision">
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
                      focus !== undefined &&
                      focus.executor === check.executor &&
                      focus.check === check.check
                    }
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
  onFocus,
}: {
  check: GateCheck
  active: boolean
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
