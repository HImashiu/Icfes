import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The style sheets go after the opening screen in the page, so the owl is painted without waiting for them.
const stylesAfterBoot = {
  name: "styles-after-boot",
  transformIndexHtml: { order: "post", handler(html) {
    const links = [];
    const rest = html.replace(/\n\s*<link rel="stylesheet"[^>]*href="\.\/assets[^>]*>/g, (m) => { links.push(m); return ""; });
    return links.length ? rest.replace(/\n\s*<div id="root">/, (m) => links.join("") + m) : html;
  } },
};

export default defineConfig({
  plugins: [react(), stylesAfterBoot],
  base: "./",
  // icfes_figures/ lives one level up in the repo; dev needs permission to serve it.
  server: { fs: { allow: [".."] } },
  // render.js is a UMD module (module.exports in Node); let the bundler treat it as CommonJS.
  build: {
    commonjsOptions: { include: [/node_modules/, /icfes_figures/] },
    // The OCR reads its language file by name from a folder, so that file keeps its name.
    rollupOptions: { output: { assetFileNames: (a) => (/\.traineddata\.gz$/.test(a.names?.[0] ?? a.name ?? "") ? "assets/ocr/[name][extname]" : "assets/[name]-[hash][extname]") } },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{js,jsx}"],
  },
});
