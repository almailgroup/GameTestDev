import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";

/** a short mark of what's in each file of a folder, by its path in it: the game puts it in the file's address, so a changed one is fetched and never an old one a browser kept */
const versions = (dir: string): Record<string, string> => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => {
  const path = join(f.parentPath, f.name);
  return [relative(dir, path).replaceAll("\\", "/"), createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 8)];
}));

export default defineConfig({
  // Relative asset paths, so the build works from any folder it's served from.
  base: "./",
  // (the vehicles' are in their catalog: tools/model-cars/catalog.mjs)
  define: { __CHARACTER_FILES__: JSON.stringify(versions("public/assets/characters")) },
  // the Unreal sample project (animations exported from it) is huge: not watched for changes
  server: { watch: { ignored: ["**/unreal-sample/**", "**/.playtest/**"] } },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    // the game, the animation browser, the building kit's catalogue, and the real streets', buildings' and rooms' test benches
    rollupOptions: { input: { main: "index.html", credits: "credits.html", animations: "animations.html", kit: "kit.html", "real-streets": "real-streets.html", "real-blocks": "real-blocks.html", "real-rooms": "real-rooms.html" } },
  },
});
