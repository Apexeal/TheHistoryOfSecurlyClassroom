import { copyFile, mkdir, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";

const uvPkg = JSON.parse(readFileSync("./Ultraviolet-main/package.json", "utf8"));

await rm("./uv", { recursive: true, force: true });
await mkdir("./uv", { recursive: true });

await copyFile("./Ultraviolet-main/src/sw.js", "./uv/sw.js");
await copyFile("./Ultraviolet-main/src/uv.config.js", "./uv/uv.config.js");

await build({
  platform: "browser",
  sourcemap: false,
  minify: true,
  entryPoints: {
    "uv.bundle": "./Ultraviolet-main/src/rewrite/index.js",
    "uv.client": "./Ultraviolet-main/src/client/index.js",
    "uv.handler": "./Ultraviolet-main/src/uv.handler.js",
    "uv.sw": "./Ultraviolet-main/src/uv.sw.js",
  },
  define: {
    "process.env.ULTRAVIOLET_VERSION": JSON.stringify(uvPkg.version),
    "process.env.ULTRAVIOLET_COMMIT_HASH": JSON.stringify("release"),
  },
  bundle: true,
  treeShaking: true,
  logLevel: "info",
  outdir: "./uv",
});

// Copy browser-ready bare-mux and bare-as-module3 bundles for both Node and GitHub Pages
await rm("./baremux", { recursive: true, force: true });
await mkdir("./baremux", { recursive: true });
await copyFile("./node_modules/@mercuryworkshop/bare-mux/dist/index.mjs", "./baremux/index.mjs");
await copyFile("./node_modules/@mercuryworkshop/bare-mux/dist/index.js", "./baremux/index.js");
await copyFile("./node_modules/@mercuryworkshop/bare-mux/dist/worker.js", "./baremux/worker.js");

await rm("./baremod", { recursive: true, force: true });
await mkdir("./baremod", { recursive: true });
await copyFile("./node_modules/@mercuryworkshop/bare-as-module3/dist/index.mjs", "./baremod/index.mjs");

console.log("Built Ultraviolet bundles into ./uv, ./baremux, ./baremod");
