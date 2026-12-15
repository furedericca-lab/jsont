import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  optimizeDeps: {
    // Workers and panels are lazy; do not trigger a full dev-page reload when
    // the first query discovers a new third-party module.
    noDiscovery: true,
    include: [
      'react',
      'react-dom/client',
      'react/jsx-dev-runtime',
      'jsonc-parser',
      '@codemirror/autocomplete',
      '@codemirror/commands',
      '@codemirror/search',
      '@codemirror/lang-json',
      '@codemirror/language',
      '@codemirror/state',
      '@codemirror/view',
      '@codemirror/lint',
      '@lezer/highlight',
      '@cfworker/json-schema',
      '@jmespath-community/jmespath',
      'jsonpath-plus',
      'jq-wasm',
      'quickjs-emscripten-core',
      '@jitl/quickjs-wasmfile-release-sync',
    ],
  },
  build: {
    rollupOptions: {
      input: {
        workbench: resolve('index.html'),
        embed: resolve('embed/index.html'),
      },
    },
  },
})
