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
    // the game, and the animation browser
    rollupOptions: { input: { main: "index.html", animations: "animations.html" } },
  },
});
