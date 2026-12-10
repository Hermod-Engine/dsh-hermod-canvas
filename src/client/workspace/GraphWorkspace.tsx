import { useEffect, useMemo, useState } from 'react'
import type {
  CanvasApi,
  CanvasBoardOutcome,
  CanvasDesignOutcome,
  CanvasEnclosureOutcome,
  CanvasFirmwareGenerateOutcome,
  CanvasStepOutcome,
  CanvasDrawingPreview,
  CanvasListItem,
  CanvasSnapshot,
  CanvasStage,
  BoardHouseOrder,
  BoardHouseQuote,
  DebugCase,
  DesignCardStatus,
  DesignSpecView,
  DesignEdgeKind,
  DrawingArtifact,
  FirmwareBuildConfig,
  GateCheck,
  ManufacturingHandoff,
  RecommendationStats,
  SelectionReplayPlan,
  SelectionReviewCompareOutcome,
  UpgradeProposal,
  WorkspaceAction,
  WorkspaceProjection,
} from '../api.js'
import { filterWorkspace, layoutWorkspace } from '../graph/layout.js'
import { GraphCanvas } from '../graph/GraphCanvas.js'
import { WorkspaceHeader } from './WorkspaceHeader.js'
import { SearchPanel } from './SearchPanel.js'
import { HistoryPanel } from './HistoryPanel.js'
import { ReviewComparePanel } from './ReviewComparePanel.js'
import { KnowledgePanel } from './KnowledgePanel.js'
import type { WorkspaceSearchHit } from '../graph/search.js'
import { Navigator } from './Navigator.js'
import { Inspector } from './Inspector.js'
import { Dock, DRAWING_ORDER, type DrawingTask, type PendingSelectionReview } from './Dock.js'
import { undoableReviewCards } from '../features/selection/reviews.js'
import type { SelectionController } from '../features/selection/SelectionPanel.js'
import type { DebugController } from '../features/debug/DebugPanel.js'
import type { EvidenceController } from '../features/evidence/EvidencePanel.js'
import type { InspectorTab } from './Inspector.js'
import { RequirementForm } from '../features/proposal/RequirementForm.js'
import {
  DEFAULT_REQUIREMENT,
  readRequirement,
  requirementPatch,
  type Requirement,
} from '../features/proposal/requirement.js'
import type { TreeController } from '../features/tree/CardActions.js'
import { VisualDeck, type VisualRequest } from '../features/visual/VisualDeck.js'
import { downloadText } from '../download.js'
import { HermodMark } from '../Brand.js'

const DRAWING_LABELS: Record<DrawingArtifact, string> = {
  schematic: '原理图',
  pcb: 'PCB 图纸',
  bom: 'BOM',
  step: 'STEP 装配',
  'mechanical-drawing': '机械图纸',
}

function stageForArtifact(artifact: DrawingArtifact): CanvasStage {
  return artifact === 'step' || artifact === 'mechanical-drawing' ? 'mechanical' : 'electrical'
}

function sortTasks(tasks: DrawingTask[]): DrawingTask[] {
  return [...tasks].sort(
    (a, b) => DRAWING_ORDER.indexOf(a.artifact) - DRAWING_ORDER.indexOf(b.artifact),
  )
}

export function GraphWorkspace({
  canvas,
  api,
  bootLoading,
  canvases,
  onCanvas,
  onOpenCanvas,
  onNewCanvas,
  onPropose,
  onCreateProposal,
  onRevisionSession,
  selectionController,
  debug,
}: {
  canvas: CanvasSnapshot | undefined
  api: CanvasApi
  bootLoading: boolean
  canvases: CanvasListItem[]
  onCanvas: (canvas: CanvasSnapshot) => void
  onOpenCanvas: (canvasId: string) => void
  onNewCanvas: () => void
  onPropose: () => Promise<void>
  onCreateProposal: (requirement: Requirement) => Promise<void>
  onRevisionSession: (text: string) => void
  selectionController: SelectionController
  debug: {
    upgradesByCase: Record<string, UpgradeProposal[]>
    upgradeBusy: string | undefined
    onReport: (symptom: string) => void
    onConfirm: (
      caseId: string,
      suggestionId: string,
      evidence: string,
      passed: boolean,
    ) => void
    onResolve: (caseId: string, resolution: 'passed' | 'failed', evidence: string) => void
    onApplyUpgrades: (caseId: string, upgradeIds: string[]) => void
  }
}) {
  const [projection, setProjection] = useState<WorkspaceProjection | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [note, setNote] = useState<string | undefined>(undefined)
  const [lens, setLens] = useState<CanvasStage | 'all'>('all')
  const [selection, setSelection] = useState<
    { kind: 'node'; id: string } | { kind: 'edge'; id: string } | undefined
  >(undefined)
  const [collapsedDomains, setCollapsedDomains] = useState<ReadonlySet<string>>(new Set())
  const [drawingTasks, setDrawingTasks] = useState<DrawingTask[]>([])
  const [drawingBusy, setDrawingBusy] = useState<DrawingArtifact | 'all' | undefined>(undefined)
  const [drawingError, setDrawingError] = useState<string | undefined>(undefined)
  const [preview, setPreview] = useState<CanvasDrawingPreview | undefined>(undefined)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [gateStage, setGateStage] = useState<CanvasStage | undefined>(undefined)
  const [designSpec, setDesignSpec] = useState<DesignSpecView | undefined>(undefined)
  const [designSpecBusy, setDesignSpecBusy] = useState(false)
  const [designBusy, setDesignBusy] = useState(false)
  const [designBoardBusy, setDesignBoardBusy] = useState(false)
  const [designStepBusy, setDesignStepBusy] = useState(false)
  const [designEnclosureBusy, setDesignEnclosureBusy] = useState(false)
  const [designFirmwareBusy, setDesignFirmwareBusy] = useState(false)
  const [designError, setDesignError] = useState<string | undefined>(undefined)
  const [designOutcome, setDesignOutcome] = useState<CanvasDesignOutcome | undefined>(undefined)
  const [designBoardOutcome, setDesignBoardOutcome] = useState<
    CanvasBoardOutcome | undefined
  >(undefined)
  const [designStepOutcome, setDesignStepOutcome] = useState<
    CanvasStepOutcome | undefined
  >(undefined)
  const [designEnclosureOutcome, setDesignEnclosureOutcome] = useState<
    CanvasEnclosureOutcome | undefined
  >(undefined)
  const [designFirmwareOutcome, setDesignFirmwareOutcome] = useState<
    CanvasFirmwareGenerateOutcome | undefined
  >(undefined)
  const [firmwareBusy, setFirmwareBusy] = useState(false)
  const [firmwareError, setFirmwareError] = useState<string | undefined>(undefined)
  const [manufacturingBusy, setManufacturingBusy] = useState(false)
  const [manufacturingError, setManufacturingError] = useState<string | undefined>(undefined)
  const [handoffBusy, setHandoffBusy] = useState(false)
  const [handoff, setHandoff] = useState<ManufacturingHandoff | undefined>(undefined)
  const [quoteBusy, setQuoteBusy] = useState(false)
  const [orderBusy, setOrderBusy] = useState(false)
  const [boardQuote, setBoardQuote] = useState<BoardHouseQuote | undefined>(undefined)
  const [boardOrder, setBoardOrder] = useState<BoardHouseOrder | undefined>(undefined)
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false)
  const [knowledgeOpen, setKnowledgeOpen] = useState(false)
  const [knowledgeBusy, setKnowledgeBusy] = useState(false)
  const [knowledgeStats, setKnowledgeStats] = useState<RecommendationStats | undefined>(
    undefined,
  )
  const [knowledgeError, setKnowledgeError] = useState<string | undefined>(undefined)
  const [decisionBusy, setDecisionBusy] = useState<string | undefined>(undefined)
  const [reviewBusy, setReviewBusy] = useState<'keep' | 'defer' | undefined>(undefined)
  const [reviewError, setReviewError] = useState<string | undefined>(undefined)
  const [undoBusy, setUndoBusy] = useState(false)
  const [undoError, setUndoError] = useState<string | undefined>(undefined)
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareBusy, setCompareBusy] = useState(false)
  const [compareError, setCompareError] = useState<string | undefined>(undefined)
  const [compareOutcome, setCompareOutcome] = useState<
    SelectionReviewCompareOutcome | undefined
  >(undefined)
  const [replayPlan, setReplayPlan] = useState<SelectionReplayPlan | undefined>(undefined)
  const [replayPlanBusy, setReplayPlanBusy] = useState(false)
  const [replayBusy, setReplayBusy] = useState(false)
  const [replayError, setReplayError] = useState<string | undefined>(undefined)
  const [tabRequest, setTabRequest] = useState<
    { tab: InspectorTab; nonce: number } | undefined
  >(undefined)
  const [visualRequest, setVisualRequest] = useState<VisualRequest | undefined>(undefined)
  const [treeBusy, setTreeBusy] = useState(false)
  const [revisionText, setRevisionText] = useState('')
  const [requirement, setRequirement] = useState<Requirement>(DEFAULT_REQUIREMENT)
  const [searchOpen, setSearchOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      const typing =
        target !== null &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      if ((event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setSearchOpen(true)
        return
      }
      if (event.key === '/' && !typing) {
        event.preventDefault()
        setSearchOpen(true)
        return
      }
      if (event.key === 'Escape') {
        setSearchOpen(false)
        setHistoryOpen(false)
        setSelection(undefined)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (canvas === undefined) {
      setProjection(undefined)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    void api
      .workspace(canvas.id, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return
        setProjection(next)
        setError(undefined)
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return
        setError(failure instanceof Error ? failure.message : String(failure))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [api, canvas?.id, canvas?.revision])

  useEffect(() => {
    if (canvas === undefined) return
    setRequirement(readRequirement(canvas.contract))
  }, [canvas?.id, canvas?.revision])

  useEffect(() => {
    setDrawingTasks([])
    setDrawingError(undefined)
    setPreview(undefined)
    setFirmwareError(undefined)
    setManufacturingError(undefined)
    setHandoff(undefined)
    setBoardQuote(undefined)
    setBoardOrder(undefined)
    setDesignSpec(undefined)
    setDesignError(undefined)
    setDesignOutcome(undefined)
    setDesignBoardOutcome(undefined)
    setDesignStepOutcome(undefined)
  }, [canvas?.id])

  const messageOf = (failure: unknown): string =>
    failure instanceof Error ? failure.message : String(failure)

  const loadDesignSpec = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignSpecBusy(true)
    try {
      setDesignSpec(await api.designSpec(canvas.id))
      setDesignError(undefined)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignSpecBusy(false)
    }
  }

  const generateDesign = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignBusy(true)
    try {
      const outcome = await api.generateDesign(canvas.id)
      setDesignOutcome(outcome)
      setDesignSpec(outcome.spec)
      setDesignError(undefined)
      setNote(`已生成原理图：${outcome.schematicPath}`)
      onCanvas(outcome.snapshot)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignBusy(false)
    }
  }

  const generateBoard = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignBoardBusy(true)
    try {
      const outcome = await api.generateBoard(canvas.id)
      setDesignBoardOutcome(outcome)
      setDesignSpec(outcome.spec)
      setDesignError(undefined)
      setNote(`已生成 PCB：${outcome.boardPath}`)
      onCanvas(outcome.snapshot)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignBoardBusy(false)
    }
  }

  const generateStep = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignStepBusy(true)
    try {
      const outcome = await api.generateStep(canvas.id)
      setDesignStepOutcome(outcome)
      setDesignSpec(outcome.spec)
      setDesignError(undefined)
      setNote(`已导出 STEP：${outcome.stepPath}`)
      onCanvas(outcome.snapshot)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignStepBusy(false)
    }
  }

  const generateEnclosure = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignEnclosureBusy(true)
    try {
      const outcome = await api.generateEnclosure(canvas.id)
      setDesignEnclosureOutcome(outcome)
      setDesignSpec(outcome.spec)
      setDesignError(undefined)
      setNote(`已生成外壳：${outcome.enclosurePath}`)
      onCanvas(outcome.snapshot)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignEnclosureBusy(false)
    }
  }

  const generateFirmwareProject = async (): Promise<void> => {
    if (canvas === undefined) return
    setDesignFirmwareBusy(true)
    try {
      const outcome = await api.generateFirmware(canvas.id)
      setDesignFirmwareOutcome(outcome)
      setDesignSpec(outcome.spec)
      setDesignError(undefined)
      setNote(`已生成固件工程：${outcome.firmwarePath}`)
      onCanvas(outcome.snapshot)
    } catch (failure) {
      setDesignError(messageOf(failure))
    } finally {
      setDesignFirmwareBusy(false)
    }
  }

  /** Reload the authoritative snapshot when a CAS write loses a race. */
  const handleConflict = async (failure: unknown): Promise<boolean> => {
    const code =
      failure !== null && typeof failure === 'object' && 'code' in failure
        ? (failure as { code?: unknown }).code
        : undefined
    if (
      code !== 'CANVAS_REVISION_CONFLICT' &&
      !messageOf(failure).includes('CANVAS_REVISION_CONFLICT')
    ) {
      return false
    }
    if (canvas !== undefined) {
      try {
        onCanvas(await api.get(canvas.id))
        setNote('画布已被其他会话更新，已重新加载；请确认后再执行该操作。')
      } catch {
        // Keep the original conflict visible if the reload also fails.
      }
    }
    return true
  }

  const runReviewBatch = async (action: 'keep' | 'defer'): Promise<void> => {
    if (canvas === undefined) return
    setReviewBusy(action)
    setReviewError(undefined)
    try {
      const outcome = await api.batchSelectionReviews(
        canvas.id,
        action,
        canvas.revision,
      )
      onCanvas(outcome.snapshot)
      setNote(
        `已批量${action === 'keep' ? '保留' : '暂缓'} ${outcome.resolved.length} 项选型复核。`,
      )
    } catch (failure) {
      const conflict = await handleConflict(failure)
      if (!conflict) setReviewError(failureMessage(failure))
    } finally {
      setReviewBusy(undefined)
    }
  }

  const runUndoAll = async (): Promise<void> => {
    if (canvas === undefined) return
    setUndoBusy(true)
    setUndoError(undefined)
    try {
      const outcome = await api.undoSelectionReviews(
        canvas.id,
        undefined,
        canvas.revision,
      )
      onCanvas(outcome.snapshot)
      setNote(
        outcome.undone.length === 0
          ? '没有可撤销的切换。'
          : `已撤销 ${outcome.undone.length} 项选型复核切换${outcome.skipped.length === 0 ? '。' : `，跳过 ${outcome.skipped.length} 项。`}`,
      )
    } catch (failure) {
      const conflict = await handleConflict(failure)
      if (!conflict) setUndoError(failureMessage(failure))
    } finally {
      setUndoBusy(false)
    }
  }

  const runCompare = async (otherCanvasId: string): Promise<void> => {
    if (canvas === undefined) return
    setCompareBusy(true)
    setCompareError(undefined)
    try {
      setCompareOutcome(
        await api.compareSelectionReviews([canvas.id, otherCanvasId]),
      )
    } catch (failure) {
      setCompareError(failureMessage(failure))
    } finally {
      setCompareBusy(false)
    }
  }

  const runReplayPlan = async (otherCanvasId: string): Promise<void> => {
    if (canvas === undefined) return
    setReplayPlanBusy(true)
    setReplayError(undefined)
    try {
      setReplayPlan(await api.planSelectionReplay(canvas.id, otherCanvasId))
    } catch (failure) {
      setReplayPlan(undefined)
      setReplayError(failureMessage(failure))
    } finally {
      setReplayPlanBusy(false)
    }
  }

  const runReplay = async (
    otherCanvasId: string,
    cardIds?: string[],
  ): Promise<void> => {
    if (canvas === undefined) return
    setReplayBusy(true)
    setReplayError(undefined)
    try {
      const outcome = await api.applySelectionReplay(
        canvas.id,
        otherCanvasId,
        canvas.revision,
        cardIds,
      )
      onCanvas(outcome.snapshot)
      setReplayPlan(undefined)
      setNote(
        outcome.applied.length === 0
          ? '没有可回放的选型变更。'
          : `已从对比画布回放 ${outcome.applied.length} 张卡片的选型。`,
      )
      setCompareOutcome(
        await api.compareSelectionReviews([canvas.id, otherCanvasId]),
      )
    } catch (failure) {
      setReplayPlan(undefined)
      const conflict = await handleConflict(failure)
      if (!conflict) setReplayError(failureMessage(failure))
    } finally {
      setReplayBusy(false)
    }
  }

  useEffect(() => {
    setCompareOutcome(undefined)
    setCompareError(undefined)
    setReplayPlan(undefined)
    setReplayError(undefined)
  }, [canvas?.id])

  const filtered = useMemo(
    () => (projection === undefined ? undefined : filterWorkspace(projection, lens)),
    [projection, lens],
  )
  const layout = useMemo(
    () =>
      filtered === undefined
        ? undefined
        : layoutWorkspace(filtered, collapsedDomains),
    [filtered, collapsedDomains],
  )
  const bom = useMemo(
    () =>
      canvas === undefined
        ? undefined
        : {
            load: () => api.bom(canvas.id),
            check: () => api.bomCompleteness(canvas.id),
            exportCsv: () => api.bomExport(canvas.id),
            refreshQuotes: async (scenario: string) => {
              try {
                const outcome = await api.refreshQuotes(
                  canvas.id,
                  { scenario },
                  canvas.revision,
                )
                onCanvas(outcome.snapshot)
                return outcome
              } catch (failure) {
                const code =
                  failure !== null && typeof failure === 'object' && 'code' in failure
                    ? (failure as { code?: unknown }).code
                    : undefined
                if (
                  code === 'CANVAS_REVISION_CONFLICT' ||
                  messageOf(failure).includes('CANVAS_REVISION_CONFLICT')
                ) {
                  try {
                    onCanvas(await api.get(canvas.id))
                  } catch {
                    // Keep the original conflict visible if the reload also fails.
                  }
                }
                throw failure
              }
            },
            onSelectCard: (cardId: string) =>
              setSelection({ kind: 'node' as const, id: `node:card:${cardId}` }),
          },
    [api, canvas?.id, canvas?.revision],
  )

  const debugController: DebugController | undefined =
    canvas === undefined
      ? undefined
      : {
          cases: (canvas.debugCases ?? []) as DebugCase[],
          upgradesByCase: debug.upgradesByCase,
          upgradeBusy: debug.upgradeBusy,
          titleOf: (cardId: string) =>
            projection?.nodes.find((node) => node.cardId === cardId)?.title ?? cardId,
          onSelectCard: (cardId: string) =>
            setSelection({ kind: 'node', id: `node:card:${cardId}` }),
          onReport: debug.onReport,
          onConfirm: debug.onConfirm,
          onResolve: debug.onResolve,
          onApplyUpgrades: debug.onApplyUpgrades,
          onShowFlow: () =>
            setNote('升级决策已生成；可在流程视图中查看并处理。'),
        }

  const runGate = async (stage: CanvasStage): Promise<void> => {
    if (canvas === undefined) return
    setGateStage(stage)
    setDrawingError(undefined)
    try {
      const outcome = await api.gate(canvas.id, stage)
      onCanvas(outcome.canvas)
      setNote(
        outcome.report.passed
          ? `${stage} 门禁通过。`
          : `${stage} 门禁失败：${outcome.report.blockingReason ?? '存在阻断项。'}`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setDrawingError(failureMessage(failure))
    } finally {
      setGateStage(undefined)
    }
  }

  const evidenceController: EvidenceController | undefined =
    canvas === undefined || projection === undefined
      ? undefined
      : {
          reports: canvas.gateReports ?? [],
          runningStage: gateStage,
          onRunGate: (stage) => void runGate(stage),
          onLocateSchematic: (check: GateCheck) =>
            setVisualRequest({ kind: 'schematic', check, nonce: Date.now() }),
          onLocateGeometry: (check: GateCheck) =>
            setVisualRequest({ kind: 'geometry', check, nonce: Date.now() }),
        }

  const answerDecision = async (
    nodeId: string,
    resolution: { optionId?: string; freeText?: string; fieldValue?: unknown },
  ): Promise<void> => {
    if (canvas === undefined) return
    setDecisionBusy(nodeId)
    setDrawingError(undefined)
    try {
      const next = await api.answer(canvas.id, nodeId, resolution, canvas.revision)
      onCanvas(next)
      setNote('决策已记录；契约与决策队列已刷新。')
    } catch (failure) {
      if (!(await handleConflict(failure))) setDrawingError(failureMessage(failure))
    } finally {
      setDecisionBusy(undefined)
    }
  }

  const decisions =
    canvas === undefined
      ? undefined
      : {
          nodes: canvas.decisionNodes ?? [],
          controller: {
            busy: decisionBusy,
            onAnswer: (
              nodeId: string,
              resolution: { optionId?: string; freeText?: string; fieldValue?: unknown },
            ) => void answerDecision(nodeId, resolution),
          },
        }

  const pendingReviews: PendingSelectionReview[] =
    canvas === undefined
      ? []
      : (canvas.decisionNodes ?? [])
          .filter(
            (node) =>
              node.field.startsWith('selection-review.') && node.resolution === undefined,
          )
          .map((node) => {
            const cardId = node.field.slice('selection-review.'.length)
            return {
              nodeId: node.id,
              cardId,
              cardTitle:
                projection?.nodes.find((entry) => entry.cardId === cardId)?.title ??
                cardId,
              title: node.title,
            }
          })

  const undoableReviews = undoableReviewCards(projection?.nodes ?? [])

  const applyContract = async (patch: Record<string, unknown>): Promise<void> => {
    if (canvas === undefined) return
    setDrawingError(undefined)
    try {
      const result = await api.revise(canvas.id, patch, canvas.revision)
      onCanvas(result.snapshot)
      setNote(
        result.changes.length === 0
          ? '契约无变化。'
          : `契约已更新 ${result.changes.length} 个字段，画布回到 Draft。`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setDrawingError(failureMessage(failure))
    }
  }

  const treeAction = async (action: () => Promise<CanvasSnapshot>): Promise<void> => {
    setTreeBusy(true)
    setDrawingError(undefined)
    try {
      onCanvas(await action())
    } catch (failure) {
      if (!(await handleConflict(failure))) setDrawingError(failureMessage(failure))
    } finally {
      setTreeBusy(false)
    }
  }

  const treeController: TreeController = {
    busy: treeBusy,
    onStatus: (cardId: string, status: DesignCardStatus) => {
      if (canvas === undefined) return
      void treeAction(() =>
        api.setTreeCardStatus(canvas.id, cardId, status, canvas.revision),
      )
    },
    onConnect: (input: {
      from: string
      to: string
      kind: DesignEdgeKind
      fromPort?: string
    }) => {
      if (canvas === undefined) return
      void treeAction(() => api.connectTreeCards(canvas.id, input, canvas.revision))
    },
    onDisconnect: (edgeId: string) => {
      if (canvas === undefined) return
      void treeAction(() => api.disconnectTreeEdge(canvas.id, edgeId, canvas.revision))
    },
  }

  const moveCard = (cardId: string, targetCardId: string): void => {
    if (canvas === undefined || cardId === targetCardId) return
    void treeAction(() =>
      api.moveTreeCard(canvas.id, { cardId, parentId: targetCardId }, canvas.revision),
    )
  }

  const selectNode = (nodeId: string): void => {
    setSelection({ kind: 'node', id: nodeId })
    setNote(undefined)
  }
  const selectEdge = (edgeId: string): void => {
    setSelection({ kind: 'edge', id: edgeId })
    setNote(undefined)
  }
  const selectSearchHit = (hit: WorkspaceSearchHit): void => {
    if (hit.kind === 'edge') selectEdge(hit.id)
    else selectNode(hit.id)
  }
  const toggleDomain = (nodeId: string): void => {
    setCollapsedDomains((previous) => {
      const next = new Set(previous)
      if (next.has(nodeId)) next.delete(nodeId)
      else next.add(nodeId)
      return next
    })
  }

  const navigate = (nodeId: string, key: string): void => {
    const nodes = layout?.nodes ?? []
    const index = nodes.findIndex((entry) => entry.node.id === nodeId)
    if (index === -1) return
    const delta =
      key === 'ArrowRight' || key === 'ArrowDown'
        ? 1
        : key === 'ArrowLeft' || key === 'ArrowUp'
          ? -1
          : 0
    if (delta === 0) return
    const next = nodes[(index + delta + nodes.length) % nodes.length]
    if (next !== undefined) setSelection({ kind: 'node', id: next.node.id })
  }

  const upsertTask = (
    artifact: DrawingArtifact,
    status: DrawingTask['status'],
    message?: string,
  ): void => {
    setDrawingTasks((previous) =>
      sortTasks([
        ...previous.filter((task) => task.artifact !== artifact),
        {
          artifact,
          status,
          ...(message === undefined ? {} : { error: message }),
        },
      ]),
    )
  }

  const failureMessage = (failure: unknown): string =>
    failure instanceof Error ? failure.message : String(failure)

  const generateOne = async (
    artifact: DrawingArtifact,
    expectedRevision?: number,
  ): Promise<boolean> => {
    if (canvas === undefined) return false
    setDrawingBusy(artifact)
    setDrawingError(undefined)
    upsertTask(artifact, 'running')
    try {
      const outcome = await api.generateDrawing(canvas.id, artifact, expectedRevision)
      onCanvas(outcome.canvas)
      upsertTask(artifact, 'done')
      if (preview?.artifact === artifact) setPreview(undefined)
      setNote(`${DRAWING_LABELS[artifact]}已生成：${outcome.path}`)
      return true
    } catch (failure) {
      const conflict = await handleConflict(failure)
      const message = conflict ? '画布已被其他会话更新，请重试。' : failureMessage(failure)
      setDrawingError(message)
      upsertTask(artifact, 'failed', message)
      return false
    } finally {
      setDrawingBusy(undefined)
    }
  }

  const runAllDrawings = async (): Promise<void> => {
    if (canvas === undefined) return
    const canvasId = canvas.id
    setDrawingTasks(DRAWING_ORDER.map((artifact) => ({ artifact, status: 'pending' })))
    setDrawingBusy('all')
    setDrawingError(undefined)
    setNote(undefined)
    for (const artifact of DRAWING_ORDER) {
      upsertTask(artifact, 'running')
      try {
        const outcome = await api.generateDrawing(canvasId, artifact)
        onCanvas(outcome.canvas)
        upsertTask(artifact, 'done')
      } catch (failure) {
        const conflict = await handleConflict(failure)
        const message = conflict
          ? '画布已被其他会话更新，请重试。'
          : failureMessage(failure)
        setDrawingError(`生成${DRAWING_LABELS[artifact]}失败：${message}`)
        upsertTask(artifact, 'failed', message)
        setDrawingBusy(undefined)
        return
      }
    }
    setDrawingBusy(undefined)
    setNote('整套图纸已生成。')
  }

  const previewOne = async (artifact: DrawingArtifact): Promise<void> => {
    if (canvas === undefined) return
    setPreviewBusy(true)
    setDrawingError(undefined)
    try {
      setPreview(await api.previewDrawing(canvas.id, artifact))
    } catch (failure) {
      setDrawingError(failureMessage(failure))
    } finally {
      setPreviewBusy(false)
    }
  }

  const runFirmwareCheck = async (): Promise<void> => {
    if (canvas === undefined) return
    setFirmwareBusy(true)
    setFirmwareError(undefined)
    try {
      const outcome = await api.firmwareCheck(canvas.id, canvas.revision)
      onCanvas(outcome.snapshot)
      setNote(
        outcome.report.passed
          ? '固件检查通过。'
          : `固件检查失败：${outcome.report.errors[0]?.message ?? '存在错误。'}`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setFirmwareError(failureMessage(failure))
    } finally {
      setFirmwareBusy(false)
    }
  }

  const runFirmwareBuild = async (config: FirmwareBuildConfig): Promise<void> => {
    if (canvas === undefined) return
    setFirmwareBusy(true)
    setFirmwareError(undefined)
    try {
      const outcome = await api.firmwareBuild(canvas.id, config, canvas.revision)
      onCanvas(outcome.snapshot)
      setNote(
        outcome.build === undefined
          ? `固件检查失败，未执行构建：${outcome.report.errors[0]?.message ?? '存在错误。'}`
          : outcome.build.passed
            ? `固件构建通过：${outcome.build.tool}`
            : `固件构建失败：${outcome.build.errors[0]?.message ?? '存在错误。'}`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setFirmwareError(failureMessage(failure))
    } finally {
      setFirmwareBusy(false)
    }
  }

  const runManufacturing = async (mode: 'generate' | 'check'): Promise<void> => {
    if (canvas === undefined) return
    setManufacturingBusy(true)
    setManufacturingError(undefined)
    try {
      const outcome =
        mode === 'generate'
          ? await api.generateManufacturing(canvas.id, canvas.revision)
          : await api.checkManufacturing(canvas.id, canvas.revision)
      onCanvas(outcome.snapshot)
      setNote(
        outcome.check.passed
          ? '制造包就绪。'
          : `制造包未就绪：${outcome.check.errors[0]?.message ?? '存在错误。'}`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setManufacturingError(failureMessage(failure))
    } finally {
      setManufacturingBusy(false)
    }
  }

  const runHandoff = async (): Promise<void> => {
    if (canvas === undefined) return
    setHandoffBusy(true)
    setManufacturingError(undefined)
    try {
      const outcome = await api.manufacturingHandoff(canvas.id, canvas.revision)
      onCanvas(outcome.snapshot)
      setHandoff(outcome.handoff)
      setNote(
        `交付清单已生成：${outcome.handoff.files.length} 个文件（SHA-256，仅保存在本机）。`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setManufacturingError(failureMessage(failure))
    } finally {
      setHandoffBusy(false)
    }
  }

  const runBoardQuote = async (input: {
    quantity: number
    scenario: 'normal' | 'express' | 'economy'
  }): Promise<void> => {
    if (canvas === undefined) return
    setQuoteBusy(true)
    setManufacturingError(undefined)
    try {
      const outcome = await api.manufacturingQuote(canvas.id, input, canvas.revision)
      onCanvas(outcome.snapshot)
      setBoardQuote(outcome.quote)
      setBoardOrder(undefined)
      setNote(
        `模拟板厂报价：${outcome.quote.quantity} 片 ¥${outcome.quote.totalPrice}（${outcome.quote.leadTimeDays} 天，未联网）。`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setManufacturingError(failureMessage(failure))
    } finally {
      setQuoteBusy(false)
    }
  }

  const runBoardOrder = async (): Promise<void> => {
    if (canvas === undefined) return
    setOrderBusy(true)
    setManufacturingError(undefined)
    try {
      const outcome = await api.manufacturingOrder(canvas.id, canvas.revision)
      onCanvas(outcome.snapshot)
      setBoardOrder(outcome.order)
      setNote(`模拟下单 ${outcome.order.orderId}：未发送给任何板厂。`)
    } catch (failure) {
      if (!(await handleConflict(failure))) setManufacturingError(failureMessage(failure))
    } finally {
      setOrderBusy(false)
    }
  }

  const runCheck = async (artifact: DrawingArtifact): Promise<void> => {
    if (canvas === undefined) return
    setDrawingBusy(artifact)
    setDrawingError(undefined)
    try {
      if (artifact === 'bom') {
        const completeness = await api.bomCompleteness(canvas.id)
        setNote(
          `BOM 完整性：${completeness.passed ? '通过' : '未通过'} · ${completeness.errors.length} error / ${completeness.warnings.length} warning`,
        )
        return
      }
      const stage = stageForArtifact(artifact)
      const outcome = await api.gate(canvas.id, stage)
      onCanvas(outcome.canvas)
      setNote(
        outcome.report.passed
          ? `${stage} 门禁通过。`
          : `${stage} 门禁失败：${outcome.report.blockingReason ?? '存在阻断项。'}`,
      )
    } catch (failure) {
      if (!(await handleConflict(failure))) setDrawingError(failureMessage(failure))
    } finally {
      setDrawingBusy(undefined)
    }
  }

  const handleAction = (action: WorkspaceAction): void => {
    const command = action.command
    if (command.type === 'propose-tree') {
      setNote('正在生成工程建议树…')
      void onPropose()
        .then(() => setNote('工程建议树已生成。'))
        .catch((failure: unknown) => setError(failureMessage(failure)))
      return
    }
    if (command.type === 'select-card') {
      selectNode(`node:card:${command.cardId}`)
      return
    }
    if (command.type === 'check-firmware') {
      selectNode('node:artifact:firmware')
      setTabRequest({ tab: 'firmware', nonce: Date.now() })
      if (projection?.nodes.some(
        (node) => node.id === 'node:artifact:firmware' && node.source !== undefined,
      )) {
        void runFirmwareCheck()
      }
      return
    }
    if (command.type === 'build-firmware') {
      selectNode('node:artifact:firmware')
      setTabRequest({ tab: 'firmware', nonce: Date.now() })
      if (projection?.nodes.some(
        (node) => node.id === 'node:artifact:firmware' && node.source !== undefined,
      )) {
        void runFirmwareBuild({})
      }
      return
    }
    if (command.type === 'generate-firmware') {
      const product = projection?.nodes.find((node) => node.kind === 'product')
      if (product !== undefined) selectNode(product.id)
      setTabRequest({ tab: 'design', nonce: Date.now() })
      void generateFirmwareProject()
      return
    }
    if (command.type === 'generate-enclosure') {
      selectNode('node:artifact:enclosure')
      setTabRequest({ tab: 'design', nonce: Date.now() })
      void generateEnclosure()
      return
    }
    if (command.type === 'generate-manufacturing') {
      selectNode('node:artifact:manufacturing')
      void runManufacturing('generate')
      return
    }
    if (command.type === 'generate-drawing') {
      selectNode(`node:artifact:${command.artifact}`)
      if (command.artifact === 'manufacturing') {
        void runManufacturing('generate')
      } else if (command.artifact === 'enclosure') {
        setTabRequest({ tab: 'design', nonce: Date.now() })
        void generateEnclosure()
      } else if (command.artifact !== 'firmware') {
        void generateOne(command.artifact, action.expectedRevision)
      }
      return
    }
    if (command.type === 'open-debug') {
      const target = projection?.nodes.find((node) =>
        node.refs.debugCaseIds.includes(command.caseId),
      )
      if (target !== undefined) selectNode(target.id)
      return
    }
    if (command.type === 'review-bom') {
      selectNode('node:artifact:bom')
      setTabRequest({ tab: 'bom', nonce: Date.now() })
      return
    }
    if (command.type === 'answer-decision') {
      const owner = projection?.nodes.find((node) =>
        node.refs.decisionIds.includes(command.nodeId),
      )
      if (owner !== undefined) {
        selectNode(owner.id)
        setTabRequest({ tab: 'decisions', nonce: Date.now() })
      } else {
        setNote('未找到关联决策的节点；请刷新工程图。')
      }
      return
    }
    if (command.type === 'fill-contract' || command.type === 'run-gate') {
      const product =
        projection?.nodes.find((node) => node.kind === 'product') ??
        projection?.nodes[0]
      if (product !== undefined) {
        selectNode(product.id)
        setTabRequest({ tab: 'contract', nonce: Date.now() })
      } else {
        setNote('未找到产品节点；请刷新工程图。')
      }
      return
    }
    setNote('该动作暂未接入。')
  }

  const runKnowledgeMetrics = (): void => {
    if (knowledgeBusy) return
    setKnowledgeBusy(true)
    void api
      .knowledgeMetrics()
      .then((stats) => {
        setKnowledgeStats(stats)
        setKnowledgeError(undefined)
      })
      .catch((failure: unknown) => {
        setKnowledgeStats(undefined)
        setKnowledgeError(failureMessage(failure))
      })
      .finally(() => setKnowledgeBusy(false))
  }

  const toggleKnowledge = (): void => {
    const next = !knowledgeOpen
    setKnowledgeOpen(next)
    if (next) runKnowledgeMetrics()
  }

  const runDiagnostics = (): void => {
    if (canvas === undefined || diagnosticsBusy) return
    setDiagnosticsBusy(true)
    void api
      .diagnostics(canvas.id)
      .then((outcome) => {
        const saved = downloadText(
          outcome.filename,
          JSON.stringify(outcome.bundle, null, 2),
        )
        if (!saved) {
          setError('当前浏览器不支持本地下载诊断包。')
          return
        }
        setNote(`诊断包已生成：${outcome.filename}（仅保存在本机）。`)
        setError(undefined)
      })
      .catch((failure: unknown) => setError(failureMessage(failure)))
      .finally(() => setDiagnosticsBusy(false))
  }

  return (
    <div className="hermod-workspace">
      <WorkspaceHeader
        projection={projection}
        lens={lens}
        onLens={setLens}
        loading={loading}
        canvases={canvases}
        canvasId={canvas?.id}
        onOpenCanvas={onOpenCanvas}
        onNewCanvas={onNewCanvas}
        onSearch={() => setSearchOpen(true)}
        onToggleHistory={() => setHistoryOpen((value) => !value)}
        historyOpen={historyOpen}
        onToggleCompare={() => setCompareOpen((value) => !value)}
        compareOpen={compareOpen}
        onToggleKnowledge={toggleKnowledge}
        knowledgeOpen={knowledgeOpen}
        onDiagnostics={runDiagnostics}
        diagnosticsBusy={diagnosticsBusy}
        onRefresh={() => {
          if (canvas === undefined) return
          setLoading(true)
          void Promise.all([api.workspace(canvas.id), api.get(canvas.id)])
            .then(([next, latest]) => {
              setProjection(next)
              onCanvas(latest)
              setError(undefined)
            })
            .catch((failure: unknown) => setError(failureMessage(failure)))
            .finally(() => setLoading(false))
        }}
      />
      {knowledgeOpen ? (
        <KnowledgePanel
          stats={knowledgeStats}
          busy={knowledgeBusy}
          error={knowledgeError}
          onRefresh={runKnowledgeMetrics}
          onClose={() => setKnowledgeOpen(false)}
        />
      ) : null}
      {historyOpen ? (
        <HistoryPanel
          history={canvas?.history ?? []}
          onClose={() => setHistoryOpen(false)}
        />
      ) : null}
      {compareOpen && canvas !== undefined ? (
        <ReviewComparePanel
          canvases={canvases}
          currentCanvasId={canvas.id}
          outcome={compareOutcome}
          busy={compareBusy}
          error={compareError}
          plan={replayPlan}
          planBusy={replayPlanBusy}
          replayBusy={replayBusy}
          replayError={replayError}
          onCompare={(otherCanvasId) => void runCompare(otherCanvasId)}
          onPlan={(otherCanvasId) => void runReplayPlan(otherCanvasId)}
          onReplay={(otherCanvasId, cardIds) => void runReplay(otherCanvasId, cardIds)}
          onClose={() => setCompareOpen(false)}
        />
      ) : null}
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {note === undefined ? null : <p className="hermod-note">{note}</p>}
      {canvas === undefined ? (
        <section className="hermod-workspace-empty">
          <div className="hermod-empty-intro">
            <HermodMark size={56} />
            <div>
              <strong>从需求开始，生成可验证的设计</strong>
              <p>
                描述产品形态、供电与接口。Hermod 会编译设计规格、生成提案树，并把每一次校验留在这张图上。
              </p>
            </div>
          </div>
          <p className="hermod-empty">
            {bootLoading ? '正在读取画布…' : '尚未创建提案；填写需求后生成工程建议树。'}
          </p>
          <RequirementForm
            value={requirement}
            onChange={setRequirement}
            onSubmit={() => {
              void onCreateProposal(requirement).catch((failure: unknown) =>
                setError(failureMessage(failure)),
              )
            }}
            submitLabel="生成提案与建议树"
          />
        </section>
      ) : layout === undefined ? (
        <p className="hermod-empty">{loading ? '正在构建工程图…' : '暂无工程图数据。'}</p>
      ) : (
        <div className="hermod-workspace-body">
          <Navigator
            projection={projection}
            selectedNodeId={selection?.kind === 'node' ? selection.id : undefined}
            onSelect={selectNode}
            onAction={handleAction}
            collapsedDomains={collapsedDomains}
            onToggleDomain={toggleDomain}
          />
          <section className="hermod-workspace-main" aria-label="工程图">
            <GraphCanvas
              layout={layout}
              selectedNodeId={selection?.kind === 'node' ? selection.id : undefined}
              selectedEdgeId={selection?.kind === 'edge' ? selection.id : undefined}
              collapsedDomains={collapsedDomains}
              onSelectNode={selectNode}
              onSelectEdge={selectEdge}
              onNavigate={navigate}
              onToggleDomain={toggleDomain}
              onDropCard={moveCard}
            />
            {visualRequest === undefined ? null : (
              <VisualDeck
                canvas={canvas}
                api={api}
                request={visualRequest}
                onClose={() => setVisualRequest(undefined)}
              />
            )}
            <Dock
              tasks={drawingTasks}
              batchBusy={drawingBusy === 'all'}
              error={drawingError}
              onRunAll={() => void runAllDrawings()}
              onRetry={(artifact) => void generateOne(artifact)}
              onSelect={(artifact) => selectNode(`node:artifact:${artifact}`)}
              reviewQueue={pendingReviews}
              reviewBusy={reviewBusy}
              reviewError={reviewError}
              onReviewBatch={(action) => void runReviewBatch(action)}
              undoableReviews={undoableReviews}
              undoBusy={undoBusy}
              undoError={undoError}
              onUndoAll={() => void runUndoAll()}
            />
            <section className="hermod-revision-bar" aria-label="修改提案">
              <input
                value={revisionText}
                placeholder="用自然语言修改提案，例如：把供电改成 5V 输入并增加反接保护"
                onChange={(event) => setRevisionText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && revisionText.trim() !== '') {
                    onRevisionSession(revisionText.trim())
                    setRevisionText('')
                  }
                }}
              />
              <button
                type="button"
                className="hermod-button"
                disabled={revisionText.trim() === ''}
                onClick={() => {
                  onRevisionSession(revisionText.trim())
                  setRevisionText('')
                }}
              >
                交给 Agent 修订
              </button>
            </section>
          </section>
          <Inspector
            projection={projection}
            selectedNodeId={selection?.kind === 'node' ? selection.id : undefined}
            selectedEdgeId={selection?.kind === 'edge' ? selection.id : undefined}
            onSelect={selectNode}
            onAction={handleAction}
            drawingBusy={drawingBusy}
            drawingPreview={preview}
            drawingPreviewBusy={previewBusy}
            drawingError={drawingError}
            onGenerateDrawing={(artifact) => void generateOne(artifact, canvas.revision)}
            onPreviewDrawing={(artifact) => void previewOne(artifact)}
            onRunDrawingCheck={(artifact) => void runCheck(artifact)}
            selection={selectionController}
            bom={bom}
            debug={debugController}
            evidence={evidenceController}
            decisions={decisions}
            tabRequest={tabRequest}
            requirement={
              canvas === undefined
                ? undefined
                : {
                    contract: canvas.contract,
                    busy: treeBusy,
                    onSubmit: (patch) => void applyContract(patch),
                  }
            }
            contract={
              canvas === undefined
                ? undefined
                : {
                    contract: canvas.contract,
                    revision: canvas.revision,
                    gateReports: canvas.gateReports ?? [],
                    busyStage: gateStage,
                    onApply: (patch) => void applyContract(patch),
                    onRunGate: (stage) => void runGate(stage),
                  }
            }
            tree={treeController}
            firmware={
              canvas === undefined
                ? undefined
                : {
                    busy: firmwareBusy,
                    ...(firmwareError === undefined ? {} : { error: firmwareError }),
                    onSavePath: (path) => void applyContract({ firmwarePath: path }),
                    onRunCheck: () => void runFirmwareCheck(),
                    onRunBuild: (config) => void runFirmwareBuild(config),
                    ...(canvas.contract.firmwareBuild !== null &&
                    typeof canvas.contract.firmwareBuild === 'object' &&
                    !Array.isArray(canvas.contract.firmwareBuild)
                      ? { config: canvas.contract.firmwareBuild as FirmwareBuildConfig }
                      : {}),
                  }
            }
            manufacturing={
              canvas === undefined
                ? undefined
                : {
                    busy: manufacturingBusy,
                    handoffBusy,
                    quoteBusy,
                    orderBusy,
                    ...(manufacturingError === undefined
                      ? {}
                      : { error: manufacturingError }),
                    ...(handoff === undefined ? {} : { handoff }),
                    ...(boardQuote === undefined ? {} : { quote: boardQuote }),
                    ...(boardOrder === undefined ? {} : { order: boardOrder }),
                    onGenerate: () => void runManufacturing('generate'),
                    onCheck: () => void runManufacturing('check'),
                    onHandoff: () => void runHandoff(),
                    onQuote: (input) => void runBoardQuote(input),
                    onOrder: () => void runBoardOrder(),
                  }
            }
            design={{
              spec: designSpec,
              specBusy: designSpecBusy,
              busy: designBusy,
              boardBusy: designBoardBusy,
              stepBusy: designStepBusy,
              enclosureBusy: designEnclosureBusy,
              firmwareBusy: designFirmwareBusy,
              error: designError,
              outcome: designOutcome,
              boardOutcome: designBoardOutcome,
              stepOutcome: designStepOutcome,
              enclosureOutcome: designEnclosureOutcome,
              firmwareOutcome: designFirmwareOutcome,
              boardAvailable:
                typeof canvas?.contract.boardPath === 'string' &&
                canvas.contract.boardPath.trim() !== '',
              stepAvailable:
                typeof canvas?.contract.stepPath === 'string' &&
                canvas.contract.stepPath.trim() !== '',
              onLoadSpec: () => void loadDesignSpec(),
              onGenerate: () => void generateDesign(),
              onGenerateBoard: () => void generateBoard(),
              onGenerateStep: () => void generateStep(),
              onGenerateEnclosure: () => void generateEnclosure(),
              onGenerateFirmware: () => void generateFirmwareProject(),
            }}
          />
        </div>
      )}
      {searchOpen ? (
        <SearchPanel
          projection={projection}
          onSelect={selectSearchHit}
          onClose={() => setSearchOpen(false)}
        />
      ) : null}
    </div>
  )
}
