import type {
  CanvasDesignOutcome,
  DesignSpecView,
} from '../api.js'

export interface DesignController {
  spec: DesignSpecView | undefined
  specBusy: boolean
  busy: boolean
  error: string | undefined
  outcome: CanvasDesignOutcome | undefined
  onLoadSpec: () => void
  onGenerate: () => void
}

export function DesignPanel({ controller }: { controller: DesignController }) {
  const spec = controller.spec
  const outcome = controller.outcome
  const generation = outcome?.generation
  const errors = generation?.errors ?? []
  const erc = generation?.details.erc
  const warnings =
    erc !== null &&
    typeof erc === 'object' &&
    !Array.isArray(erc) &&
    Array.isArray((erc as { warnings?: unknown }).warnings)
      ? (erc as { warnings: unknown[] }).warnings.length
      : undefined

  return (
    <div className="hermod-inspector-section hermod-design-panel">
      <p className="hermod-tree-hint">
        从需求编译确定性设计规格，再由 Thor 生成真实 KiCad 原理图并运行 ERC。规格不完整时不会生成产物。
      </p>
      <div className="hermod-inspector-actions">
        <button
          type="button"
          className="hermod-button"
          disabled={controller.specBusy}
          onClick={controller.onLoadSpec}
        >
          {controller.specBusy ? '读取规格…' : '读取设计规格'}
        </button>
        <button
          type="button"
          className="hermod-button hermod-button-primary"
          disabled={controller.busy || spec?.complete === false}
          onClick={controller.onGenerate}
        >
          {controller.busy ? '正在生成原理图…' : '生成原理图'}
        </button>
      </div>
      {controller.error === undefined ? null : (
        <p className="hermod-inspector-error" data-tone="critical">
          {controller.error}
        </p>
      )}
      {spec === undefined ? null : (
        <>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>规格</dt>
              <dd>{spec.version}</dd>
            </div>
            <div>
              <dt>功能块</dt>
              <dd>{spec.blocks.length}</dd>
            </div>
            <div>
              <dt>接口</dt>
              <dd>{spec.interfaces.length}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{spec.complete ? '可生成' : `${spec.gaps.filter((gap) => gap.required).length} 个必填缺口`}</dd>
            </div>
          </dl>
          <strong>功能块</strong>
          <ul className="hermod-design-list">
            {spec.blocks.map((block) => (
              <li key={block.id}>
                <code>{block.id}</code>
                <span>{block.title}</span>
                <small>{block.selectionType}</small>
              </li>
            ))}
          </ul>
          {spec.gaps.length === 0 ? null : (
            <>
              <strong>缺口</strong>
              <ul className="hermod-design-list" data-tone="warn">
                {spec.gaps.map((gap) => (
                  <li key={gap.field}>
                    <code>{gap.field}</code>
                    <span>{gap.question}</span>
                    <small>{gap.required ? '必填' : '建议'}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {generation === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{generation.tool}</dd>
            </div>
            <div>
              <dt>原理图</dt>
              <dd>{outcome?.schematicPath}</dd>
            </div>
            {warnings === undefined ? null : (
              <div>
                <dt>ERC 警告</dt>
                <dd>{warnings}</dd>
              </div>
            )}
          </dl>
          {errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {errors.map((error) => (
                <li key={`${error.code}:${error.message}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
