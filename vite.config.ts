import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'precompress-assets',
      apply: 'build',
      async writeBundle({ dir }, bundle) {
        if (!dir) return;
        // Vite replaces dynamic import placeholders at the end of generateBundle.
        for (const asset of Object.values(bundle)) {
          if (!/\.(js|css)$/.test(asset.fileName)) continue;
          const source = asset.type === 'chunk' ? asset.code : asset.source;
          if (source.length < 1024) continue;
          const file = path.join(dir, asset.fileName);
          const br = brotliCompressSync(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } });
          await Promise.all([writeFile(file + '.br', br), writeFile(file + '.gz', gzipSync(source))]);
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
      '@shared': path.resolve(process.cwd(), 'shared'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist/web',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          motion: ['motion/react'],
          controls: ['vaul', '@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu'],
        },
      },
    },
  },
});
