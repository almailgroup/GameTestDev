import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // (some tests simulate minutes of traffic or build every car model: a couple of seconds here,
    // three times that on a shared CI machine, past the 5 s default)
    testTimeout: 120000,
    // (and what they load first: every car model's file read)
    hookTimeout: 120000,
  },
});
