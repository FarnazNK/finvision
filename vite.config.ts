import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Babel plugin for styled-components is not used here; we rely on the runtime
// `displayName`-via-component-naming approach plus production minification.
// If desired, add `babel-plugin-styled-components` to enable SSR-friendly class
// names and component display names automatically.
export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/finvision/' : '/',
  plugins: [react()],
  define: {
    __FINVISION_DEV__: JSON.stringify(process.env.NODE_ENV !== 'production'),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    host: true,
  },
  // Its worker file is found relative to the package, so the dev server must not pre-bundle it.
  optimizeDeps: { exclude: ['@paddleocr/paddleocr-js'] },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          state: ['zustand', 'immer', 'zod'],
          charts: ['recharts'],
          three: ['three'],
        },
      },
    },
  },
});
