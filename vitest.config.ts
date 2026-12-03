import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: [
      {
        // The slot runtime only needs the empty snapshot seeds from these two
        // UI packages; their full client entries pull the editor/markdown
        // closure, which this component suite does not exercise.
        find: '@deepseek-ai/dsh-client-ui-conversation/client',
        replacement: new URL('./tests/client/stubs/conversation.ts', import.meta.url).pathname,
      },
      {
        find: '@deepseek-ai/dsh-client-ui-chat/client',
        replacement: new URL('./tests/client/stubs/chat.ts', import.meta.url).pathname,
      },
      {
        // Published `/client` entries are module-loader bundles that expect the
        // DSH web loader. The test runtime mounts the same production code from
        // source, so point every DSH client entry at its source module.
        find: /^@deepseek-ai\/([^/]+)\/client$/,
        replacement: '@deepseek-ai/$1/src/client/index.ts',
      },
    ],
  },
  test: {
    setupFiles: ['./tests/client/setup.ts'],
    server: {
      deps: {
        inline: [/@deepseek-ai\//],
      },
    },
  },
})
