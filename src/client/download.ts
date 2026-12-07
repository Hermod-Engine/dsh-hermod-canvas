/** Save local text (diagnostics JSON, BOM CSV) through the browser. */
export function downloadText(
  filename: string,
  text: string,
  mime = 'application/json',
): boolean {
  if (typeof URL.createObjectURL !== 'function') return false
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
  return true
}
