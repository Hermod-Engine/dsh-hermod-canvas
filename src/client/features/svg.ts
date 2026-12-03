/** Strip active content from a KiCad SVG before inlining it in the panel. */
export function sanitizeSchematicSvg(svg: string): string {
  const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = document.documentElement
  if (root === null || root.nodeName.toLowerCase() !== 'svg') return ''
  for (const element of root.querySelectorAll('script, foreignObject, iframe')) {
    element.remove()
  }
  for (const element of root.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name)
        continue
      }
      if (
        (name === 'href' || name === 'xlink:href') &&
        attribute.value.trim().toLowerCase().startsWith('javascript:')
      ) {
        element.removeAttribute(attribute.name)
      }
    }
  }
  return new XMLSerializer().serializeToString(root)
}

