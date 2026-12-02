import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'

/**
 * Sidebar glyph for the Hermod design panel.
 * @param props - the sidebar icon share.
 * @returns a decorative hexagonal mark sized by the sidebar.
 */
export function HermodCanvasIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5 20.5 7v10L12 21.5 3.5 17V7L12 2.5Z" />
      <path d="M8.5 8.5v7M15.5 8.5v7M8.5 12h7" strokeLinecap="round" />
    </svg>
  )
}
