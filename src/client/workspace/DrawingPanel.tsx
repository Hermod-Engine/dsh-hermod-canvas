import { useMemo } from 'react'
import type {
  CanvasDrawingPreview,
  DrawingArtifact,
  WorkspaceNode,
} from '../api.js'
import { sanitizeSchematicSvg } from '../features/svg.js'

const ARTIFACT_LABELS: Record<DrawingArtifact, string> = {
  schematic: '原理图',
  pcb: 'PCB 图纸',
  bom: 'BOM 清单',
  step: 'STEP 装配模型',
  'mechanical-drawing': '机械图纸',
}

const CHECK_LABELS: Record<DrawingArtifact, string> = {
  schematic: '运行 ERC 检查',
  pcb: '运行 DRC 检查',
  bom: '检查采购完整性',
  step: '运行几何检查',
  'mechanical-drawing': '运行几何检查',
}

export function DrawingPanel({
  node,
  artifact,
  busy,
  preview,
  previewBusy,
  error,
  contributors,
  onGenerate,
  onPreview,
  onRunCheck,
  onSelect,
}: {
  node: WorkspaceNode
  artifact: DrawingArtifact
  busy: boolean
  preview: CanvasDrawingPreview | undefined
  previewBusy: boolean
  error: string | undefined
  contributors: WorkspaceNode[]
  onGenerate: () => void
  onPreview: () => void
  onRunCheck: () => void
  onSelect: (nodeId: string) => void
}) {
  const markup = useMemo(
    () => (preview === undefined ? '' : sanitizeSchematicSvg(preview.svg)),
    [preview],
  )
  const generated = node.drawing
  const sourceReady = node.source !== undefined

  return (
    <section className="hermod-drawing-panel" aria-label={`${ARTIFACT_LABELS[artifact]}生成`}>
      <header className="hermod-drawing-header">
        <strong>{ARTIFACT_LABELS[artifact]}</strong>
        <span data-tone={node.status === 'failed' ? 'critical' : node.status === 'ready' ? 'ok' : undefined}>
          {node.status === 'ready' ? '已生成' : node.status === 'failed' ? '生成失败' : '待生成'}
        </span>
      </header>

      <dl className="hermod-drawing-source">
        <div>
          <dt>源检查</dt>
          <dd>
            {sourceReady ? (
              <>
                <code>{node.source?.field}</code>
                <span title={node.source?.path}>{node.source?.path}</span>
              </>
            ) : (
              <span data-tone="critical">缺少源路径，请先在契约中补充。</span>
            )}
          </dd>
        </div>
        {generated === undefined ? null : (
          <div>
            <dt>最近生成</dt>
            <dd>
              <span>{generated.tool}</span>
              <span>{generated.at}</span>
              {generated.bytes === undefined ? null : <span>{generated.bytes} B</span>}
            </dd>
          </div>
        )}
      </dl>

      {error === undefined ? null : <p className="hermod-banner">{error}</p>}

      <div className="hermod-drawing-actions">
        <button
          type="button"
          className="hermod-button"
          disabled={busy || !sourceReady}
          onClick={onGenerate}
        >
          {busy ? '正在生成…' : generated === undefined ? '生成' : '重新生成'}
        </button>
        <button
          type="button"
          className="hermod-button"
          disabled={previewBusy || generated === undefined}
          onClick={onPreview}
        >
          {previewBusy ? '加载预览…' : '预览图纸'}
        </button>
        <button type="button" className="hermod-button" disabled={busy || !sourceReady} onClick={onRunCheck}>
          {CHECK_LABELS[artifact]}
        </button>
      </div>

      {preview === undefined ? null : (
        <figure className="hermod-drawing-preview" data-artifact={artifact}>
          {markup === '' ? (
            <p className="hermod-tree-hint">预览为空。</p>
          ) : (
            <div dangerouslySetInnerHTML={{ __html: markup }} />
          )}
          <figcaption>
            {preview.path} · {preview.bytes} B
          </figcaption>
        </figure>
      )}

      <section className="hermod-inspector-section">
        <strong>贡献卡片</strong>
        {contributors.length === 0 ? (
          <p className="hermod-tree-hint">暂无产出连接。</p>
        ) : (
          <ul className="hermod-drawing-contributors">
            {contributors.map((entry) => (
              <li key={entry.id}>
                <button type="button" onClick={() => onSelect(entry.id)}>
                  {entry.title}
                  <small>{entry.kind === 'domain' ? '域' : '卡片'}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
