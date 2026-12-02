import type { Context } from '@deepseek-ai/cordis'
import type { ClientConnectionRpc } from '@deepseek-ai/dsh-client-connection/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { UiWorkspace } from '@deepseek-ai/dsh-client-ui-workspace/client'
import { createCanvasApi, type CanvasPanelInjected } from './api.js'
import { HermodCanvas } from './HermodCanvas.js'
import { HermodCanvasIcon } from './HermodCanvasIcon.js'

export const name = 'hermod-canvas'
export const inject = ['slots', 'connection', 'uiWorkspace']

/** The main-panel key; the sidebar list id addresses the same value. */
const PANEL_ID = 'hermod-canvas' as MainPanelId

export function apply(ctx: Context): void {
  const connection = (ctx as unknown as { connection?: { rpc?: ClientConnectionRpc } })
    .connection
  const workspace = (ctx as unknown as { uiWorkspace?: UiWorkspace }).uiWorkspace
  if (connection?.rpc === undefined) return

  const api = createCanvasApi(connection.rpc)
  const openRevisionSession = (prompt: string): void => {
    workspace?.startSession(undefined, { prompt, whenDraftExists: 'append' })
  }

  ctx.slots.inject('main', () =>
    ctx.slots.register(
      {
        name: 'main',
        key: PANEL_ID,
        inject: (): CanvasPanelInjected => ({ api, openRevisionSession }),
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
