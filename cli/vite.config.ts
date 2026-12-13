// Bundles the library and the CLI (and the engines they share with the website) into Node files.
// Only qpdf-wasm stays external, as in mcp/: npm installs it and its .wasm file.
import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

const external = [...Object.keys(pkg.dependencies), ...builtinModules];

export default defineConfig({
  ssr: { noExternal: true },
  define: { 'process.env.FIZZDOC_VERSION': JSON.stringify(pkg.version) },
  build: {
    ssr: true,
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node20',
    minify: false,
    rollupOptions: {
      input: { index: 'src/index.ts', cli: 'src/cli.ts' },
      external: (id) => id.startsWith('node:') || external.some((name) => id === name || id.startsWith(`${name}/`)),
      output: { entryFileNames: '[name].js', banner: (chunk) => (chunk.name === 'cli' ? '#!/usr/bin/env node' : '') },
    },
  },
});
