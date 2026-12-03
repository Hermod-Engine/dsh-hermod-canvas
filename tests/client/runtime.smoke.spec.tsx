// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'

describe('dsh client test runtime', () => {
  it('assembles the production slot runtime', async () => {
    console.log('globals', typeof globalThis.localStorage, typeof globalThis.localStorage?.clear, typeof window.localStorage?.clear)
    const runtime = await SlotTestRuntime.create()
    expect(runtime.ctx.slots).toBeDefined()
    await runtime.dispose()
  })
})
