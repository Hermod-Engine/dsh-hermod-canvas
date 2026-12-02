import { useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

type StageId = 'proposal' | 'sourcing' | 'electrical' | 'mechanical' | 'cross' | 'reflux'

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
  { id: 'cross', label: '跨域校验', hint: '证据矩阵', status: 'pending' },
  { id: 'reflux', label: '调试回流', hint: '知识飞轮', status: 'pending' },
]

interface ModuleChip {
  id: string
  label: string
  detail: string
}

const PALETTE: readonly ModuleChip[] = [
  { id: 'mcu', label: 'MCU', detail: 'ESP32-S3 / 240 MHz' },
  { id: 'power', label: '电源', detail: 'USB-C PD 20 W' },
  { id: 'usb', label: 'USB 接口', detail: 'USB-C 16P' },
  { id: 'sensor', label: '传感器', detail: 'IMU 6 轴' },
  { id: 'storage', label: '存储', detail: 'microSD' },
]

interface SlotState {
  id: string
  label: string
  accepts: string
  assigned: ModuleChip | undefined
}

const INITIAL_SLOTS: readonly SlotState[] = [
  { id: 'cpu', label: '主控', accepts: 'MCU', assigned: undefined },
  { id: 'rail', label: '供电', accepts: '电源', assigned: undefined },
  { id: 'io', label: '接口', accepts: 'USB 接口', assigned: undefined },
]

interface Requirement {
  name: string
  form: string
  power: string
  interfaces: string
  environment: string
  cost: string
}

const EMPTY_REQUIREMENT: Requirement = {
  name: '',
  form: '掌上设备，100 × 60 × 20 mm',
  power: 'USB-C 供电，电池可拆',
  interfaces: 'USB-C × 1，调试串口 × 1',
  environment: '室内 0–40 °C',
  cost: '样机 BOM ≤ ¥300',
}

interface RiskHotspot {
  level: 'Critical' | 'Warning' | 'Info'
  text: string
}

const HOTSPOTS: readonly RiskHotspot[] = [
  { level: 'Critical', text: '主控槽位未选择，阶段无法推进' },
  { level: 'Warning', text: 'USB-C 供电将触发 Magni 紧凑空间干涉检查' },
  { level: 'Info', text: 'Mimir 推荐来源：A 级知识 manual_supply' },
]

interface DecisionOption {
  id: string
  label: string
  detail: string
  recommended: boolean
}

const DECISION_OPTIONS: readonly DecisionOption[] = [
  {
    id: 'usb-pd',
    label: 'USB-C PD',
    detail: '单口供电 + 可拆电池；触发 Magni 干涉检查（约 12 s）',
    recommended: true,
  },
  {
    id: 'barrel',
    label: 'DC 圆口',
    detail: '成本最低；外壳需额外开孔，触发 1 项 Warning',
    recommended: false,
  },
  {
    id: 'battery',
    label: '仅 18650 电池',
    detail: '移动性最好；充电链路增加 2 个器件',
    recommended: false,
  },
]

/**
 * Render the Hermod design canvas skeleton.
 *
 * This P0 slice carries local interaction only: stage selection, the
 * requirement form, module drag-and-drop, a CCS option card, and the proposal
 * revision bar. Host persistence and gate execution arrive with the Heimdall
 * canvas service.
 * @param _props - the main-panel owner share (no owner data yet).
 * @returns the canvas surface.
 */
export function HermodCanvas(_props: PropsRuntime<'main'>) {
  const [stage, setStage] = useState<StageId>('sourcing')
  const [requirement, setRequirement] = useState<Requirement>(EMPTY_REQUIREMENT)
  const [slots, setSlots] = useState<readonly SlotState[]>(INITIAL_SLOTS)
  const [answer, setAnswer] = useState<string | undefined>(undefined)
  const [revision, setRevision] = useState('')
  const [diff, setDiff] = useState<string | undefined>(undefined)

  const assign = (slotId: string, chipId: string): void => {
    const chip = PALETTE.find((item) => item.id === chipId)
    if (chip === undefined) return
    setSlots((current) =>
      current.map((slot) => (slot.id === slotId ? { ...slot, assigned: chip } : slot)),
    )
  }

  const current = STAGES.find((item) => item.id === stage) ?? STAGES[0]!

  return (
    <div className="hermod-canvas">
      <header className="hermod-header">
        <div className="hermod-title">
          <span className="hermod-mark">H</span>
          <div>
            <strong>Hermod 设计画布</strong>
            <span className="hermod-subtitle">修订 r7 · 提案已接受</span>
          </div>
        </div>
        <div className="hermod-header-actions">
          <span className="hermod-pill hermod-pill--draft">Draft</span>
          <button type="button" className="hermod-button">
            运行门禁
          </button>
          <button type="button" className="hermod-button hermod-button--ghost">
            历史
          </button>
        </div>
      </header>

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
          {stage === 'proposal' ? (
            <RequirementForm value={requirement} onChange={setRequirement} />
          ) : stage === 'sourcing' ? (
            <SourcingBoard slots={slots} onAssign={assign} />
          ) : (
            <StagePlaceholder stage={current} />
          )}
        </section>

        <aside className="hermod-side" aria-label="决策与风险">
          <DecisionCard answer={answer} onAnswer={setAnswer} />
          <section className="hermod-hotspots">
            <h3>风险热点</h3>
            <ul>
              {HOTSPOTS.map((hotspot) => (
                <li key={hotspot.text} data-level={hotspot.level}>
                  <span>{hotspot.level}</span>
                  <p>{hotspot.text}</p>
                </li>
              ))}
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
          onChange={(event) => {
            setRevision(event.target.value)
            setDiff(undefined)
          }}
        />
        <button
          type="button"
          className="hermod-button"
          disabled={revision.trim() === ''}
          onClick={() =>
            setDiff(
              '供电：DC 圆口 → USB-C PD；电池：不可拆 → 可拆 18650。受影响决策：供电方案、外壳开孔。',
            )
          }
        >
          预览变更
        </button>
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={diff === undefined}
          onClick={() => {
            setDiff('已应用：画布打回 Draft，等待重新校验。')
            setRevision('')
          }}
        >
          应用并重新校验
        </button>
        {diff === undefined ? null : <p className="hermod-diff">{diff}</p>}
      </footer>
    </div>
  )
}

function RequirementForm({
  value,
  onChange,
}: {
  value: Requirement
  onChange: (next: Requirement) => void
}) {
  const field = (key: keyof Requirement) => ({
    value: value[key],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...value, [key]: event.target.value }),
  })

  return (
    <form className="hermod-form" onSubmit={(event) => event.preventDefault()}>
      <div className="hermod-board-head">
        <h2>产品需求</h2>
        <p>唯一的表单入口；提交后生成新的 Draft 画布。</p>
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
        生成提案
      </button>
    </form>
  )
}

function SourcingBoard({
  slots,
  onAssign,
}: {
  slots: readonly SlotState[]
  onAssign: (slotId: string, chipId: string) => void
}) {
  return (
    <div className="hermod-sourcing">
      <div className="hermod-board-head">
        <h2>选型</h2>
        <p>把模块拖入槽位；缺信息时槽位会就地生成 CCS 决策节点。</p>
      </div>
      <div className="hermod-palette" aria-label="模块库">
        {PALETTE.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="hermod-chip"
            draggable
            onDragStart={(event) => event.dataTransfer.setData('text/hermod-module', chip.id)}
          >
            <strong>{chip.label}</strong>
            <small>{chip.detail}</small>
          </button>
        ))}
      </div>
      <div className="hermod-slots">
        {slots.map((slot) => (
          <div
            key={slot.id}
            className="hermod-slot"
            data-filled={slot.assigned === undefined ? undefined : true}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              onAssign(slot.id, event.dataTransfer.getData('text/hermod-module'))
            }}
          >
            <span className="hermod-slot-label">{slot.label}</span>
            {slot.assigned === undefined ? (
              <span className="hermod-slot-empty">拖入 {slot.accepts}</span>
            ) : (
              <span className="hermod-slot-filled">
                <strong>{slot.assigned.label}</strong>
                <small>{slot.assigned.detail}</small>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function StagePlaceholder({ stage }: { stage: Stage }) {
  return (
    <div className="hermod-placeholder">
      <div className="hermod-board-head">
        <h2>{stage.label}</h2>
        <p>{stage.hint}：该阶段的画布与证据卡将在 P1/P2 接入执行器服务。</p>
      </div>
      <div className="hermod-blocks">
        <div className="hermod-block">模块框图</div>
        <div className="hermod-block">执行器证据</div>
        <div className="hermod-block">风险热点</div>
      </div>
    </div>
  )
}

function DecisionCard({
  answer,
  onAnswer,
}: {
  answer: string | undefined
  onAnswer: (id: string) => void
}) {
  return (
    <section className="hermod-decision">
      <header>
        <h3>决策 3 · 供电方案</h3>
        <span className="hermod-pill hermod-pill--warning">Warning</span>
      </header>
      <p className="hermod-evidence">
        证据：USB-C 供电将触发 Magni 紧凑空间干涉检查（预计 12 s）。
      </p>
      <ul>
        {DECISION_OPTIONS.map((option) => (
          <li key={option.id} data-selected={answer === option.id || undefined}>
            <button type="button" onClick={() => onAnswer(option.id)}>
              <strong>
                {option.label}
                {option.recommended ? <em>★ Mimir 推荐 · A 级</em> : null}
              </strong>
              <small>{option.detail}</small>
            </button>
          </li>
        ))}
      </ul>
      <input placeholder="其他方案，自由输入…" aria-label="其他方案" />
      <footer>
        <span>{answer === undefined ? '未决策' : '已决策 · 来源：用户点选'}</span>
      </footer>
    </section>
  )
}
