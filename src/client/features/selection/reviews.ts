import type { SelectionReviewRecord, WorkspaceNode } from '../../api.js'

export interface UndoableReviewSummary {
  cardId: string
  cardTitle: string
  decisionId: string
  previousMpn: string
  selectedMpn: string
}

export function reviewLabel(record: SelectionReviewRecord): string {
  if (record.choice === 'keep') {
    return `保留 ${record.selectedMpn ?? record.previousMpn ?? '主选型'}`
  }
  if (record.choice === 'switch') {
    return `${record.previousMpn ?? '?'} → ${record.selectedMpn ?? '?'}`
  }
  if (record.choice === 'undo') {
    return `撤销切换：${record.selectedMpn ?? '?'}`
  }
  if (record.choice === 'sync') {
    return `跨画布回放：${record.previousMpn ?? '?'} → ${record.selectedMpn ?? '?'}`
  }
  if (record.choice === 'defer') return '暂缓复核'
  return '自由方案'
}

export function reviewTime(value: string): string {
  return value.replace('T', ' ').slice(0, 19)
}

/** Latest switch that still determines the card's current primary selection. */
export function latestSwitchReview(
  reviews: SelectionReviewRecord[],
  currentMpn: string | undefined,
): SelectionReviewRecord | undefined {
  if (currentMpn === undefined) return undefined
  for (let index = reviews.length - 1; index >= 0; index -= 1) {
    const record = reviews[index]!
    if (record.choice !== 'switch') continue
    const undone = reviews.some(
      (later) =>
        later.choice === 'undo' && later.undoesDecisionId === record.decisionId,
    )
    if (undone) continue
    return record.selectedMpn === currentMpn ? record : undefined
  }
  return undefined
}

/** Collect unlocked switches that the dock can roll back in one batch. */
export function undoableReviewCards(
  nodes: readonly WorkspaceNode[],
): UndoableReviewSummary[] {
  const result: UndoableReviewSummary[] = []
  for (const node of nodes) {
    if (node.cardId === undefined || node.selection === undefined) continue
    if (node.selection.locked) continue
    const record = latestSwitchReview(
      node.selectionReviews ?? [],
      node.selection.mpn,
    )
    if (
      record === undefined ||
      record.previousMpn === undefined ||
      record.selectedMpn === undefined
    ) {
      continue
    }
    result.push({
      cardId: node.cardId,
      cardTitle: node.title,
      decisionId: record.decisionId,
      previousMpn: record.previousMpn,
      selectedMpn: record.selectedMpn,
    })
  }
  return result
}
