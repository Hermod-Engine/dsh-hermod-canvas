import { useEffect, useRef, useState } from 'react'
import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { CanvasMeshOutcome, CanvasStage } from '../../api.js'
import { renderFallbackMesh } from './renderFallback.js'
import { PcbView } from './PcbView.js'
import type { AnnotationSource, GeometryFocus, SceneAnnotations } from './types.js'

export function GeometryView({
  mesh,
  annotations,
  focus,
  onFocus,
  onSelect,
  onShowStage,
  busy,
  error,
  onLoad,
}: {
  mesh: CanvasMeshOutcome | undefined
  annotations: SceneAnnotations | undefined
  focus: GeometryFocus
  onFocus: (focus: GeometryFocus) => void
  onSelect: (
    kind: 'region' | 'drc',
    index: number,
    source: AnnotationSource,
  ) => void
  onShowStage: (stage: CanvasStage) => void
  busy: boolean
  error: string | undefined
  onLoad: () => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [view, setView] = useState<'assembly' | 'pcb'>('assembly')

  useEffect(() => {
    const host = hostRef.current
    if (mesh === undefined || host === null || view !== 'assembly') return

    const probe = document.createElement('canvas')
    const supported =
      probe.getContext('webgl2') !== null || probe.getContext('webgl') !== null
    if (!supported) {
      return renderFallbackMesh(host, mesh, annotations, focus, onSelect)
    }

    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      return renderFallbackMesh(host, mesh, annotations, focus, onSelect)
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const width = host.clientWidth > 0 ? host.clientWidth : 520
    const height = host.clientHeight > 0 ? host.clientHeight : 320
    renderer.setSize(width, height)
    renderer.domElement.className = 'hermod-geometry-canvas'
    host.appendChild(renderer.domElement)

    const scene = new Scene()
    const camera = new PerspectiveCamera(45, width / height, 0.001, 1_000_000)

    const min = new Vector3(...mesh.bounds.min)
    const max = new Vector3(...mesh.bounds.max)
    const size = max.clone().sub(min)
    const center = min.clone().add(max).multiplyScalar(0.5)
    const extent = Math.max(size.length(), 1)
    const vertexCount = mesh.vertices.length / 3
    const group = new Group()
    scene.add(group)
    const disposables: { dispose: () => void }[] = []
    const pickables: { object: Mesh; kind: 'region' | 'drc'; index: number }[] = []

    const makeIndex = (slice: number[]): BufferAttribute =>
      new BufferAttribute(
        vertexCount > 65_535 ? new Uint32Array(slice) : new Uint16Array(slice),
        1,
      )

    const palette = [0x6aa6ff, 0xf5a524, 0x2fbf71, 0xc084fc, 0xff7a7a, 0x22d3ee]
    if (mesh.parts.length > 0) {
      mesh.parts.forEach((part, index) => {
        const partGeometry = new BufferGeometry()
        partGeometry.setAttribute(
          'position',
          new BufferAttribute(new Float32Array(mesh.vertices), 3),
        )
        partGeometry.setIndex(
          makeIndex(mesh.indices.slice(part.indexOffset, part.indexOffset + part.indexCount)),
        )
        partGeometry.computeVertexNormals()
        partGeometry.translate(-center.x, -center.y, -center.z)
        const partMaterial = new MeshStandardMaterial({
          color: palette[index % palette.length] ?? 0x6aa6ff,
          metalness: 0.15,
          roughness: 0.55,
          side: DoubleSide,
        })
        group.add(new Mesh(partGeometry, partMaterial))
        disposables.push(partGeometry, partMaterial)
      })
    } else {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(mesh.vertices), 3))
      geometry.setIndex(makeIndex(mesh.indices))
      geometry.computeVertexNormals()
      geometry.translate(-center.x, -center.y, -center.z)
      const material = new MeshStandardMaterial({
        color: 0x6aa6ff,
        metalness: 0.15,
        roughness: 0.55,
        side: DoubleSide,
      })
      group.add(new Mesh(geometry, material))
      disposables.push(geometry, material)
    }

    ;(annotations?.regions ?? []).forEach((region, regionIndex) => {
      const focused = focus?.kind === 'region' && focus.index === regionIndex
      const boxSize: [number, number, number] = [
        region.max[0] - region.min[0],
        region.max[1] - region.min[1],
        region.max[2] - region.min[2],
      ]
      const boxGeometry = new BoxGeometry(...boxSize)
      const boxMaterial = new MeshBasicMaterial({
        color: focused ? 0xffd400 : 0xff4d4f,
        transparent: true,
        opacity: focused ? 0.48 : 0.3,
        depthWrite: false,
      })
      const boxMesh = new Mesh(boxGeometry, boxMaterial)
      boxMesh.position.set(
        (region.min[0] + region.max[0]) / 2 - center.x,
        (region.min[1] + region.max[1]) / 2 - center.y,
        (region.min[2] + region.max[2]) / 2 - center.z,
      )
      group.add(boxMesh)
      const edgeGeometry = new EdgesGeometry(boxGeometry)
      const edgeMaterial = new LineBasicMaterial({
        color: focused ? 0xffd400 : 0xff6b6b,
        linewidth: focused ? 2 : 1,
      })
      const edges = new LineSegments(edgeGeometry, edgeMaterial)
      edges.position.copy(boxMesh.position)
      group.add(edges)
      pickables.push({ object: boxMesh, kind: 'region', index: regionIndex })
      disposables.push(boxGeometry, boxMaterial, edgeGeometry, edgeMaterial)
    })

    const markerRadius = Math.max(extent * 0.012, 0.02)
    ;(annotations?.drcPoints ?? []).forEach((point, pointIndex) => {
      const focused = focus?.kind === 'drc' && focus.index === pointIndex
      const markerGeometry = new SphereGeometry(focused ? markerRadius * 2 : markerRadius, 12, 8)
      const markerMaterial = new MeshBasicMaterial({ color: focused ? 0xffd400 : 0xff3b30 })
      const marker = new Mesh(markerGeometry, markerMaterial)
      marker.position.set(
        point.x - center.x,
        -point.y - center.y,
        max.z - center.z + markerRadius,
      )
      group.add(marker)
      pickables.push({ object: marker, kind: 'drc', index: pointIndex })
      disposables.push(markerGeometry, markerMaterial)
    })

    scene.add(new AmbientLight(0xffffff, 1.1))
    const key = new DirectionalLight(0xffffff, 2.2)
    key.position.set(extent, extent * 1.4, extent)
    scene.add(key)
    const fill = new DirectionalLight(0xffffff, 0.8)
    fill.position.set(-extent, -extent * 0.6, -extent)
    scene.add(fill)

    const focusedRegion =
      focus?.kind === 'region' ? annotations?.regions[focus.index] : undefined
    const focusedPoint = focus?.kind === 'drc' ? annotations?.drcPoints[focus.index] : undefined
    if (focusedRegion !== undefined) {
      const target = new Vector3(
        (focusedRegion.min[0] + focusedRegion.max[0]) / 2 - center.x,
        (focusedRegion.min[1] + focusedRegion.max[1]) / 2 - center.y,
        (focusedRegion.min[2] + focusedRegion.max[2]) / 2 - center.z,
      )
      const diagonal = Math.max(
        Math.hypot(
          focusedRegion.max[0] - focusedRegion.min[0],
          focusedRegion.max[1] - focusedRegion.min[1],
          focusedRegion.max[2] - focusedRegion.min[2],
        ),
        extent * 0.05,
      )
      camera.position.set(
        target.x + diagonal * 1.2,
        target.y + diagonal * 0.9,
        target.z + diagonal * 1.5,
      )
      camera.lookAt(target)
    } else if (focusedPoint !== undefined) {
      const target = new Vector3(
        focusedPoint.x - center.x,
        -focusedPoint.y - center.y,
        max.z - center.z,
      )
      camera.position.set(
        target.x + extent * 0.18,
        target.y + extent * 0.14,
        target.z + extent * 0.28,
      )
      camera.lookAt(target)
    } else {
      camera.position.set(extent * 0.9, extent * 0.65, extent * 1.15)
      camera.lookAt(0, 0, 0)
    }

    const render = (): void => {
      renderer.render(scene, camera)
    }
    render()

    let dragging = false
    let lastX = 0
    let lastY = 0
    let moved = 0
    const canvasElement = renderer.domElement
    const onPointerDown = (event: PointerEvent): void => {
      dragging = true
      moved = 0
      lastX = event.clientX
      lastY = event.clientY
      canvasElement.setPointerCapture(event.pointerId)
    }
    const onPointerMove = (event: PointerEvent): void => {
      if (!dragging) return
      moved += Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY)
      group.rotation.y += (event.clientX - lastX) * 0.01
      group.rotation.x += (event.clientY - lastY) * 0.01
      lastX = event.clientX
      lastY = event.clientY
      render()
    }
    const pick = (event: PointerEvent): void => {
      if (pickables.length === 0) return
      const rect = canvasElement.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const pointer = new Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      )
      const raycaster = new Raycaster()
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(
        pickables.map((entry) => entry.object),
        false,
      )
      const hit = hits[0]
      if (hit === undefined) return
      const found = pickables.find((entry) => entry.object === hit.object)
      if (found === undefined) return
      const source =
        found.kind === 'region'
          ? annotations?.regions[found.index]?.source
          : annotations?.drcPoints[found.index]?.source
      if (source !== undefined) onSelect(found.kind, found.index, source)
    }
    const onPointerUp = (event: PointerEvent): void => {
      const wasClick = dragging && moved < 6
      dragging = false
      try {
        canvasElement.releasePointerCapture(event.pointerId)
      } catch {
        // Pointer may already be released by the browser.
      }
      if (wasClick) pick(event)
    }
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      camera.position.multiplyScalar(Math.exp(event.deltaY * 0.001))
      render()
    }
    const onResize = (): void => {
      const nextWidth = host.clientWidth > 0 ? host.clientWidth : width
      const nextHeight = host.clientHeight > 0 ? host.clientHeight : height
      renderer.setSize(nextWidth, nextHeight)
      camera.aspect = nextWidth / nextHeight
      camera.updateProjectionMatrix()
      render()
    }

    canvasElement.addEventListener('pointerdown', onPointerDown)
    canvasElement.addEventListener('pointermove', onPointerMove)
    canvasElement.addEventListener('pointerup', onPointerUp)
    canvasElement.addEventListener('pointercancel', onPointerUp)
    canvasElement.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('resize', onResize)

    return () => {
      window.removeEventListener('resize', onResize)
      canvasElement.removeEventListener('pointerdown', onPointerDown)
      canvasElement.removeEventListener('pointermove', onPointerMove)
      canvasElement.removeEventListener('pointerup', onPointerUp)
      canvasElement.removeEventListener('pointercancel', onPointerUp)
      canvasElement.removeEventListener('wheel', onWheel)
      for (const disposable of disposables) disposable.dispose()
      renderer.dispose()
      canvasElement.remove()
    }
  }, [mesh, annotations, focus, onSelect, view])

  const size = mesh === undefined ? undefined : mesh.bounds.max.map((value, index) => value - (mesh.bounds.min[index] ?? 0))
  const selectedSource =
    focus?.kind === 'region'
      ? annotations?.regions[focus.index]?.source
      : focus?.kind === 'drc'
        ? annotations?.drcPoints[focus.index]?.source
        : undefined

  return (
    <section className="hermod-geometry" aria-label="真实几何">
      <header>
        <h3>真实几何（STEP）</h3>
        {mesh === undefined ? null : (
          <div className="hermod-view-tabs">
            <button
              type="button"
              data-active={view === 'assembly' || undefined}
              onClick={() => setView('assembly')}
            >
              3D 装配
            </button>
            <button
              type="button"
              data-active={view === 'pcb' || undefined}
              onClick={() => setView('pcb')}
            >
              PCB 顶视
            </button>
          </div>
        )}
        <button
          type="button"
          className="hermod-button"
          disabled={busy}
          onClick={onLoad}
        >
          {busy ? '正在细分…' : mesh === undefined ? '加载 STEP 几何' : '重新加载'}
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      {selectedSource === undefined ? null : (
        <div className="hermod-focus" role="status">
          <strong>
            标注来源：{selectedSource.stage} / {selectedSource.tool}
          </strong>
          <button type="button" className="hermod-link" onClick={() => onShowStage(selectedSource.stage)}>
            查看证据
          </button>
        </div>
      )}
      {mesh === undefined ? (
        <p className="hermod-evidence">
          将 `stepPath` 写入契约后加载；Magni 通过 CadQuery/OCP 细分真实 BRep 几何。
        </p>
      ) : (
        <>
          {view === 'assembly' ? (
            <div className="hermod-geometry-host" ref={hostRef} />
          ) : (
            <PcbView
              mesh={mesh}
              annotations={annotations}
              focus={focus}
              onSelect={onSelect}
            />
          )}
          {(annotations?.regions.length ?? 0) + (annotations?.drcPoints.length ?? 0) === 0 ? null : (
            <div className="hermod-annotation-list" aria-label="几何标注">
              {annotations?.regions.map((region, index) => (
                <button
                  key={`region-${index}`}
                  type="button"
                  data-active={
                    (focus?.kind === 'region' && focus.index === index) || undefined
                  }
                  onClick={() =>
                    region.source === undefined
                      ? onFocus({ kind: 'region', index })
                      : onSelect('region', index, region.source)
                  }
                >
                  {`干涉 ${region.a ?? '?'} × ${region.b ?? '?'}${
                    region.volume === undefined ? '' : ` · ${region.volume} mm³`
                  }`}
                </button>
              ))}
              {annotations?.drcPoints.map((point, index) => (
                <button
                  key={`drc-${index}`}
                  type="button"
                  data-active={(focus?.kind === 'drc' && focus.index === index) || undefined}
                  onClick={() =>
                    point.source === undefined
                      ? onFocus({ kind: 'drc', index })
                      : onSelect('drc', index, point.source)
                  }
                >
                  {`DRC 点 #${index + 1}${point.code === undefined ? '' : ` · ${point.code}`}`}
                </button>
              ))}
              {focus === undefined ? null : (
                <button type="button" onClick={() => onFocus(undefined)}>
                  清除定位
                </button>
              )}
            </div>
          )}
          <dl className="hermod-geometry-stats">
            <div>
              <dt>部件</dt>
              <dd>{mesh.parts.length === 0 ? 1 : mesh.parts.length}</dd>
            </div>
            <div>
              <dt>三角面</dt>
              <dd>{mesh.triangleCount}</dd>
            </div>
            <div>
              <dt>顶点</dt>
              <dd>{mesh.vertexCount}</dd>
            </div>
            <div>
              <dt>尺寸 mm</dt>
              <dd>{size?.map((value) => value.toFixed(1)).join(' × ')}</dd>
            </div>
            <div>
              <dt>容差</dt>
              <dd>{mesh.tolerance} mm</dd>
            </div>
            <div>
              <dt>库版本</dt>
              <dd>{mesh.libraryVersion}</dd>
            </div>
          </dl>
          {(annotations?.regions.length ?? 0) + (annotations?.drcPoints.length ?? 0) === 0 ? null : (
            <p className="hermod-evidence">
              标注：{annotations?.regions.length ?? 0} 个干涉区域（红色框）、
              {annotations?.drcPoints.length ?? 0} 个 DRC 位置（红点）。
            </p>
          )}
          {mesh.truncatedTriangles > 0 ? (
            <p className="hermod-evidence">
              为控制载荷，已裁剪 {mesh.truncatedTriangles} 个三角面。
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}

