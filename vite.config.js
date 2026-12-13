import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          pdf: ['pdfmake', 'pdfmake/build/vfs_fonts'],
          excel: ['xlsx']
        }
      }
    }
  },
  server: { port: 5173 }
});