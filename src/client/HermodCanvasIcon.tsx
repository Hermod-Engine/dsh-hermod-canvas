import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import markUrl from './assets/hermod-mark.jpg'

/**
 * Sidebar glyph for the Hermod design panel.
 *
 * Uses the organization mark rather than a generic outline so the panel is
 * recognizable at rail width; the image is decorative because the panel label
 * already names it.
 */
export function HermodCanvasIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <img
      className="hermod-sidebar-mark"
      src={markUrl}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  )
}
