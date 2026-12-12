import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { WordEntry } from './src/game/wordbank'

const wordChunkPrefix = '\0lingzhiji-wordbank:'

function wordChunks(): Plugin {
  return {
    name: 'lingzhiji-word-chunks',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) {
      const match = /^\.\.\/data\/words\/(cet[46])\.json$/.exec(source)
      return match ? wordChunkPrefix + match[1] : null
    },
    load(id) {
      if (!id.startsWith(wordChunkPrefix)) return null
      const lib = id.slice(wordChunkPrefix.length)
      const file = fileURLToPath(new URL(`./src/data/words/${lib}.json`, import.meta.url))
      this.addWatchFile(file)
      const entries: WordEntry[] = JSON.parse(readFileSync(file, 'utf8'))
      // 产物用位置索引共享组名，浏览器还原词条对象，源词库继续供工具与测试直接读取。
      const groups = [...new Set(entries.flatMap((entry) => entry.group))]
      const groupIndex = new Map(groups.map((group, index) => [group, index]))
      const rows = entries.map(({ word, phonetic, meaning, group }) =>
        [word, phonetic, meaning, group.map((name) => groupIndex.get(name))],
      )
      return `const groups = ${JSON.stringify(groups)};
export default ${JSON.stringify(rows)}.map(([word, phonetic, meaning, ids]) =>
  ({ word, phonetic, meaning, group: ids.map((id) => groups[id]) }));`
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), wordChunks()],
  // GitLab Pages 项目站点挂在子路径下（https://<user>.gitlab.io/lingzhiji/），
  // dev 与构建统一走该 base；public 资产的运行时引用见 src/assetUrl.ts。
  base: '/lingzhiji/',
  server: { port: 5173, strictPort: false },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.startsWith(wordChunkPrefix)) return `words-${id.slice(wordChunkPrefix.length)}`
        },
      },
    },
  },
})
