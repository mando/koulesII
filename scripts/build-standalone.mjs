import { build } from "vite";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { Script } from "node:vm";

// Bundle the same game into one offline HTML file, including Three.js and CSS.
const result = await build({
  configFile: false,
  logLevel: "warn",
  build: {
    target: "es2022",
    write: false,
    sourcemap: false,
    cssCodeSplit: false,
    lib: { entry: "src/main.js", name: "KoulesII", formats: ["iife"] },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const outputs = (Array.isArray(result) ? result : [result]).flatMap((bundle) => bundle.output);
const javascript = outputs.filter((file) => file.type === "chunk").map((file) => file.code).join("\n");
const css = outputs.filter((file) => file.type === "asset" && file.fileName.endsWith(".css")).map((file) => String(file.source)).join("\n");
const html = (await readFile("index.html", "utf8"))
  .replace("</head>", () => `<style>${css}</style></head>`)
  .replace('<script type="module" src="/src/main.js"></script>', () => `<script>${javascript.replace(/<\/script/gi, "<\\/script")}</script>`);
// Validate the final embedded script, including HTML escaping, before publishing it.
new Script(html.match(/<script>([\s\S]*)<\/script>/)[1]);
await mkdir("dist", { recursive: true });
await writeFile("dist/koules-standalone.html", html);
console.log("Built dist/koules-standalone.html (offline, no CDN dependencies)");
