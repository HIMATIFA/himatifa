import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('./', import.meta.url))

export default defineConfig({
    resolve: {
        alias: [
            { find: /^@\//, replacement: root },
            // `server-only` melempar error di luar React Server; di unit test aman di-stub.
            { find: /^server-only$/, replacement: `${root}tests/stubs/empty.ts` },
        ],
    },
    test: {
        environment: 'node',
        include: ['tests/**/*.test.ts'],
        testTimeout: 60_000,
        hookTimeout: 180_000,
    },
})
