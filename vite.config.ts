import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const outDirName = process.env.VITE_OUT_DIR || 'dist';
  return {
    base: process.env.VITE_BASE || '/SPG777-/',
    plugins: [
      react(),
      tailwindcss(),
      // Inline compiled CSS into dist/index.html so styles always load reliably on GitHub Pages,
      // and copy src/assets + 404.html + APKs into dist/.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        enforce: 'post',
        generateBundle(_options, bundle): void {
          const cssAssets: Array<{ fileName: string; cssText: string }> = [];
          for (const [fileName, chunk] of Object.entries(bundle)) {
            if (fileName.endsWith('.css') && chunk.type === 'asset') {
              const cssText = typeof chunk.source === 'string'
                ? chunk.source
                : Buffer.from(chunk.source).toString('utf-8');
              cssAssets.push({ fileName, cssText });
            }
          }

          const inlinedFiles = new Set<string>();
          for (const entryName of ['index.html', 'admin.html']) {
            const htmlEntry = bundle[entryName];
            if (!htmlEntry || htmlEntry.type !== 'asset' || typeof htmlEntry.source !== 'string') {
              continue;
            }
            let html = htmlEntry.source;
            for (const { fileName, cssText } of cssAssets) {
              const escapedName = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              const linkRe = new RegExp(`<link[^>]*href=["'][^"']*${escapedName}["'][^>]*>`, 'gi');
              if (linkRe.test(html)) {
                html = html.replace(linkRe, `<style data-inlined-css="${fileName}">${cssText}</style>`);
                inlinedFiles.add(fileName);
              }
            }
            htmlEntry.source = html;
          }

          for (const fileName of inlinedFiles) {
            delete bundle[fileName];
          }
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, outDirName);
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
          const distAistudio = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(distAistudio)) {
            for (const entry of fs.readdirSync(distAistudio)) {
              if (entry.endsWith('.mp4') || entry.endsWith('.jpg')) {
                fs.rmSync(path.join(distAistudio, entry), { force: true });
              }
            }
          }
          const distIndex = path.join(distDir, 'index.html');
          const dist404 = path.join(distDir, '404.html');
          if (fs.existsSync(distIndex)) {
            const indexHtml = fs.readFileSync(distIndex, 'utf-8');
            const admin404Redirect = `<script>(function(){var p=window.location.pathname||'';if(/\\/admin(\\/|\\.html)?$/i.test(p)||/SPG777-Admin-Panel/i.test(p)){var base=p.indexOf('/SPG777-')===0?'/SPG777-/':'/';window.location.replace(base+'admin.html'+window.location.search+window.location.hash);}})();</script>`;
            const smart404 = indexHtml.includes('<head>')
              ? indexHtml.replace('<head>', `<head>\n${admin404Redirect}`)
              : `${admin404Redirect}${indexHtml}`;
            fs.writeFileSync(dist404, smart404, 'utf-8');
          }
          const distAdminDir = path.join(distDir, 'admin');
          fs.mkdirSync(distAdminDir, { recursive: true });
          fs.writeFileSync(
            path.join(distAdminDir, 'index.html'),
            `<!DOCTYPE html><html lang="bn"><head><meta charset="UTF-8" /><meta http-equiv="refresh" content="0; url=/SPG777-/admin.html" /><script>window.location.replace('/SPG777-/admin.html' + window.location.search + window.location.hash);</script><title>SPG777 Admin Redirect</title></head><body style="background:#07090D;color:#E6C687;font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;">অ্যাডমিন প্যানেলে নেওয়া হচ্ছে...</body></html>`,
            'utf-8'
          );
          const distAdmin = path.join(distDir, 'admin.html');
          const distAdminDownload = path.join(distDir, 'SPG777-Admin-Panel.html');
          if (fs.existsSync(distAdmin)) {
            fs.copyFileSync(distAdmin, distAdminDownload);
          }
          for (const apkName of ['app-debug.apk', 'SPG777-Admin.apk']) {
            const rootApk = path.resolve(import.meta.dirname, apkName);
            if (fs.existsSync(rootApk) && fs.statSync(rootApk).size > 1024) {
              fs.copyFileSync(rootApk, path.join(distDir, apkName));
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
    build: {
      outDir: outDirName,
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          admin: path.resolve(import.meta.dirname, 'admin.html'),
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
