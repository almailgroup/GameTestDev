import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so the build works from any folder it's served from.
  base: "./",
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
  },
});
