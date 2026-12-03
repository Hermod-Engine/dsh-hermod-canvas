import type { CanvasMeshOutcome } from '../../api.js'
import type {
  AnnotationSource,
  GeometryFocus,
  InterferenceRegion,
  SceneAnnotations,
} from './types.js'

export function renderFallbackMesh(
  host: HTMLDivElement,
  mesh: CanvasMeshOutcome,
  annotations: SceneAnnotations | undefined,
  focus: GeometryFocus,
  onSelect: (kind: 'region' | 'drc', index: number, source: AnnotationSource) => void,
): () => void {
  const canvasElement = document.createElement('canvas')
  canvasElement.className = 'hermod-geometry-canvas'
  host.appendChild(canvasElement)
  const context = canvasElement.getContext('2d')
  if (context === null) {
    canvasElement.remove()
    return () => undefined
  }

  const width = host.clientWidth > 0 ? host.clientWidth : 520
  const height = host.clientHeight > 0 ? host.clientHeight : 320
  const ratio = Math.min(window.devicePixelRatio, 2)
  canvasElement.width = width * ratio
  canvasElement.height = height * ratio
  context.scale(ratio, ratio)

  const min = mesh.bounds.min
  const max = mesh.bounds.max
  const center = [0, 1, 2].map((axis) => ((min[axis] ?? 0) + (max[axis] ?? 0)) / 2)
  const extent = Math.max(
    Math.hypot(
      (max[0] ?? 0) - (min[0] ?? 0),
      (max[1] ?? 0) - (min[1] ?? 0),
      (max[2] ?? 0) - (min[2] ?? 0),
    ),
    0.001,
  )

  const focusedRegion =
    focus?.kind === 'region' ? annotations?.regions[focus.index] : undefined
  const focusedPoint = focus?.kind === 'drc' ? annotations?.drcPoints[focus.index] : undefined
  const focusCenter: [number, number, number] | undefined =
    focusedRegion !== undefined
      ? [
          (focusedRegion.min[0] + focusedRegion.max[0]) / 2,
          (focusedRegion.min[1] + focusedRegion.max[1]) / 2,
          (focusedRegion.min[2] + focusedRegion.max[2]) / 2,
        ]
      : focusedPoint !== undefined
        ? [focusedPoint.x, -focusedPoint.y, max[2] ?? 0]
        : undefined
  const focusExtent =
    focusedRegion !== undefined
      ? Math.max(
          Math.hypot(
            focusedRegion.max[0] - focusedRegion.min[0],
            focusedRegion.max[1] - focusedRegion.min[1],
            focusedRegion.max[2] - focusedRegion.min[2],
          ),
          extent * 0.08,
        )
      : focusedPoint !== undefined
        ? extent * 0.35
        : undefined

  let rotationX = -0.5
  let rotationY = 0.7
  let zoom = 1

  const triangleLimit = Math.min(mesh.triangleCount, 20_000)
  const partRgb: [number, number, number][] = [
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
    const base = (Math.min(width, height) * 0.8 * zoom) / (focusExtent ?? extent)
    const origin = focusCenter ?? center
    picks = []
    const cosY = Math.cos(rotationY)
    const sinY = Math.sin(rotationY)
    const cosX = Math.cos(rotationX)
    const sinX = Math.sin(rotationX)
    const vertices = mesh.vertices
    const project = (x: number, y: number, z: number): [number, number, number] => {
      const x1 = x * cosY + z * sinY
      const z1 = -x * sinY + z * cosY
      const y2 = y * cosX - z1 * sinX
      const z2 = y * sinX + z1 * cosX
      const perspective = 1 / (1 + z2 / (extent * 4))
      return [
        width / 2 + x1 * base * perspective,
        height / 2 - y2 * base * perspective,
        z2,
      ]
    }
    const faces: {
      depth: number
      path: [number, number][]
      shade: number
      rgb: [number, number, number]
    }[] = []

    for (let index = 0; index < triangleLimit; index += 1) {
      const path: [number, number][] = []
      let depth = 0
      const rotated: [number, number, number][] = []
      for (let corner = 0; corner < 3; corner += 1) {
        const vertexIndex = mesh.indices[index * 3 + corner] ?? 0
        const x = (vertices[vertexIndex * 3] ?? 0) - (origin[0] ?? 0)
        const y = (vertices[vertexIndex * 3 + 1] ?? 0) - (origin[1] ?? 0)
        const z = (vertices[vertexIndex * 3 + 2] ?? 0) - (origin[2] ?? 0)
        const x1 = x * cosY + z * sinY
        const z1 = -x * sinY + z * cosY
        const y2 = y * cosX - z1 * sinX
        const z2 = y * sinX + z1 * cosX
        rotated.push([x1, y2, z2])
        const projected = project(x, y, z)
        path.push([projected[0], projected[1]])
        depth += z2
      }
      const [ax, ay, az] = rotated[0] ?? [0, 0, 0]
      const [bx, by, bz] = rotated[1] ?? [0, 0, 0]
      const [cx, cy, cz] = rotated[2] ?? [0, 0, 0]
      const ux = bx - ax
      const uy = by - ay
      const uz = bz - az
      const vx = cx - ax
      const vy = cy - ay
      const vz = cz - az
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const length = Math.hypot(nx, ny, nz) || 1
      const light = Math.abs(ny / length) * 0.65 + Math.abs(nz / length) * 0.35
      const part = trianglePart[index] ?? -1
      const rgb = part >= 0 ? partRgb[part % partRgb.length] ?? partRgb[0]! : partRgb[0]!
      faces.push({ depth: depth / 3, path, shade: light, rgb })
    }

    faces.sort((left, right) => right.depth - left.depth)
    for (const face of faces) {
      const intensity = 0.35 + 0.65 * face.shade
      context.fillStyle = `rgb(${Math.round(face.rgb[0] * intensity)}, ${Math.round(
        face.rgb[1] * intensity,
      )}, ${Math.round(face.rgb[2] * intensity)})`
      context.beginPath()
      face.path.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      })
      context.closePath()
      context.fill()
    }

    // Interference regions: red wireframe boxes from Magni.
    const corners = (region: InterferenceRegion): [number, number, number][] => {
      const result: [number, number, number][] = []
      for (const x of [region.min[0], region.max[0]]) {
        for (const y of [region.min[1], region.max[1]]) {
          for (const z of [region.min[2], region.max[2]]) {
            const projected = project(
              x - (origin[0] ?? 0),
              y - (origin[1] ?? 0),
              z - (origin[2] ?? 0),
            )
            result.push(projected)
          }
        }
      }
      return result
    }
    const edges: [number, number][] = [
      [0, 1], [1, 3], [3, 2], [2, 0],
      [4, 5], [5, 7], [7, 6], [6, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ]
    context.lineWidth = 1.2
    ;(annotations?.regions ?? []).forEach((region, regionIndex) => {
      const focused = focus?.kind === 'region' && focus.index === regionIndex
      const projected = corners(region)
      context.strokeStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 77, 79, 0.9)'
      context.lineWidth = focused ? 2.4 : 1.2
      context.beginPath()
      for (const [from, to] of edges) {
        const start = projected[from]
        const end = projected[to]
        if (start === undefined || end === undefined) continue
        context.moveTo(start[0], start[1])
        context.lineTo(end[0], end[1])
      }
      context.stroke()
      const average = projected.reduce<[number, number]>(
        (accumulator, corner) => [
          accumulator[0] + (corner[0] ?? 0),
          accumulator[1] + (corner[1] ?? 0),
        ],
        [0, 0],
      )
      picks.push({
        kind: 'region',
        index: regionIndex,
        x: average[0] / Math.max(1, projected.length),
        y: average[1] / Math.max(1, projected.length),
      })
    })

    // DRC item positions: red markers, yellow when focused.
    const top = max[2] ?? 0
    ;(annotations?.drcPoints ?? []).forEach((point, pointIndex) => {
      const focused = focus?.kind === 'drc' && focus.index === pointIndex
      const projected = project(
        point.x - (origin[0] ?? 0),
        -point.y - (origin[1] ?? 0),
        top - (origin[2] ?? 0),
      )
      context.fillStyle = focused ? 'rgba(255, 212, 0, 1)' : 'rgba(255, 59, 48, 0.95)'
      context.beginPath()
      context.arc(projected[0], projected[1], focused ? 5.5 : 3.2, 0, Math.PI * 2)
      context.fill()
      picks.push({ kind: 'drc', index: pointIndex, x: projected[0], y: projected[1] })
    })
  }

  let dragging = false
  let lastX = 0
  let lastY = 0
  let moved = 0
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
    rotationY += (event.clientX - lastX) * 0.01
    rotationX += (event.clientY - lastY) * 0.01
    lastX = event.clientX
    lastY = event.clientY
    draw()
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
  const onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    zoom = Math.min(8, Math.max(0.2, zoom * Math.exp(-event.deltaY * 0.001)))
    draw()
  }

  canvasElement.addEventListener('pointerdown', onPointerDown)
  canvasElement.addEventListener('pointermove', onPointerMove)
  canvasElement.addEventListener('pointerup', onPointerUp)
  canvasElement.addEventListener('pointercancel', onPointerUp)
  canvasElement.addEventListener('wheel', onWheel, { passive: false })
  draw()

  return () => {
    canvasElement.removeEventListener('pointerdown', onPointerDown)
    canvasElement.removeEventListener('pointermove', onPointerMove)
    canvasElement.removeEventListener('pointerup', onPointerUp)
    canvasElement.removeEventListener('pointercancel', onPointerUp)
    canvasElement.removeEventListener('wheel', onWheel)
    canvasElement.remove()
  }
}


