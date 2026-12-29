import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [
    tsconfigPaths(),

    // Промежуточные декларации для API Extractor.
    dts({
      outDir: '.temp/types',
    }),
  ],

  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'PlanaraThree',
      formats: ['es', 'cjs'],

      fileName: (format) =>
        format === 'cjs' ? 'index.cjs' : 'index.es.js',
    },

    rollupOptions: {
      // Three.js устанавливается потребителем пакета
      external: (id) => /^three($|\/)/.test(id),
    },
  },
});
