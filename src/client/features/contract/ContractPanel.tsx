import { useEffect, useState } from 'react'
import type { CanvasStage, GateReport } from '../../api.js'

const GATE_STAGES: { id: CanvasStage; label: string }[] = [
  { id: 'sourcing', label: '选型' },
  { id: 'electrical', label: '电子设计' },
  { id: 'mechanical', label: '机械设计' },
  { id: 'cross_domain', label: '跨域校验' },
  { id: 'debug', label: '调试回流' },
]

/** Raw contract editor plus deterministic stage gate buttons. */
export function ContractPanel({
  contract,
  revision,
  gateReports,
  busyStage,
  onApply,
  onRunGate,
}: {
  contract: Record<string, unknown>
  revision: number
  gateReports: GateReport[]
  busyStage: CanvasStage | undefined
  onApply: (patch: Record<string, unknown>) => void
  onRunGate: (stage: CanvasStage) => void
}) {
  const [text, setText] = useState(() => JSON.stringify(contract, null, 2))
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    setText(JSON.stringify(contract, null, 2))
    setError(undefined)
  }, [revision])

  const submit = (): void => {
    try {
      const parsed: unknown = JSON.parse(text)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error('契约必须是 JSON 对象。')
      }
      setError(undefined)
      onApply(parsed as Record<string, unknown>)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  return (
    <section className="hermod-contract-panel" aria-label="契约">
      <header>
        <strong>契约与门禁</strong>
        <span className="hermod-tree-hint">编辑后写回画布；门禁结果落到证据标签。</span>
      </header>
      <textarea
        value={text}
        spellCheck={false}
        aria-label="契约 JSON"
        onChange={(event) => setText(event.target.value)}
      />
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      <div className="hermod-contract-actions">
        <button type="button" className="hermod-button hermod-button--primary" onClick={submit}>
          写回契约
        </button>
        {GATE_STAGES.map((stage) => {
          const report = gateReports.find((entry) => entry.stage === stage.id)
          return (
            <button
              key={stage.id}
              type="button"
              className="hermod-button"
              data-passed={report === undefined ? undefined : report.passed}
              disabled={busyStage !== undefined}
              onClick={() => onRunGate(stage.id)}
            >
              {busyStage === stage.id
                ? '运行中…'
                : `${stage.label}门禁${report === undefined ? '' : report.passed ? ' · 通过' : ' · 失败'}`}
            </button>
          )
        })}
      </div>
    </section>
  )
}
