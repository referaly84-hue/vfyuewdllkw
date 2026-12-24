import tailwindcss from '@tailwindcss/vite';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          const srcFonts = path.resolve(import.meta.dirname, 'fonts');
          const distFonts = path.resolve(distDir, 'fonts');
          if (fs.existsSync(distDir) && fs.existsSync(srcFonts)) {
            fs.cpSync(srcFonts, distFonts, {recursive: true, force: true});
          }
          const distAiAssets = path.join(distDir, 'assets', 'aistudio');
          if (fs.existsSync(distAiAssets)) {
            for (const f of fs.readdirSync(distAiAssets)) {
              if (/^secrets.*\.json$/i.test(f)) {
                fs.rmSync(path.join(distAiAssets, f), {force: true});
              }
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
