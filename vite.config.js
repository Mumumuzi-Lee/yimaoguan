import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// GitHub Pages Project Pages 部署配置：
// 仓库名固定 yimaoguan，所以 base = '/yimaoguan/'
// outDir = 'docs' 对应 GitHub Pages 的 /docs 发布目录
export default defineConfig({
  plugins: [vue()],
  base: '/yimaoguan/',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
})
