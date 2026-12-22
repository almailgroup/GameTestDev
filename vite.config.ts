import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so the build works from any folder it's served from.
  base: "./",
  // the Unreal sample project (animations exported from it) is huge: not watched for changes
  server: { watch: { ignored: ["**/unreal-sample/**", "**/.playtest/**"] } },
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    // the game, the animation browser, the building kit's catalogue, and the real streets', buildings' and rooms' test benches
    rollupOptions: { input: { main: "index.html", animations: "animations.html", kit: "kit.html", "real-streets": "real-streets.html", "real-blocks": "real-blocks.html", "real-rooms": "real-rooms.html" } },
  },
});
