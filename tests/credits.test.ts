import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CREDITS, creditsHtml, inline } from "../src/playground/ui/credits";

/** The credits page shows every credit the licences ask for. */
const ROOT = "public/assets";
const files = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : [p]; });

describe("the credits page", () => {
  it("has every CREDITS.md there is among the game's files, and every line of its tables", () => {
    const there = files(ROOT).filter(p => p.endsWith("CREDITS.md")).map(p => p.slice(ROOT.length + 1, -"/CREDITS.md".length)).sort();
    expect(CREDITS.flatMap(c => c.folder ?? []).sort()).toEqual(there);
    for (const f of there) {
      const md = readFileSync(join(ROOT, f, "CREDITS.md"), "utf8"), html = creditsHtml(md);
      const rows = md.split("\n").filter(l => l.startsWith("|") && !/^\|[\s:|-]+\|?$/.test(l)).length;
      expect(html.match(/<tr>/g)?.length ?? 0, f).toBe(rows);
      for (const [, u] of md.matchAll(/\]\((https?:[^)]+)\)/g)) expect(html, f).toContain(`href="${u!.replace(/&/g, "&amp;")}"`);
      expect(html, f).not.toMatch(/\*\*|\]\(|&lt;https?:/);
    }
  });

  it("credits the map's sources as they ask", () => {
    const map = creditsHtml(CREDITS[0]!.text!);
    for (const s of ["© OpenStreetMap contributors", "© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium", "Impact Observatory", "GHS-BUILT-H R2023A", "EOX IT Services GmbH"]) expect(map).toContain(s);
  });

  it("writes nothing as markup but its own links, bold and code", () => {
    expect(inline("a <b>x</b> & [y](javascript:1) **z** `q`")).toBe("a &lt;b&gt;x&lt;/b&gt; &amp; y <b>z</b> <code>q</code>");
    expect(inline('see <https://e.org/a?b=1&c="2">')).toBe('see <a href="https://e.org/a?b=1&amp;c=&quot;2&quot;" target="_blank" rel="noopener">e.org/a?b=1&amp;c=&quot;2&quot;</a>');
  });

  it("is built with the game", () => {
    expect(existsSync("credits.html")).toBe(true);
    expect(readFileSync("vite.config.ts", "utf8")).toContain('credits: "credits.html"');
  });
});
