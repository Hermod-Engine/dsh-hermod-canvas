import type {
  CanvasSchematicOutcome,
  CanvasSnapshot,
  CanvasStage,
  GateCheck,
  GateReport,
} from '../../api.js'

export interface AnnotationSource {
  stage: CanvasStage
  executor: string
  check: string
  tool: string
}

export interface DrcPoint {
  x: number
  y: number
  code?: string
  source: AnnotationSource
}

export interface InterferenceRegion {
  a?: string
  b?: string
  volume?: number
  min: [number, number, number]
  max: [number, number, number]
  source: AnnotationSource
}

export interface SceneAnnotations {
  drcPoints: DrcPoint[]
  regions: InterferenceRegion[]
}

export type GeometryFocus =
  | { kind: 'region'; index: number }
  | { kind: 'drc'; index: number }
  | undefined

export interface SchematicItemTarget {
  uuid?: string
  ref?: string
  pin?: string
}

export interface SchematicViolation {
  code: string
  severity: string
  message: string
  refs: string[]
  nets: string[]
  items: SchematicItemTarget[]
}

export interface SchematicFocus {
  refs: string[]
  nets: string[]
  items: SchematicItemTarget[]
  nonce: number
}

export function itemTargets(value: unknown): SchematicItemTarget[] {
  if (!Array.isArray(value)) return []
  const targets: SchematicItemTarget[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const target: SchematicItemTarget = {
      ...(typeof item.uuid === 'string' ? { uuid: item.uuid } : {}),
      ...(typeof item.ref === 'string' ? { ref: item.ref } : {}),
      ...(typeof item.pin === 'string' ? { pin: item.pin } : {}),
    }
    if (target.uuid !== undefined || target.ref !== undefined) targets.push(target)
  }
  return targets
}

export function pinTargetsFor(
  schematic: CanvasSchematicOutcome | undefined,
  items: SchematicItemTarget[],
): { ref: string; pin: string; x: number; y: number }[] {
  if (schematic === undefined) return []
  const result: { ref: string; pin: string; x: number; y: number }[] = []
  for (const pin of schematic.pins) {
    const matched = items.some(
      (item) =>
        (item.uuid !== undefined && pin.uuid === item.uuid) ||
        (item.ref === pin.ref && item.pin === pin.pin),
    )
    if (!matched) continue
    if (result.some((entry) => entry.ref === pin.ref && entry.pin === pin.pin)) continue
    result.push({ ref: pin.ref, pin: pin.pin, x: pin.x, y: pin.y })
  }
  return result
}

export function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : []
}

/** Aggregate ERC/DRC refs and nets attached to one executor check. */
export function checkSchematicTargets(
  check: GateCheck,
): { refs: string[]; nets: string[]; items: SchematicItemTarget[] } {
  const refs = new Set<string>()
  const nets = new Set<string>()
  const items: SchematicItemTarget[] = []
  const violations = check.details.violations
  if (Array.isArray(violations)) {
    for (const entry of violations) {
      if (!isRecord(entry)) continue
      for (const ref of stringList(entry.refs)) refs.add(ref)
      for (const net of stringList(entry.nets)) nets.add(net)
      items.push(...itemTargets(entry.items))
    }
  }
  return { refs: [...refs], nets: [...nets], items }
}

/** Build the violation list shown beside the schematic. */
export function hasSchematicTargets(check: GateCheck): boolean {
  const targets = checkSchematicTargets(check)
  return targets.refs.length + targets.nets.length + targets.items.length > 0
}

export function schematicViolations(report: GateReport | undefined): SchematicViolation[] {
  if (report === undefined) return []
  const result: SchematicViolation[] = []
  for (const check of report.checks) {
    if (check.executor !== 'thor' || !Array.isArray(check.details.violations)) continue
    for (const entry of check.details.violations) {
      if (!isRecord(entry)) continue
      const refs = stringList(entry.refs)
      const nets = stringList(entry.nets)
      const items = itemTargets(entry.items)
      if (refs.length === 0 && nets.length === 0 && items.length === 0) continue
      result.push({
        code: check.check,
        severity: typeof entry.severity === 'string' ? entry.severity : 'unknown',
        message: `${typeof entry.type === 'string' ? entry.type : 'violation'}: ${
          typeof entry.description === 'string' ? entry.description : ''
        }`,
        refs,
        nets,
        items,
      })
    }
  }
  return result
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  )
}

/**
 * Collect geometry annotations from persisted gate evidence: DRC item
 * positions (KiCad millimetres, y flipped to match STEP exports) and exact
 * BRep interference regions reported by Magni.
 */
export function collectAnnotations(canvas: CanvasSnapshot): SceneAnnotations {
  const drcPoints: DrcPoint[] = []
  const regions: InterferenceRegion[] = []

  for (const report of canvas.gateReports) {
    for (const check of report.checks) {
      const details = check.details
      const rawRegions = details.interferenceRegions
      if (Array.isArray(rawRegions)) {
        for (const raw of rawRegions) {
          if (!isRecord(raw) || !isVec3(raw.min) || !isVec3(raw.max)) continue
          regions.push({
            ...(typeof raw.a === 'string' ? { a: raw.a } : {}),
            ...(typeof raw.b === 'string' ? { b: raw.b } : {}),
            ...(typeof raw.volume === 'number' ? { volume: raw.volume } : {}),
            min: raw.min,
            max: raw.max,
            source: {
              stage: report.stage,
              executor: check.executor,
              check: check.check,
              tool: check.tool,
            },
          })
        }
      }
      if (check.check !== 'drc') continue
      const violations = details.violations
      if (!Array.isArray(violations)) continue
      for (const violation of violations) {
        if (!isRecord(violation) || !Array.isArray(violation.items)) continue
        for (const item of violation.items) {
          if (!isRecord(item) || !isRecord(item.pos)) continue
          const { x, y } = item.pos
          if (typeof x !== 'number' || typeof y !== 'number') continue
          drcPoints.push({
            x,
            y,
            ...(typeof violation.type === 'string' ? { code: violation.type } : {}),
            source: {
              stage: report.stage,
              executor: check.executor,
              check: check.check,
              tool: check.tool,
            },
          })
        }
      }
    }
  }

  return { drcPoints: drcPoints.slice(0, 120), regions: regions.slice(0, 24) }
}

/** How many geometry annotations one evidence check can locate. */
/** Map one gate check to the geometry annotation it should focus. */
export function geometryFocusForCheck(
  check: GateCheck,
  annotations: SceneAnnotations,
): GeometryFocus {
  const regions = check.details.interferenceRegions
  if (Array.isArray(regions)) {
    for (const raw of regions) {
      if (!isRecord(raw) || !isVec3(raw.min) || !isVec3(raw.max)) continue
      const [min, max] = [raw.min, raw.max]
      const index = annotations.regions.findIndex(
        (region) =>
          region.min[0] === min[0] &&
          region.min[1] === min[1] &&
          region.min[2] === min[2] &&
          region.max[0] === max[0] &&
          region.max[1] === max[1] &&
          region.max[2] === max[2],
      )
      if (index >= 0) return { kind: 'region', index }
    }
  }
  if (check.check !== 'drc') return undefined
  const violations = check.details.violations
  if (!Array.isArray(violations)) return undefined
  for (const violation of violations) {
    if (!isRecord(violation) || !Array.isArray(violation.items)) continue
    for (const item of violation.items) {
      if (!isRecord(item) || !isRecord(item.pos)) continue
      const { x, y } = item.pos
      if (typeof x !== 'number' || typeof y !== 'number') continue
      const index = annotations.drcPoints.findIndex((point) => point.x === x && point.y === y)
      if (index >= 0) return { kind: 'drc', index }
    }
  }
  return undefined
}

export function annotationCount(check: GateCheck): number {
  let count = 0
  if (Array.isArray(check.details.interferenceRegions)) {
    count += check.details.interferenceRegions.length
  }
  if (check.check === 'drc' && Array.isArray(check.details.violations)) {
    for (const violation of check.details.violations) {
      if (isRecord(violation) && Array.isArray(violation.items)) count += violation.items.length
    }
  }
  return count
}

