// Syntax-checks every script and confirms each relative import points to a real export.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const files = ["js", "tools", "tests"].flatMap(walk).filter((f) => /\.m?js$/.test(f) && !f.endsWith("sw-template.js"));
let problems = 0;
const report = (message) => { console.error(message); problems += 1; };
for (const file of files) {
  try { execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); }
  catch (error) { report(`${file}: ${error.stderr}`); }
  for (const [, names, from] of readFileSync(file, "utf8").matchAll(/^import\s*\{([^}]*)\}\s*from\s*"(\.[^"]+)"/gm)) {
    const target = resolve(dirname(file), from);
    if (!existsSync(target)) { report(`${file}: missing ${from}`); continue; }
    const source = readFileSync(target, "utf8");
    for (const name of names.split(",").map((n) => n.trim().split(" as ")[0]).filter(Boolean))
      if (!new RegExp(`export (async )?(const|function|let|class) ${name}\\b`).test(source)) report(`${file}: ${name} is not exported by ${from}`);
  }
}
console.log(problems ? `${problems} problem(s)` : `${files.length} scripts OK`);
process.exit(problems ? 1 : 0);
