import { defineConfig } from '@playwright/test';

// 两个 project 跑同一套 18 条用例：
//   main → 参考成品（03_reference/index.html，Canvas 2D）
//   alt1 → 等价实现（03_reference/alt1/index.html，稀疏三元组 + 主元 LU + SVG）
// baseURL 末尾斜杠不可省：用例里 page.goto('index.html') 相对解析。
//
// 注意：webServer 必须用本地 node_modules 里的 vite，不要用 npx ——
// 本机 npx 对外部包不可用（"This is not the tsc command you are looking for"）。
export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    headless: true,
    // 面板 320 + 主画布 960 + 边距，视口窄于 1360 会触发横向滚动（V1 会失败）
    viewport: { width: 1440, height: 900 },
    actionTimeout: 15_000,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  webServer: {
    command: './node_modules/.bin/vite preview --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: true,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
  projects: [
    { name: 'main', use: { baseURL: 'http://127.0.0.1:4173/' } },
    {
      name: 'alt1',
      use: { baseURL: 'http://127.0.0.1:4173/alt1/' },
      outputDir: './test-results/alt1',
    },
  ],
});
