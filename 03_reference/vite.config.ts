import { defineConfig } from 'vite';

// 03_reference 是题包参考成品的根目录；输入素材目录 02_input/params 作为静态资源根，
// 页面以绝对路径 /cases.csv /sweep.csv /stimulus.csv /solver.json 读取，不复制副本。
export default defineConfig({
  publicDir: '../02_input/params',
  server: { port: 5190, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4173, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        main: 'index.html',
      },
    },
  },
});
