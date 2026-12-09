import { useEffect, useState } from 'react'
import type { FirmwareBuildConfig, WorkspaceNode } from '../../api.js'

export interface FirmwareController {
  busy: boolean
  error?: string
  config?: FirmwareBuildConfig
  onSavePath: (path: string) => void
  onRunCheck: () => void
  onRunBuild: (config: FirmwareBuildConfig) => void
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
  const [environment, setEnvironment] = useState(controller.config?.environment ?? '')
  const [clean, setClean] = useState(controller.config?.clean === true)
  useEffect(() => {
    setPath(node.source?.path ?? '')
  }, [node.id, node.source?.path])
  useEffect(() => {
    setEnvironment(controller.config?.environment ?? '')
    setClean(controller.config?.clean === true)
  }, [node.id, controller.config?.environment, controller.config?.clean])
  const report = node.firmwareCheck
  const build = node.firmwareBuild
  const artifacts = Array.isArray(build?.details.artifacts)
    ? (build.details.artifacts as {
        environment?: string
        name?: string
        bytes?: number
        path?: string
      }[])
    : []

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
      <label className="hermod-firmware-path">
        <span>构建环境</span>
        <input
          value={environment}
          placeholder="native / esp32dev（留空用 platformio.ini 第一个）"
          aria-label="PlatformIO 构建环境"
          onChange={(event) => setEnvironment(event.target.value)}
        />
      </label>
      <label className="hermod-tree-hint">
        <input
          type="checkbox"
          checked={clean}
          aria-label="构建前清理"
          onChange={(event) => setClean(event.target.checked)}
        />{' '}
        构建前清理（pio run -t clean）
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
          className="hermod-button"
          disabled={controller.busy || (node.source?.path ?? '') === ''}
          onClick={controller.onRunCheck}
        >
          {controller.busy ? '处理中…' : '运行固件检查'}
        </button>
        <button
          type="button"
          className="hermod-button hermod-button--primary"
          disabled={controller.busy || (node.source?.path ?? '') === ''}
          onClick={() =>
            controller.onRunBuild({
              ...(environment.trim() === '' ? {} : { environment: environment.trim() }),
              clean,
            })
          }
        >
          {controller.busy ? '构建中…' : '运行固件构建'}
        </button>
      </div>
      <p className="hermod-tree-hint">
        校验 hermod.firmware.json 的 language / target / entry / sources 与项目内文件；声明
        mcuRef / pins 时还会与原理图网表交叉校验引脚与网络。通过 Brokkr 配置构建时执行
        PlatformIO `pio run` 并记录产物；未安装 PlatformIO 时返回 PIO_MISSING。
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
      {build === undefined ? null : (
        <>
          <div className="hermod-firmware-result">
            <span
              className={`hermod-pill ${build.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
            >
              {build.passed ? 'BUILD PASS' : 'BUILD FAIL'}
            </span>
            <em>{formatTime(build.completedAt)}</em>
            <code>{build.library_version}</code>
          </div>
          {artifacts.length === 0 ? (
            <p className="hermod-tree-hint">构建未产出已知固件文件（自定义 target 可能如此）。</p>
          ) : (
            <ul className="hermod-firmware-manifest">
              {artifacts.map((artifact, index) => (
                <li key={`${artifact.environment ?? ''}.${artifact.name ?? index}`}>
                  <code>{artifact.name ?? 'artifact'}</code>{' '}
                  {artifact.bytes === undefined ? '' : `${artifact.bytes} B`}
                  {artifact.path === undefined ? null : (
                    <span className="hermod-tree-hint"> · {artifact.path}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {build.errors.length === 0 ? null : (
            <ul className="hermod-errors">
              {build.errors.map((error, index) => (
                <li key={`${error.code}.build.${index}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
          {build.evidence.length === 0 ? null : (
            <details>
              <summary>构建证据（{build.evidence.length}）</summary>
              <ul>
                {build.evidence.map((entry, index) => (
                  <li key={`${entry.kind}.build.${index}`}>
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
