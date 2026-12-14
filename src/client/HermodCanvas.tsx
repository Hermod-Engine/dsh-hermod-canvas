import { useEffect, useRef, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  CanvasCandidate,
  CanvasCandidateOutcome,
  CanvasListItem,
  CanvasPanelInjected,
  CanvasSnapshot,
  DesignCardStatus,
  SelectionConstraint,
  UpgradeProposal,
} from './api.js'
import { GraphWorkspace } from './workspace/GraphWorkspace.js'
import { HermodMark } from './Brand.js'
import type { Requirement } from './features/proposal/requirement.js'
import { requirementPatch } from './features/proposal/requirement.js'

export { sanitizeSchematicSvg } from './features/svg.js'

/**
 * Load the canvas and own the shared mutation handlers. All presentation now
 * lives in the graph workspace: stages are a lens, evidence opens inline
 * views, and every mutation returns the authoritative snapshot.
 */
export function HermodCanvas(
  props: PropsRuntime<'main'> & InjectFace<CanvasPanelInjected>,
) {
  const { api, openRevisionSession } = props
  const [canvas, setCanvas] = useState<CanvasSnapshot | undefined>(undefined)
  const [canvases, setCanvases] = useState<CanvasListItem[]>([])
  const [selectionTypes, setSelectionTypes] = useState<
    Awaited<ReturnType<CanvasPanelInjected['api']['selectionTypes']>>
  >([])
  const [upgradesByCase, setUpgradesByCase] = useState<Record<string, UpgradeProposal[]>>({})
  const [upgradeBusy, setUpgradeBusy] = useState<string | undefined>(undefined)
  const [selectionBusy, setSelectionBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>(undefined)
  const [note, setNote] = useState<string | undefined>(undefined)
  const canvasRevisionRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    void (async () => {
      try {
        const list = await api.list(controller.signal)
        let preferred: string | undefined
        try {
          preferred = window.localStorage.getItem('hermod-canvas-id') ?? undefined
        } catch {
          preferred = undefined
        }
        const target = list.find((entry) => entry.id === preferred) ?? list[0]
        const loaded =
          target === undefined ? undefined : await api.get(target.id, controller.signal)
        if (controller.signal.aborted) return
        setCanvases(list)
        canvasRevisionRef.current = loaded?.revision
        setCanvas(loaded)
        setError(undefined)
      } catch (failure: unknown) {
        if (controller.signal.aborted) return
        setError(failure instanceof Error ? failure.message : String(failure))
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [api])

  useEffect(() => {
    if (canvas === undefined) return
    try {
      window.localStorage.setItem('hermod-canvas-id', canvas.id)
    } catch {
      // Private mode or blocked storage: remembering the canvas is best-effort.
    }
  }, [canvas?.id])

  useEffect(() => {
    if (canvas === undefined) return
    let cancelled = false
    void api
      .list()
      .then((list) => {
        if (!cancelled) setCanvases(list)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [api, canvas?.id, canvas?.revision])

  useEffect(() => {
    canvasRevisionRef.current = canvas?.revision
  }, [canvas?.revision])

  // Single-identity collaboration: subscribe to server-pushed revisions over
  // SSE and adopt writes committed by another browser session. Servers without
  // the stream endpoint fall back to the `canvas.watch` long poll. Best-effort;
  // offline keeps local state and retries after a short delay.
  useEffect(() => {
    if (canvas === undefined) return
    const canvasId = canvas.id
    const controller = new AbortController()
    let cancelled = false
    const sleep = (ms: number): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, ms))
    const refreshList = async (): Promise<void> => {
      try {
        const list = await api.list(controller.signal)
        if (!cancelled) setCanvases(list)
      } catch {
        // The switcher list is refreshed opportunistically; keep watching.
      }
    }
    const adopt = async (revision: number): Promise<void> => {
      const current = canvasRevisionRef.current
      if (current !== undefined && revision <= current) return
      const latest = await api.get(canvasId, controller.signal)
      if (cancelled) return
      if (canvasRevisionRef.current !== undefined && latest.revision <= canvasRevisionRef.current) {
        return
      }
      canvasRevisionRef.current = latest.revision
      setCanvas(latest)
      setError(undefined)
      setNote(`检测到其他会话更新，已同步到 r${latest.revision}。`)
      await refreshList()
    }
    const pollLoop = async (): Promise<void> => {
      while (!cancelled) {
        const since = canvasRevisionRef.current
        if (since === undefined) return
        try {
          const result = await api.watch(canvasId, since, controller.signal)
          if (cancelled) return
          if (result.changed && result.revision !== canvasRevisionRef.current) {
            await adopt(result.revision)
          } else if (!result.changed) {
            await refreshList()
            await sleep(250)
          }
        } catch {
          if (cancelled || controller.signal.aborted) return
          await sleep(2000)
        }
      }
    }
    const streamLoop = async (): Promise<void> => {
      while (!cancelled) {
        const since = canvasRevisionRef.current
        if (since === undefined) return
        let pending: Promise<void> = Promise.resolve()
        try {
          const outcome = await api.watchEvents(
            canvasId,
            since,
            (result) => {
              pending = pending
                .then(() => adopt(result.revision))
                .catch(() => undefined)
            },
            controller.signal,
          )
          await pending
          if (cancelled) return
          if (outcome === 'unsupported') {
            await pollLoop()
            return
          }
          await refreshList()
        } catch {
          if (cancelled || controller.signal.aborted) return
        }
        await sleep(2000)
      }
    }
    void streamLoop()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [api, canvas?.id])

  useEffect(() => {
    const controller = new AbortController()
    void api
      .selectionTypes(controller.signal)
      .then((types) => {
        if (!controller.signal.aborted) setSelectionTypes(types)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [api])

  useEffect(() => {
    const current = canvas
    if (current === undefined) return
    let cancelled = false
    for (const entry of current.debugCases ?? []) {
      if (entry.status !== 'confirmed' || upgradesByCase[entry.id] !== undefined) continue
      void api
        .debugUpgrades(current.id, entry.id)
        .then((list) => {
          if (cancelled) return
          setUpgradesByCase((previous) =>
            previous[entry.id] === undefined ? { ...previous, [entry.id]: list } : previous,
          )
        })
        .catch(() => undefined)
    }
    return () => {
      cancelled = true
    }
  }, [api, canvas, upgradesByCase])

  const applyCanvas = (next: CanvasSnapshot): void => {
    canvasRevisionRef.current = next.revision
    setCanvas(next)
    setError(undefined)
  }

  const failureMessage = (failure: unknown): string =>
    failure instanceof Error ? failure.message : String(failure)

  const openCanvas = (canvasId: string): void => {
    if (canvasId === '' || canvas?.id === canvasId) return
    setLoading(true)
    void (async () => {
      try {
        const loaded = await api.get(canvasId)
        applyCanvas(loaded)
        setNote(undefined)
      } catch (failure) {
        setError(failureMessage(failure))
      } finally {
        setLoading(false)
      }
    })()
  }

  const createCanvas = (): void => {
    void (async () => {
      try {
        const created = await api.open({ stage: 'proposal' })
        applyCanvas(created)
        setNote('已新建空白画布；填写需求后生成工程建议树。')
      } catch (failure) {
        setError(failureMessage(failure))
      }
    })()
  }

  const runMutation = async (
    action: () => Promise<CanvasSnapshot>,
    message: string,
  ): Promise<void> => {
    setSelectionBusy(true)
    try {
      applyCanvas(await action())
      setNote(message)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setSelectionBusy(false)
    }
  }

  const createProposal = async (requirement: Requirement): Promise<void> => {
    const created = await api.open({
      ...(canvas === undefined ? {} : { canvasId: canvas.id }),
      stage: 'proposal',
      contract: requirementPatch(requirement),
    })
    applyCanvas(created)
    const tree = await api.proposeTree(created.id, undefined, created.revision)
    applyCanvas(tree)
    setNote('提案与工程建议树已生成。')
  }

  const proposeTree = async (): Promise<void> => {
    if (canvas === undefined) return
    applyCanvas(await api.proposeTree(canvas.id))
    setNote('工程建议树已生成。')
  }

  const setTreeCardStatus = (cardId: string, status: DesignCardStatus): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.setTreeCardStatus(canvas.id, cardId, status, canvas.revision),
      '卡片状态已更新。',
    )
  }

  const setTreeSelectionType = (cardId: string, selectionType: string): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.setTreeCardSelectionType(canvas.id, cardId, selectionType, canvas.revision),
      `选型类型已更新为 ${selectionType}。`,
    )
  }

  const searchCandidates = async (
    cardId: string,
    text?: string,
  ): Promise<CanvasCandidateOutcome> => {
    if (canvas === undefined) throw new Error('尚未创建画布。')
    return await api.selectionCandidates(canvas.id, {
      cardId,
      ...(text === undefined || text.trim() === '' ? {} : { text }),
    })
  }

  const bindCandidate = (cardId: string, candidate: CanvasCandidate, quantity: number): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.bindSelection(canvas.id, cardId, candidate, quantity, undefined, canvas.revision),
      `已绑定主选型 ${candidate.mpn}（数量 ${quantity}）。`,
    )
  }

  const addCandidateAlternate = (cardId: string, candidate: CanvasCandidate): void => {
    if (canvas === undefined) return
    void runMutation(
      () =>
        api.addAlternate(
          canvas.id,
          cardId,
          candidate,
          '用户确认的替代料',
          canvas.revision,
        ),
      `已添加替代料 ${candidate.mpn}。`,
    )
  }

  const removeCandidateAlternate = (cardId: string, mpn: string): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.removeAlternate(canvas.id, cardId, mpn, canvas.revision),
      `已移除替代料 ${mpn}。`,
    )
  }

  const promoteCandidateAlternate = (cardId: string, mpn: string): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.promoteAlternate(canvas.id, cardId, mpn, canvas.revision),
      `已将替代料 ${mpn} 设为主选型。`,
    )
  }

  const setSelectionLock = (cardId: string, locked: boolean): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.setSelectionLock(canvas.id, cardId, locked, canvas.revision),
      locked ? '主选型已锁定。' : '主选型已解锁。',
    )
  }

  const setSelectionConstraints = (
    cardId: string,
    constraints: SelectionConstraint[],
  ): void => {
    if (canvas === undefined) return
    void runMutation(
      () => api.setSelectionConstraints(canvas.id, cardId, constraints, canvas.revision),
      `选型约束已更新（${constraints.length} 条）。`,
    )
  }

  const undoSelectionReview = (cardId: string, decisionId: string): void => {
    if (canvas === undefined) return
    setSelectionBusy(true)
    void (async () => {
      try {
        const outcome = await api.undoSelectionReview(
          canvas.id,
          cardId,
          decisionId,
          canvas.revision,
        )
        applyCanvas(outcome.snapshot)
        setNote(`已撤销选型复核切换，恢复主选型 ${outcome.restoredMpn}。`)
      } catch (failure) {
        setError(failureMessage(failure))
      } finally {
        setSelectionBusy(false)
      }
    })()
  }

  const reportDebug = (symptom: string): void => {
    if (canvas === undefined) return
    void (async () => {
      try {
        const result = await api.reportDebug(canvas.id, symptom, canvas.revision)
        applyCanvas(result.snapshot)
        setNote('症状已定位；候选卡片与建议已更新。')
      } catch (failure) {
        setError(failureMessage(failure))
      }
    })()
  }

  const confirmDebug = (
    caseId: string,
    suggestionId: string,
    evidence: string,
    passed: boolean,
  ): void => {
    if (canvas === undefined) return
    void (async () => {
      try {
        const result = await api.confirmDebugSuggestion(
          canvas.id,
          caseId,
          suggestionId,
          evidence,
          passed,
          canvas.revision,
        )
        applyCanvas(result.snapshot)
      } catch (failure) {
        setError(failureMessage(failure))
      }
    })()
  }

  const resolveDebug = (
    caseId: string,
    resolution: 'passed' | 'failed',
    evidence: string,
  ): void => {
    if (canvas === undefined) return
    void (async () => {
      try {
        const result = await api.resolveDebugCase(
          canvas.id,
          caseId,
          resolution,
          evidence,
          canvas.revision,
        )
        applyCanvas(result.snapshot)
      } catch (failure) {
        setError(failureMessage(failure))
      }
    })()
  }

  const applyUpgrades = (caseId: string, upgradeIds: string[]): void => {
    if (canvas === undefined) return
    setUpgradeBusy(caseId)
    void (async () => {
      try {
        const result = await api.applyDebugUpgrades(
          canvas.id,
          caseId,
          upgradeIds,
          canvas.revision,
        )
        applyCanvas(result.snapshot)
        setNote(`已生成 ${result.decisionNodes.length} 个升级决策节点。`)
      } catch (failure) {
        setError(failureMessage(failure))
      } finally {
        setUpgradeBusy(undefined)
      }
    })()
  }

  const submitRevision = (text: string): void => {
    if (canvas === undefined || text.trim() === '') return
    openRevisionSession(
      `请在 Hermod 画布 ${canvas.id}（revision ${canvas.revision}）上执行提案修订：${text.trim()}。先读取画布，再用 hermod_revise_proposal 提交结构化 patch；若信息不足，生成 CCS 决策节点而不是猜测。`,
    )
    setNote('已打开对话并预填修改请求；Agent 完成修订后点“刷新工程图”查看 diff 结果。')
  }

  return (
    <div className="hermod-canvas">
      <header className="hermod-header">
        <div className="hermod-title">
          <HermodMark size={34} />
          <div className="hermod-title-copy">
            <strong>Hermod 设计画布</strong>
            <span className="hermod-subtitle">
              机械电子产品设计 Copilot
              {canvas === undefined
                ? ' · 尚未创建提案'
                : ` · ${canvas.id} · r${canvas.revision}`}
            </span>
          </div>
        </div>
        <div className="hermod-header-actions">
          <span className="hermod-header-state" data-state={canvas?.state ?? 'Draft'}>
            {canvas?.state ?? 'Draft'}
          </span>
        </div>
      </header>

      {error === undefined ? null : <p className="hermod-banner">{error}</p>}
      {note === undefined ? null : <p className="hermod-note">{note}</p>}

      <GraphWorkspace
        canvas={canvas}
        api={api}
        bootLoading={loading}
        canvases={canvases}
        onCanvas={applyCanvas}
        onOpenCanvas={openCanvas}
        onNewCanvas={createCanvas}
        onPropose={proposeTree}
        onCreateProposal={createProposal}
        onRevisionSession={(text) => submitRevision(text)}
        selectionController={{
          types: selectionTypes,
          busy: selectionBusy,
          onType: (cardId, type) => setTreeSelectionType(cardId, type),
          onSearch: searchCandidates,
          onBind: (cardId, candidate, quantity) => bindCandidate(cardId, candidate, quantity),
          onAlternate: (cardId, candidate) => addCandidateAlternate(cardId, candidate),
          onRemoveAlternate: (cardId, mpn) => removeCandidateAlternate(cardId, mpn),
          onPromoteAlternate: (cardId, mpn) => promoteCandidateAlternate(cardId, mpn),
          onLock: (cardId, locked) => setSelectionLock(cardId, locked),
          onConstraints: (cardId, constraints) =>
            setSelectionConstraints(cardId, constraints),
          onUndoReview: (cardId, decisionId) =>
            undoSelectionReview(cardId, decisionId),
        }}
        debug={{
          upgradesByCase,
          upgradeBusy,
          onReport: reportDebug,
          onConfirm: confirmDebug,
          onResolve: resolveDebug,
          onApplyUpgrades: applyUpgrades,
        }}
      />
    </div>
  )
}
