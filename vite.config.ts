import { defineConfig } from 'vite';

// base: './' — VK Mini Apps hosting serves the build from a hashed sub-path,
// so every asset URL must be relative.
export default defineConfig({
  base: './',
  build: {
    outDir: 'build',
    assetsInlineLimit: 4096,
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
  },
  server: { host: true },
});
