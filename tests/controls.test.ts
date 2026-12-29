import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTROL_TABS, CONTROLS, hintFor, readmeControls } from "../src/playground/ui/controls";
import { padIconFor } from "../src/playground/ui/padIcons";

const FROM = "<!-- controls: from src/playground/ui/controls.ts (UPDATE_README=1 npx vitest run tests/controls.test.ts) -->", TO = "<!-- /controls -->";

describe("the list of controls", () => {
  it("has something for each thing you can be doing, each with a key and what it does", () => {
    for (const { id } of CONTROL_TABS) for (const g of CONTROLS[id]) {
      expect(g.controls.length, `${id} ${g.title}`).toBeGreaterThan(0);
      for (const [keys, what] of g.controls) { expect(keys.length).toBeGreaterThan(0); expect(what).not.toBe(""); }
    }
    for (const id of ["keyboard", "controller"] as const) expect(CONTROLS[id].map(g => g.title)).toEqual(["On foot", "In the water", "At the wheel", "Flying a plane", "Driving a boat", "Fishing", "The ferry", "Anywhere", "Map", "Flying", "Photo mode", "Phone"]);
  });

  it("no key does two things at once in one place", () => {
    for (const id of ["keyboard", "controller"] as const) for (const g of CONTROLS[id]) {
      if (g.title === "Map") continue;
      // (two held together are a thing of their own, of keys that each do theirs)
      const both = g.controls.filter(([, what]) => what.startsWith("Both held")), keys = g.controls.filter(c => !both.includes(c)).flatMap(([k]) => k);
      for (const [k] of both) { expect(k.length).toBe(2); for (const one of k) if (one !== "B") expect(keys).toContain(one); }
      expect(new Set(keys).size, `${id} ${g.title}: ${keys.join(" ")}`).toBe(keys.length);
    }
  });

  it("every controller button is drawn, for an Xbox one and a PlayStation one", () => {
    for (const g of CONTROLS.controller) for (const [keys] of g.controls) for (const k of keys) for (const kind of ["xbox", "playstation"] as const) expect(padIconFor(k, kind), k).toMatch(/^<svg /);
  });

  it("the developers' keys aren't among them", () => {
    const foot = CONTROLS.keyboard.filter(g => ["On foot", "Anywhere"].includes(g.title)).flatMap(g => g.controls.flatMap(([k]) => k));
    for (const k of ["R", "F", "J", ".", "1"]) expect(foot).not.toContain(k);
  });

  it("the hints come from it, and a touch screen needs none", () => {
    expect(hintFor("touch", true)).toEqual([]);
    expect(hintFor("keyboard", false).map(([k]) => k[0])).toEqual(["P"]);
    expect(hintFor("controller", true).map(([k]) => k[0])).toEqual(["A", "Y", "L3", "Menu"]);
  });

  it("the README lists the same", () => {
    const readme = readFileSync("README.md", "utf8"), a = readme.indexOf(FROM), b = readme.indexOf(TO);
    expect(a).toBeGreaterThan(0);
    const want = `${readme.slice(0, a)}${FROM}\n\n${readmeControls()}\n\n${readme.slice(b)}`;
    if (process.env.UPDATE_README) writeFileSync("README.md", want);
    else expect(readme).toBe(want);
  });
});
