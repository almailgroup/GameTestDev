import { STUFF, type StuffId } from "../../../../game/services/stuff";
import { both, button, card, cell, col, dinars, empty, flag, gap, group, icon, note, row, spot, steps, text, type App, type IconName, type Node, type Page, type PageDef } from "../../kit/index";
import { did, away, done, fact, farText, heading, line2, serviceApp, type Services } from "../shared/going";
import { distanceText, type Text } from "../../../../game/services/text";

type Job = ReturnType<Services["jobs"]["board"]>[number];
type Gear = ReturnType<Services["camp"]["gear"]>[number];
const JOB: Record<Job["kind"], IconName> = { parcel: "bag", order: "bag", drive: "user", generator: "flash", cat: "heart", tow: "car" };
const GEAR: Record<Gear["id"], IconName> = { tent: "home", fire: "sun", chairs: "people", rug: "star", lights: "torch", generator: "flash", tank: "battery" };
/** what a camp uses up, and what's worth swapping */
const BURNT: readonly StuffId[] = ["firewood", "charcoal", "fuel", "water", "tea"], FINDS: readonly StuffId[] = ["pearl", "dallah", "radio", "stamps", "chest", "shell", "kite"];
const NEEDS_CAR = new Set<Job["kind"]>(["drive", "generator", "tow"]);

/** Small jobs that pay, your camp, and swaps: a tab each. */
export default serviceApp((app: App, s: Services) => {
  const { jobs, camp, stuff } = s;
  let tab = 0;
  const coop = { label: both("Open the co-op", "افتح الجمعية"), on: () => app.open("grocery") };

  // ---- jobs --------------------------------------------------------------------------------------------
  const job = (r: Job): PageDef => ({
    title: r.name, go: true, watch: () => [jobs],
    build: () => col({ gap: 12 },
      col({ align: "center", gap: 10, pad: [0, 6] }, spot(JOB[r.kind], "accent", 76), text(dinars(r.fils), { size: "large", weight: 700 })),
      card({}, text(r.line, { side: "center" })),
      card({ gap: 0, pad: [16, 10] }, fact(both("From", "من"), r.from), fact(both("To", "إلى"), r.to), fact(both("Distance", "المسافة"), distanceText(r.metres)), NEEDS_CAR.has(r.kind) && fact(both("You need", "تحتاج"), both("A car", "سيارة")))),
    action: page => ({ label: both("Take this job", "خذ المهمة"), on: () => { if (did(page, jobs.take(r.id))) page.first(); } }),
  });
  const jobsTab = (page: Page): Node => {
    const c = jobs.current;
    if (c) return col({ gap: 12 },
      card({ gap: 12 }, row({ gap: 13 }, spot(JOB[c.row.kind], "accent"), col({ grow: 1, gap: 1 }, text(c.row.name, { size: 20, weight: 700, lines: 2 }), note(away(s, c.next)))),
        steps([both(`At ${c.row.from.en}`, `في ${c.row.from.ar}`), both(`At ${c.row.to.en}`, `في ${c.row.to.ar}`)], c.step), text(c.doing, { weight: 650 }), fact(both("Pays", "الأجر"), dinars(c.row.fils))),
      group(cell(both("Drop this job", "اترك المهمة"), { lead: "close", key: "drop", on: () => page.ask({ title: both("Drop this job?", "تترك المهمة؟"), note: both("You owe nothing. It just won't pay", "لا شيء عليك، لكن بلا أجر"), yes: both("Drop it", "اتركها"), bad: true, on: () => { jobs.drop(); page.refresh(); } }) })));
    const l = jobs.board();
    if (!l.length) return empty("clock", both("No more jobs today. New ones come in the morning", "انتهت مهام اليوم. غداً صباحاً مهام جديدة"));
    return group(...l.map((r, i) => line2(spot(JOB[r.kind], "accent"), r.name, null, r.from, text(dinars(r.fils), { weight: 700, lines: 1 }), { key: `job-${r.id}`, first: i === 0, on: () => page.push(job(r)) })));
  };

  // ---- the camp ------------------------------------------------------------------------------------------
  const gear = (g: Gear): PageDef => ({
    title: g.name, go: true, watch: () => [stuff, camp],
    build: () => { const mine = camp.gear().find(x => x.id === g.id)!.owned > 0; return col({ gap: 14, align: "center", pad: [0, 14] }, spot(GEAR[g.id], "accent", 96), text(g.line, { side: "center" }), text(dinars(g.fils), { size: "large", weight: 700 }), mine && flag(both("Yours", "لديك"), "good")); },
    action: page => (camp.gear().find(x => x.id === g.id)!.owned ? { label: both("Done", "تم"), on: () => page.pop() } : { label: both("Buy", "اشترِ"), on: () => { did(page, camp.buy(g.id)); page.refresh(); } }),
  });
  const near = (): boolean => { const a = camp.at, y = s.world.you(); return !!a && Math.hypot(a.x - y.x, a.z - y.z) < 40; };
  const campTab = (page: Page): Node => {
    const all = camp.gear(), at = camp.at, act = (no: Text | null, shop = false) => { did(page, no, no && shop ? coop : undefined); page.refresh(); };
    const mine = stuff.list().filter(x => BURNT.includes(x.id));
    return col({ gap: 12 },
      at && card({ gap: 10 }, row({ gap: 13 }, spot("home", "good"), col({ grow: 1, gap: 1 }, text(both("Your camp is up", "مخيمك منصوب"), { weight: 700, size: 20 }), note(near() ? both("You're there", "أنت فيه") : farText(s, at)))),
        near() && camp.up.includes("fire") && (camp.burning ? row({ gap: 8 }, icon("check", "good", 22), text(both("The fire's lit", "النار مشتعلة"), { weight: 600, grow: 1 })) : button(both("Light the fire", "أشعل النار"), () => act(camp.light(), true), { kind: "soft", key: "light" })),
        near() && camp.up.includes("generator") && (camp.powered ? row({ gap: 8 }, icon("check", "good", 22), text(both("The power's on", "الكهرباء تعمل"), { weight: 600, grow: 1 })) : button(both("Start the generator", "شغّل المولد"), () => act(camp.start(), true), { kind: "soft", key: "power" })),
        near() && camp.burning && button(both("Make tea", "حضّر الشاي"), () => { const no = camp.tea(); if (no) act(no, true); else page.sheet({ build: (_v, close) => col({ gap: 14 }, row({ gap: 12, pad: [2, 4] }, icon("check", "good", 28), text(both("Tea's ready. You feel better", "الشاي جاهز. بالعافية"), { size: 20, weight: 650, grow: 1 })), button(both("OK", "حسناً"), close, { first: true })) }); }, { kind: "soft", key: "tea" }),
        near() && button(both("Pack up", "فكّ المخيم"), () => page.ask({ title: both("Pack up the camp?", "تفكّ المخيم؟"), yes: both("Pack up", "فكّه"), bad: true, on: () => act(camp.packUp()) }), { kind: "soft", key: "pack" })),
      mine.length > 0 && note(both(`You have: ${mine.map(x => `${x.name.en}${x.n > 1 ? ` ×${x.n}` : ""}`).join(", ")}`, `لديك: ${mine.map(x => `${x.name.ar}${x.n > 1 ? ` ×${x.n}` : ""}`).join("، ")}`), { pad: [6, 0] }),
      group(...all.map((g, i) => cell(g.name, { key: `gear-${g.id}`, first: i === 0 && !at && !all.some(x => x.owned), end: g.owned ? icon("check", "good", 24) : text(dinars(g.fils), { size: "note", weight: 600, ink: "soft", lines: 1 }), on: () => page.push(gear(g)) }))));
  };

  // ---- swaps ----------------------------------------------------------------------------------------------
  const swapTab = (page: Page): Node => {
    const l = camp.swaps(), mine = stuff.list().filter(x => FINDS.includes(x.id));
    return col({ gap: 12 },
      ...(l.length ? l.map((o, i) => card({ gap: 10 },
        row({ gap: 8 }, col({ grow: 1, gap: 0 }, note(both("They want", "يريدون")), text(STUFF[o.want], { weight: 700, lines: 3 })), icon("swap", "soft", 24), col({ grow: 1, align: "end", gap: 0 }, note(both("You get", "لك")), o.give && text(STUFF[o.give], { weight: 700, lines: 3, side: "end" }), !o.give && text(dinars(o.fils), { weight: 700, lines: 1, side: "end" }))),
        // (money with it: on a line of its own, whole)
        o.give && o.fils > 0 && text(both(`+ ${dinars(o.fils)}`, `+ ${dinars(o.fils)}`), { weight: 700, lines: 1, side: "end" }),
        o.can ? button(both("Swap", "بدّل"), () => page.ask({ title: both(`Give ${STUFF[o.want].en}?`, `تعطيهم ${STUFF[o.want].ar}؟`), yes: both("Swap", "بدّل"), on: () => { did(page, camp.swap(o.id)); page.refresh(); } }), { key: `swap-${i}`, first: o === l.find(x => x.can) }) : text(both("You don't have one", "ليس لديك"), { size: "note", ink: "soft" }))) : [empty("swap", both("No swaps left today", "انتهت مبادلات اليوم"))]),
      heading(both("Yours to swap", "ما لديك")),
      mine.length ? group(...mine.map(x => cell(x.name, { lead: "star", end: x.n > 1 ? `×${x.n}` : undefined }))) : note(both("Nothing yet. Some jobs come with a find", "لا شيء بعد. بعض المهام معها هدية"), { pad: [6, 0] }), gap(2));
  };

  return {
    title: app.card.name, go: true, watch: () => [jobs, camp, stuff],
    tabs: page => ({ names: [both("Jobs", "مهام"), both("Camp", "المخيم"), both("Swap", "بدّل")], at: tab, go: i => { tab = i; page.refresh(); } }),
    build: page => (tab === 0 ? jobsTab : tab === 1 ? campTab : swapTab)(page),
    action: page => {
      if (tab === 0) { const c = jobs.current; return c && { label: both("Go there", "اذهب إلى هناك"), on: () => { jobs.goTo(); done(app, page, c.step ? c.row.to : c.row.from); } }; }
      if (tab !== 1) return null;
      if (camp.at) return near() ? null : { label: both("Go to my camp", "اذهب إلى مخيمي"), on: () => { camp.goTo(); done(app, page, both("Your camp", "مخيمك")); } };
      return camp.gear().some(g => g.owned) ? { label: both("Set up here", "انصب هنا"), on: () => { did(page, camp.setUp()); page.refresh(); } } : null;
    },
  };
});
