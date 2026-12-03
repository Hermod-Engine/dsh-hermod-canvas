import { useEffect, useMemo, useState } from 'react'
import type {
  CanvasApi,
  CanvasDrawingPreview,
  CanvasSnapshot,
  CanvasStage,
  DrawingArtifact,
  WorkspaceAction,
  WorkspaceProjection,
} from '../api.js'
import { filterWorkspace, layoutWorkspace } from '../graph/layout.js'
import { GraphCanvas } from '../graph/GraphCanvas.js'
import { WorkspaceHeader } from './WorkspaceHeader.js'
import { Navigator } from './Navigator.js'
import { Inspector } from './Inspector.js'
import { Dock, DRAWING_ORDER, type DrawingTask } from './Dock.js'
import type { SelectionController } from '../features/selection/SelectionPanel.js'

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
  onCanvas,
  onPropose,
  onExitClassic,
  selectionController,
}: {
  canvas: CanvasSnapshot | undefined
  api: CanvasApi
  onCanvas: (canvas: CanvasSnapshot) => void
  onPropose: () => Promise<void>
  onExitClassic: () => void
  selectionController: SelectionController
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
    setDrawingTasks([])
    setDrawingError(undefined)
    setPreview(undefined)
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

  const selectNode = (nodeId: string): void => {
    setSelection({ kind: 'node', id: nodeId })
    setNote(undefined)
  }
  const selectEdge = (edgeId: string): void => {
    setSelection({ kind: 'edge', id: edgeId })
    setNote(undefined)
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
      const message = failureMessage(failure)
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
        const message = failureMessage(failure)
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
      setDrawingError(failureMessage(failure))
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
    if (command.type === 'generate-drawing') {
      selectNode(`node:artifact:${command.artifact}`)
      void generateOne(command.artifact, action.expectedRevision)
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
      setNote('BOM 详情在 M16-C 迁入检查器；当前请在经典面板查看。')
      return
    }
    if (command.type === 'fill-contract' || command.type === 'run-gate' || command.type === 'answer-decision') {
      setNote('该动作将在后续步骤接入图内面板；当前请切换到经典面板处理。')
      return
    }
    setNote('该动作暂未接入。')
  }

  return (
    <div className="hermod-workspace">
      <WorkspaceHeader
        projection={projection}
        lens={lens}
        onLens={setLens}
        loading={loading}
        onRefresh={() => {
          if (canvas === undefined) return
          setLoading(true)
          void api
            .workspace(canvas.id)
            .then((next) => {
              setProjection(next)
              setError(undefined)
            })
            .catch((failure: unknown) => setError(failureMessage(failure)))
            .finally(() => setLoading(false))
        }}
        onExitClassic={onExitClassic}
      />
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {note === undefined ? null : <p className="hermod-note">{note}</p>}
      {canvas === undefined ? (
        <p className="hermod-empty">尚未创建提案；请先在经典面板填写需求并生成工程建议树。</p>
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
            />
            <Dock
              tasks={drawingTasks}
              batchBusy={drawingBusy === 'all'}
              error={drawingError}
              onRunAll={() => void runAllDrawings()}
              onRetry={(artifact) => void generateOne(artifact)}
              onSelect={(artifact) => selectNode(`node:artifact:${artifact}`)}
            />
          </section>
          <Inspector
            projection={projection}
            selectedNodeId={selection?.kind === 'node' ? selection.id : undefined}
            selectedEdgeId={selection?.kind === 'edge' ? selection.id : undefined}
            onSelect={selectNode}
            onAction={handleAction}
            onExitClassic={onExitClassic}
            drawingBusy={drawingBusy}
            drawingPreview={preview}
            drawingPreviewBusy={previewBusy}
            drawingError={drawingError}
            onGenerateDrawing={(artifact) => void generateOne(artifact, canvas.revision)}
            onPreviewDrawing={(artifact) => void previewOne(artifact)}
            onRunDrawingCheck={(artifact) => void runCheck(artifact)}
            selection={selectionController}
          />
        </div>
      )}
    </div>
  )
}
