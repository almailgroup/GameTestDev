// What the built game is made of: `node tools/files-list.mjs <folder>` writes its files.json, by which the Windows app
// (desktop/update.cjs) knows what's new.
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const root = process.argv[2] ?? "dist", files = {};
for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const at = join(e.parentPath, e.name), p = relative(root, at).split(sep).join("/");
  if (p !== "files.json") files[p] = [createHash("sha256").update(readFileSync(at)).digest("hex").slice(0, 20), statSync(at).size];
}
// (by when it was committed: the website's and the program's of one commit are as new as each other)
const at = Number(execSync("git log -1 --format=%ct").toString().trim());
writeFileSync(join(root, "files.json"), JSON.stringify({ at, files: Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) }));
console.log(`${Object.keys(files).length} files`);
