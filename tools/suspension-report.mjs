// The suspension report: runs the suspension road tests (tests/suspension.test.ts) on the headless
// test track and draws their graphs into docs/suspension/ (spring.svg, damper.svg, roll.svg,
// heave-drop.svg, heave-step.svg, bump-60.svg) with the numbers in data.json. See docs/suspension.md.
//
//   node tools/suspension-report.mjs
import { spawnSync } from "node:child_process";

const r = spawnSync("npx", ["vitest", "run", "tests/suspension.test.ts", "--maxWorkers=2"], {
  stdio: "inherit",
  env: { ...process.env, SUSPENSION_REPORT: "1" },
  shell: process.platform === "win32",
});
process.exit(r.status ?? 1);
