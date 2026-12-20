import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { defineConfig } from 'vite';
import svgr from "vite-plugin-svgr";
import tsconfigPaths from 'vite-tsconfig-paths';

const projectRoot = resolve(__dirname);

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:18018',
        changeOrigin: true,
      },
    },
  },
  plugins: [ svgr(), react(), tsconfigPaths({root: __dirname})],
  resolve: {
    alias: {
      $fonts: resolve('./src/vendor/fonts'),
      $assets: resolve('./src/assets'),
    }
  },
  build: {
    assetsInlineLimit: 0,
  },
  css: {
    preprocessorOptions: {
      scss: {
        loadPaths: [projectRoot],
        additionalData: `
          @use "src/scss/variables" as *;
          @use "src/scss/mixins";
        `,
      },
    }
  },
})
