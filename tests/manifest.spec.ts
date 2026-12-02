import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const manifest = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as {
  name: string
  exports: Record<string, unknown>
  dsh?: { client?: { platform?: string } }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

describe('hermod canvas package manifest', () => {
  it('declares a browser client half', () => {
    expect(manifest.name).toBe('dsh-hermod-canvas')
    expect(manifest.dsh?.client?.platform).toBe('web')
    expect(manifest.exports['./client']).toBeDefined()
  })

  it('ships the host face and the client bundle', () => {
    expect(manifest.exports['.']).toBeDefined()
    expect(manifest.exports['./client']).toBeDefined()
  })

  it('pins DSH platform packages and never uses floating specs', () => {
    for (const [name, spec] of Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    })) {
      if (!name.startsWith('@deepseek-ai/')) continue
      expect(spec, `${name} must not float`).not.toMatch(/^(latest|\*|workspace:)/)
      expect(spec, `${name} must name a version`).toMatch(/\d+\.\d+\.\d+/)
    }
  })
})
