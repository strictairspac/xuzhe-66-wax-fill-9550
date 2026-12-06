import { build } from 'vite'
import { fileURLToPath } from 'node:url'

await build({
  configFile: false,
  logLevel: 'silent',
  build: {
    lib: { entry: fileURLToPath(new URL('./flow.test.ts', import.meta.url)), formats: ['es'], fileName: () => 'flow.test.mjs' },
    outDir: fileURLToPath(new URL('../.test-build', import.meta.url)),
    emptyOutDir: true,
  },
})
console.log('bundled')
