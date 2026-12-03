import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { CanvasSchematicOutcome } from '../../api.js'
import { sanitizeSchematicSvg } from '../svg.js'
import {
  pinTargetsFor,
  type SchematicFocus,
  type SchematicViolation,
} from './types.js'

export function SchematicView({
  schematic,
  busy,
  error,
  focus,
  violations,
  onLoad,
}: {
  schematic: CanvasSchematicOutcome | undefined
  busy: boolean
  error: string | undefined
  focus: SchematicFocus | undefined
  violations: SchematicViolation[]
  onLoad: () => void
}) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const [activeNet, setActiveNet] = useState<string | undefined>(undefined)
  const [activeRef, setActiveRef] = useState<string | undefined>(undefined)
  const [activePins, setActivePins] = useState<
    { ref: string; pin: string; x: number; y: number }[]
  >([])
  const [zoom, setZoom] = useState(1)
  const markup = useMemo(
    () => (schematic === undefined ? '' : sanitizeSchematicSvg(schematic.svg)),
    [schematic],
  )
  const activeNetEntry =
    activeNet === undefined ? undefined : schematic?.nets.find((net) => net.code === activeNet)
  const highlighted = new Set<string>(activeNetEntry?.nodes.map((node) => node.ref) ?? [])
  if (activeRef !== undefined) highlighted.add(activeRef)
  const highlightKey = [...highlighted].sort().join('|')
  const activeWires =
    activeNet === undefined
      ? []
      : (schematic?.wires ?? []).filter((wire) => wire.code === activeNet)
  const wireKey = activeWires
    .map((wire) => `${wire.x1},${wire.y1},${wire.x2},${wire.y2}`)
    .join(';')
  const activePinKey = activePins.map((pin) => `${pin.ref}.${pin.pin}`).join('|')

  useEffect(() => {
    if (focus === undefined) return
    setActiveRef(focus.refs[0])
    setActivePins(pinTargetsFor(schematic, focus.items))
    setZoom(2.5)
    const net =
      schematic?.nets.find((entry) => focus.nets.includes(entry.name)) ??
      schematic?.nets.find((entry) =>
        entry.nodes.some((node) => focus.refs.includes(node.ref)),
      )
    setActiveNet(net?.code)
  }, [focus, schematic])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const hit of host.querySelectorAll('.hermod-svg-wire-hit')) {
      hit.classList.remove('hermod-svg-wire-hit')
    }
    if (activeWires.length === 0) return
    const near = (left: number, right: number): boolean => Math.abs(left - right) <= 0.02
    const matches = (x1: number, y1: number, x2: number, y2: number): boolean =>
      activeWires.some(
        (wire) =>
          (near(wire.x1, x1) && near(wire.y1, y1) && near(wire.x2, x2) && near(wire.y2, y2)) ||
          (near(wire.x1, x2) && near(wire.y1, y2) && near(wire.x2, x1) && near(wire.y2, y1)),
      )
    for (const path of host.querySelectorAll('path')) {
      const data = path.getAttribute('d')
      if (data === null) continue
      const numbers = (data.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number)
      for (let index = 0; index + 3 < numbers.length; index += 2) {
        if (
          matches(
            numbers[index] ?? 0,
            numbers[index + 1] ?? 0,
            numbers[index + 2] ?? 0,
            numbers[index + 3] ?? 0,
          )
        ) {
          path.classList.add('hermod-svg-wire-hit')
          break
        }
      }
    }
  }, [markup, wireKey])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const marker of host.querySelectorAll('.hermod-svg-pin-hit')) marker.remove()
    const svg = host.querySelector('svg')
    if (svg === null || activePins.length === 0) return
    for (const pin of activePins) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      circle.setAttribute('cx', String(pin.x))
      circle.setAttribute('cy', String(pin.y))
      circle.setAttribute('r', '0.9')
      circle.setAttribute('class', 'hermod-svg-pin-hit')
      svg.appendChild(circle)
    }
  }, [markup, activePinKey])

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    for (const hit of host.querySelectorAll('.hermod-svg-hit')) {
      hit.classList.remove('hermod-svg-hit')
    }
    if (highlighted.size === 0) return
    let first: Element | undefined
    for (const desc of host.querySelectorAll('desc')) {
      const ref = desc.textContent?.trim()
      if (ref !== undefined && highlighted.has(ref)) {
        const group = desc.closest('g')
        group?.classList.add('hermod-svg-hit')
        first ??= group ?? undefined
      }
    }
    if (focus === undefined || first === undefined) return
    const rect = first.getBoundingClientRect()
    const frame = host.getBoundingClientRect()
    host.scrollLeft += rect.left - frame.left - frame.width / 2 + rect.width / 2
    host.scrollTop += rect.top - frame.top - frame.height / 2 + rect.height / 2
  }, [markup, highlightKey, zoom, focus])

  return (
    <section className="hermod-schematic" aria-label="原理图">
      <header>
        <h3>原理图（SVG + 网表）</h3>
        {schematic === undefined ? null : (
          <span className="hermod-schematic-zoom">
            <button
              type="button"
              aria-label="缩小原理图"
              disabled={zoom <= 1}
              onClick={() => setZoom((value) => Math.max(1, value - 0.5))}
            >
              −
            </button>
            <span>{`${Math.round(zoom * 100)}%`}</span>
            <button
              type="button"
              aria-label="放大原理图"
              disabled={zoom >= 4}
              onClick={() => setZoom((value) => Math.min(4, value + 0.5))}
            >
              +
            </button>
          </span>
        )}
        <button
          type="button"
          className="hermod-button hermod-button--ghost"
          disabled={busy}
          onClick={onLoad}
        >
          {busy
            ? '正在导出…'
            : schematic === undefined
              ? '加载原理图'
              : '重新加载'}
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-form-error">{error}</p>}
      {schematic === undefined ? (
        <p className="hermod-evidence">
          将 `schematicPath` 写入契约后加载；Thor 通过 kicad-cli 导出 SVG 并解析 kicadsexpr 网表。
        </p>
      ) : (
        <>
          <div className="hermod-schematic-layout">
            <div
              className="hermod-schematic-svg"
              ref={hostRef}
              style={{ '--hermod-schematic-zoom': String(zoom) } as CSSProperties}
              dangerouslySetInnerHTML={{ __html: markup }}
            />
            <div className="hermod-schematic-nets">
              {violations.length === 0 ? null : (
                <>
                  <header>
                    <strong>{`违规定位（${violations.length}）`}</strong>
                  </header>
                  <ul className="hermod-schematic-violations">
                    {violations.map((violation, index) => (
                      <li key={`${violation.code}.${index}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRef(violation.refs[0])
                            setActivePins(pinTargetsFor(schematic, violation.items))
                            const net =
                              schematic.nets.find((entry) =>
                                violation.nets.includes(entry.name),
                              ) ??
                              schematic.nets.find((entry) =>
                                entry.nodes.some((node) =>
                                  violation.refs.includes(node.ref),
                                ),
                              )
                            setActiveNet(net?.code)
                          }}
                        >
                          <strong>{`${violation.severity} · ${violation.code}`}</strong>
                          <small>{violation.message}</small>
                          {violation.refs.length === 0 ? null : (
                            <small>{`元件：${violation.refs.join(', ')}`}</small>
                          )}
                          {violation.nets.length === 0 ? null : (
                            <small>{`网络：${violation.nets.join(', ')}`}</small>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <header>
                <strong>{`网络（${schematic.netCount}）`}</strong>
                {activeNet === undefined && activeRef === undefined ? null : (
                  <button
                    type="button"
                    className="hermod-link"
                    onClick={() => {
                      setActiveNet(undefined)
                      setActiveRef(undefined)
                      setActivePins([])
                    }}
                  >
                    清除高亮
                  </button>
                )}
              </header>
              <ul>
                {schematic.nets.map((net) => {
                  const active = net.code === activeNet
                  return (
                    <li key={net.code}>
                      <button
                        type="button"
                        data-active={active || undefined}
                        data-related={
                          activeRef !== undefined &&
                          net.nodes.some((node) => node.ref === activeRef)
                            ? true
                            : undefined
                        }
                        onClick={() => {
                          setActiveNet(active ? undefined : net.code)
                          setActiveRef(undefined)
                          setActivePins([])
                        }}
                      >
                        <strong>{net.name}</strong>
                        <small>
                          {`#${net.code} · ${
                            schematic.wires.filter((wire) => wire.code === net.code).length
                          } 段 · ${net.nodes
                            .map((node) => `${node.ref}.${node.pin}`)
                            .join(', ')}`}
                        </small>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <header>
                <strong>{`元件（${schematic.componentCount}）`}</strong>
              </header>
              <div className="hermod-schematic-components">
                {schematic.components.map((component) => (
                  <button
                    key={component.ref}
                    type="button"
                    data-active={activeRef === component.ref || undefined}
                    title={component.footprint}
                    onClick={() =>
                      setActiveRef(activeRef === component.ref ? undefined : component.ref)
                    }
                  >
                    {component.value === undefined
                      ? component.ref
                      : `${component.ref} · ${component.value}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <dl className="hermod-geometry-stats">
            <div>
              <dt>元件</dt>
              <dd>{schematic.componentCount}</dd>
            </div>
            <div>
              <dt>网络</dt>
              <dd>{schematic.netCount}</dd>
            </div>
            <div>
              <dt>导线</dt>
              <dd>{schematic.wireCount}</dd>
            </div>
            <div>
              <dt>SVG</dt>
              <dd>{`${schematic.svgBytes} B`}</dd>
            </div>
            <div>
              <dt>库版本</dt>
              <dd>{schematic.libraryVersion}</dd>
            </div>
            {schematic.truncated || schematic.geometryTruncated ? (
              <div>
                <dt>截断</dt>
                <dd>是</dd>
              </div>
            ) : null}
          </dl>
        </>
      )}
    </section>
  )
}

