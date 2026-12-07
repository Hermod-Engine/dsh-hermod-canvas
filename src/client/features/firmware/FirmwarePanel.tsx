import { useEffect, useState } from 'react'
import type { WorkspaceNode } from '../../api.js'

export interface FirmwareController {
  busy: boolean
  error?: string
  onSavePath: (path: string) => void
  onRunCheck: () => void
}

function formatTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('zh-Hans', { hour12: false })
}

/** Firmware artifact: project path plus the deterministic manifest report. */
export function FirmwarePanel({
  node,
  controller,
}: {
  node: WorkspaceNode
  controller: FirmwareController
}) {
  const [path, setPath] = useState(node.source?.path ?? '')
  useEffect(() => {
    setPath(node.source?.path ?? '')
  }, [node.id, node.source?.path])
  const report = node.firmwareCheck

  return (
    <section className="hermod-firmware-panel" aria-label="固件">
      <header>
        <strong>固件项目</strong>
        <span className="hermod-tree-hint">
          {node.status === 'ready' ? '已通过检查' : node.status === 'failed' ? '检查失败' : '待生成'}
        </span>
      </header>
      <label className="hermod-firmware-path">
        <span>项目路径</span>
        <input
          value={path}
          placeholder="/path/to/firmware"
          aria-label="固件项目路径"
          onChange={(event) => setPath(event.target.value)}
        />
      </label>
      <div className="hermod-tree-actions">
        <button
          type="button"
          className="hermod-button"
          disabled={controller.busy || path.trim() === ''}
          onClick={() => controller.onSavePath(path.trim())}
        >
          保存路径
        </button>
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={controller.busy || (node.source?.path ?? '') === ''}
          onClick={controller.onRunCheck}
        >
          {controller.busy ? '检查中…' : '运行固件检查'}
        </button>
      </div>
      <p className="hermod-tree-hint">
        校验 hermod.firmware.json 的 language / target / entry / sources 与项目内文件；声明
        mcuRef / pins 时还会与原理图网表交叉校验引脚与网络。不会执行构建命令。
      </p>
      {controller.error === undefined ? null : (
        <p className="hermod-form-error">{controller.error}</p>
      )}
      {report === undefined ? (
        <p className="hermod-tree-hint">尚无检查记录。</p>
      ) : (
        <>
          <div className="hermod-firmware-result">
            <span
              className={`hermod-pill ${report.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
            >
              {report.passed ? 'PASS' : 'FAIL'}
            </span>
            <em>{formatTime(report.checkedAt)}</em>
            <code>{report.library_version}</code>
          </div>
          {report.manifest === undefined ? null : (
            <dl className="hermod-firmware-manifest">
              <div>
                <dt>语言</dt>
                <dd>{report.manifest.language}</dd>
              </div>
              <div>
                <dt>目标</dt>
                <dd>{report.manifest.target}</dd>
              </div>
              <div>
                <dt>入口</dt>
                <dd>{report.manifest.entry}</dd>
              </div>
              {report.manifest.mcuRef === undefined ? null : (
                <div>
                  <dt>MCU</dt>
                  <dd>{report.manifest.mcuRef}</dd>
                </div>
              )}
              {report.manifest.pins === undefined ? null : (
                <div>
                  <dt>引脚</dt>
                  <dd>{report.manifest.pins.length} 条声明</dd>
                </div>
              )}
            </dl>
          )}
          {report.pinCheck === undefined ? null : (
            <p className="hermod-tree-hint">
              引脚校验：{report.pinCheck.matched}/{report.pinCheck.declared} 匹配，
              {report.pinCheck.mismatched} 网络不一致，{report.pinCheck.missing} 缺失，
              {report.pinCheck.unused} 个原理图引脚未声明。
            </p>
          )}
          {report.errors.length === 0 ? null : (
            <ul className="hermod-errors">
              {report.errors.map((error, index) => (
                <li key={`${error.code}.${index}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
          {report.evidence.length === 0 ? null : (
            <details>
              <summary>证据（{report.evidence.length}）</summary>
              <ul>
                {report.evidence.map((entry, index) => (
                  <li key={`${entry.kind}.${index}`}>
                    <strong>{entry.kind}</strong> {entry.detail}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}
