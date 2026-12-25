import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 実行に使う WASM は IMG.LY の CDN から取得されるため、WASM を同梱しない CPU 版を使う。
// 既定のままだと、使われない十数MB以上の WASM が dist に出力される。
const ortWasm = fileURLToPath(
  new URL('./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url),
)

export default defineConfig({
  // GitHub Pages のサブパスでもそのまま動くよう、相対パスで出力する
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [{ find: /^onnxruntime-web(\/webgpu)?$/, replacement: ortWasm }],
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@imgly/background-removal'] },
})
