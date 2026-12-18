import type {
  CanvasBoardOutcome,
  CanvasDesignOutcome,
  CanvasEnclosureOutcome,
  CanvasFirmwareGenerateOutcome,
  CanvasStepOutcome,
  DesignSpecView,
} from '../api.js'

export interface DesignController {
  spec: DesignSpecView | undefined
  specBusy: boolean
  busy: boolean
  boardBusy: boolean
  stepBusy: boolean
  enclosureBusy: boolean
  firmwareBusy: boolean
  error: string | undefined
  outcome: CanvasDesignOutcome | undefined
  boardOutcome: CanvasBoardOutcome | undefined
  stepOutcome: CanvasStepOutcome | undefined
  enclosureOutcome: CanvasEnclosureOutcome | undefined
  firmwareOutcome: CanvasFirmwareGenerateOutcome | undefined
  boardAvailable: boolean
  stepAvailable: boolean
  onLoadSpec: () => void
  onGenerate: () => void
  onGenerateBoard: () => void
  onGenerateStep: () => void
  onGenerateEnclosure: () => void
  onGenerateFirmware: () => void
}

function warningCount(details: Record<string, unknown>, check: 'erc' | 'drc'): number | undefined {
  const report = details[check]
  if (
    report === null ||
    typeof report !== 'object' ||
    Array.isArray(report) ||
    !Array.isArray((report as { warnings?: unknown }).warnings)
  ) {
    return undefined
  }
  return (report as { warnings: unknown[] }).warnings.length
}

export function DesignPanel({ controller }: { controller: DesignController }) {
  const spec = controller.spec
  const schematic = controller.outcome
  const board = controller.boardOutcome
  const step = controller.stepOutcome
  const enclosure = controller.enclosureOutcome
  const firmware = controller.firmwareOutcome

  return (
    <div className="hermod-inspector-section hermod-design-panel">
      <p className="hermod-tree-hint">
        从需求编译确定性设计规格，再由 Thor 生成真实 KiCad 原理图与 PCB、导出 STEP，并由
        Magni 在机械包络内生成开放顶外壳。布局与走线为确定性脚手架，规格不完整时不会生成产物。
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
          disabled={controller.busy || controller.boardBusy || spec?.complete === false}
          onClick={controller.onGenerate}
        >
          {controller.busy ? '正在生成原理图…' : '生成原理图'}
        </button>
        <button
          type="button"
          className="hermod-button hermod-button-primary"
          disabled={controller.busy || controller.boardBusy || spec?.complete === false}
          onClick={controller.onGenerateBoard}
        >
          {controller.boardBusy ? '正在生成 PCB…' : '生成 PCB'}
        </button>
        <button
          type="button"
          className="hermod-button"
          disabled={
            controller.busy ||
            controller.boardBusy ||
            controller.stepBusy ||
            !controller.boardAvailable
          }
          title={controller.boardAvailable ? undefined : '先生成 PCB'}
          onClick={controller.onGenerateStep}
        >
          {controller.stepBusy ? '正在导出 STEP…' : '生成 STEP'}
        </button>
        <button
          type="button"
          className="hermod-button"
          disabled={
            controller.busy ||
            controller.boardBusy ||
            controller.stepBusy ||
            controller.enclosureBusy ||
            !controller.stepAvailable
          }
          title={controller.stepAvailable ? undefined : '先生成 STEP'}
          onClick={controller.onGenerateEnclosure}
        >
          {controller.enclosureBusy ? '正在生成外壳…' : '生成外壳'}
        </button>
        <button
          type="button"
          className="hermod-button"
          disabled={
            controller.busy ||
            controller.firmwareBusy ||
            spec?.complete === false
          }
          onClick={controller.onGenerateFirmware}
        >
          {controller.firmwareBusy ? '正在生成固件…' : '生成固件'}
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
            {spec.firmware === undefined ? null : (
              <div>
                <dt>固件</dt>
                <dd>
                  {spec.firmware.target} · {spec.firmware.language} ·{' '}
                  {(spec.firmware.pins ?? []).length} 引脚
                  {spec.firmware.mcuRef ? ` · ${spec.firmware.mcuRef}` : ''}
                  {spec.firmware.usb
                    ? ` · USB ${spec.firmware.usb.class.toUpperCase()}`
                    : ''}
                  {(spec.firmware.i2cDevices ?? []).length > 0
                    ? ` · ${(spec.firmware.i2cDevices ?? []).length} I²C 设备`
                    : ''}
                </dd>
              </div>
            )}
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
      {schematic === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>原理图生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{schematic.generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{schematic.generation.tool}</dd>
            </div>
            <div>
              <dt>原理图</dt>
              <dd>{schematic.schematicPath}</dd>
            </div>
            {warningCount(schematic.generation.details, 'erc') === undefined ? null : (
              <div>
                <dt>ERC 警告</dt>
                <dd>{warningCount(schematic.generation.details, 'erc')}</dd>
              </div>
            )}
          </dl>
          {schematic.generation.errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {schematic.generation.errors.map((error) => (
                <li key={`${error.code}:${error.message}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {board === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>PCB 生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{board.generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{board.generation.tool}</dd>
            </div>
            <div>
              <dt>PCB</dt>
              <dd>{board.boardPath}</dd>
            </div>
            {typeof board.generation.details.componentCount === 'number' ? (
              <div>
                <dt>元件 / 网络</dt>
                <dd>
                  {board.generation.details.componentCount} /{' '}
                  {String(board.generation.details.netCount ?? '—')}
                </dd>
              </div>
            ) : null}
            {typeof board.generation.details.trackCount === 'number' ? (
              <div>
                <dt>走线 / 过孔</dt>
                <dd>
                  {board.generation.details.trackCount} /{' '}
                  {String(board.generation.details.viaCount ?? '—')}
                </dd>
              </div>
            ) : null}
            {typeof board.generation.details.fitsEnvelope === 'boolean' ? (
              <div>
                <dt>包络适配</dt>
                <dd>
                  {board.generation.details.fitsEnvelope ? 'PASS' : 'FAIL'}
                  {typeof board.generation.details.placement === 'string'
                    ? ` · ${board.generation.details.placement}`
                    : ''}
                </dd>
              </div>
            ) : null}
            {(() => {
              const metrics = board.generation.details.routingMetrics
              if (metrics === null || typeof metrics !== 'object' || Array.isArray(metrics)) {
                return null
              }
              const hpwl = (metrics as { hpwlMm?: unknown }).hpwlMm
              const total = (metrics as { totalTrackLengthMm?: unknown }).totalTrackLengthMm
              if (typeof hpwl !== 'number' || typeof total !== 'number') {
                return null
              }
              const laneOrder = board.generation.details.laneOrder
              return (
                <div>
                  <dt>布局布线</dt>
                  <dd>
                    HPWL {hpwl} mm · 走线 {total} mm
                    {Array.isArray(laneOrder) &&
                    laneOrder.every((entry) => typeof entry === 'string')
                      ? ` · 通道 ${laneOrder.join(' → ')}`
                      : ''}
                  </dd>
                </div>
              )
            })()}
            {warningCount(board.generation.details, 'drc') === undefined ? null : (
              <div>
                <dt>DRC 警告</dt>
                <dd>{warningCount(board.generation.details, 'drc')}</dd>
              </div>
            )}
          </dl>
          {board.generation.errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {board.generation.errors.map((error) => (
                <li key={`${error.code}:${error.message}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {firmware === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>固件生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{firmware.generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{firmware.generation.tool}</dd>
            </div>
            <div>
              <dt>工程</dt>
              <dd>{firmware.firmwarePath}</dd>
            </div>
            {typeof firmware.generation.details.target === 'string' ? (
              <div>
                <dt>目标 / 环境</dt>
                <dd>
                  {firmware.generation.details.target} /{' '}
                  {String(firmware.generation.details.environment ?? '—')}
                </dd>
              </div>
            ) : null}
            {typeof firmware.generation.details.entry === 'string' ? (
              <div>
                <dt>入口</dt>
                <dd>{firmware.generation.details.entry}</dd>
              </div>
            ) : null}
            {typeof firmware.generation.details.template === 'string' ? (
              <div>
                <dt>模板 / 头文件</dt>
                <dd>
                  {firmware.generation.details.template}
                  {typeof firmware.generation.details.header === 'string'
                    ? ` · ${firmware.generation.details.header}`
                    : ''}
                </dd>
              </div>
            ) : null}
            {(() => {
              const detailsUsb = firmware.generation.details.usb as
                | { class?: unknown; productName?: unknown }
                | null
                | undefined
              const usb =
                detailsUsb && typeof detailsUsb.class === 'string'
                  ? detailsUsb
                  : firmware.report.manifest?.usb
              if (usb === undefined || usb === null) return null
              const record = firmware.generation.details.usbDescriptor as
                | {
                    kind?: unknown
                    baud?: unknown
                    dataBits?: unknown
                    parity?: unknown
                    stopBits?: unknown
                    reportBytes?: unknown
                    descriptorLength?: unknown
                  }
                | undefined
              const detail =
                record?.kind === 'cdc' && typeof record.baud === 'number'
                  ? ` · ${record.baud} ${String(record.dataBits ?? 8)}${String(record.parity ?? 'N')}${String(record.stopBits ?? 1)}`
                  : record?.kind === 'hid'
                    ? ` · HID ${String(record.reportBytes ?? '—')} B 报告 / ${String(record.descriptorLength ?? '—')} B 描述符`
                    : ''
              return (
                <div>
                  <dt>USB 描述符</dt>
                  <dd>
                    {String(usb.class).toUpperCase()}
                    {typeof usb.productName === 'string' && usb.productName !== ''
                      ? ` · ${usb.productName}`
                      : ''}
                    {detail}
                  </dd>
                </div>
              )
            })()}
            {(() => {
              const raw = firmware.generation.details.i2cDevices
              const devices =
                Array.isArray(raw)
                  ? raw.filter(
                      (item): item is { kind: string; address: number } =>
                        typeof item === 'object' &&
                        item !== null &&
                        typeof (item as { kind?: unknown }).kind === 'string' &&
                        typeof (item as { address?: unknown }).address === 'number',
                    )
                  : firmware.report.manifest?.i2cDevices
              if (devices === undefined || devices.length === 0) return null
              return (
                <div>
                  <dt>I²C 设备</dt>
                  <dd>
                    {devices
                      .map(
                        (device) =>
                          `${device.kind}@0x${device.address.toString(16).padStart(2, '0')}`,
                      )
                      .join(' · ')}
                  </dd>
                </div>
              )
            })()}
            <div>
              <dt>清单检查</dt>
              <dd>{firmware.report.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            {firmware.report.pinCheck === undefined ? null : (
              <div>
                <dt>引脚校验</dt>
                <dd>
                  {firmware.report.pinCheck.mcuRef}: {firmware.report.pinCheck.matched}/
                  {firmware.report.pinCheck.declared} 匹配
                  {firmware.report.pinCheck.mismatched + firmware.report.pinCheck.missing > 0
                    ? ` · ${firmware.report.pinCheck.mismatched + firmware.report.pinCheck.missing} 个问题`
                    : ''}
                </dd>
              </div>
            )}
          </dl>
          {firmware.generation.errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {firmware.generation.errors.map((error) => (
                <li key={`${error.code}:${error.message}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {enclosure === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>外壳生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{enclosure.generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{enclosure.generation.tool}</dd>
            </div>
            <div>
              <dt>外壳</dt>
              <dd>{enclosure.enclosurePath}</dd>
            </div>
            {typeof enclosure.generation.details.wallThicknessMm === 'number' ? (
              <div>
                <dt>壁厚 / 支撑</dt>
                <dd>
                  {String(enclosure.generation.details.wallThicknessMm)} mm /{' '}
                  {String(enclosure.generation.details.supportCount ?? '—')}
                </dd>
              </div>
            ) : null}
            {Array.isArray(enclosure.generation.details.openings) ? (
              <div>
                <dt>连接器开孔</dt>
                <dd>
                  {enclosure.generation.details.openings.length === 0
                    ? '0'
                    : (
                        enclosure.generation.details.openings as {
                          id?: string
                          edge?: string
                          widthMm?: number
                          heightMm?: number
                        }[]
                      )
                        .map(
                          (opening) =>
                            `${opening.id ?? '?'} · ${opening.edge ?? '?'} ${opening.widthMm ?? '—'}×${opening.heightMm ?? '—'} mm`,
                        )
                        .join(' / ')}
                </dd>
              </div>
            ) : null}
            {Array.isArray(enclosure.generation.details.vents) ? (
              <div>
                <dt>通风槽</dt>
                <dd>
                  {enclosure.generation.details.vents.length === 0
                    ? '0'
                    : (() => {
                        const vents = enclosure.generation.details.vents as {
                          edge?: string
                          widthMm?: number
                          heightMm?: number
                        }[]
                        const edges = [...new Set(vents.map((vent) => vent.edge ?? '?'))].join(
                          '/',
                        )
                        return `${vents.length} · ${edges} ${vents[0]?.widthMm ?? '—'}×${vents[0]?.heightMm ?? '—'} mm`
                      })()}
                </dd>
              </div>
            ) : null}
            {(() => {
              const lid = enclosure.generation.details.lid as
                | { path?: unknown; thicknessMm?: unknown; bytes?: unknown; ventCount?: unknown }
                | null
                | undefined
              if (lid === undefined || lid === null || typeof lid.path !== 'string') return null
              return (
                <div>
                  <dt>顶盖</dt>
                  <dd>
                    {lid.path}
                    {typeof lid.thicknessMm === 'number' ? ` · ${lid.thicknessMm} mm` : ''}
                    {typeof lid.ventCount === 'number' && lid.ventCount > 0
                      ? ` · ${lid.ventCount} 通风槽`
                      : ''}
                    {typeof lid.bytes === 'number' ? ` · ${lid.bytes} B` : ''}
                  </dd>
                </div>
              )
            })()}
            {typeof enclosure.generation.details.fitsEnvelope === 'boolean' ? (
              <div>
                <dt>包络适配</dt>
                <dd>{enclosure.generation.details.fitsEnvelope ? 'PASS' : 'FAIL'}</dd>
              </div>
            ) : null}
            {typeof enclosure.generation.details.bytes === 'number' ? (
              <div>
                <dt>字节</dt>
                <dd>{enclosure.generation.details.bytes}</dd>
              </div>
            ) : null}
          </dl>
          {enclosure.generation.errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {enclosure.generation.errors.map((error) => (
                <li key={`${error.code}:${error.message}`}>
                  <code>{error.code}</code>
                  <span>{error.message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {step === undefined ? null : (
        <section className="hermod-inspector-section">
          <strong>STEP 生成结果</strong>
          <dl className="hermod-inspector-facts">
            <div>
              <dt>状态</dt>
              <dd>{step.generation.passed ? 'PASS' : 'FAIL'}</dd>
            </div>
            <div>
              <dt>工具</dt>
              <dd>{step.generation.tool}</dd>
            </div>
            <div>
              <dt>STEP</dt>
              <dd>{step.stepPath}</dd>
            </div>
            {typeof step.generation.details.bytes === 'number' ? (
              <div>
                <dt>字节</dt>
                <dd>{step.generation.details.bytes}</dd>
              </div>
            ) : null}
          </dl>
          {step.generation.errors.length === 0 ? null : (
            <ul className="hermod-design-list" data-tone="critical">
              {step.generation.errors.map((error) => (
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
