import { useState } from 'react'
import type { DecisionNode, ImpactLevel } from '../../api.js'

const IMPACT_LABELS: Record<ImpactLevel, string> = {
  low: '低',
  medium: '中',
  high: '高',
}

function formatChecks(checks: { executor: string; check: string }[]): string {
  return checks.length === 0
    ? '无'
    : checks.map((entry) => `${entry.executor}/${entry.check}`).join('、')
}

/** Parse the optional writeback value: JSON when valid, otherwise raw text. */
function parseFieldValue(raw: string): unknown {
  const text = raw.trim()
  if (text === '') return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

export interface DecisionsController {
  busy: string | undefined
  onAnswer: (
    nodeId: string,
    resolution: { optionId?: string; freeText?: string; fieldValue?: unknown },
  ) => void
}

function DecisionItem({
  node,
  controller,
}: {
  node: DecisionNode
  controller: DecisionsController
}) {
  const [freeText, setFreeText] = useState('')
  const [fieldValue, setFieldValue] = useState('')
  const recommendation = node.recommendation
  const recommendedId = recommendation?.optionId ?? node.recommendedOptionId
  const tier = recommendation?.tier ?? node.recommendationTier ?? 'A'
  const confidence = recommendation?.confidence
  const basis = recommendation?.basis ?? node.recommendationBasis ?? []
  const busy = controller.busy === node.id

  const send = (resolution: { optionId?: string; freeText?: string }): void => {
    const parsed = parseFieldValue(fieldValue)
    controller.onAnswer(node.id, {
      ...resolution,
      ...(parsed === undefined ? {} : { fieldValue: parsed }),
    })
  }

  if (node.resolution !== undefined) {
    return (
      <li className="hermod-decision-resolved">
        <header>
          <strong>{node.title}</strong>
          <em>
            已解决
            {node.resolution.optionId === undefined ? '' : ` · ${node.resolution.optionId}`}
            {node.resolution.freeText === undefined ? '' : ` · ${node.resolution.freeText}`}
          </em>
        </header>
      </li>
    )
  }

  return (
    <li>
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
              data-recommended={recommendedId === option.id || undefined}
            >
              <button type="button" disabled={busy} onClick={() => send({ optionId: option.id })}>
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
        <div className="hermod-decision-free">
          <input
            value={freeText}
            placeholder="其他方案，自由输入…"
            aria-label="其他方案"
            onChange={(event) => setFreeText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && freeText.trim() !== '') {
                send({ freeText: freeText.trim() })
              }
            }}
          />
          <input
            value={fieldValue}
            placeholder="写回字段值（可选，JSON 或文本）"
            aria-label="写回字段值"
            onChange={(event) => setFieldValue(event.target.value)}
          />
          <button
            type="button"
            className="hermod-button"
            disabled={busy || freeText.trim() === ''}
            onClick={() => send({ freeText: freeText.trim() })}
          >
            {busy ? '记录中…' : '提交自由方案'}
          </button>
        </div>
        <footer>
          <span>{`字段：${node.field}`}</span>
        </footer>
      </section>
    </li>
  )
}

/** Unresolved CCS decision nodes attached to the selected graph node. */
export function DecisionPanel({
  nodes,
  ids,
  controller,
}: {
  nodes: DecisionNode[]
  ids: string[]
  controller: DecisionsController
}) {
  const attached = ids
    .map((id) => nodes.find((node) => node.id === id))
    .filter((node): node is DecisionNode => node !== undefined)
  const open = attached.filter((node) => node.resolution === undefined)
  const resolved = attached.filter((node) => node.resolution !== undefined)

  return (
    <section className="hermod-decision-panel" aria-label="决策">
      {open.length === 0 ? (
        <p className="hermod-tree-hint">
          {attached.length === 0 ? '此节点没有关联决策。' : '关联决策均已解决。'}
        </p>
      ) : (
        <ul className="hermod-decision-list">
          {open.map((node) => (
            <DecisionItem key={node.id} node={node} controller={controller} />
          ))}
        </ul>
      )}
      {resolved.length === 0 ? null : (
        <ul className="hermod-decision-list hermod-decision-list--resolved">
          {resolved.map((node) => (
            <DecisionItem key={node.id} node={node} controller={controller} />
          ))}
        </ul>
      )}
    </section>
  )
}
