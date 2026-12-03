import { useState } from 'react'
import type { DebugCase, UpgradeProposal } from '../../api.js'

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

export interface DebugController {
  cases: DebugCase[]
  upgradesByCase: Record<string, UpgradeProposal[]>
  upgradeBusy: string | undefined
  titleOf: (cardId: string) => string
  onSelectCard: (cardId: string) => void
  onReport: (symptom: string) => void
  onConfirm: (
    caseId: string,
    suggestionId: string,
    evidence: string,
    passed: boolean,
  ) => void
  onResolve: (caseId: string, resolution: 'passed' | 'failed', evidence: string) => void
  onApplyUpgrades: (caseId: string, upgradeIds: string[]) => void
  onShowFlow: () => void
}

/** Bench-debug loop: symptom localization, evidence confirmation, upgrades. */
export function DebugPanel({ controller }: { controller: DebugController }) {
  const [symptom, setSymptom] = useState('')
  const [evidence, setEvidence] = useState<Record<string, string>>({})
  const [upgradeSelection, setUpgradeSelection] = useState<Record<string, string[]>>({})

  const upgradeIdsFor = (caseId: string, list: UpgradeProposal[]): string[] =>
    upgradeSelection[caseId] ??
    list.filter((entry) => entry.priority === 'recommended').map((entry) => entry.id)

  const toggleUpgrade = (caseId: string, upgradeId: string, list: UpgradeProposal[]): void => {
    const current = upgradeIdsFor(caseId, list)
    const next = current.includes(upgradeId)
      ? current.filter((entry) => entry !== upgradeId)
      : [...current, upgradeId]
    setUpgradeSelection((previous) => ({ ...previous, [caseId]: next }))
  }

  return (
    <section className="hermod-debug-panel hermod-debug" aria-label="实机调试">
      <header>
        <strong>实机调试</strong>
        <span className="hermod-tree-hint">症状定位 → 逐项确认 → 静默回流</span>
      </header>
      <div className="hermod-debug-report">
        <input
          value={symptom}
          placeholder="描述实机问题，例如：USB 供电不稳，插上电池后掉压"
          onChange={(event) => setSymptom(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && symptom.trim() !== '') {
              controller.onReport(symptom)
              setSymptom('')
            }
          }}
        />
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={symptom.trim() === ''}
          onClick={() => {
            controller.onReport(symptom)
            setSymptom('')
          }}
        >
          定位问题
        </button>
      </div>

      {controller.cases.length === 0 ? (
        <p className="hermod-tree-hint">暂无调试会话。提交症状后，插件会在图上高亮候选功能卡。</p>
      ) : (
        <ul className="hermod-debug-cases">
          {controller.cases.map((entry) => (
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
                    onClick={() => controller.onSelectCard(cardId)}
                  >
                    {controller.titleOf(cardId)}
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
                          value={evidence[suggestion.id] ?? ''}
                          placeholder="实测证据（通过时必填）"
                          onChange={(event) =>
                            setEvidence((previous) => ({
                              ...previous,
                              [suggestion.id]: event.target.value,
                            }))
                          }
                        />
                        <button
                          type="button"
                          className="hermod-button"
                          disabled={(evidence[suggestion.id] ?? '').trim() === ''}
                          onClick={() =>
                            controller.onConfirm(
                              entry.id,
                              suggestion.id,
                              evidence[suggestion.id] ?? '',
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
                            controller.onConfirm(
                              entry.id,
                              suggestion.id,
                              evidence[suggestion.id] ?? '',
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
                    {(controller.upgradesByCase[entry.id] ?? []).length === 0 ? (
                      <p className="hermod-tree-hint">暂无升级建议。</p>
                    ) : (
                      <ul>
                        {(controller.upgradesByCase[entry.id] ?? []).map((proposal) => {
                          const list = controller.upgradesByCase[entry.id] ?? []
                          const checked = upgradeIdsFor(entry.id, list).includes(proposal.id)
                          return (
                            <li key={proposal.id} data-priority={proposal.priority}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleUpgrade(entry.id, proposal.id, list)}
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
                          upgradeIdsFor(entry.id, controller.upgradesByCase[entry.id] ?? [])
                            .length === 0 || controller.upgradeBusy === entry.id
                        }
                        onClick={() =>
                          controller.onApplyUpgrades(
                            entry.id,
                            upgradeIdsFor(entry.id, controller.upgradesByCase[entry.id] ?? []),
                          )
                        }
                      >
                        {controller.upgradeBusy === entry.id ? '生成中…' : '生成升级提案'}
                      </button>
                      <button
                        type="button"
                        className="hermod-button"
                        onClick={controller.onShowFlow}
                      >
                        到流程视图处理
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="hermod-debug-resolve">
                  <input
                    value={evidence[entry.id] ?? ''}
                    placeholder="整体确认证据（通过时必填）"
                    onChange={(event) =>
                      setEvidence((previous) => ({
                        ...previous,
                        [entry.id]: event.target.value,
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="hermod-button"
                    disabled={(evidence[entry.id] ?? '').trim() === ''}
                    onClick={() =>
                      controller.onResolve(entry.id, 'passed', evidence[entry.id] ?? '')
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
  )
}
