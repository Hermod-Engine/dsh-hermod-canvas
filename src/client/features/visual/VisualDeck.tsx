import { useEffect, useState } from 'react'
import type {
  CanvasApi,
  CanvasMeshOutcome,
  CanvasSchematicOutcome,
  CanvasSnapshot,
  GateCheck,
} from '../../api.js'
import { GeometryView } from './GeometryView.js'
import { PcbView } from './PcbView.js'
import { SchematicView } from './SchematicView.js'
import {
  checkSchematicTargets,
  collectAnnotations,
  geometryFocusForCheck,
  schematicViolations,
  type AnnotationSource,
  type GeometryFocus,
  type SchematicFocus,
} from './types.js'

export interface VisualRequest {
  kind: 'schematic' | 'geometry'
  check?: GateCheck
  nonce: number
}

type VisualTab = 'schematic' | 'geometry' | 'pcb'

/** Bottom deck that renders real schematic / STEP geometry inside the graph. */
export function VisualDeck({
  canvas,
  api,
  request,
  onClose,
}: {
  canvas: CanvasSnapshot
  api: CanvasApi
  request: VisualRequest
  onClose: () => void
}) {
  const [tab, setTab] = useState<VisualTab>(
    request.kind === 'schematic' ? 'schematic' : 'geometry',
  )
  const [schematic, setSchematic] = useState<CanvasSchematicOutcome | undefined>(undefined)
  const [schematicBusy, setSchematicBusy] = useState(false)
  const [schematicError, setSchematicError] = useState<string | undefined>(undefined)
  const [schematicFocus, setSchematicFocus] = useState<SchematicFocus | undefined>(undefined)
  const [mesh, setMesh] = useState<CanvasMeshOutcome | undefined>(undefined)
  const [meshBusy, setMeshBusy] = useState(false)
  const [meshError, setMeshError] = useState<string | undefined>(undefined)
  const [geometryFocus, setGeometryFocus] = useState<GeometryFocus>(undefined)
  const [selectedSource, setSelectedSource] = useState<AnnotationSource | undefined>(undefined)

  const annotations = collectAnnotations(canvas)
  const violations = schematicViolations(
    canvas.gateReports.find((report) => report.stage === 'electrical'),
  )

  useEffect(() => {
    setTab(request.kind === 'schematic' ? 'schematic' : 'geometry')
    if (request.check === undefined) return
    if (request.kind === 'schematic') {
      setSchematicFocus({ ...checkSchematicTargets(request.check), nonce: request.nonce })
    } else {
      setGeometryFocus(geometryFocusForCheck(request.check, annotations))
      setSelectedSource(request.check === undefined ? undefined : {
        stage: 'mechanical',
        executor: request.check.executor,
        check: request.check.check,
        tool: request.check.tool,
      })
    }
  }, [request.nonce])

  const loadSchematic = async (): Promise<void> => {
    if (schematicBusy) return
    setSchematicBusy(true)
    setSchematicError(undefined)
    try {
      setSchematic(await api.schematic(canvas.id))
    } catch (failure) {
      setSchematicError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setSchematicBusy(false)
    }
  }

  const loadMesh = async (): Promise<void> => {
    if (meshBusy) return
    setMeshBusy(true)
    setMeshError(undefined)
    try {
      setMesh(await api.mesh(canvas.id))
    } catch (failure) {
      setMeshError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setMeshBusy(false)
    }
  }

  useEffect(() => {
    if (tab === 'schematic' && schematic === undefined && !schematicBusy) {
      void loadSchematic()
    }
    if (tab !== 'schematic' && mesh === undefined && !meshBusy) {
      void loadMesh()
    }
  }, [tab, schematic, mesh])

  return (
    <section className="hermod-visual-deck" aria-label="图纸视图">
      <header>
        <div className="hermod-visual-tabs" role="tablist" aria-label="图纸视图">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'schematic'}
            data-active={tab === 'schematic' || undefined}
            onClick={() => setTab('schematic')}
          >
            原理图
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'geometry'}
            data-active={tab === 'geometry' || undefined}
            onClick={() => setTab('geometry')}
          >
            3D 装配
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pcb'}
            data-active={tab === 'pcb' || undefined}
            onClick={() => setTab('pcb')}
          >
            PCB 顶视
          </button>
        </div>
        {selectedSource === undefined ? null : (
          <span className="hermod-visual-source">
            标注来源：{selectedSource.stage} / {selectedSource.executor}.{selectedSource.check}
          </span>
        )}
        <button type="button" className="hermod-button hermod-button--ghost" onClick={onClose}>
          关闭视图
        </button>
      </header>
      <div className="hermod-visual-body">
        {tab === 'schematic' ? (
          <SchematicView
            schematic={schematic}
            busy={schematicBusy}
            error={schematicError}
            focus={schematicFocus}
            violations={violations}
            onLoad={() => void loadSchematic()}
          />
        ) : tab === 'geometry' ? (
          <GeometryView
            mesh={mesh}
            annotations={annotations}
            focus={geometryFocus}
            onFocus={setGeometryFocus}
            onSelect={(kind, index, source) => {
              setGeometryFocus({ kind, index })
              setSelectedSource(source)
            }}
            onShowStage={onClose}
            busy={meshBusy}
            error={meshError}
            onLoad={() => void loadMesh()}
          />
        ) : mesh === undefined ? (
          <p className="hermod-tree-hint">{meshBusy ? '正在加载 STEP 网格…' : meshError ?? '暂无 STEP 网格。'}</p>
        ) : (
          <PcbView
            mesh={mesh}
            annotations={annotations}
            focus={geometryFocus}
            onSelect={(kind, index, source) => {
              setGeometryFocus({ kind, index })
              setSelectedSource(source)
            }}
          />
        )}
      </div>
    </section>
  )
}
