import { useEffect, useRef } from 'react'
import type { CanvasMeshOutcome } from '../../api.js'
import type { AnnotationSource, GeometryFocus, SceneAnnotations } from './types.js'

export function PcbView({
  mesh,
  annotations,
  focus,
  onSelect,
}: {
  mesh: CanvasMeshOutcome
  annotations: SceneAnnotations | undefined
  focus: GeometryFocus
  onSelect: (kind: 'region' | 'drc', index: number, source: AnnotationSource) => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const canvasElement = document.createElement('canvas')
    canvasElement.className = 'hermod-geometry-canvas hermod-pcb-canvas'
    host.appendChild(canvasElement)
    const context = canvasElement.getContext('2d')
    if (context === null) {
      canvasElement.remove()
      return
    }

    const width = host.clientWidth > 0 ? host.clientWidth : 520
    const height = host.clientHeight > 0 ? host.clientHeight : 320
    const ratio = Math.min(window.devicePixelRatio, 2)
    canvasElement.width = width * ratio
    canvasElement.height = height * ratio
    context.scale(ratio, ratio)

    const min = mesh.bounds.min
    const max = mesh.bounds.max
    const centerX = ((min[0] ?? 0) + (max[0] ?? 0)) / 2
    const centerY = ((min[1] ?? 0) + (max[1] ?? 0)) / 2
    const span = Math.max((max[0] ?? 0) - (min[0] ?? 0), (max[1] ?? 0) - (min[1] ?? 0), 0.001)
    const scale = (Math.min(width, height) * 0.86) / span
    const project = (x: number, y: number): [number, number] => [
      width / 2 + (x - centerX) * scale,
      height / 2 - (y - centerY) * scale,
    ]

    const palette: [number, number, number][] = [
      [106, 166, 255],
      [245, 165, 36],
      [47, 191, 113],
      [192, 132, 252],
      [255, 122, 122],
      [34, 211, 238],
    ]
    const trianglePart = new Array<number>(mesh.triangleCount).fill(-1)
    mesh.parts.forEach((part, partIndex) => {
      const start = Math.floor(part.indexOffset / 3)
      const end = Math.min(mesh.triangleCount, start + part.triangleCount)
      for (let index = start; index < end; index += 1) trianglePart[index] = partIndex
    })

    type Pick = { kind: 'region' | 'drc'; index: number; x: number; y: number }
    let picks: Pick[] = []

    const draw = (): void => {
      context.clearRect(0, 0, width, height)
      picks = []
      const vertices = mesh.vertices
      for (let index = 0; index < mesh.triangleCount; index += 1) {
        const path: [number, number][] = []
        for (let corner = 0; corner < 3; corner += 1) {
          const vertexIndex = mesh.indices[index * 3 + corner] ?? 0
          path.push(
            project(vertices[vertexIndex * 3] ?? 0, vertices[vertexIndex * 3 + 1] ?? 0),
          )
        }
        const part = trianglePart[index] ?? -1
        const rgb = part >= 0 ? palette[part % palette.length] ?? palette[0]! : palette[0]!
        context.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.55)`
        context.beginPath()
        path.forEach(([x, y], corner) => {
          if (corner === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        })
        context.closePath()
        context.fill()
      }

      ;(annotations?.regions ?? []).forEach((region, index) => {
        const focused = focus?.kind === 'region' && focus.index === index
        const topLeft = project(region.min[0], region.max[1])
        const bottomRight = project(region.max[0], region.min[1])
        const x = Math.min(topLeft[0], bottomRight[0])
        const y = Math.min(topLeft[1], bottomRight[1])
        const w = Math.abs(bottomRight[0] - topLeft[0])
        const h = Math.abs(bottomRight[1] - topLeft[1])
        context.fillStyle = focused ? 'rgba(255, 212, 0, 0.22)' : 'rgba(255, 77, 79, 0.16)'
        context.fillRect(x, y, Math.max(2, w), Math.max(2, h))
        context.strokeStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 77, 79, 0.9)'
        context.lineWidth = focused ? 2.4 : 1.2
        context.strokeRect(x, y, Math.max(2, w), Math.max(2, h))
        picks.push({ kind: 'region', index, x: x + w / 2, y: y + h / 2 })
      })

      ;(annotations?.drcPoints ?? []).forEach((point, index) => {
        const focused = focus?.kind === 'drc' && focus.index === index
        const [x, y] = project(point.x, point.y)
        context.fillStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 59, 48, 0.95)'
        context.beginPath()
        context.arc(x, y, focused ? 5.5 : 3.2, 0, Math.PI * 2)
        context.fill()
        picks.push({ kind: 'drc', index, x, y })
      })
    }

    let dragging = false
    let moved = 0
    let lastX = 0
    let lastY = 0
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
      lastX = event.clientX
      lastY = event.clientY
    }
    const onPointerUp = (event: PointerEvent): void => {
      const wasClick = dragging && moved < 6
      dragging = false
      try {
        canvasElement.releasePointerCapture(event.pointerId)
      } catch {
        // Pointer may already be released by the browser.
      }
      if (!wasClick || picks.length === 0) return
      const rect = canvasElement.getBoundingClientRect()
      const x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * width
      const y = ((event.clientY - rect.top) / Math.max(1, rect.height)) * height
      let nearest: Pick | undefined
      let nearestDistance = 18
      for (const candidate of picks) {
        const distance = Math.hypot(candidate.x - x, candidate.y - y)
        if (distance < nearestDistance) {
          nearest = candidate
          nearestDistance = distance
        }
      }
      if (nearest === undefined) return
      const source =
        nearest.kind === 'region'
          ? annotations?.regions[nearest.index]?.source
          : annotations?.drcPoints[nearest.index]?.source
      if (source !== undefined) onSelect(nearest.kind, nearest.index, source)
    }

    canvasElement.addEventListener('pointerdown', onPointerDown)
    canvasElement.addEventListener('pointermove', onPointerMove)
    canvasElement.addEventListener('pointerup', onPointerUp)
    canvasElement.addEventListener('pointercancel', onPointerUp)
    draw()

    return () => {
      canvasElement.removeEventListener('pointerdown', onPointerDown)
      canvasElement.removeEventListener('pointermove', onPointerMove)
      canvasElement.removeEventListener('pointerup', onPointerUp)
      canvasElement.removeEventListener('pointercancel', onPointerUp)
      canvasElement.remove()
    }
  }, [mesh, annotations, focus, onSelect])

  return <div className="hermod-geometry-host hermod-pcb-host" ref={hostRef} />
}

