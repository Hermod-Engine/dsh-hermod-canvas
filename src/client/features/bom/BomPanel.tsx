import { useEffect, useState } from 'react'
import type {
  BomAggregate,
  BomCompleteness,
  BomExport,
  CanvasQuoteOutcome,
} from '../../api.js'
import { downloadText } from '../../download.js'

const QUOTE_SCENARIOS = [
  { id: 'normal', label: '正常' },
  { id: 'shortage', label: '缺货' },
  { id: 'price-spike', label: '涨价' },
  { id: 'long-lead', label: '长交期' },
  { id: 'no-offer', label: '无报价' },
] as const

const BOM_RISK_LABELS: Record<string, string> = {
  NO_OFFER: '无报价',
  INSUFFICIENT_STOCK: '库存不足',
  BELOW_MOQ: '低于 MOQ',
  LONG_LEAD_TIME: '交期过长',
}

/** Procurement rollup and completeness gate for the BOM artifact. */
export function BomPanel({
  load,
  check,
  exportCsv,
  refreshQuotes,
  onSelectCard,
}: {
  load: () => Promise<BomAggregate>
  check: () => Promise<BomCompleteness>
  exportCsv: () => Promise<BomExport>
  refreshQuotes: (scenario: string) => Promise<CanvasQuoteOutcome>
  onSelectCard: (cardId: string) => void
}) {
  const [bom, setBom] = useState<BomAggregate | undefined>(undefined)
  const [bomCheck, setBomCheck] = useState<BomCompleteness | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [quoteBusy, setQuoteBusy] = useState(false)
  const [scenario, setScenario] = useState<string>('normal')
  const [quoteNote, setQuoteNote] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    setBusy(true)
    setError(undefined)
    void load()
      .then((value) => {
        if (!cancelled) setBom(value)
      })
      .catch((failure: unknown) => {
        if (!cancelled) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [load])

  const runCheck = (): void => {
    setBusy(true)
    setError(undefined)
    void check()
      .then((value) => {
        setBom(value.aggregate)
        setBomCheck(value)
      })
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setBusy(false))
  }

  const runExport = (): void => {
    setExportBusy(true)
    setError(undefined)
    void exportCsv()
      .then((outcome) => {
        if (!downloadText(outcome.filename, outcome.csv, 'text/csv')) {
          setError('当前浏览器不支持本地下载 BOM。')
        }
      })
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setExportBusy(false))
  }

  const runQuotes = (): void => {
    setQuoteBusy(true)
    setError(undefined)
    setBomCheck(undefined)
    void refreshQuotes(scenario)
      .then(async (outcome) => {
        const value = await load()
        setBom(value)
        const label =
          QUOTE_SCENARIOS.find((entry) => entry.id === outcome.scenario)?.label ??
          outcome.scenario
        setQuoteNote(
          `模拟报价已刷新：${outcome.supplier} · ${label} · ${outcome.quotes.length} 个选型。`,
        )
      })
      .catch((failure: unknown) =>
        setError(failure instanceof Error ? failure.message : String(failure)),
      )
      .finally(() => setQuoteBusy(false))
  }

  return (
    <section className="hermod-bom-panel hermod-bom" aria-label="BOM 汇总">
      <header>
        <strong>BOM 汇总</strong>
        <div className="hermod-bom-quotes">
          <label>
            <span>模拟报价</span>
            <select
              aria-label="模拟报价场景"
              value={scenario}
              onChange={(event) => setScenario(event.target.value)}
            >
              {QUOTE_SCENARIOS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="hermod-button"
            disabled={quoteBusy || bom === undefined}
            onClick={runQuotes}
          >
            {quoteBusy ? '刷新中…' : '刷新报价'}
          </button>
        </div>
        <div className="hermod-bom-actions">
          <button
            type="button"
            className="hermod-button"
            disabled={exportBusy || bom === undefined}
            onClick={runExport}
          >
            {exportBusy ? '导出中…' : '导出 CSV'}
          </button>
          <button type="button" className="hermod-button" disabled={busy} onClick={runCheck}>
            {busy ? '检查中…' : '采购完整性检查'}
          </button>
        </div>
      </header>
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      {quoteNote === undefined ? null : <p className="hermod-tree-hint">{quoteNote}</p>}
      {bom === undefined ? (
        <p className="hermod-tree-hint">{busy ? '正在汇总…' : '暂无 BOM 数据。'}</p>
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
                <th>替代</th>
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
                  <td>
                    {row.cardIds.length === 0 ? (
                      '契约 BOM'
                    ) : (
                      row.cardIds.map((cardId, index) => (
                        <button
                          key={cardId}
                          type="button"
                          className="hermod-bom-card"
                          onClick={() => onSelectCard(cardId)}
                        >
                          {row.cardTitles[index] ?? cardId}
                        </button>
                      ))
                    )}
                  </td>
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
                  <td>
                    {(row.alternates ?? []).length === 0
                      ? '—'
                      : (row.alternates ?? [])
                          .map((alternate) => alternate.mpn)
                          .join('、')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {bom.missing.length === 0 ? null : (
            <ul className="hermod-bom-missing">
              {bom.missing.map((entry) => (
                <li key={entry.cardId}>
                  <button
                    type="button"
                    className="hermod-bom-card"
                    onClick={() => onSelectCard(entry.cardId)}
                  >
                    缺少选型：{entry.title}
                  </button>
                  <span>{entry.selectionType}</span>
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
  )
}
