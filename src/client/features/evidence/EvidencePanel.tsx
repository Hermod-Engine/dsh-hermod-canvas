import type {
  CanvasStage,
  GateCheck,
  GateReport,
  WorkspaceNode,
} from '../../api.js'

const ARTIFACT_CHECKS: Record<string, readonly string[]> = {
  schematic: ['erc'],
  pcb: ['drc'],
  step: ['geometry', 'tolerance', 'fea', 'thermal'],
  'mechanical-drawing': ['geometry'],
  bom: [],
}

export interface EvidenceController {
  reports: GateReport[]
  runningStage: CanvasStage | undefined
  onRunGate: (stage: CanvasStage) => void
  onLocateSchematic: (check: GateCheck) => void
  onLocateGeometry: (check: GateCheck) => void
}

function checksFor(node: WorkspaceNode, reports: GateReport[]): GateCheck[] {
  const wanted = node.artifactKind === undefined ? undefined : ARTIFACT_CHECKS[node.artifactKind]
  return reports.flatMap((report) =>
    report.checks.filter((check) =>
      wanted === undefined
        ? node.refs.gateChecks.some(
            (ref) =>
              ref.stage === report.stage &&
              ref.check === check.check &&
              ref.tool === check.tool,
          )
        : wanted.includes(check.check),
    ),
  )
}

function runStages(node: WorkspaceNode): CanvasStage[] {
  if (node.artifactKind === 'schematic' || node.artifactKind === 'pcb') return ['electrical']
  if (node.artifactKind === 'step' || node.artifactKind === 'mechanical-drawing') {
    return ['mechanical']
  }
  if (node.artifactKind === 'bom') return []
  const stages = new Set<CanvasStage>()
  for (const ref of node.refs.gateChecks) stages.add(ref.stage)
  if (stages.size === 0) {
    for (const stage of node.stages ?? []) stages.add(stage)
  }
  return [...stages]
}

/** Gate evidence for one node: PASS/FAIL, errors, and localization links. */
export function EvidencePanel({
  node,
  controller,
}: {
  node: WorkspaceNode
  controller: EvidenceController
}) {
  const checks = checksFor(node, controller.reports)
  const stages = runStages(node)

  return (
    <section className="hermod-evidence-panel" aria-label="门禁证据">
      <header>
        <strong>门禁证据</strong>
        <div className="hermod-evidence-actions">
          {stages.map((stage) => (
            <button
              key={stage}
              type="button"
              className="hermod-button"
              disabled={controller.runningStage !== undefined}
              onClick={() => controller.onRunGate(stage)}
            >
              {controller.runningStage === stage ? '运行中…' : `运行 ${stage} 门禁`}
            </button>
          ))}
        </div>
      </header>
      {checks.length === 0 ? (
        <p className="hermod-tree-hint">暂无证据。运行门禁后，Thor/Magni 的检查结果会显示在这里。</p>
      ) : (
        <ul className="hermod-evidence-list">
          {checks.map((check) => {
            const canLocateSchematic =
              check.check === 'erc' ||
              check.check === 'drc' ||
              Array.isArray(check.details.violations)
            const canLocateGeometry =
              check.check === 'geometry' ||
              check.check === 'drc' ||
              Array.isArray(check.details.interferenceRegions)
            return (
              <li key={`${check.executor}:${check.check}:${check.tool}`} data-passed={check.passed}>
                <article className="hermod-card" data-passed={check.passed}>
                  <header>
                    <strong>{check.tool}</strong>
                    <span
                      className={`hermod-pill ${check.passed ? 'hermod-pill--pass' : 'hermod-pill--fail'}`}
                    >
                      {check.passed ? 'PASS' : 'FAIL'}
                    </span>
                    {canLocateSchematic ? (
                      <button
                        type="button"
                        className="hermod-link"
                        onClick={() => controller.onLocateSchematic(check)}
                      >
                        定位原理图
                      </button>
                    ) : null}
                    {canLocateGeometry ? (
                      <button
                        type="button"
                        className="hermod-link"
                        onClick={() => controller.onLocateGeometry(check)}
                      >
                        定位几何
                      </button>
                    ) : null}
                  </header>
                  <dl>
                    <div>
                      <dt>执行器</dt>
                      <dd>
                        {check.executor}/{check.check}
                      </dd>
                    </div>
                    <div>
                      <dt>库版本</dt>
                      <dd>{check.library_version}</dd>
                    </div>
                  </dl>
                  {check.errors.length === 0 ? null : (
                    <ul className="hermod-errors">
                      {check.errors.map((error, index) => (
                        <li key={`${error.code}.${index}`}>
                          <code>{error.code}</code>
                          {error.refDes === undefined ? null : <em>{error.refDes}</em>}
                          <span>{error.message}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {check.evidence.length === 0 ? null : (
                    <details>
                      <summary>证据（{check.evidence.length}）</summary>
                      <ul>
                        {check.evidence.map((item, index) => (
                          <li key={`${item.kind}.${index}`}>
                            <strong>{item.kind}</strong> {item.detail}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
