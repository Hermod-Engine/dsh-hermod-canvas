import { useState } from 'react'
import type {
  BoardHouseOrder,
  BoardHouseQuote,
  ManufacturingHandoff,
  WorkspaceNode,
} from '../../api.js'

export type BoardQuoteScenario = 'normal' | 'express' | 'economy'

export interface ManufacturingController {
  busy: boolean
  handoffBusy: boolean
  quoteBusy: boolean
  orderBusy: boolean
  error?: string
  handoff?: ManufacturingHandoff
  quote?: BoardHouseQuote
  order?: BoardHouseOrder
  onGenerate: () => void
  onCheck: () => void
  onHandoff: () => void
  onQuote: (input: { quantity: number; scenario: BoardQuoteScenario }) => void
  onOrder: () => void
}

const SCENARIOS: { id: BoardQuoteScenario; label: string }[] = [
  { id: 'normal', label: '常规交期' },
  { id: 'express', label: '加急' },
  { id: 'economy', label: '经济' },
]

function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('zh-Hans', { hour12: false })
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

/** Manufacturing artifact: package files plus the deterministic readiness check. */
export function ManufacturingPanel({
  node,
  controller,
}: {
  node: WorkspaceNode
  controller: ManufacturingController
}) {
  const record = node.manufacturing
  const check = record?.check
  const dfm = record?.dfm
  const [scenario, setScenario] = useState<BoardQuoteScenario>('normal')
  const [quantity, setQuantity] = useState('5')
  const parsedQuantity = Math.max(1, Math.min(100_000, Math.floor(Number(quantity))))
  const canQuote = check?.passed === true && Number.isFinite(parsedQuantity)
  const canOrder = controller.quote !== undefined && check?.passed === true

  return (
    <section className="hermod-manufacturing-panel" aria-label="制造包">
      <header>
        <strong>制造包</strong>
        <span className="hermod-tree-hint">
          {node.status === 'ready' ? '就绪' : node.status === 'failed' ? '检查失败' : '待生成'}
        </span>
      </header>
      <p className="hermod-tree-hint">
        从契约 boardPath 导出 Gerber、Excellon 钻孔与 CSV 贴片坐标；就绪检查核对
        Edge.Cuts、钻孔、坐标行数与文件大小。BOM 缺口与 DRC 失败以 warning 提示。
      </p>
      <div className="hermod-tree-actions">
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={controller.busy || node.source === undefined}
          onClick={controller.onGenerate}
        >
          {controller.busy ? '生成中…' : '生成制造包'}
        </button>
        <button
          type="button"
          className="hermod-button"
          disabled={controller.busy || record === undefined}
          onClick={controller.onCheck}
        >
          重新检查
        </button>
      </div>
      {controller.error === undefined ? null : (
        <p className="hermod-form-error">{controller.error}</p>
      )}
      {record === undefined ? (
        <p className="hermod-tree-hint">尚无制造包记录。</p>
      ) : (
        <>
          <div className="hermod-firmware-result">
            <span
              className={`hermod-pill ${check?.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
            >
              {check === undefined ? '未检查' : check.passed ? 'READY' : 'BLOCKED'}
            </span>
            <em>{formatTime(record.generatedAt)}</em>
            <code>{record.libraryVersion}</code>
          </div>
          <p className="hermod-tree-hint">
            {record.files.gerber.fileCount} 个 Gerber（
            {record.files.gerber.edgeCuts ? '含 Edge.Cuts' : '缺 Edge.Cuts'}）、
            {record.files.drill.fileCount} 个钻孔文件、
            {record.files.position.rowCount} 行坐标（上 {record.files.position.sideCounts.top} /
            下 {record.files.position.sideCounts.bottom}），共 {formatBytes(record.totalBytes)}。
          </p>
          <ul className="hermod-manufacturing-files">
            {record.files.gerber.files.map((file) => (
              <li key={file.path}>
                <strong>Gerber</strong> {file.name} <em>{formatBytes(file.bytes)}</em>
              </li>
            ))}
            {record.files.drill.files.map((file) => (
              <li key={file.path}>
                <strong>Drill</strong> {file.name} <em>{formatBytes(file.bytes)}</em>
              </li>
            ))}
            <li>
              <strong>Coord</strong> {record.files.position.path}{' '}
              <em>{formatBytes(record.files.position.bytes)}</em>
            </li>
          </ul>
          {dfm === undefined ? null : (
            <section className="hermod-manufacturing-dfm" aria-label="DFM 预检">
              <strong>DFM 预检</strong>
              <ul>
                <li>
                  板框：
                  {dfm.board === undefined
                    ? '未检查'
                    : `${dfm.board.widthMm} × ${dfm.board.heightMm} mm · ${
                        dfm.board.closed ? '闭合' : '未闭合'
                      }`}
                </li>
                <li>
                  拼板：
                  {dfm.panel?.checked === true
                    ? `${dfm.panel.columns ?? 0} × ${dfm.panel.rows ?? 0} = ${
                        dfm.panel.count ?? 0
                      } 片 · 利用率 ${Math.round((dfm.panel.utilization ?? 0) * 100)}%`
                    : '未配置'}
                </li>
                <li>
                  阻抗：
                  {dfm.impedance?.checked === true
                    ? `${dfm.impedance.rules?.length ?? 0} 条规则 · ${
                        dfm.impedance.rules?.filter((rule) => rule.passed).length ?? 0
                      } 通过`
                    : '未配置'}
                </li>
              </ul>
              {dfm.errors.length === 0 ? null : (
                <ul className="hermod-errors">
                  {dfm.errors.map((entry, index) => (
                    <li key={`dfm-${entry.code}.${index}`}>
                      <code>{entry.code}</code>
                      <span>{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {check === undefined ? null : (
            <>
              <p className="hermod-tree-hint">
                就绪检查：{formatTime(check.checkedAt)} · {check.libraryVersion}
              </p>
              {check.errors.length === 0 ? null : (
                <ul className="hermod-errors">
                  {check.errors.map((entry, index) => (
                    <li key={`${entry.code}.${index}`}>
                      <code>{entry.code}</code>
                      <span>{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
              {check.warnings.length === 0 ? null : (
                <ul className="hermod-warnings">
                  {check.warnings.map((entry, index) => (
                    <li key={`${entry.code}.${index}`}>
                      <code>{entry.code}</code>
                      <span>{entry.message}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="hermod-tree-actions">
                <button
                  type="button"
                  className="hermod-button"
                  disabled={check.passed !== true || controller.handoffBusy}
                  onClick={controller.onHandoff}
                >
                  {controller.handoffBusy ? '生成中…' : '生成交付清单'}
                </button>
              </div>
              {controller.handoff === undefined ? null : (
                <p className="hermod-tree-hint">
                  交付清单：{controller.handoff.files.length} 个文件 ·{' '}
                  {controller.handoff.totals.bytes} B · SHA-256 ·{' '}
                  {controller.handoff.quantity} 片 · 仅保存在本机，尚未上传板厂。
                </p>
              )}
              <section className="hermod-manufacturing-board-house" aria-label="模拟板厂">
                <strong>模拟板厂</strong>
                <p className="hermod-tree-hint">
                  使用确定性模拟数据估算价格与交期，不联网、不产生真实订单；接入真实板厂需配置凭证并显式授权上传。
                </p>
                <div className="hermod-manufacturing-board-house-controls">
                  <label>
                    场景
                    <select
                      value={scenario}
                      disabled={controller.quoteBusy || controller.orderBusy}
                      onChange={(event) =>
                        setScenario(event.target.value as BoardQuoteScenario)
                      }
                    >
                      {SCENARIOS.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    数量
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={quantity}
                      disabled={controller.quoteBusy || controller.orderBusy}
                      onChange={(event) => setQuantity(event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="hermod-button"
                    disabled={!canQuote || controller.quoteBusy || controller.orderBusy}
                    onClick={() => controller.onQuote({ quantity: parsedQuantity, scenario })}
                  >
                    {controller.quoteBusy ? '报价中…' : '模拟报价'}
                  </button>
                  <button
                    type="button"
                    className="hermod-button hermod-button--primary"
                    disabled={!canOrder || controller.orderBusy || controller.quoteBusy}
                    onClick={controller.onOrder}
                  >
                    {controller.orderBusy ? '下单中…' : '模拟下单'}
                  </button>
                </div>
                {controller.quote === undefined ? null : (
                  <p className="hermod-tree-hint">
                    报价（模拟）：{controller.quote.quantity} 片 · 单价 ¥
                    {controller.quote.unitPrice} · 合计 ¥{controller.quote.totalPrice} ·{' '}
                    {controller.quote.panelCount} 拼 · 交期 {controller.quote.leadTimeDays} 天 ·{' '}
                    {formatTime(controller.quote.retrievedAt)}
                  </p>
                )}
                {controller.order === undefined ? null : (
                  <p className="hermod-tree-hint">
                    订单（模拟）：{controller.order.orderId} · {controller.order.quantity} 片 · ¥
                    {controller.order.totalPrice} · 包校验{' '}
                    {controller.order.packageSha256.slice(0, 12)}… · 未发送板厂。
                  </p>
                )}
              </section>
            </>
          )}
        </>
      )}
    </section>
  )
}
