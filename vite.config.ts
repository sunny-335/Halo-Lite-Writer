import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import Components from 'unplugin-vue-components/vite'
import { VantResolver } from '@vant/auto-import-resolver'
import { VitePWA } from 'vite-plugin-pwa'
import { version as appVersion } from './package.json'

export default defineConfig({
  // 把 package.json 的语义化版本号注入前端，页脚等处可直接展示。
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    vue(),
    Components({
      resolvers: [VantResolver()],
      dts: 'src/components.d.ts',
    }),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'pwa-icon.svg'],
      manifest: {
        name: 'HaloQuill',
        short_name: 'HaloQuill',
        description: '为 Halo 打造的一站式写作与发布工作台',
        lang: 'zh-CN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#18181b',
        background_color: '#fafafa',
        icons: [
          { src: '/pwa-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/pwa-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/halo-api\//, /^\/app-api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/halo-api/') || url.pathname.startsWith('/app-api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'halo-writer-images',
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/app-api': {
        target: 'http://127.0.0.1:8787',
      },
      // 本地开发时把 /halo-api 反代到真实 Halo（剥离前缀）。
      // 通过环境变量 HALO_PROXY_TARGET 指定，例如 https://blog.example.com，
      // 避免把个人站点地址写进仓库。未设置时不启用该代理。
      ...(process.env.HALO_PROXY_TARGET
        ? {
            '/halo-api': {
              target: process.env.HALO_PROXY_TARGET,
              changeOrigin: true,
              secure: true,
              rewrite: (path: string) => path.replace(/^\/halo-api/, ''),
            },
          }
        : {}),
    },
  },
})
