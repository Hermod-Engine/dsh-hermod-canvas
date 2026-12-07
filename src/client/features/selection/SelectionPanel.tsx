import { useEffect, useState } from 'react'
import type {
  CanvasCandidate,
  CanvasCandidateOutcome,
  SelectionConstraint,
  SelectionReviewRecord,
  SelectionTypeSpec,
  WorkspaceNode,
} from '../../api.js'

export interface SelectionController {
  types: SelectionTypeSpec[]
  busy: boolean
  onType: (cardId: string, type: string) => void
  onSearch: (cardId: string, text?: string) => Promise<CanvasCandidateOutcome>
  onBind: (cardId: string, candidate: CanvasCandidate, quantity: number) => void
  onAlternate: (cardId: string, candidate: CanvasCandidate) => void
  onRemoveAlternate: (cardId: string, mpn: string) => void
  onPromoteAlternate: (cardId: string, mpn: string) => void
  onLock: (cardId: string, locked: boolean) => void
  onConstraints: (cardId: string, constraints: SelectionConstraint[]) => void
  onUndoReview: (cardId: string, decisionId: string) => void
}

interface ConstraintDraft {
  min: string
  max: string
  equals: string
  includes: string
}

const EMPTY_DRAFT: ConstraintDraft = { min: '', max: '', equals: '', includes: '' }

function eligibilityReasons(candidate: CanvasCandidate): string[] {
  const eligibility = candidate.eligibility
  if (eligibility === undefined) return []
  return [
    ...eligibility.missingAttributes.map((attribute) => `缺少属性 ${attribute}`),
    ...eligibility.missingPorts.map((port) => `缺少端口 ${port}`),
    ...eligibility.unmetConstraints.map(
      (entry) => `${entry.attribute} ${entry.reason}`,
    ),
  ]
}

function specFor(types: SelectionTypeSpec[], selectionType: string): SelectionTypeSpec | undefined {
  return (
    types.find((spec) => spec.id === selectionType) ??
    types.find(
      (spec) =>
        selectionType.startsWith(`${spec.id}.`) || spec.id.startsWith(`${selectionType}.`),
    )
  )
}

function reviewLabel(record: SelectionReviewRecord): string {
  if (record.choice === 'keep') return `保留 ${record.selectedMpn ?? record.previousMpn ?? '主选型'}`
  if (record.choice === 'switch') {
    return `${record.previousMpn ?? '?'} → ${record.selectedMpn ?? '?'}`
  }
  if (record.choice === 'undo') {
    return `撤销切换：${record.selectedMpn ?? '?'}`
  }
  if (record.choice === 'defer') return '暂缓复核'
  return '自由方案'
}

function latestSwitchReview(
  reviews: SelectionReviewRecord[],
  currentMpn: string | undefined,
): SelectionReviewRecord | undefined {
  if (currentMpn === undefined) return undefined
  for (let index = reviews.length - 1; index >= 0; index -= 1) {
    const record = reviews[index]!
    if (record.choice !== 'switch') continue
    const undone = reviews.some(
      (later) =>
        later.choice === 'undo' && later.undoesDecisionId === record.decisionId,
    )
    if (undone) continue
    return record.selectedMpn === currentMpn ? record : undefined
  }
  return undefined
}

function reviewTime(value: string): string {
  return value.replace('T', ' ').slice(0, 19)
}

/**
 * Card selection binding for the graph inspector. Mirrors the classic design
 * tree panel: type dropdown, primary selection, candidate search, alternates.
 */
export function SelectionPanel({
  node,
  controller,
}: {
  node: WorkspaceNode
  controller: SelectionController
}) {
  const cardId = node.cardId
  const [candidateOpen, setCandidateOpen] = useState(false)
  const [candidateText, setCandidateText] = useState('')
  const [candidateOutcome, setCandidateOutcome] = useState<
    CanvasCandidateOutcome | undefined
  >(undefined)
  const [candidateBusy, setCandidateBusy] = useState(false)
  const [candidateError, setCandidateError] = useState<string | undefined>(undefined)
  const [quantity, setQuantity] = useState(1)
  const [constraintDrafts, setConstraintDrafts] = useState<Record<string, ConstraintDraft>>({})
  const [constraintNote, setConstraintNote] = useState<string | undefined>(undefined)

  useEffect(() => {
    const next: Record<string, ConstraintDraft> = {}
    for (const entry of node.selectionConstraints ?? []) {
      next[entry.attribute] = {
        min: entry.min === undefined ? '' : String(entry.min),
        max: entry.max === undefined ? '' : String(entry.max),
        equals: entry.equals === undefined ? '' : String(entry.equals),
        includes: entry.includes ?? '',
      }
    }
    setConstraintDrafts(next)
    setConstraintNote(undefined)
  }, [node.id, node.selectionType, JSON.stringify(node.selectionConstraints)])

  useEffect(() => {
    setCandidateOpen(false)
    setCandidateOutcome(undefined)
    setCandidateText('')
    setCandidateError(undefined)
    setQuantity(1)
  }, [node.id, node.selectionType])

  if (cardId === undefined) {
    return <p className="hermod-empty">该节点没有可选型的卡片。</p>
  }
  if (node.selectionType === undefined) {
    return <p className="hermod-empty">此卡没有选型类型。</p>
  }

  const spec = specFor(controller.types, node.selectionType)
  const constraintAttributes = [
    ...new Set([...(spec?.requiredAttributes ?? []), ...Object.keys(constraintDrafts)]),
  ]
  const primaryLocked = node.selection?.locked === true
  const reviews = node.selectionReviews ?? []
  const lastSwitch = latestSwitchReview(reviews, node.selection?.mpn)
  const undoable = primaryLocked ? undefined : lastSwitch
  const updateDraft = (
    attribute: string,
    key: keyof ConstraintDraft,
    value: string,
  ): void => {
    setConstraintDrafts((previous) => ({
      ...previous,
      [attribute]: { ...(previous[attribute] ?? EMPTY_DRAFT), [key]: value },
    }))
  }
  const saveConstraints = (): void => {
    const constraints: SelectionConstraint[] = []
    for (const [attribute, draft] of Object.entries(constraintDrafts)) {
      const constraint: SelectionConstraint = { attribute }
      const min = draft.min.trim()
      const max = draft.max.trim()
      if (min !== '' && Number.isFinite(Number(min))) constraint.min = Number(min)
      if (max !== '' && Number.isFinite(Number(max))) constraint.max = Number(max)
      if (draft.equals.trim() !== '') constraint.equals = draft.equals.trim()
      if (draft.includes.trim() !== '') constraint.includes = draft.includes.trim()
      if (
        constraint.min === undefined &&
        constraint.max === undefined &&
        constraint.equals === undefined &&
        constraint.includes === undefined
      ) {
        continue
      }
      constraints.push(constraint)
    }
    controller.onConstraints(cardId, constraints)
    setConstraintNote(`已提交 ${constraints.length} 条约束。`)
  }

  const resetCandidates = (): void => {
    setCandidateOpen(false)
    setCandidateOutcome(undefined)
    setCandidateError(undefined)
  }

  const openCandidates = (): void => {
    if (cardId === undefined) return
    setCandidateOpen(true)
    setCandidateBusy(true)
    setCandidateError(undefined)
    void controller
      .onSearch(cardId)
      .then((outcome) => {
        setCandidateOutcome(outcome)
      })
      .catch((failure: unknown) =>
        setCandidateError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setCandidateBusy(false))
  }

  const searchCandidates = (): void => {
    if (cardId === undefined) return
    setCandidateBusy(true)
    setCandidateError(undefined)
    void controller
      .onSearch(cardId, candidateText)
      .then((outcome) => setCandidateOutcome(outcome))
      .catch((failure: unknown) =>
        setCandidateError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setCandidateBusy(false))
  }

  return (
    <section className="hermod-selection-panel" aria-label="选型">
      <label className="hermod-selection-type">
        <span>选型类型</span>
        <select
          value={node.selectionType}
          onChange={(event) => controller.onType(cardId, event.target.value)}
        >
          {controller.types.some((spec) => spec.id === node.selectionType) ? null : (
            <option value={node.selectionType}>{node.selectionType}</option>
          )}
          {controller.types.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.label} · {spec.id}
            </option>
          ))}
        </select>
      </label>

      <section className="hermod-inspector-section hermod-selection-constraints">
        <header>
          <strong>选型硬约束</strong>
          <span className="hermod-tree-hint">{constraintAttributes.length} 个属性</span>
        </header>
        {constraintAttributes.length === 0 ? (
          <p className="hermod-tree-hint">此类型没有声明必需属性。</p>
        ) : (
          <ul>
            {constraintAttributes.map((attribute) => {
              const draft = constraintDrafts[attribute] ?? EMPTY_DRAFT
              return (
                <li key={attribute}>
                  <code>{attribute}</code>
                  <div className="hermod-constraint-inputs">
                    <input
                      placeholder="min"
                      aria-label={`${attribute} 最小值`}
                      value={draft.min}
                      onChange={(event) => updateDraft(attribute, 'min', event.target.value)}
                    />
                    <input
                      placeholder="max"
                      aria-label={`${attribute} 最大值`}
                      value={draft.max}
                      onChange={(event) => updateDraft(attribute, 'max', event.target.value)}
                    />
                    <input
                      placeholder="equals"
                      aria-label={`${attribute} 等于`}
                      value={draft.equals}
                      onChange={(event) => updateDraft(attribute, 'equals', event.target.value)}
                    />
                    <input
                      placeholder="includes"
                      aria-label={`${attribute} 包含`}
                      value={draft.includes}
                      onChange={(event) => updateDraft(attribute, 'includes', event.target.value)}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <div className="hermod-tree-actions">
          <button
            type="button"
            className="hermod-button"
            disabled={controller.busy}
            onClick={saveConstraints}
          >
            保存约束
          </button>
          {constraintNote === undefined ? null : (
            <span className="hermod-tree-hint">{constraintNote}</span>
          )}
        </div>
      </section>

      {node.selection === undefined ? (
        <p className="hermod-tree-hint">尚未绑定主选型。</p>
      ) : (
        <div className="hermod-selection-primary">
          <div>
            <strong>{node.selection.mpn}</strong>
            <span>{node.selection.manufacturer}</span>
          </div>
          <p>
            数量 {node.selection.quantity} · {node.selection.source} ·{' '}
            {node.selection.locked ? '已锁定' : '未锁定'}
          </p>
          {node.selection.offers[0] === undefined ? (
            <p>暂无报价</p>
          ) : (
            <p>
              {node.selection.offers[0].supplier}
              {node.selection.offers[0].unitPrice === undefined
                ? ''
                : ` · ¥${node.selection.offers[0].unitPrice}`}
              {node.selection.offers[0].stock === undefined
                ? ''
                : ` · 库存 ${node.selection.offers[0].stock}`}
            </p>
          )}
          {node.selection.rationale === undefined ? null : <em>{node.selection.rationale}</em>}
        </div>
      )}

      <div className="hermod-tree-actions">
        <button
          type="button"
          className="hermod-button"
          disabled={controller.busy || candidateBusy}
          onClick={openCandidates}
        >
          查找候选
        </button>
        {node.selection === undefined ? null : (
          <button
            type="button"
            className="hermod-button"
            disabled={controller.busy}
            onClick={() => controller.onLock(cardId, !primaryLocked)}
          >
            {primaryLocked ? '解锁主选型' : '锁定主选型'}
          </button>
        )}
      </div>

      {(node.alternates ?? []).length === 0 ? null : (
        <ul className="hermod-selection-alternates">
          {(node.alternates ?? []).map((alternate) => (
            <li key={alternate.mpn}>
              <div>
                <strong>{alternate.mpn}</strong>
                <span>{alternate.manufacturer}</span>
              </div>
              {alternate.reason === undefined ? null : <em>{alternate.reason}</em>}
              <div className="hermod-alternate-actions">
                <button
                  type="button"
                  className="hermod-button"
                  disabled={controller.busy || primaryLocked}
                  title={primaryLocked ? '主选型已锁定，解锁后可晋升替代料' : undefined}
                  onClick={() => controller.onPromoteAlternate(cardId, alternate.mpn)}
                >
                  设为主选型
                </button>
                <button
                  type="button"
                  className="hermod-tree-edge-remove"
                  onClick={() => controller.onRemoveAlternate(cardId, alternate.mpn)}
                >
                  移除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {reviews.length === 0 ? null : (
        <section className="hermod-selection-history" aria-label="选型复核历史">
          <header>
            <strong>选型复核历史</strong>
            <span className="hermod-tree-hint">{reviews.length} 条</span>
          </header>
          <ul>
            {[...reviews].reverse().map((record, index) => (
              <li
                key={`${record.decisionId}-${record.reviewedAt}-${index}`}
                data-choice={record.choice}
              >
                <div>
                  <strong>{reviewLabel(record)}</strong>
                  <span>{reviewTime(record.reviewedAt)}</span>
                </div>
                {record.note === undefined ? null : <em>{record.note}</em>}
                {undoable?.decisionId === record.decisionId ? (
                  <button
                    type="button"
                    className="hermod-button"
                    disabled={controller.busy || primaryLocked}
                    title={primaryLocked ? '主选型已锁定，解锁后可撤销' : undefined}
                    onClick={() => controller.onUndoReview(cardId, record.decisionId)}
                  >
                    撤销切换
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {primaryLocked && lastSwitch !== undefined ? (
            <p className="hermod-tree-hint">主选型已锁定；解锁后可撤销最近的切换。</p>
          ) : null}
        </section>
      )}

      {candidateOpen ? (
        <div className="hermod-candidates">
          <header>
            <strong>候选卡片</strong>
            <button type="button" className="hermod-tree-edge-remove" onClick={resetCandidates}>
              关闭
            </button>
          </header>
          <div className="hermod-candidate-search">
            <input
              value={candidateText}
              placeholder="按 MPN / 厂商 / 描述搜索"
              onChange={(event) => setCandidateText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') searchCandidates()
              }}
            />
            <button
              type="button"
              className="hermod-button"
              disabled={candidateBusy}
              onClick={searchCandidates}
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
              onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))}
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
                    {candidate.description === undefined ? null : <p>{candidate.description}</p>}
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
                    {candidate.eligibility?.eligible === false ? (
                      <p className="hermod-form-error">
                        不满足：{eligibilityReasons(candidate).join('；')}
                      </p>
                    ) : null}
                    <div className="hermod-candidate-actions">
                      <button
                        type="button"
                        className="hermod-button hermod-button--primary"
                        disabled={
                          controller.busy ||
                          primaryLocked ||
                          candidate.eligibility?.eligible === false
                        }
                        title={
                          primaryLocked ? '主选型已锁定，解锁后可替换' : undefined
                        }
                        onClick={() => {
                          controller.onBind(cardId, candidate, quantity)
                          resetCandidates()
                        }}
                      >
                        设为主选型
                      </button>
                      {node.selection === undefined ? null : (
                        <button
                          type="button"
                          className="hermod-button"
                          disabled={
                            controller.busy || candidate.eligibility?.eligible === false
                          }
                          onClick={() => controller.onAlternate(cardId, candidate)}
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
      ) : null}
    </section>
  )
}
