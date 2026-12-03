import { useEffect, useState } from 'react'
import type {
  CanvasCandidate,
  CanvasCandidateOutcome,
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
              <button
                type="button"
                className="hermod-tree-edge-remove"
                onClick={() => controller.onRemoveAlternate(cardId, alternate.mpn)}
              >
                移除
              </button>
            </li>
          ))}
        </ul>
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
                    <div className="hermod-candidate-actions">
                      <button
                        type="button"
                        className="hermod-button hermod-button--primary"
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
