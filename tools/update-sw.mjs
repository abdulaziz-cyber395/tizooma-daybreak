// Rewrites service-worker.js with the current file list and a content hash.
// Run after changing any app file: node tools/update-sw.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (path) =>
  statSync(path).isDirectory() ? readdirSync(path).flatMap((name) => walk(join(path, name))) : [path];
const files = ["index.html", "manifest.json", "css", "js", "vendor", "assets"]
  .flatMap((p) => walk(join(root, p)))
  .filter((f) => !/\.(md|txt)$/.test(f))
  .sort();
const hash = createHash("sha256");
for (const file of files) hash.update(relative(root, file)).update(readFileSync(file));
const list = ["./", ...files.map((f) => relative(root, f).replaceAll("\\", "/"))];
const template = readFileSync(join(root, "tools", "sw-template.js"), "utf8");
writeFileSync(join(root, "service-worker.js"),
  template.replace("__VERSION__", hash.digest("hex").slice(0, 12)).replace("__FILES__", JSON.stringify(list, null, 2)));
console.log(`service-worker.js: ${list.length} files cached`);
