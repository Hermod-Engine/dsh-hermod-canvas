import markUrl from './assets/hermod-mark.jpg'

/**
 * The organization mark used as the brand anchor in the workspace chrome.
 *
 * The source is the GitHub organization logo, resized to keep the client
 * bundle small. It is decorative: the adjacent wordmark carries the name.
 */
export function HermodMark({
  size = 30,
  className,
}: {
  size?: number
  className?: string
}) {
  return (
    <img
      className={className === undefined ? 'hermod-mark-image' : `hermod-mark-image ${className}`}
      src={markUrl}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
    />
  )
}
