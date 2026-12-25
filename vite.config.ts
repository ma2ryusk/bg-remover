import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import JSZip from 'jszip'
import { defineConfig, type Plugin } from 'vite'

// 実行に使う WASM は IMG.LY の CDN から取得されるため、WASM を同梱しない CPU 版を使う。
// 既定のままだと、使われない十数MB以上の WASM が dist に出力される。
const ortWasm = fileURLToPath(
  new URL('./node_modules/onnxruntime-web/dist/ort.wasm.min.mjs', import.meta.url),
)

const DIRS = ['.github', 'public', 'src']
const SOURCES = [
  ...DIRS,
  '.gitignore',
  'LICENSE.md',
  'README.md',
  'SPEC.md',
  'index.html',
  'package-lock.json',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
]

/** AGPL-3.0 で必要なソースコードの提供を、サイト内のZIPで行う */
function sourceArchive(): Plugin {
  return {
    name: 'source-archive',
    apply: 'build',
    async generateBundle() {
      const root = new URL('./', import.meta.url)
      const zip = new JSZip()
      for (const entry of SOURCES) {
        const files = DIRS.includes(entry) ? await list(root, entry) : [entry]
        for (const file of files) zip.file(file, await readFile(new URL(file, root)))
      }
      this.emitFile({
        type: 'asset',
        fileName: 'source.zip',
        source: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
      })
      this.emitFile({
        type: 'asset',
        fileName: 'license.txt',
        source: await readFile(new URL('LICENSE.md', root)),
      })
    },
  }
}

async function list(root: URL, dir: string) {
  const entries = await readdir(new URL(dir, root), { recursive: true, withFileTypes: true })
  const base = fileURLToPath(root)
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`.slice(base.length).replaceAll('\\', '/'))
}

export default defineConfig({
  // GitHub Pages のサブパスでもそのまま動くよう、相対パスで出力する
  base: './',
  plugins: [react(), tailwindcss(), sourceArchive()],
  resolve: {
    alias: [{ find: /^onnxruntime-web(\/webgpu)?$/, replacement: ortWasm }],
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@imgly/background-removal'] },
})
