import { useMemo, useRef, useState } from 'react'
import type { WorkspaceProjection } from '../api.js'
import { searchWorkspace, type WorkspaceSearchHit } from '../graph/search.js'

const KIND_LABELS: Record<WorkspaceSearchHit['kind'], string> = {
  node: '节点',
  edge: '连接',
}

/** Cmd/Ctrl+K workspace search over titles, selections, stages and actions. */
export function SearchPanel({
  projection,
  onSelect,
  onClose,
}: {
  projection: WorkspaceProjection | undefined
  onSelect: (hit: WorkspaceSearchHit) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement | null>(null)
  const results = useMemo(
    () => (projection === undefined ? [] : searchWorkspace(projection, query)),
    [projection, query],
  )
  const boundedActive = results.length === 0 ? 0 : Math.min(active, results.length - 1)

  const choose = (hit: WorkspaceSearchHit | undefined): void => {
    if (hit === undefined) return
    onSelect(hit)
    onClose()
  }

  return (
    <div className="hermod-search-backdrop" onMouseDown={onClose}>
      <section
        className="hermod-search-panel"
        role="dialog"
        aria-label="搜索工程图"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <input
            ref={input}
            autoFocus
            value={query}
            placeholder="搜索节点、选型 MPN、阶段、端口或下一动作…"
            aria-label="搜索工程图"
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                onClose()
                return
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((value) => (results.length === 0 ? 0 : (value + 1) % results.length))
                return
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((value) =>
                  results.length === 0 ? 0 : (value - 1 + results.length) % results.length,
                )
                return
              }
              if (event.key === 'Enter') choose(results[boundedActive])
            }}
          />
          <button type="button" className="hermod-button hermod-button--ghost" onClick={onClose}>
            关闭
          </button>
        </header>
        {query.trim() === '' ? (
          <p className="hermod-tree-hint">
            输入关键词定位节点或连接；↑↓ 选择，Enter 打开，Esc 关闭。
          </p>
        ) : results.length === 0 ? (
          <p className="hermod-tree-hint">没有匹配结果。</p>
        ) : (
          <ul className="hermod-search-results">
            {results.map((hit, index) => (
              <li key={`${hit.kind}:${hit.id}`}>
                <button
                  type="button"
                  data-active={index === boundedActive || undefined}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(hit)}
                >
                  <span className="hermod-search-kind">{KIND_LABELS[hit.kind]}</span>
                  <strong>{hit.title}</strong>
                  <small>{hit.detail}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
