import { useEffect, useState } from 'react'
import type {
  BomAggregate,
  BomCompleteness,
  BomExport,
  CanvasDrawingPreview,
  CanvasQuoteOutcome,
  CanvasStage,
  DrawingArtifact,
  GateReport,
  WorkspaceAction,
  WorkspaceEdge,
  WorkspaceNode,
  WorkspaceProjection,
} from '../api.js'
import { DrawingPanel } from './DrawingPanel.js'
import { DesignPanel, type DesignController } from './DesignPanel.js'
import { SelectionPanel, type SelectionController } from '../features/selection/SelectionPanel.js'
import { BomPanel } from '../features/bom/BomPanel.js'
import { DebugPanel, type DebugController } from '../features/debug/DebugPanel.js'
import { EvidencePanel, type EvidenceController } from '../features/evidence/EvidencePanel.js'
import {
  DecisionPanel,
  type DecisionsController,
} from '../features/decisions/DecisionPanel.js'
import type { DecisionNode } from '../api.js'
import { RequirementForm } from '../features/proposal/RequirementForm.js'
import {
  readRequirement,
  requirementPatch,
  type Requirement,
} from '../features/proposal/requirement.js'
import { ContractPanel } from '../features/contract/ContractPanel.js'
import { CardActions, type TreeController } from '../features/tree/CardActions.js'
import { FirmwarePanel, type FirmwareController } from '../features/firmware/FirmwarePanel.js'
import {
  ManufacturingPanel,
  type ManufacturingController,
} from '../features/manufacturing/ManufacturingPanel.js'

const STATUS_LABELS: Record<string, string> = {
  Proposed: '待确认',
  Accepted: '已接受',
  Ready: '就绪',
  InDesign: '设计中',
  Designed: '已设计',
  Verified: '已验证',
  Frozen: '已冻结',
  Blocked: '阻塞',
  Rejected: '已拒绝',
  Reopened: '已重开',
  planned: '待生成',
  ready: '已生成',
  failed: '失败',
}

function nodeById(
  projection: WorkspaceProjection,
  nodeId: string,
): WorkspaceNode | undefined {
  return projection.nodes.find((node) => node.id === nodeId)
}

function edgeById(
  projection: WorkspaceProjection,
  edgeId: string,
): WorkspaceEdge | undefined {
  return projection.edges.find((edge) => edge.id === edgeId)
}

function BadgeList({ node }: { node: WorkspaceNode }) {
  const badges = node.badges
  return (
    <div className="hermod-inspector-badges">
      {badges.decisions > 0 ? <span>{badges.decisions} 决策</span> : null}
      {badges.risks.critical > 0 ? <span data-tone="critical">{badges.risks.critical} Critical</span> : null}
      {badges.risks.warning > 0 ? <span data-tone="warn">{badges.risks.warning} Warning</span> : null}
      {badges.evidence.failed > 0 ? <span data-tone="critical">{badges.evidence.failed} 失败检查</span> : null}
      {badges.evidence.passed > 0 ? <span data-tone="ok">{badges.evidence.passed} 通过</span> : null}
      {badges.debugCases > 0 ? <span data-tone="warn">{badges.debugCases} 调试</span> : null}
      {badges.bomRisks > 0 ? <span data-tone="warn">{badges.bomRisks} BOM 风险</span> : null}
    </div>
  )
}

export type InspectorTab =
  | 'overview'
  | 'design'
  | 'requirement'
  | 'contract'
  | 'drawing'
  | 'selection'
  | 'bom'
  | 'debug'
  | 'evidence'
  | 'decisions'
  | 'firmware'
  | 'manufacturing'

function RequirementTab({
  contract,
  busy,
  onSubmit,
}: {
  contract: Record<string, unknown>
  busy: boolean
  onSubmit: (patch: Record<string, unknown>) => void
}) {
  const [value, setValue] = useState<Requirement>(() => readRequirement(contract))
  useEffect(() => {
    setValue(readRequirement(contract))
  }, [contract])
  return (
    <div className="hermod-inspector-section">
      <RequirementForm
        value={value}
        onChange={setValue}
        onSubmit={() => onSubmit(requirementPatch(value))}
        submitLabel={busy ? '正在写回…' : '写回需求'}
      />
    </div>
  )
}

export function Inspector({
  projection,
  selectedNodeId,
  selectedEdgeId,
  onSelect,
  onAction,
  drawingBusy,
  drawingPreview,
  drawingPreviewBusy,
  drawingError,
  onGenerateDrawing,
  onPreviewDrawing,
  onRunDrawingCheck,
  selection,
  bom,
  debug,
  evidence,
  decisions,
  tabRequest,
  requirement,
  contract,
  tree,
  firmware,
  manufacturing,
  design,
}: {
  projection: WorkspaceProjection | undefined
  selectedNodeId: string | undefined
  selectedEdgeId: string | undefined
  onSelect: (nodeId: string) => void
  onAction: (action: WorkspaceAction) => void
  drawingBusy: DrawingArtifact | 'all' | undefined
  drawingPreview: CanvasDrawingPreview | undefined
  drawingPreviewBusy: boolean
  drawingError: string | undefined
  onGenerateDrawing: (artifact: DrawingArtifact) => void
  onPreviewDrawing: (artifact: DrawingArtifact) => void
  onRunDrawingCheck: (artifact: DrawingArtifact) => void
  selection: SelectionController
  bom:
    | {
        load: () => Promise<BomAggregate>
        check: () => Promise<BomCompleteness>
        exportCsv: () => Promise<BomExport>
        refreshQuotes: (scenario: string) => Promise<CanvasQuoteOutcome>
        onSelectCard: (cardId: string) => void
      }
    | undefined
  debug: DebugController | undefined
  evidence: EvidenceController | undefined
  decisions:
    | { nodes: DecisionNode[]; controller: DecisionsController }
    | undefined
  tabRequest: { tab: InspectorTab; nonce: number } | undefined
  requirement:
    | {
        contract: Record<string, unknown>
        busy: boolean
        onSubmit: (patch: Record<string, unknown>) => void
      }
    | undefined
  contract:
    | {
        contract: Record<string, unknown>
        revision: number
        gateReports: GateReport[]
        busyStage: CanvasStage | undefined
        onApply: (patch: Record<string, unknown>) => void
        onRunGate: (stage: CanvasStage) => void
      }
    | undefined
  tree: TreeController | undefined
  firmware: FirmwareController | undefined
  manufacturing: ManufacturingController | undefined
  design: DesignController | undefined
}) {
  const [tab, setTab] = useState<InspectorTab>('overview')
  useEffect(() => {
    setTab('overview')
  }, [selectedNodeId])
  useEffect(() => {
    if (tabRequest !== undefined) setTab(tabRequest.tab)
  }, [tabRequest?.nonce])
  if (projection === undefined) {
    return (
      <aside className="hermod-workspace-inspector" aria-label="检查器">
        <p className="hermod-tree-hint">暂无选中对象。</p>
      </aside>
    )
  }
  const edge = selectedEdgeId === undefined ? undefined : edgeById(projection, selectedEdgeId)
  if (edge !== undefined) {
    const from = nodeById(projection, edge.from)
    const to = nodeById(projection, edge.to)
    return (
      <aside className="hermod-workspace-inspector" aria-label="连接检查器">
        <header>
          <span className="hermod-inspector-kind">连接 · {edge.kind}</span>
          <strong>
            {from?.title ?? edge.from} → {to?.title ?? edge.to}
          </strong>
        </header>
        <dl className="hermod-inspector-facts">
          <div><dt>状态</dt><dd>{edge.status ?? 'ok'}</dd></div>
          {edge.label === undefined ? null : <div><dt>标签</dt><dd>{edge.label}</dd></div>}
          {edge.fromPort === undefined ? null : <div><dt>源端口</dt><dd>{edge.fromPort}</dd></div>}
          {edge.toPort === undefined ? null : <div><dt>目标端口</dt><dd>{edge.toPort}</dd></div>}
        </dl>
        <div className="hermod-inspector-actions">
          <button type="button" className="hermod-button" onClick={() => from === undefined ? undefined : onSelect(from.id)}>
            选中源节点
          </button>
          <button type="button" className="hermod-button" onClick={() => to === undefined ? undefined : onSelect(to.id)}>
            选中目标节点
          </button>
        </div>
      </aside>
    )
  }

  const node = selectedNodeId === undefined ? undefined : nodeById(projection, selectedNodeId)
  if (node === undefined) {
    return (
      <aside className="hermod-workspace-inspector" aria-label="检查器">
        <header>
          <span className="hermod-inspector-kind">工程检查器</span>
          <strong>选择一个节点或连接</strong>
        </header>
        <p className="hermod-tree-hint">
          图上的卡片、产物与连接都可选中；概览、契约、证据与图纸会在后续步骤接入这里。
        </p>
      </aside>
    )
  }
  const actions = projection.nextActions.filter((entry) => entry.targetId === node.id)
  const artifact = node.artifactKind
  const canSelect =
    node.cardId !== undefined &&
    (node.selectionType !== undefined || node.missingSelection === true)
  const canDebug =
    debug !== undefined && (node.kind === 'product' || node.refs.debugCaseIds.length > 0)
  const canEvidence =
    evidence !== undefined && (artifact !== undefined || node.refs.gateChecks.length > 0)
  const canDecisions = decisions !== undefined && node.refs.decisionIds.length > 0
  const canFirmware = artifact === 'firmware' && firmware !== undefined
  const canManufacturing = artifact === 'manufacturing' && manufacturing !== undefined
  const canDesign =
    design !== undefined && (node.kind === 'product' || artifact === 'enclosure')
  const canRequirement = requirement !== undefined && node.kind === 'product'
  const canContract = contract !== undefined && node.kind === 'product'
  const hasTabs =
    artifact !== undefined ||
    canSelect ||
    canDebug ||
    canEvidence ||
    canDecisions ||
    canRequirement ||
    canContract ||
    canFirmware ||
    canManufacturing ||
    canDesign
  const contributors =
    artifact === undefined
      ? []
      : projection.edges.flatMap((edge) => {
          if (edge.kind !== 'produces' || edge.to !== node.id) return []
          const from = nodeById(projection, edge.from)
          return from === undefined ? [] : [from]
        })
  return (
    <aside className="hermod-workspace-inspector" aria-label="节点检查器">
      <header>
        <span className="hermod-inspector-kind">
          {node.kind}
          {node.artifactKind === undefined ? '' : ` · ${node.artifactKind}`}
        </span>
        <strong>{node.title}</strong>
        <span className="hermod-inspector-status">{STATUS_LABELS[node.status] ?? node.status}</span>
      </header>
      {hasTabs ? (
        <div className="hermod-inspector-tabs" role="tablist" aria-label="检查器视图">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'overview'}
            data-active={tab === 'overview' || undefined}
            onClick={() => setTab('overview')}
          >
            概览
          </button>
          {artifact === undefined ||
          artifact === 'firmware' ||
          artifact === 'manufacturing' ||
          artifact === 'enclosure' ? null : (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'drawing'}
              data-active={tab === 'drawing' || undefined}
              onClick={() => setTab('drawing')}
            >
              图纸生成
            </button>
          )}
          {canFirmware ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'firmware'}
              data-active={tab === 'firmware' || undefined}
              onClick={() => setTab('firmware')}
            >
              固件检查
            </button>
          ) : null}
          {canManufacturing ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'manufacturing'}
              data-active={tab === 'manufacturing' || undefined}
              onClick={() => setTab('manufacturing')}
            >
              制造包
            </button>
          ) : null}
          {canDesign ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'design'}
              data-active={tab === 'design' || undefined}
              onClick={() => setTab('design')}
            >
              设计生成
            </button>
          ) : null}
          {canSelect ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'selection'}
              data-active={tab === 'selection' || undefined}
              onClick={() => setTab('selection')}
            >
              选型
            </button>
          ) : null}
          {artifact === 'bom' && bom !== undefined ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'bom'}
              data-active={tab === 'bom' || undefined}
              onClick={() => setTab('bom')}
            >
              BOM 明细
            </button>
          ) : null}
          {canDebug ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'debug'}
              data-active={tab === 'debug' || undefined}
              onClick={() => setTab('debug')}
            >
              调试
            </button>
          ) : null}
          {canEvidence ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'evidence'}
              data-active={tab === 'evidence' || undefined}
              onClick={() => setTab('evidence')}
            >
              证据
            </button>
          ) : null}
          {canDecisions ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'decisions'}
              data-active={tab === 'decisions' || undefined}
              onClick={() => setTab('decisions')}
            >
              决策 {node.refs.decisionIds.length}
            </button>
          ) : null}
          {canRequirement ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'requirement'}
              data-active={tab === 'requirement' || undefined}
              onClick={() => setTab('requirement')}
            >
              需求
            </button>
          ) : null}
          {canContract ? (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'contract'}
              data-active={tab === 'contract' || undefined}
              onClick={() => setTab('contract')}
            >
              契约
            </button>
          ) : null}
        </div>
      ) : null}
      {canFirmware && tab === 'firmware' && firmware !== undefined ? (
        <FirmwarePanel node={node} controller={firmware} />
      ) : canManufacturing && tab === 'manufacturing' && manufacturing !== undefined ? (
        <ManufacturingPanel node={node} controller={manufacturing} />
      ) : canDesign && tab === 'design' && design !== undefined ? (
        <DesignPanel controller={design} />
      ) : artifact !== undefined &&
        artifact !== 'firmware' &&
        artifact !== 'manufacturing' &&
        artifact !== 'enclosure' &&
        tab === 'drawing' ? (
        <DrawingPanel
          node={node}
          artifact={artifact}
          busy={drawingBusy === 'all' || drawingBusy === artifact}
          preview={drawingPreview?.artifact === artifact ? drawingPreview : undefined}
          previewBusy={drawingPreviewBusy}
          error={drawingError}
          contributors={contributors}
          onGenerate={() => onGenerateDrawing(artifact)}
          onPreview={() => onPreviewDrawing(artifact)}
          onRunCheck={() => onRunDrawingCheck(artifact)}
          onSelect={onSelect}
        />
      ) : artifact === 'bom' && tab === 'bom' && bom !== undefined ? (
        <BomPanel
          load={bom.load}
          check={bom.check}
          exportCsv={bom.exportCsv}
          refreshQuotes={bom.refreshQuotes}
          onSelectCard={bom.onSelectCard}
        />
      ) : canDebug && tab === 'debug' && debug !== undefined ? (
        <DebugPanel controller={debug} />
      ) : canRequirement && tab === 'requirement' && requirement !== undefined ? (
        <RequirementTab
          contract={requirement.contract}
          busy={requirement.busy}
          onSubmit={requirement.onSubmit}
        />
      ) : canContract && tab === 'contract' && contract !== undefined ? (
        <ContractPanel
          contract={contract.contract}
          revision={contract.revision}
          gateReports={contract.gateReports}
          busyStage={contract.busyStage}
          onApply={contract.onApply}
          onRunGate={contract.onRunGate}
        />
      ) : canDecisions && tab === 'decisions' && decisions !== undefined ? (
        <DecisionPanel
          nodes={decisions.nodes}
          ids={node.refs.decisionIds}
          controller={decisions.controller}
        />
      ) : canEvidence && tab === 'evidence' && evidence !== undefined ? (
        <EvidencePanel node={node} controller={evidence} />
      ) : canSelect && tab === 'selection' ? (
        <SelectionPanel node={node} controller={selection} />
      ) : (
        <>
      {node.summary === undefined ? null : <p className="hermod-inspector-summary">{node.summary}</p>}
      <BadgeList node={node} />
      <dl className="hermod-inspector-facts">
        <div><dt>层级</dt><dd>{node.layer}</dd></div>
        <div><dt>阶段</dt><dd>{node.stages?.join(' / ') ?? '全部'}</dd></div>
        {node.selectionType === undefined ? null : <div><dt>选型类型</dt><dd>{node.selectionType}</dd></div>}
        {node.selection === undefined ? null : (
          <div><dt>主选型</dt><dd>{node.selection.mpn} · {node.selection.manufacturer}</dd></div>
        )}
        {node.readiness === undefined ? null : (
          <div><dt>就绪</dt><dd>{node.readiness.ready ? '是' : '否'}</dd></div>
        )}
      </dl>
      {node.readiness?.blockers.length ? (
        <section className="hermod-inspector-section">
          <strong>阻塞原因</strong>
          <ul>
            {node.readiness.blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {node.ports.length === 0 ? null : (
        <section className="hermod-inspector-section">
          <strong>端口</strong>
          <ul className="hermod-inspector-ports">
            {node.ports.map((port) => (
              <li key={port.id}>
                <code>{port.id}</code>
                <span>{port.kind} · {port.direction}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {node.refs.decisionIds.length > 0 || node.refs.gateChecks.length > 0 ? (
        <section className="hermod-inspector-section">
          <strong>证据引用</strong>
          <ul>
            {node.refs.decisionIds.map((id) => <li key={id}>决策 {id}</li>)}
            {node.refs.gateChecks.map((check) => (
              <li key={`${check.stage}:${check.check}:${check.at}`}>
                {check.stage}/{check.check} · {check.passed ? '通过' : '失败'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {tree === undefined || node.cardId === undefined ? null : (
        <CardActions node={node} projection={projection} controller={tree} />
      )}
      {actions.length === 0 ? null : (
        <section className="hermod-inspector-section">
          <strong>此节点的下一动作</strong>
          <ul className="hermod-workspace-actions">
            {actions.map((entry) => (
              <li key={entry.id} data-priority={entry.priority}>
                <button type="button" onClick={() => onAction(entry)}>
                  <strong>{entry.title}</strong>
                  <small>{entry.detail}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
        </>
      )}
    </aside>
  )
}
