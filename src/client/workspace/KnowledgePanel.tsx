import type { RecommendationStats } from '../api.js'

const percent = (rate: number): string => `${Math.round(rate * 1000) / 10}%`

/**
 * Read-only knowledge flywheel metrics: recommendation adoption, deviations,
 * stale targets and divergent targets. Computed by Mimir from Kvasir B traces.
 */
export function KnowledgePanel({
  stats,
  busy,
  error,
  onRefresh,
  onClose,
}: {
  stats: RecommendationStats | undefined
  busy: boolean
  error: string | undefined
  onRefresh: () => void
  onClose: () => void
}) {
  return (
    <section className="hermod-knowledge-panel" aria-label="知识飞轮度量">
      <header>
        <strong>知识飞轮</strong>
        <span>
          只读 · {stats?.version ?? 'Mimir 推荐采纳度量'} · 过期阈值{' '}
          {stats?.staleDays ?? 30} 天
        </span>
        <button
          type="button"
          className="hermod-button"
          disabled={busy}
          onClick={onRefresh}
        >
          {busy ? '读取中…' : '刷新'}
        </button>
        <button type="button" className="hermod-tree-edge-remove" onClick={onClose}>
          收起
        </button>
      </header>
      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {stats === undefined ? (
        busy ? <p className="hermod-tree-hint">正在读取推荐采纳度量…</p> : null
      ) : (
        <>
          <p className="hermod-tree-hint">
            仅统计同时记录推荐与选择的决策留痕；数据来自 Kvasir B 级留痕，只读，不参与推荐。
          </p>
          {stats.totals.recommended === 0 ? (
            <p className="hermod-empty">暂无带推荐与选择的决策留痕。</p>
          ) : (
            <>
              <div className="hermod-knowledge-totals">
                <span>
                  <b>{percent(stats.totals.adoptionRate)}</b> 采纳率
                </span>
                <span>
                  <b>{stats.totals.adopted}</b> 采纳
                </span>
                <span>
                  <b>{stats.totals.deviated}</b> 偏离
                </span>
                <span>
                  <b>{stats.staleTargets}</b> 过期目标
                </span>
                <span>
                  <b>{stats.divergentTargets}</b> 分歧目标
                </span>
              </div>
              <ul className="hermod-knowledge-list" aria-label="按知识分档">
                {stats.byTier.map((tier) => (
                  <li key={tier.tier}>
                    <strong>{tier.tier} 档</strong>
                    <span>
                      {tier.adopted}/{tier.recommended} 采纳 · {percent(tier.adoptionRate)}
                    </span>
                  </li>
                ))}
              </ul>
              {stats.targets.length === 0 ? null : (
                <ul className="hermod-knowledge-list" aria-label="按推荐目标">
                  {stats.targets.map((target) => (
                    <li
                      key={`${target.stage}:${target.field}:${target.code}`}
                      data-stale={target.stale || undefined}
                      data-divergent={target.divergent || undefined}
                    >
                      <strong>
                        {target.stage} · {target.field || target.code || '—'}
                      </strong>
                      <span>
                        {target.adopted}/{target.recommended} 采纳 · {target.ageDays} 天
                        {target.stale ? ' · 过期' : ''}
                        {target.divergent ? ' · 选择分歧' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="hermod-tree-hint">最近偏离 {stats.deviationCount} 条</p>
              {stats.deviations.length === 0 ? null : (
                <ul className="hermod-knowledge-list" aria-label="最近偏离">
                  {stats.deviations.map((deviation) => (
                    <li
                      key={`${deviation.at}:${deviation.field}:${deviation.chosenOptionId}`}
                    >
                      <strong>
                        {deviation.stage} · {deviation.field}
                      </strong>
                      <span>
                        推荐 {deviation.recommendedOptionId} → 选择{' '}
                        {deviation.chosenOptionId}（{deviation.tier} 档）
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
