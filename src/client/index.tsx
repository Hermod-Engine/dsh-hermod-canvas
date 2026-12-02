import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { HermodCanvas } from './HermodCanvas.js'
import { HermodCanvasIcon } from './HermodCanvasIcon.js'

export const name = 'hermod-canvas'
export const inject = ['slots']

/** The main-panel key; the sidebar list id addresses the same value. */
const PANEL_ID = 'hermod-canvas' as MainPanelId

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: PANEL_ID,
      },
      HermodCanvas,
    ),
  )

  ctx.slots.inject('sidebar.panellist', () =>
    ctx.slots.register(
      {
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 40,
        label: () => 'Hermod',
      },
      HermodCanvasIcon,
    ),
  )
}
