/**
 * Browser half of the canvas protocol.
 *
 * These are plain JSON shapes owned by Heimdall. The two repositories do not
 * import each other's source; the contract lives here and in
 * `dsh-hermod-heimdall/src/canvas.ts`.
 */

import type {
  ClientConnectionRpc,
  ConnectionRpcResult,
} from '@deepseek-ai/dsh-client-connection/client'

export type CanvasStage =
  | 'proposal'
  | 'sourcing'
  | 'electrical'
  | 'mechanical'
  | 'cross_domain'
  | 'debug'

export type CanvasLifecycle = 'Draft' | 'Proposed' | 'Accepted' | 'Rejected'
export type RiskLevel = 'Critical' | 'Warning' | 'Info'
export type ImpactLevel = 'low' | 'medium' | 'high'

export interface CanvasSlot {
  id: string
  label: string
  accepts: string
}

export interface CanvasModule {
  id: string
  slotId: string
  kind: string
  label: string
  detail?: string
  addedAt: string
}

export interface CanvasGraph {
  slots: CanvasSlot[]
  modules: CanvasModule[]
}

export interface CanvasChange {
  path: string
  before?: unknown
  after?: unknown
}

export interface DecisionOption {
  id: string
  label: string
  description: string
  cost: ImpactLevel
  risk: ImpactLevel
  downstream: { executor: string; check: string }[]
}

/** Recommendation payload Heimdall attaches to a decision node. */
export interface DecisionRecommendation {
  optionId: string
  tier: 'S' | 'A'
  confidence: ImpactLevel
  basis: string[]
  downstream: { executor: string; check: string }[]
}

/** Downstream executor checks a module kind triggers when dropped. */
export interface ModuleImpactPreview {
  kind: string
  known: boolean
  previews: { executor: string; check: string }[]
}

export type UpgradeKind =
  | 'power-margin'
  | 'sensing-precision'
  | 'interface-protection'
  | 'mechanical-clearance'
  | 'self-test'
  | 'acceptance'

/** Structured payload on `upgrade.<cardId>` decision nodes. */
export interface UpgradeDecisionRef {
  proposalId: string
  caseId: string
  cardId: string
  kind: UpgradeKind
}

export interface DecisionNode {
  id: string
  field: string
  title: string
  evidence: string
  options: DecisionOption[]
  allowFreeText: boolean
  recommendedOptionId?: string
  recommendationBasis?: string[]
  recommendationTier?: 'S' | 'A'
  recommendation?: DecisionRecommendation
  upgrade?: UpgradeDecisionRef
  resolution?: { optionId?: string; freeText?: string; resolvedAt: string }
  createdAt: string
}

export interface RiskHotspot {
  id: string
  level: RiskLevel
  reason: string
  target:
    | { kind: 'decision-node'; nodeId: string }
    | { kind: 'contract-field'; path: string }
  createdAt: string
}

/** One executor check persisted on the canvas as evidence. */
export interface GateCheck {
  executor: string
  check: string
  tool: string
  passed: boolean
  library_version: string
  errors: { code: string; message: string; refDes?: string }[]
  evidence: { kind: string; detail: string }[]
  details: Record<string, unknown>
}

/** Latest deterministic gate report for a stage. */
export interface GateReport {
  stage: CanvasStage
  at: string
  passed: boolean
  blockingKind: string
  blockingReason?: string
  checks: GateCheck[]
  evidence: { kind: string; detail: string }[]
}

/** Stage gate result returned by the canvas RPC. */
export interface GateResult {
  passed: boolean
  stage: string
  clarificationRequired: boolean
  blocking: { kind: string; reason: string; missingFields?: string[] }
  decisionNodes: DecisionNode[]
  evidence: { kind: string; detail: string }[]
  executorChecks: GateCheck[]
}

export interface CanvasGateOutcome {
  result: GateResult
  canvas: CanvasSnapshot
  report: GateReport
}

/** One component inside a merged assembly mesh. */
export interface CanvasMeshPart {
  id: string
  vertexOffset: number
  indexOffset: number
  indexCount: number
  triangleCount: number
  vertexCount: number
  bounds: { min: [number, number, number]; max: [number, number, number] }
}

/** Tessellated STEP geometry returned for real-geometry rendering. */
export interface CanvasMeshOutcome {
  stepPath?: string
  libraryVersion: string
  vertexCount: number
  triangleCount: number
  truncatedTriangles: number
  tolerance: number
  bounds: { min: [number, number, number]; max: [number, number, number] }
  parts: CanvasMeshPart[]
  vertices: number[]
  indices: number[]
}

/** One netlist node (component pin on a net). */
export interface CanvasSchematicNode {
  ref: string
  pin: string
  pintype?: string
}

/** One parsed KiCad net. */
export interface CanvasSchematicNet {
  code: string
  name: string
  class?: string
  nodes: CanvasSchematicNode[]
}

/** One parsed component. */
export interface CanvasSchematicComponent {
  ref: string
  value?: string
  footprint?: string
}

/** One schematic wire segment assigned to a net. */
export interface CanvasSchematicWire {
  code: string
  name: string
  x1: number
  y1: number
  x2: number
  y2: number
}

/** One symbol pin placed on the schematic with its resolved net. */
export interface CanvasSchematicPin {
  ref: string
  pin: string
  x: number
  y: number
  netCode: string
  netName: string
  /** KiCad pin UUID; ERC violations echo it for pin-level localization. */
  uuid?: string
}

/** Schematic SVG plus parsed netlist data. */
export interface CanvasSchematicOutcome {
  schematicPath: string
  svgPath: string
  svg: string
  svgBytes: number
  libraryVersion: string
  componentCount: number
  netCount: number
  truncated: boolean
  components: CanvasSchematicComponent[]
  nets: CanvasSchematicNet[]
  wireCount: number
  geometryTruncated: boolean
  wires: CanvasSchematicWire[]
  pins: CanvasSchematicPin[]
}

export type DesignCardKind =
  | 'function'
  | 'interface'
  | 'selection'
  | 'electrical'
  | 'mechanical'
  | 'code'
  | 'test'
  | 'risk'

export type DesignCardStatus =
  | 'Proposed'
  | 'Accepted'
  | 'Ready'
  | 'InDesign'
  | 'Designed'
  | 'Verified'
  | 'Frozen'
  | 'Blocked'
  | 'Rejected'
  | 'Reopened'

export type DesignPortKind = 'power' | 'data' | 'mechanical'
export type DesignPortDirection = 'in' | 'out' | 'bidir'
export type DesignEdgeKind = 'depends' | 'provides' | 'interface' | 'mechanical'

export interface DesignCardPort {
  id: string
  kind: DesignPortKind
  direction: DesignPortDirection
  label?: string
}

export interface SelectionOffer {
  supplier: string
  sku?: string
  stock?: number
  moq?: number
  leadTimeDays?: number
  unitPrice?: number
  currency?: string
  url?: string
  retrievedAt?: string
}

export interface SelectionEvidence {
  kind: 'datasheet' | 'distributor' | 'forum' | 'manual'
  url?: string
  retrievedAt?: string
  license?: string
  note?: string
}

export interface DesignSelection {
  candidateId: string
  mpn: string
  manufacturer: string
  selectionType: string
  source: string
  quantity: number
  locked: boolean
  rationale?: string
  offers: SelectionOffer[]
  evidence: SelectionEvidence[]
  boundAt: string
}

export interface DesignAlternate {
  candidateId: string
  mpn: string
  manufacturer: string
  selectionType: string
  source: string
  reason?: string
  addedAt: string
}

export type SelectionReviewChoice =
  | 'keep'
  | 'switch'
  | 'defer'
  | 'custom'
  | 'undo'
  | 'sync'

/** One persisted selection-review entry on a card contract. */
export interface SelectionReviewRecord {
  decisionId: string
  cardId: string
  choice: SelectionReviewChoice
  previousMpn?: string
  selectedMpn?: string
  note?: string
  undoesDecisionId?: string
  reviewedAt: string
}

export interface SelectionReviewPending {
  nodeId: string
  cardId: string
  cardTitle: string
  title: string
}

export interface SelectionReviewCardView {
  cardId: string
  cardTitle: string
  currentMpn?: string
  locked: boolean
  reviews: SelectionReviewRecord[]
  pending: SelectionReviewPending[]
  undoable?: {
    decisionId: string
    previousMpn: string
    selectedMpn: string
  }
}

export interface SelectionReviewsOutcome {
  canvasId: string
  revision: number
  cards: SelectionReviewCardView[]
  pendingCount: number
}

export interface SelectionReviewBatchOutcome {
  snapshot: CanvasSnapshot
  resolved: { nodeId: string; cardId: string }[]
}

export interface SelectionReviewUndoOutcome {
  snapshot: CanvasSnapshot
  cardId: string
  decisionId: string
  restoredMpn: string
}

export interface SelectionReviewUndoBatchOutcome {
  snapshot: CanvasSnapshot
  undone: { cardId: string; decisionId: string; restoredMpn: string }[]
  skipped: { cardId: string; reason: string }[]
}

export interface SelectionReviewCompareCard {
  cardId: string
  title: string
  selectionType?: string
  mpn?: string
  reviewCount: number
  latestChoice?: SelectionReviewChoice
  undoable?: { previousMpn: string; selectedMpn: string }
}

export interface SelectionReviewCompareCanvas {
  canvasId: string
  title: string
  revision: number
  updatedAt: string
  cards: SelectionReviewCompareCard[]
}

export interface SelectionReviewCompareDifference {
  key: string
  title: string
  kind: 'selection' | 'history' | 'missing'
  values: {
    canvasId: string
    mpn?: string
    latestChoice?: SelectionReviewChoice
  }[]
}

export interface SelectionReviewCompareOutcome {
  canvasIds: string[]
  canvases: SelectionReviewCompareCanvas[]
  differences: SelectionReviewCompareDifference[]
  summary: {
    canvasCount: number
    cardCount: number
    differingCards: number
  }
}

/** One card-level action in a cross-canvas replay plan. */
export interface SelectionReplayAction {
  key: string
  cardId: string
  sourceCardId: string
  title: string
  action: 'copy' | 'skip'
  reason?: string
  previousMpn?: string
  sourceMpn: string
  copySelection: boolean
  copyAlternates: boolean
  alternateCount: number
}

export interface SelectionReplayPlan {
  sourceCanvasId: string
  targetCanvasId: string
  sourceRevision: number
  targetRevision: number
  actions: SelectionReplayAction[]
  summary: {
    matched: number
    copyable: number
    skipped: number
  }
}

export interface SelectionReplayOutcome {
  snapshot: CanvasSnapshot
  applied: {
    cardId: string
    title: string
    previousMpn?: string
    selectedMpn: string
  }[]
  skipped: SelectionReplayAction[]
}

export interface SelectionTypeSpec {
  id: string
  label: string
  category: string
  parentId?: string
  appliesTo: DesignCardKind[]
  requiredAttributes: string[]
  ports: DesignCardPort[]
  checks: { executor: string; check: string }[]
  bomColumns: string[]
}

export interface SelectionConstraint {
  attribute: string
  min?: number
  max?: number
  equals?: string | number | boolean
  includes?: string
}

export interface CandidateEligibility {
  eligible: boolean
  missingAttributes: string[]
  missingPorts: string[]
  unmetConstraints: { attribute: string; reason: string }[]
}

export interface CanvasCandidate {
  id: string
  mpn: string
  manufacturer: string
  description?: string
  selectionTypes: string[]
  attributes: Record<string, unknown>
  ports: DesignCardPort[]
  offers: SelectionOffer[]
  evidence: SelectionEvidence[]
  tier: string
  confidence: string
  source: string
  /** Hard-constraint result when the search is scoped to a card. */
  eligibility?: CandidateEligibility
}

export interface BomAlternate {
  mpn: string
  manufacturer: string
  cardId: string
  cardTitle: string
  source: string
}

export interface BomRow {
  key: string
  mpn: string
  manufacturer: string
  quantity: number
  cardIds: string[]
  cardTitles: string[]
  sources: string[]
  offers: SelectionOffer[]
  locked: boolean
  risks: string[]
  alternates: BomAlternate[]
}

export interface BomExport {
  filename: string
  rowCount: number
  bytes: number
  csv: string
}

export interface BomMissingSelection {
  cardId: string
  title: string
  selectionType: string
}

export interface BomCostTotal {
  currency: string
  amount: number
}

export interface BomAggregate {
  rows: BomRow[]
  totals: {
    rowCount: number
    quantity: number
    missingSelections: number
    riskRows: number
    cost: BomCostTotal[]
  }
  missing: BomMissingSelection[]
}

export interface BomIssue {
  code: string
  message: string
  cardId?: string
  mpn?: string
}

export interface BomCompleteness {
  passed: boolean
  errors: BomIssue[]
  warnings: BomIssue[]
  aggregate: BomAggregate
}

export interface CanvasCandidateOutcome {
  candidates: CanvasCandidate[]
  count: number
  contractBomRows: number
  libraryVersion: string
  selectionType?: string
}

export interface CanvasQuoteItem {
  cardId: string
  mpn: string
  quantity: number
  offers: SelectionOffer[]
}

export interface CanvasQuoteOutcome {
  snapshot: CanvasSnapshot
  supplier: string
  scenario: string
  retrievedAt: string
  quotes: CanvasQuoteItem[]
}

export interface DesignCard {
  id: string
  parentId: string | null
  kind: DesignCardKind
  title: string
  summary?: string
  contract: Record<string, unknown>
  ports: DesignCardPort[]
  status: DesignCardStatus
  order: number
  selectionType?: string
  selection?: DesignSelection
  alternates?: DesignAlternate[]
}

export interface DesignTreeEdge {
  id: string
  from: string
  to: string
  kind: DesignEdgeKind
  fromPort?: string
  toPort?: string
  label?: string
}

export interface DesignTree {
  rootId: string
  cards: DesignCard[]
  edges: DesignTreeEdge[]
  source?: {
    name?: string
    form?: string
    power?: string
    interfaces?: string
    environment?: string
    cost?: string
  }
}

export interface DebugSuggestion {
  id: string
  cardId: string
  title: string
  detail: string
  expected: string
  status: 'pending' | 'passed' | 'failed'
  evidence?: string
  confirmedAt?: string
}

export interface DebugCase {
  id: string
  symptom: string
  reportedAt: string
  status: 'open' | 'diagnosing' | 'confirmed' | 'closed'
  candidateCardIds: string[]
  suggestions: DebugSuggestion[]
  resolution?: 'passed' | 'failed'
  resolvedAt?: string
  evidence: string[]
}

export interface DebugMutation {
  snapshot: CanvasSnapshot
  case: DebugCase
}

/** Repeated proposal window entry generated after a debug case passes. */
export interface UpgradeProposal {
  id: string
  cardId: string
  cardTitle: string
  title: string
  rationale: string
  action: string
  priority: 'recommended' | 'optional'
  downstream: { executor: string; check: string }[]
}

export interface DebugUpgradeMutation {
  snapshot: CanvasSnapshot
  proposals: UpgradeProposal[]
  decisionNodes: DecisionNode[]
}

export interface CanvasHistoryEntry {
  at: string
  reason: string
  from: CanvasLifecycle | null
  to: CanvasLifecycle
}

export interface CanvasSnapshot {
  id: string
  stage: CanvasStage
  state: CanvasLifecycle
  revision: number
  contract: Record<string, unknown>
  graph: CanvasGraph
  decisionNodes: DecisionNode[]
  riskHotspots: RiskHotspot[]
  gateReports: GateReport[]
  /** Engineering suggestion tree; absent until the proposal is decomposed. */
  tree?: DesignTree
  /** Physical-world debug sessions. */
  debugCases?: DebugCase[]
  /** Lifecycle timeline persisted by Heimdall. */
  history?: CanvasHistoryEntry[]
  createdAt: string
  updatedAt: string
}

export interface CanvasListItem {
  id: string
  /** Human-facing label from the requirement name or the root card. */
  title: string
  stage: CanvasStage
  state: CanvasLifecycle
  revision: number
  updatedAt: string
}

/** Long-poll result from `canvas.watch`. */
export interface CanvasWatchResult {
  canvasId: string
  revision: number
  changed: boolean
  state: CanvasLifecycle
  stage: CanvasStage
  updatedAt: string
}

/** Read-only knowledge flywheel metrics returned by `knowledge.metrics`. */
export interface RecommendationTierStats {
  tier: string
  recommended: number
  adopted: number
  deviated: number
  adoptionRate: number
}

export interface RecommendationTargetStats {
  stage: string
  field: string
  code: string
  recommended: number
  adopted: number
  deviated: number
  adoptionRate: number
  chosenOptions: string[]
  recommendedOptions: string[]
  divergent: boolean
  firstSeenAt: string
  lastSeenAt: string
  ageDays: number
  stale: boolean
}

export interface RecommendationDeviation {
  at: string
  stage: string
  field: string
  recommendedOptionId: string
  chosenOptionId: string
  tier: string
}

export interface RecommendationStats {
  version: string
  generatedAt: string
  staleDays: number
  tracePaths: string[]
  totals: {
    recommended: number
    adopted: number
    deviated: number
    adoptionRate: number
    deviationRate: number
  }
  byTier: RecommendationTierStats[]
  targets: RecommendationTargetStats[]
  deviations: RecommendationDeviation[]
  deviationCount: number
  staleTargets: number
  divergentTargets: number
}

/** Local-only diagnostic bundle returned by `canvas.diagnostics`. */
export interface DiagnosticsOutcome {
  filename: string
  bundle: {
    format: string
    generatedAt: string
    canvasId: string
    privacy: string
    runtime: Record<string, unknown>
    canvas: CanvasSnapshot
    workspace: WorkspaceProjection
    canvases: CanvasListItem[]
    extras: Record<string, unknown>
  }
}

export interface DesignSpecGapView {
  field: string
  question: string
  reason: string
  required: boolean
}

export interface DesignSpecView {
  version: string
  requirement: { name: string }
  summary: { blocks: number; interfaces: number; rails: number; gaps: number; complete: boolean }
  blocks: { id: string; title: string; selectionType: string; required: boolean }[]
  interfaces: { id: string; kind: string; label: string }[]
  firmware?: {
    language: string
    target: string
    entry: string
    mcuBlockId?: string | null
    mcuRef?: string | null
    pins?: { pin: string; net: string; function?: string }[]
    usb?: { class: 'cdc' | 'hid'; productName?: string } | null
    i2cDevices?: { blockId: string; kind: string; address: number }[]
    assumptions?: string[]
  }
  artifacts: { id: string; producer: string; status: string; note: string }[]
  assumptions: string[]
  gaps: DesignSpecGapView[]
  complete: boolean
}

export interface CanvasDesignGeneration {
  executor: string
  check: string
  tool: string
  passed: boolean
  library_version: string
  errors: { code: string; message: string; refDes?: string }[]
  evidence: { kind: string; detail: string }[]
  details: Record<string, unknown>
}

export interface CanvasDesignOutcome {
  snapshot: CanvasSnapshot
  spec: DesignSpecView
  generation: CanvasDesignGeneration
  schematicPath: string
}

export interface CanvasBoardOutcome {
  snapshot: CanvasSnapshot
  spec: DesignSpecView
  generation: CanvasDesignGeneration
  boardPath: string
}

export interface CanvasStepOutcome {
  snapshot: CanvasSnapshot
  spec: DesignSpecView
  generation: CanvasDesignGeneration
  stepPath: string
}

export interface CanvasEnclosureOutcome {
  snapshot: CanvasSnapshot
  spec: DesignSpecView
  generation: CanvasDesignGeneration
  enclosurePath: string
  interior: Record<string, unknown>
}

export interface CanvasFirmwareGenerateOutcome {
  snapshot: CanvasSnapshot
  spec: DesignSpecView
  generation: CanvasDesignGeneration
  firmwarePath: string
  report: FirmwareCheckReport
}

export type WorkspaceNodeKind = 'product' | 'domain' | 'card' | 'artifact'
export type DrawingArtifact =
  | 'schematic'
  | 'pcb'
  | 'step'
  | 'mechanical-drawing'
  | 'bom'

export type WorkspaceArtifactKind =
  | DrawingArtifact
  | 'enclosure'
  | 'firmware'
  | 'manufacturing'

export interface FirmwarePin {
  pin: string
  net: string
  function?: string
}

export interface FirmwareUsb {
  class: 'cdc' | 'hid'
  productName?: string
}

export interface FirmwareManifest {
  language: string
  target: string
  entry: string
  sources: string[]
  mcuRef?: string
  pins?: FirmwarePin[]
  usb?: FirmwareUsb
  i2cDevices?: { blockId: string; kind: string; address: number }[]
}

export interface FirmwarePinCheck {
  mcuRef: string
  declared: number
  matched: number
  mismatched: number
  missing: number
  unused: number
}

export interface FirmwareCheckError {
  code: string
  message: string
  path?: string
}

export interface FirmwareCheckEvidence {
  kind: 'manifest' | 'entry' | 'source' | 'config' | 'pin'
  detail: string
}

export interface FirmwareCheckReport {
  passed: boolean
  library_version: string
  errors: FirmwareCheckError[]
  evidence: FirmwareCheckEvidence[]
  manifest?: FirmwareManifest
  pinCheck?: FirmwarePinCheck
  checkedAt: string
}

export interface CanvasFirmwareOutcome {
  snapshot: CanvasSnapshot
  report: FirmwareCheckReport
}

export interface FirmwareBuildResult {
  passed: boolean
  tool: string
  library_version: string
  errors: FirmwareCheckError[]
  evidence: FirmwareCheckEvidence[]
  details: Record<string, unknown>
  completedAt: string
}

export interface FirmwareBuildConfig {
  projectDir?: string
  environment?: string
  clean?: boolean
  timeoutSeconds?: number
  pioPath?: string
}

export interface CanvasFirmwareBuildOutcome {
  snapshot: CanvasSnapshot
  report: FirmwareCheckReport
  build?: FirmwareBuildResult
}

export interface WorkspaceDrawingRecord {
  path: string
  at: string
  tool: string
  passed: boolean
  bytes?: number
  format?: string
}

export interface CanvasDrawingOutcome {
  artifact: DrawingArtifact
  tool: string
  libraryVersion: string
  path: string
  bytes?: number
  format?: string
  at: string
  canvas: CanvasSnapshot
}

export interface CanvasDrawingPreview {
  artifact: DrawingArtifact
  path: string
  svg: string
  bytes: number
}

export interface ManufacturingFile {
  name: string
  path: string
  bytes: number
}

export interface ManufacturingFiles {
  gerber: {
    directory: string
    files: ManufacturingFile[]
    fileCount: number
    bytes: number
    edgeCuts: boolean
  }
  drill: {
    directory: string
    files: ManufacturingFile[]
    fileCount: number
    bytes: number
  }
  position: {
    path: string
    bytes: number
    rowCount: number
    sideCounts: { top: number; bottom: number }
  }
}

export interface ManufacturingIssue {
  code: string
  message: string
}

export interface ManufacturingCheckReport {
  passed: boolean
  checkedAt: string
  libraryVersion: string
  errors: ManufacturingIssue[]
  warnings: ManufacturingIssue[]
  totals: {
    gerber: number
    drill: number
    positionRows: number
    bytes: number
  }
}

export interface ManufacturingDfmCheck {
  code: string
  passed: boolean
  detail: string
}

export interface ManufacturingDfmReport {
  passed: boolean
  checkedAt: string
  tool: string
  libraryVersion: string
  board?: {
    segments: number
    closedPrimitives: number
    closed: boolean
    widthMm: number
    heightMm: number
    bboxAreaMm2: number
    origin?: [number, number]
  }
  panel?: {
    checked: boolean
    reason?: string
    widthMm?: number
    heightMm?: number
    gapMm?: number
    edgeRailMm?: number
    usableWidthMm?: number
    usableHeightMm?: number
    columns?: number
    rows?: number
    count?: number
    utilization?: number
  }
  impedance?: {
    checked: boolean
    reason?: string
    stackup?: {
      dielectricHeightMm: number
      traceThicknessMm: number
      dielectricConstant: number
    }
    rules?: {
      name?: string
      net?: string
      traceWidthMm: number
      targetOhm: number
      toleranceOhm: number
      computedOhm: number
      passed: boolean
    }[]
  }
  checks: ManufacturingDfmCheck[]
  errors: ManufacturingIssue[]
  warnings: ManufacturingIssue[]
}

export interface ManufacturingHandoffFile {
  name: string
  path: string
  bytes: number
  sha256: string
}

export interface ManufacturingHandoff {
  generatedAt: string
  packageGeneratedAt: string
  boardPath: string
  quantity: number
  transport: 'local'
  checksumAlgorithm: 'sha256'
  files: ManufacturingHandoffFile[]
  totals: { files: number; bytes: number }
  panel?: Record<string, unknown>
  impedance?: Record<string, unknown>
  note: string
}

export interface ManufacturingRecord {
  generatedAt: string
  boardPath: string
  tool: string
  libraryVersion: string
  files: ManufacturingFiles
  totalBytes: number
  check?: ManufacturingCheckReport
  dfm?: ManufacturingDfmReport
}

export interface CanvasManufacturingOutcome {
  record: ManufacturingRecord
  check: ManufacturingCheckReport
  snapshot: CanvasSnapshot
}

export interface CanvasManufacturingHandoffOutcome {
  handoff: ManufacturingHandoff
  snapshot: CanvasSnapshot
}

/** Deterministic simulated board-house quote; never contacts a real supplier. */
export interface BoardHouseQuote {
  supplier: string
  scenario: 'normal' | 'express' | 'economy'
  currency: 'CNY'
  quantity: number
  panelCount: number
  boardWidthMm: number
  boardHeightMm: number
  areaMm2: number
  unitPrice: number
  totalPrice: number
  leadTimeDays: number
  retrievedAt: string
  libraryVersion: string
  note: string
}

/** Simulated order receipt; nothing is sent to a board house. */
export interface BoardHouseOrder {
  orderId: string
  supplier: string
  status: 'simulated'
  currency: 'CNY'
  quantity: number
  totalPrice: number
  leadTimeDays: number
  submittedAt: string
  packageSha256: string
  libraryVersion: string
  note: string
}

export interface CanvasBoardHouseQuoteOutcome {
  quote: BoardHouseQuote
  snapshot: CanvasSnapshot
}

export interface CanvasBoardHouseOrderOutcome {
  order: BoardHouseOrder
  snapshot: CanvasSnapshot
}

export interface WorkspaceGateCheckRef {
  stage: CanvasStage
  check: string
  tool: string
  passed: boolean
  at: string
}

export interface WorkspaceBadges {
  decisions: number
  risks: { critical: number; warning: number; info: number }
  evidence: { passed: number; failed: number }
  debugCases: number
  upgrades: number
  bomRisks: number
}

export interface WorkspaceNode {
  id: string
  kind: WorkspaceNodeKind
  layer: 0 | 1 | 2 | 3
  title: string
  parentId?: string
  cardId?: string
  stages?: CanvasStage[]
  status: DesignCardStatus | 'planned' | 'ready' | 'failed'
  summary?: string
  artifactKind?: WorkspaceArtifactKind
  generatedAt?: string
  evidenceAt?: string
  /** Resolved drawing-generation source for artifact nodes. */
  source?: { field: string; path: string }
  /** Persisted `contract.drawings[artifact]` record for artifact nodes. */
  drawing?: WorkspaceDrawingRecord
  /** Persisted firmware check report for the firmware artifact. */
  firmwareCheck?: FirmwareCheckReport
  /** Persisted PlatformIO build result for the firmware artifact. */
  firmwareBuild?: FirmwareBuildResult
  /** Persisted manufacturing package index for the manufacturing artifact. */
  manufacturing?: ManufacturingRecord
  orphaned?: boolean
  derived?: boolean
  ports: DesignCardPort[]
  readiness?: {
    ready: boolean
    blockers: string[]
    progress?: { settled: number; total: number }
  }
  selectionType?: string
  selection?: DesignSelection
  alternates?: DesignAlternate[]
  selectionConstraints?: SelectionConstraint[]
  selectionReviews?: SelectionReviewRecord[]
  missingSelection?: boolean
  badges: WorkspaceBadges
  refs: {
    decisionIds: string[]
    hotspotIds: string[]
    gateChecks: WorkspaceGateCheckRef[]
    debugCaseIds: string[]
  }
}

export interface WorkspaceEdge {
  id: string
  from: string
  to: string
  kind: DesignEdgeKind | 'hierarchy' | 'produces'
  fromPort?: string
  toPort?: string
  label?: string
  status?: 'ok' | 'warning' | 'blocked'
}

export type WorkspaceActionCommand =
  | { type: 'answer-decision'; nodeId: string }
  | { type: 'fill-contract'; stage: CanvasStage; field: string }
  | { type: 'select-card'; cardId: string; tab?: string }
  | { type: 'run-gate'; stage: CanvasStage }
  | { type: 'generate-drawing'; artifact: WorkspaceArtifactKind }
  | { type: 'generate-enclosure' }
  | { type: 'generate-firmware' }
  | { type: 'generate-manufacturing' }
  | { type: 'check-firmware' }
  | { type: 'build-firmware' }
  | { type: 'open-debug'; caseId: string }
  | { type: 'review-bom'; mpn?: string }
  | { type: 'propose-tree' }

export interface WorkspaceAction {
  id: string
  priority: 'critical' | 'high' | 'normal'
  kind:
    | 'decision'
    | 'contract'
    | 'selection'
    | 'gate'
    | 'drawing'
    | 'debug'
    | 'upgrade'
    | 'bom'
    | 'proposal'
  title: string
  detail: string
  targetId: string
  stage?: CanvasStage
  command: WorkspaceActionCommand
  expectedRevision: number
}

export interface WorkspaceProjection {
  canvasId: string
  revision: number
  state: CanvasLifecycle
  stage: CanvasStage
  updatedAt: string
  nodes: WorkspaceNode[]
  edges: WorkspaceEdge[]
  nextActions: WorkspaceAction[]
  summary: {
    domains: number
    cards: number
    artifacts: number
    decisions: number
    missingSelections: number
    failedChecks: number
    debugCases: number
  }
}

/** Business face the panel component receives at its register() site. */
export interface CanvasPanelInjected {
  api: CanvasApi
  /** Hand a natural-language revision to the agent in a new Session. */
  openRevisionSession: (prompt: string) => void
}

export interface CanvasApi {
  list(signal?: AbortSignal): Promise<CanvasListItem[]>
  get(canvasId: string, signal?: AbortSignal): Promise<CanvasSnapshot>
  workspace(canvasId: string, signal?: AbortSignal): Promise<WorkspaceProjection>
  /** Read-only requirement-to-design specification. */
  designSpec(canvasId: string, signal?: AbortSignal): Promise<DesignSpecView>
  /** Materialize the spec into a real KiCad schematic and reopen Draft. */
  generateDesign(
    canvasId: string,
    input?: { outputPath?: string; expectedRevision?: number },
    signal?: AbortSignal,
  ): Promise<CanvasDesignOutcome>
  /** Materialize the spec into a real two-layer PCB and reopen Draft. */
  generateBoard(
    canvasId: string,
    input?: { outputPath?: string; expectedRevision?: number },
    signal?: AbortSignal,
  ): Promise<CanvasBoardOutcome>
  /** Export the generated board as a real STEP model and reopen Draft. */
  generateStep(
    canvasId: string,
    input?: { outputPath?: string; expectedRevision?: number },
    signal?: AbortSignal,
  ): Promise<CanvasStepOutcome>
  /** Generate a real enclosure shell around the board STEP and reopen Draft. */
  generateEnclosure(
    canvasId: string,
    input?: { outputPath?: string; expectedRevision?: number },
    signal?: AbortSignal,
  ): Promise<CanvasEnclosureOutcome>
  /** Generate a PlatformIO firmware project from the spec and reopen Draft. */
  generateFirmware(
    canvasId: string,
    input?: { outputPath?: string; expectedRevision?: number },
    signal?: AbortSignal,
  ): Promise<CanvasFirmwareGenerateOutcome>
  diagnostics(canvasId: string, signal?: AbortSignal): Promise<DiagnosticsOutcome>
  /** Read-only knowledge flywheel metrics (Mimir recommendation adoption). */
  knowledgeMetrics(signal?: AbortSignal): Promise<RecommendationStats>
  /** Long-poll until the canvas revision changes or the timeout elapses. */
  watch(canvasId: string, since: number, signal?: AbortSignal): Promise<CanvasWatchResult>
  /**
   * Subscribe to the server-sent revision stream (`GET hermod/events`).
   * Invokes `onRevision` for each pushed revision; resolves `'ended'` when the
   * server closes the stream and `'unsupported'` when the server has no stream
   * endpoint (older Heimdall), so callers can fall back to `watch`.
   */
  watchEvents(
    canvasId: string,
    since: number,
    onRevision: (result: CanvasWatchResult) => void,
    signal?: AbortSignal,
  ): Promise<'ended' | 'unsupported'>
  open(
    input: {
      canvasId?: string
      stage: CanvasStage
      contract?: Record<string, unknown>
      graph?: CanvasGraph
    },
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  /** Generate or replace the engineering suggestion tree from the proposal. */
  proposeTree(
    canvasId: string,
    proposal?: Record<string, unknown>,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  moveTreeCard(
    canvasId: string,
    input: { cardId: string; parentId: string; index?: number },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  connectTreeCards(
    canvasId: string,
    input: {
      from: string
      to: string
      kind: DesignEdgeKind
      fromPort?: string
      toPort?: string
      label?: string
    },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  disconnectTreeEdge(
    canvasId: string,
    edgeId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  setTreeCardStatus(
    canvasId: string,
    cardId: string,
    status: DesignCardStatus,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  setTreeCardSelectionType(
    canvasId: string,
    cardId: string,
    selectionType: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  /** Built-in selection type registry, including multi-level types. */
  selectionTypes(signal?: AbortSignal): Promise<SelectionTypeSpec[]>
  /** Search Mimir's LCSC-first pool, merged with the contract BOM. */
  selectionCandidates(
    canvasId: string,
    input: {
      cardId?: string
      selectionType?: string
      text?: string
      mpn?: string
      limit?: number
    },
    signal?: AbortSignal,
  ): Promise<CanvasCandidateOutcome>
  bindSelection(
    canvasId: string,
    cardId: string,
    candidate: CanvasCandidate,
    quantity?: number,
    rationale?: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  addAlternate(
    canvasId: string,
    cardId: string,
    candidate: CanvasCandidate,
    reason?: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  removeAlternate(
    canvasId: string,
    cardId: string,
    mpn: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  promoteAlternate(
    canvasId: string,
    cardId: string,
    mpn: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  setSelectionLock(
    canvasId: string,
    cardId: string,
    locked: boolean,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  setSelectionConstraints(
    canvasId: string,
    cardId: string,
    constraints: SelectionConstraint[],
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  /** Read-only selection-review history plus unresolved review nodes. */
  selectionReviews(
    canvasId: string,
    signal?: AbortSignal,
  ): Promise<SelectionReviewsOutcome>
  /** Resolve many pending reviews with the same keep/defer action. */
  batchSelectionReviews(
    canvasId: string,
    action: 'keep' | 'defer',
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<SelectionReviewBatchOutcome>
  /** Undo the latest (or named) switch on one card. */
  undoSelectionReview(
    canvasId: string,
    cardId: string,
    decisionId?: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<SelectionReviewUndoOutcome>
  /** Undo the latest switch on every selected card in one validated batch. */
  undoSelectionReviews(
    canvasId: string,
    cardIds?: string[],
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<SelectionReviewUndoBatchOutcome>
  /** Read-only comparison of review state across canvases. */
  compareSelectionReviews(
    canvasIds: string[],
    signal?: AbortSignal,
  ): Promise<SelectionReviewCompareOutcome>
  /** Read-only plan for replaying one canvas's selections onto another. */
  planSelectionReplay(
    canvasId: string,
    sourceCanvasId: string,
    cardIds?: string[],
    signal?: AbortSignal,
  ): Promise<SelectionReplayPlan>
  /** Apply a replay plan with revision CAS and `sync` audit records. */
  applySelectionReplay(
    canvasId: string,
    sourceCanvasId: string,
    expectedRevision?: number,
    cardIds?: string[],
    signal?: AbortSignal,
  ): Promise<SelectionReplayOutcome>
  firmwareCheck(
    canvasId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasFirmwareOutcome>
  /** Run the manifest check, then build through Brokkr (PlatformIO). */
  firmwareBuild(
    canvasId: string,
    build?: FirmwareBuildConfig,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasFirmwareBuildOutcome>
  /** Export Gerber/drill/position files and persist the manufacturing package. */
  generateManufacturing(
    canvasId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasManufacturingOutcome>
  /** Re-check the persisted manufacturing package against the files on disk. */
  checkManufacturing(
    canvasId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasManufacturingOutcome>
  /** Build a checksummed local handoff manifest; never uploads. */
  manufacturingHandoff(
    canvasId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasManufacturingHandoffOutcome>
  /** Quote the ready manufacturing package against a simulated board house. */
  manufacturingQuote(
    canvasId: string,
    input: { quantity?: number; scenario?: 'normal' | 'express' | 'economy' },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasBoardHouseQuoteOutcome>
  /** Place a simulated order for the ready package; never uploads. */
  manufacturingOrder(
    canvasId: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasBoardHouseOrderOutcome>
  /** Aggregate selected parts and locked contract BOM rows. */
  bom(canvasId: string, signal?: AbortSignal): Promise<BomAggregate>
  /** Deterministic procurement completeness gate. */
  bomCompleteness(canvasId: string, signal?: AbortSignal): Promise<BomCompleteness>
  /** Deterministic CSV export with alternates and constraint reasons. */
  bomExport(canvasId: string, signal?: AbortSignal): Promise<BomExport>
  /** Refresh simulated procurement offers for one card or all bound selections. */
  refreshQuotes(
    canvasId: string,
    input: { cardId?: string; scenario?: string },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasQuoteOutcome>
  debugCases(canvasId: string, signal?: AbortSignal): Promise<DebugCase[]>
  reportDebug(
    canvasId: string,
    symptom: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<DebugMutation>
  confirmDebugSuggestion(
    canvasId: string,
    caseId: string,
    suggestionId: string,
    evidence: string,
    passed: boolean,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<DebugMutation>
  resolveDebugCase(
    canvasId: string,
    caseId: string,
    resolution: 'passed' | 'failed',
    evidence: string,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<DebugMutation>
  debugUpgrades(
    canvasId: string,
    caseId: string,
    signal?: AbortSignal,
  ): Promise<UpgradeProposal[]>
  applyDebugUpgrades(
    canvasId: string,
    caseId: string,
    upgradeIds: string[],
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<DebugUpgradeMutation>
  revise(
    canvasId: string,
    patch: Record<string, unknown>,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<{ snapshot: CanvasSnapshot; changes: CanvasChange[] }>
  answer(
    canvasId: string,
    nodeId: string,
    resolution: { optionId?: string; freeText?: string; fieldValue?: unknown },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  assign(
    canvasId: string,
    slotId: string,
    module: { kind: string; label: string; detail?: string },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasSnapshot>
  /** Preview the executor checks a module kind will trigger. */
  impact(kind: string, signal?: AbortSignal): Promise<ModuleImpactPreview>
  /** Run the deterministic stage gate and return its persisted evidence. */
  gate(
    canvasId: string,
    stage: CanvasStage,
    contract?: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<CanvasGateOutcome>
  /** Tessellate the mechanical STEP model for the geometry viewer. */
  mesh(
    canvasId: string,
    options?: { stepPath?: string; tolerance?: number; maxTriangles?: number; signal?: AbortSignal },
  ): Promise<CanvasMeshOutcome>
  /** Export the schematic SVG and parsed netlist for the electrical view. */
  schematic(
    canvasId: string,
    options?: { schematicPath?: string; signal?: AbortSignal },
  ): Promise<CanvasSchematicOutcome>
  /** Generate one drawing and persist it in `contract.drawings`. */
  generateDrawing(
    canvasId: string,
    artifact: DrawingArtifact,
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<CanvasDrawingOutcome>
  /** Read one generated SVG drawing back without mutating the canvas. */
  previewDrawing(
    canvasId: string,
    artifact: DrawingArtifact,
    signal?: AbortSignal,
  ): Promise<CanvasDrawingPreview>
  hotspot(
    canvasId: string,
    input: { level: RiskLevel; reason: string; target: RiskHotspot['target'] },
    expectedRevision?: number,
    signal?: AbortSignal,
  ): Promise<{ snapshot: CanvasSnapshot; hotspot: RiskHotspot }>
}

/** Failure raised for a non-success canvas RPC result. */
export class CanvasRpcError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'CanvasRpcError'
    this.code = code
  }
}

const CHANNEL = '/hermod'
const EVENTS_PATH = 'hermod/events'

function parseWatchResult(value: unknown): CanvasWatchResult | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (
    typeof record.canvasId !== 'string' ||
    typeof record.revision !== 'number' ||
    !Number.isFinite(record.revision) ||
    typeof record.changed !== 'boolean' ||
    typeof record.updatedAt !== 'string' ||
    !['Draft', 'Proposed', 'Accepted', 'Rejected'].includes(String(record.state)) ||
    ![
      'proposal',
      'sourcing',
      'electrical',
      'mechanical',
      'cross_domain',
      'debug',
    ].includes(String(record.stage))
  ) {
    return undefined
  }
  return {
    canvasId: record.canvasId,
    revision: record.revision,
    changed: record.changed,
    state: record.state as CanvasLifecycle,
    stage: record.stage as CanvasStage,
    updatedAt: record.updatedAt,
  }
}

/**
 * Consume an SSE revision stream from `fetch`. Non-stream responses (404/405/
 * 415/501 or a non-SSE media type) report `'unsupported'` rather than failing,
 * which is how the client detects an older Heimdall without the endpoint.
 */
async function consumeCanvasEvents(
  doFetch: typeof fetch,
  canvasId: string,
  since: number,
  onRevision: (result: CanvasWatchResult) => void,
  signal?: AbortSignal,
): Promise<'ended' | 'unsupported'> {
  const query = new URLSearchParams({ canvasId, since: String(since) })
  const response = await doFetch(`${EVENTS_PATH}?${query.toString()}`, {
    method: 'GET',
    headers: { accept: 'text/event-stream' },
    cache: 'no-store',
    credentials: 'same-origin',
    ...(signal === undefined ? {} : { signal }),
  })
  if ([404, 405, 415, 501].includes(response.status)) {
    await response.body?.cancel().catch(() => undefined)
    return 'unsupported'
  }
  if (!response.ok) {
    throw new CanvasRpcError(
      'CANVAS_EVENTS_UNAVAILABLE',
      `canvas event stream failed: HTTP ${response.status}`,
    )
  }
  const mediaType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
  if (mediaType !== 'text/event-stream' || response.body === null) {
    await response.body?.cancel().catch(() => undefined)
    return 'unsupported'
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      for (;;) {
        const boundary = buffer.indexOf('\n\n')
        if (boundary < 0) break
        const block = buffer.slice(0, boundary)
        buffer = buffer.slice(boundary + 2)
        let event = 'message'
        const data: string[] = []
        for (const line of block.split('\n')) {
          if (line === '' || line.startsWith(':')) continue
          if (line.startsWith('event:')) event = line.slice(6).trim()
          else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
        }
        if (event !== 'revision' || data.length === 0) continue
        let parsed: unknown
        try {
          parsed = JSON.parse(data.join('\n'))
        } catch {
          continue
        }
        const result = parseWatchResult(parsed)
        if (result !== undefined) onRevision(result)
      }
    }
    return 'ended'
  } finally {
    reader.releaseLock()
  }
}

/**
 * Build the panel's API over an authenticated Connection RPC channel.
 * @param rpc - the browser's generic RPC face.
 * @returns typed canvas operations.
 */
export function createCanvasApi(rpc: ClientConnectionRpc): CanvasApi {
  const call = async <T>(
    endpoint: string,
    payload: unknown,
    signal?: AbortSignal,
  ): Promise<T> => {
    const result: ConnectionRpcResult<unknown> = await rpc.call(
      CHANNEL,
      `canvas.${endpoint}`,
      payload,
      signal,
    )
    if (!result.ok) throw new CanvasRpcError(result.error.code, result.error.message)
    return result.value as T
  }

  return {
    list: (signal) => call('list', {}, signal),
    get: (canvasId, signal) => call('get', { canvasId }, signal),
    workspace: (canvasId, signal) => call('workspace', { canvasId }, signal),
    designSpec: (canvasId, signal) =>
      call<DesignSpecView>('design.spec', { canvasId }, signal),
    generateDesign: (canvasId, input, signal) =>
      call<CanvasDesignOutcome>(
        'design.generate',
        {
          canvasId,
          artifact: 'schematic',
          ...(input?.outputPath === undefined ? {} : { outputPath: input.outputPath }),
          ...(input?.expectedRevision === undefined
            ? {}
            : { expectedRevision: input.expectedRevision }),
        },
        signal,
      ),
    generateBoard: (canvasId, input, signal) =>
      call<CanvasBoardOutcome>(
        'design.generate',
        {
          canvasId,
          artifact: 'board',
          ...(input?.outputPath === undefined ? {} : { outputPath: input.outputPath }),
          ...(input?.expectedRevision === undefined
            ? {}
            : { expectedRevision: input.expectedRevision }),
        },
        signal,
      ),
    generateStep: (canvasId, input, signal) =>
      call<CanvasStepOutcome>(
        'design.generate',
        {
          canvasId,
          artifact: 'step',
          ...(input?.outputPath === undefined ? {} : { outputPath: input.outputPath }),
          ...(input?.expectedRevision === undefined
            ? {}
            : { expectedRevision: input.expectedRevision }),
        },
        signal,
      ),
    generateEnclosure: (canvasId, input, signal) =>
      call<CanvasEnclosureOutcome>(
        'design.generate',
        {
          canvasId,
          artifact: 'enclosure',
          ...(input?.outputPath === undefined ? {} : { outputPath: input.outputPath }),
          ...(input?.expectedRevision === undefined
            ? {}
            : { expectedRevision: input.expectedRevision }),
        },
        signal,
      ),
    generateFirmware: (canvasId, input, signal) =>
      call<CanvasFirmwareGenerateOutcome>(
        'design.generate',
        {
          canvasId,
          artifact: 'firmware',
          ...(input?.outputPath === undefined ? {} : { outputPath: input.outputPath }),
          ...(input?.expectedRevision === undefined
            ? {}
            : { expectedRevision: input.expectedRevision }),
        },
        signal,
      ),
    diagnostics: (canvasId, signal) => call('diagnostics', { canvasId }, signal),
    knowledgeMetrics: (signal) => call('knowledge.metrics', {}, signal),
    watch: (canvasId, since, signal) => call('watch', { canvasId, since }, signal),
    watchEvents: (canvasId, since, onRevision, signal) =>
      consumeCanvasEvents(
        (input, init) => globalThis.fetch(input, init),
        canvasId,
        since,
        onRevision,
        signal,
      ),
    open: (input, signal) => call('open', input, signal),
    proposeTree: (canvasId, proposal, expectedRevision, signal) =>
      call(
        'tree.propose',
        {
          canvasId,
          ...(proposal === undefined ? {} : { proposal }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    moveTreeCard: (canvasId, input, expectedRevision, signal) =>
      call(
        'tree.move',
        {
          canvasId,
          ...input,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    connectTreeCards: (canvasId, input, expectedRevision, signal) =>
      call(
        'tree.connect',
        {
          canvasId,
          ...input,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    disconnectTreeEdge: (canvasId, edgeId, expectedRevision, signal) =>
      call(
        'tree.disconnect',
        {
          canvasId,
          edgeId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    setTreeCardStatus: (canvasId, cardId, status, expectedRevision, signal) =>
      call(
        'tree.card.status',
        {
          canvasId,
          cardId,
          status,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    setTreeCardSelectionType: (canvasId, cardId, selectionType, expectedRevision, signal) =>
      call(
        'tree.card.selection-type',
        {
          canvasId,
          cardId,
          selectionType,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    selectionTypes: (signal) => call('selection.types', {}, signal),
    selectionCandidates: (canvasId, input, signal) =>
      call('selection.candidates', { canvasId, ...input }, signal),
    bindSelection: (canvasId, cardId, candidate, quantity, rationale, expectedRevision, signal) =>
      call(
        'selection.bind',
        {
          canvasId,
          cardId,
          candidate,
          ...(quantity === undefined ? {} : { quantity }),
          ...(rationale === undefined ? {} : { rationale }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    firmwareCheck: (canvasId, expectedRevision, signal) =>
      call(
        'firmware.check',
        {
          canvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    firmwareBuild: (canvasId, build, expectedRevision, signal) =>
      call(
        'firmware.build',
        {
          canvasId,
          ...(build === undefined ? {} : { build }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    setSelectionLock: (canvasId, cardId, locked, expectedRevision, signal) =>
      call(
        'selection.lock',
        {
          canvasId,
          cardId,
          locked,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    setSelectionConstraints: (canvasId, cardId, constraints, expectedRevision, signal) =>
      call(
        'selection.constraints',
        {
          canvasId,
          cardId,
          constraints,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    selectionReviews: (canvasId, signal) =>
      call('selection.reviews', { canvasId }, signal),
    batchSelectionReviews: (canvasId, action, expectedRevision, signal) =>
      call(
        'selection.review.batch',
        {
          canvasId,
          action,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    undoSelectionReview: (canvasId, cardId, decisionId, expectedRevision, signal) =>
      call(
        'selection.review.undo',
        {
          canvasId,
          cardId,
          ...(decisionId === undefined ? {} : { decisionId }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    undoSelectionReviews: (canvasId, cardIds, expectedRevision, signal) =>
      call(
        'selection.review.undo.batch',
        {
          canvasId,
          ...(cardIds === undefined ? {} : { cardIds }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    compareSelectionReviews: (canvasIds, signal) =>
      call('selection.reviews.compare', { canvasIds }, signal),
    planSelectionReplay: (canvasId, sourceCanvasId, cardIds, signal) =>
      call(
        'selection.reviews.replay.plan',
        {
          canvasId,
          sourceCanvasId,
          ...(cardIds === undefined ? {} : { cardIds }),
        },
        signal,
      ),
    applySelectionReplay: (
      canvasId,
      sourceCanvasId,
      expectedRevision,
      cardIds,
      signal,
    ) =>
      call(
        'selection.reviews.replay.apply',
        {
          canvasId,
          sourceCanvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
          ...(cardIds === undefined ? {} : { cardIds }),
        },
        signal,
      ),
    addAlternate: (canvasId, cardId, candidate, reason, expectedRevision, signal) =>
      call(
        'selection.alternate',
        {
          canvasId,
          cardId,
          candidate,
          ...(reason === undefined ? {} : { reason }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    debugCases: (canvasId, signal) => call('debug.cases', { canvasId }, signal),
    reportDebug: (canvasId, symptom, expectedRevision, signal) =>
      call(
        'debug.report',
        {
          canvasId,
          symptom,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    confirmDebugSuggestion: (
      canvasId,
      caseId,
      suggestionId,
      evidence,
      passed,
      expectedRevision,
      signal,
    ) =>
      call(
        'debug.confirm',
        {
          canvasId,
          caseId,
          suggestionId,
          evidence,
          passed,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    resolveDebugCase: (canvasId, caseId, resolution, evidence, expectedRevision, signal) =>
      call(
        'debug.resolve',
        {
          canvasId,
          caseId,
          resolution,
          evidence,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    debugUpgrades: (canvasId, caseId, signal) =>
      call('debug.upgrades', { canvasId, caseId }, signal),
    applyDebugUpgrades: (canvasId, caseId, upgradeIds, expectedRevision, signal) =>
      call(
        'debug.apply-upgrades',
        {
          canvasId,
          caseId,
          upgradeIds,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    bom: (canvasId, signal) => call('bom.aggregate', { canvasId }, signal),
    bomCompleteness: (canvasId, signal) =>
      call('bom.completeness', { canvasId }, signal),
    bomExport: (canvasId, signal) => call('bom.export', { canvasId }, signal),
    refreshQuotes: (canvasId, input, expectedRevision, signal) =>
      call(
        'quotes.refresh',
        {
          canvasId,
          ...(input.cardId === undefined ? {} : { cardId: input.cardId }),
          ...(input.scenario === undefined ? {} : { scenario: input.scenario }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    promoteAlternate: (canvasId, cardId, mpn, expectedRevision, signal) =>
      call(
        'selection.alternate.promote',
        {
          canvasId,
          cardId,
          mpn,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    removeAlternate: (canvasId, cardId, mpn, expectedRevision, signal) =>
      call(
        'selection.alternate.remove',
        {
          canvasId,
          cardId,
          mpn,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    revise: (canvasId, patch, expectedRevision, signal) =>
      call(
        'revise',
        {
          canvasId,
          patch,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    answer: (canvasId, nodeId, resolution, expectedRevision, signal) =>
      call(
        'answer',
        {
          canvasId,
          nodeId,
          resolution,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    assign: (canvasId, slotId, module, expectedRevision, signal) =>
      call(
        'assign',
        {
          canvasId,
          slotId,
          module,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    impact: (kind, signal) => call('impact', { kind }, signal),
    gate: (canvasId, stage, contract, signal) =>
      call(
        'gate',
        {
          canvasId,
          stage,
          ...(contract === undefined ? {} : { contract }),
        },
        signal,
      ),
    mesh: (
      canvasId: string,
      options?: {
        stepPath?: string
        tolerance?: number
        maxTriangles?: number
        signal?: AbortSignal
      },
      signal?: AbortSignal,
    ) =>
      call<CanvasMeshOutcome>(
        'mesh',
        {
          canvasId,
          ...(options?.stepPath === undefined ? {} : { stepPath: options.stepPath }),
          ...(options?.tolerance === undefined ? {} : { tolerance: options.tolerance }),
          ...(options?.maxTriangles === undefined ? {} : { maxTriangles: options.maxTriangles }),
        },
        signal ?? options?.signal,
      ),
    hotspot: (canvasId, input, expectedRevision, signal) =>
      call(
        'hotspot',
        {
          canvasId,
          ...input,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    schematic: (
      canvasId: string,
      options?: { schematicPath?: string; signal?: AbortSignal },
    ) =>
      call<CanvasSchematicOutcome>(
        'schematic',
        {
          canvasId,
          ...(options?.schematicPath === undefined
            ? {}
            : { schematicPath: options.schematicPath }),
        },
        options?.signal,
      ),
    generateDrawing: (
      canvasId: string,
      artifact: DrawingArtifact,
      expectedRevision?: number,
      signal?: AbortSignal,
    ) =>
      call<CanvasDrawingOutcome>(
        'drawings.generate',
        {
          canvasId,
          artifact,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    previewDrawing: (
      canvasId: string,
      artifact: DrawingArtifact,
      signal?: AbortSignal,
    ) => call<CanvasDrawingPreview>('drawings.preview', { canvasId, artifact }, signal),
    generateManufacturing: (canvasId, expectedRevision, signal) =>
      call<CanvasManufacturingOutcome>(
        'manufacturing.generate',
        {
          canvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    checkManufacturing: (canvasId, expectedRevision, signal) =>
      call<CanvasManufacturingOutcome>(
        'manufacturing.check',
        {
          canvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    manufacturingHandoff: (canvasId, expectedRevision, signal) =>
      call<CanvasManufacturingHandoffOutcome>(
        'manufacturing.handoff',
        {
          canvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    manufacturingQuote: (canvasId, input, expectedRevision, signal) =>
      call<CanvasBoardHouseQuoteOutcome>(
        'manufacturing.quote',
        {
          canvasId,
          ...(input.quantity === undefined ? {} : { quantity: input.quantity }),
          ...(input.scenario === undefined ? {} : { scenario: input.scenario }),
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
    manufacturingOrder: (canvasId, expectedRevision, signal) =>
      call<CanvasBoardHouseOrderOutcome>(
        'manufacturing.order',
        {
          canvasId,
          ...(expectedRevision === undefined ? {} : { expectedRevision }),
        },
        signal,
      ),
  }
}
