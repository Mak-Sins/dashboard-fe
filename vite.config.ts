import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    host: '127.0.0.1',
    strictPort: true,
    proxy: {
      '/api/delivery/courier/snapshot': {
        target: 'http://127.0.0.1:8083',
        changeOrigin: true,
        rewrite: () => '/internal/v1/courier/snapshot',
      },
      '/api/delivery/dashboard/deliveries': {
        target: 'http://127.0.0.1:8083',
        changeOrigin: true,
        rewrite: () => '/internal/v1/dashboard/deliveries',
      },
      '/api/orders/online/recent': {
        target: 'http://127.0.0.1:8081',
        changeOrigin: true,
        rewrite: () => '/api/v1/orders/recent',
      },
      '/api/orders/in-store/recent': {
        target: 'http://127.0.0.1:8082',
        changeOrigin: true,
        rewrite: () => '/api/v1/orders/recent',
      },
    },
  },
  preview: {
    host: '127.0.0.1',
    strictPort: true,
  },
})
