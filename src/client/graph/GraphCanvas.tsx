import { useEffect, useRef, useState } from 'react'
import type { WorkspaceLayout } from './layout.js'
import { GraphEdgeView } from './GraphEdge.js'
import { GraphNodeView } from './GraphNode.js'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 1.6

export interface GraphCanvasProps {
  layout: WorkspaceLayout
  selectedNodeId?: string | undefined
  selectedEdgeId?: string | undefined
  collapsedDomains: ReadonlySet<string>
  onSelectNode: (nodeId: string) => void
  onSelectEdge: (edgeId: string) => void
  onNavigate: (nodeId: string, key: string) => void
  onToggleDomain: (nodeId: string) => void
  onDropCard?: (cardId: string, targetCardId: string) => void
}

export function GraphCanvas({
  layout,
  selectedNodeId,
  selectedEdgeId,
  collapsedDomains,
  onSelectNode,
  onSelectEdge,
  onNavigate,
  onToggleDomain,
  onDropCard,
}: GraphCanvasProps) {
  const [zoom, setZoom] = useState(0.9)
  const [pan, setPan] = useState({ x: 24, y: 16 })
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | undefined>(
    undefined,
  )
  const viewport = useRef<HTMLDivElement | null>(null)

  const clampZoom = (value: number): number =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))

  const fit = (readable = false): void => {
    const width = viewport.current?.clientWidth || 1000
    const height = viewport.current?.clientHeight || 720
    const fitted = clampZoom(
      Math.min(
        (width - 48) / Math.max(1, layout.bounds.width),
        (height - 32) / Math.max(1, layout.bounds.height),
        1,
      ),
    )
    // A four-column graph can fit a narrow pane only by shrinking labels below
    // a useful size. On first load prefer a readable scale and let the minimap
    // provide the overview; the toolbar's "适配" still fits the whole graph.
    const readableFloor = width < 480 ? 0.5 : 0.7
    setZoom(readable ? Math.max(readableFloor, fitted) : fitted)
    setPan({ x: 24, y: 16 })
  }

  const fitted = useRef(false)
  useEffect(() => {
    if (fitted.current) return
    fitted.current = true
    fit(true)
    // Fit once when the first layout arrives; user zoom/pan wins afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.bounds.width, layout.bounds.height])

  return (
    <div className="hermod-graph-viewport" ref={viewport}>
      <div className="hermod-graph-toolbar" role="group" aria-label="图缩放">
        <button type="button" onClick={() => setZoom((value) => clampZoom(value + 0.1))}>
          放大
        </button>
        <button type="button" onClick={() => setZoom((value) => clampZoom(value - 0.1))}>
          缩小
        </button>
        <button type="button" onClick={() => fit()}>
          适配
        </button>
        <span>{Math.round(zoom * 100)}%</span>
      </div>
      <div
        className="hermod-graph-stage"
        onWheel={(event) => {
          event.preventDefault()
          setZoom((value) => clampZoom(value + (event.deltaY < 0 ? 0.08 : -0.08)))
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          const target = event.target as HTMLElement
          if (target.closest('.hermod-graph-node, .hermod-graph-edge')) return
          drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }
        }}
        onPointerMove={(event) => {
          const current = drag.current
          if (current === undefined) return
          setPan({
            x: current.panX + (event.clientX - current.x),
            y: current.panY + (event.clientY - current.y),
          })
        }}
        onPointerUp={() => {
          drag.current = undefined
        }}
        onPointerLeave={() => {
          drag.current = undefined
        }}
      >
        <div
          className="hermod-graph-world"
          style={{
            width: layout.bounds.width,
            height: layout.bounds.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <svg
            className="hermod-graph-edges"
            width={layout.bounds.width}
            height={layout.bounds.height}
            aria-label="工程关系"
          >
            {layout.edges.map((entry) => (
              <GraphEdgeView
                key={entry.edge.id}
                layout={entry}
                selected={entry.edge.id === selectedEdgeId}
                onSelect={onSelectEdge}
              />
            ))}
          </svg>
          {layout.nodes.map((entry) => (
            <GraphNodeView
              key={entry.node.id}
              layout={entry}
              selected={entry.node.id === selectedNodeId}
              onSelect={onSelectNode}
              onNavigate={onNavigate}
              onToggleDomain={onToggleDomain}
              onDropCard={onDropCard}
            />
          ))}
          {collapsedDomains.size === 0 ? null : (
            <span className="hermod-graph-collapsed-hint">
              {collapsedDomains.size} 个域已折叠
            </span>
          )}
        </div>
      </div>
      <svg
        className="hermod-graph-minimap"
        viewBox={`0 0 ${Math.max(1, layout.bounds.width)} ${Math.max(1, layout.bounds.height)}`}
        aria-label="缩略图"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) return
          const worldX = ((event.clientX - rect.left) / rect.width) * layout.bounds.width
          const worldY = ((event.clientY - rect.top) / rect.height) * layout.bounds.height
          const width = viewport.current?.clientWidth || 1000
          const height = viewport.current?.clientHeight || 720
          setPan({ x: width / 2 - worldX * zoom, y: height / 2 - worldY * zoom })
        }}
      >
        {layout.nodes.map((entry) => (
          <rect
            key={entry.node.id}
            x={entry.x}
            y={entry.y}
            width={entry.width}
            height={entry.height}
            data-kind={entry.node.kind}
            data-selected={entry.node.id === selectedNodeId || undefined}
          />
        ))}
      </svg>
    </div>
  )
}
