// 构建后补文件：vite build 的 emptyOutDir 会清空 docs/，
// 但 GitHub Pages 需要 .nojekyll 跳过 Jekyll 处理。
// 用原生 node 脚本补齐，不引任何依赖。
import { writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const DOCS = 'docs'

if (!existsSync(DOCS)) {
  console.error('[postbuild] 找不到 docs/，构建似乎失败了')
  process.exit(1)
}
mkdirSync(DOCS, { recursive: true })

writeFileSync(join(DOCS, '.nojekyll'), '')

console.log('[postbuild] docs/.nojekyll 已写入')
