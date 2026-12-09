import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import viteCompression from 'vite-plugin-compression';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

// 构建分析模式：ANALYZE=true npm run build 生成 dist/stats.html
const isAnalyze = process.env.ANALYZE === 'true';

export default defineConfig(async ({ mode }) => ({
  // CDN 部署：通过 VITE_CDN_URL 环境变量指定静态资源前缀
  base: process.env.VITE_CDN_URL || '/',
  plugins: [
    vue(),
    // PWA 离线支持（Service Worker + 预缓存）
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png', 'manifest.webmanifest'],
      manifest: false, // 使用 public/manifest.webmanifest
      workbox: {
        // 预缓存应用 shell 资源（内容哈希文件名，安全）
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: [
          'stats.html',
          // 重包不进首访预缓存：three-vendor 与对战房间 chunk（gzip 合计约 170KB，
          // 具体体积以每次 build 输出为准，别在注释里写死会漂移的数值）。
          // 首次打开时省下这部分带宽给当前要玩的游戏，
          // 改由下面的 runtimeCaching 在真正进入 3D / 对战后再落盘（第二次起离线可用）
          'assets/js/three-vendor-*.js',
          'assets/js/room-*.js',
        ],
        // 重包运行时缓存：第一次用到后写盘，之后离线也能进
        runtimeCaching: [
          {
            urlPattern: /\/assets\/js\/(?:three-vendor|room)-[^/]+\.js$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'heavy-chunks',
              expiration: {
                maxEntries: 6,
                maxAgeSeconds: 30 * 24 * 60 * 60,
              },
            },
          },
        ],
        // 离线回退页
        navigateFallback: '/offline.html',
        // API 一律直连不缓存：接口多为鉴权+个人数据，SW 缓存有一致性/隐私风险
        // （离线时页面能打开、数据走前端本地兜底即可）
        navigateFallbackDenylist: [/^\/api\//, /^\/ws$/],
      },
    }),
    // gzip 预压缩（>1KB 的文件生成 .gz）
    viteCompression({ algorithm: 'gzip', ext: '.gz', threshold: 1024 }),
    // brotli 预压缩（>1KB 的文件生成 .br）
    viteCompression({ algorithm: 'brotliCompress', ext: '.br', threshold: 1024 }),
    // 构建产物分析（仅 ANALYZE=true 时生成 stats.html）
    ...(isAnalyze
      ? [
          (await import('rollup-plugin-visualizer')).default({
            open: false,
            filename: 'dist/stats.html',
            gzipSize: true,
            brotliSize: true,
          }),
        ]
      : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      // shared 包 package.json 的 main 指向 dist/index.js 但从未构建过 dist——
      // 应用代码目前全是 type-only 导入（编译期擦除）才没炸；别名直接吃 TS 源码，
      // 与 vitest.config 行为一致，未来 value-import（如 GAME_TYPES）不再踩雷
      '@children-games/shared': path.resolve(__dirname, '../packages/shared/src'),
    },
  },
  // 生产构建移除 console 和 debugger
  esbuild: {
    drop: ['console', 'debugger'],
  },
  server: {
    port: 8080,
    // 开发环境安全头（生产环境在 Nginx/CDN 层配置）
    headers: {
      // 防止点击劫持
      'X-Frame-Options': 'DENY',
      // 防止 MIME 类型嗅探
      'X-Content-Type-Options': 'nosniff',
      // 控制引用信息泄露
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      // 限制浏览器功能（允许同源脚本、内联样式、图片等）
      // 注意：生产环境 CSP 应在 Nginx/CDN 层配置，更灵活
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws: wss: http: https:; font-src 'self' data:; media-src 'self' blob:;",
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3002',
        changeOrigin: true,
      },
      // 对战房间 WebSocket
      '/ws': {
        target: 'http://localhost:3002',
        ws: true,
        changeOrigin: true,
      },
    },
  },
  build: {
    chunkSizeWarningLimit: 600,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          // Vue 核心生态
          'vue-vendor': ['vue', 'vue-router', 'pinia'],
          // Three.js 单独打包（体积大，仅在 3D 页面加载；实际大小见 build 输出）
          'three-vendor': ['three'],
        },
        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          const ext = path.extname(assetInfo.name || '').slice(1);
          return `assets/${ext || 'other'}/[name]-[hash].[ext]`;
        },
      },
    },
  },
}));
