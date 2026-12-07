import type { WorkspaceNode } from '../../api.js'

export interface ManufacturingController {
  busy: boolean
  error?: string
  onGenerate: () => void
  onCheck: () => void
}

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
            </>
          )}
        </>
      )}
    </section>
  )
}
