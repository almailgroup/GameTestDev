import type { PlaceName } from "../../world/real/places";
import type { Site, SiteKind } from "../../world/real/sites";
import { T, type Text } from "./text";
import type { Spot } from "./world";

/** Somewhere in the country with a name: an area of the map's, or one of the game's landmarks. */
export interface Place extends Spot { id: string; name: Text; kind: SiteKind | "area" | "saved" }

/** the landmarks' names in Arabic (the map's own names are; these are the game's sites) */
const ARABIC: Record<string, string> = {
  towers: "أبراج الكويت", hamra: "برج الحمراء", liberation: "برج التحرير", mosque: "المسجد الكبير", assembly: "مجلس الأمة", souq: "سوق المباركية", sharq: "سوق شرق",
  museum: "متحف الكويت الوطني", sadu: "بيت السدو", fishmarket: "سوق السمك شرق", shaheed: "حديقة الشهيد", green: "الجزيرة الخضراء", ascc: "مركز الشيخ عبدالله السالم الثقافي",
  jacc: "مركز الشيخ جابر الأحمد الثقافي", science: "المركز العلمي", "ferry-salmiya": "عبّارة فيلكا (راس السالمية)", jaber: "استاد جابر الأحمد", sadaqa: "استاد الصداقة والسلام", watertowers: "أبراج المياه",
  shaab: "نادي الشعب البحري", redfort: "القصر الأحمر (الجهراء)", reserve: "محمية الجهراء", rasalard: "نادي راس الأرض البحري", khiran: "الخيران (صباح الأحمد البحرية)", kubbar: "جزيرة كبّر",
  "ferry-failaka": "مرسى فيلكا", "failaka-village": "القرية التراثية بفيلكا", ikaros: "معبد إيكاروس (فيلكا)", dilmun: "قصر دلمون (فيلكا)", "tell-saad": "تل سعد (فيلكا)",
  avenues: "الأفنيوز", "assima-mall": "مجمع العاصمة", boulevard: "حديقة البوليفارد (السالمية)", boulevardmall: "مجمع البوليفارد (السالمية)", boulevardcrescent: "مجمع البوليفارد (الهلال)", boulevardquarter: "مجمع البوليفارد (الجناح الدائري)", boulevardsouth: "مجمع البوليفارد (الجناح الجنوبي)",
  boursa: "بورصة الكويت", cube: "ذا كيوب مول", fanar: "مجمع الفنار", magic: "كويت ماجيك", mall360: "مجمع ٣٦٠", mall360x: "مجمع ٣٦٠ (التوسعة)", "marina-crescent": "مارينا كريسنت", "marina-mall": "مارينا مول",
  amricani: "المركز الأمريكاني الثقافي", dickson: "بيت ديكسون", maritime: "المتحف البحري", mirror: "بيت المرايا (القادسية)", moma: "متحف الفن الحديث", othman: "متحف بيت العثمان", qurain: "متحف شهداء القرين", quraintank: "متحف شهداء القرين (الدبابة)", ahmadi: "بيوت الأحمدي القديمة",
  exhibition: "معرض أحمد الجابر للنفط والغاز", fountain: "النافورة الراقصة", golf: "نادي صحارى للغولف", messila: "قرية المسيلة المائية", murouj: "المروج", ksc: "استاد نادي الكويت", causeway: "جسر الشيخ جابر", mutla: "مطل المطلاع", "sabah-reserve": "محمية صباح الأحمد الطبيعية",
  "reserve-centre": "مركز زوار محمية الجهراء", "reserve-east": "محمية الجهراء (البحيرة المالحة)", "reserve-lodge": "مكاتب محمية الجهراء", "reserve-south": "محمية الجهراء (البرك الجنوبية)", seacity: "مدينة صباح الأحمد البحرية", seif: "قصر السيف", kout: "واجهة الكوت (الفحيحيل)", "kout-mall": "الكوت مول", "kout-marina": "مارينا الكوت", "fahaheel-fish": "سوق السمك بالفحيحيل",
  shaheed1: "حديقة الشهيد (المتاحف)", shaheed2: "حديقة الشهيد (المرحلة الثانية)", tareq: "متحف طارق رجب", airport: "مطار الكويت الدولي", airport2: "مبنى الركاب ٢ (المطار)", airport4: "مبنى الركاب ٤ (المطار)", airbase: "قاعدة البارق الجوية", range: "ميدان السراب للرماية",
  "souq-kuwait": "سوق الكويت", "souq-maseel": "سوق المسيل", "souq-watiya": "سوق الوطنية", zoo: "حديقة الحيوان", yacht: "نادي اليخوت",
};
/** ... and those of the game's own making, by their first word: camps, pens, fields, borders */
const SORTS: [RegExp, (n: string) => string][] = [
  [/^camp(\d+)$/, n => (n === "1" ? "مخيم المطلاع" : `مخيم بالبر ${n}`)], [/^pens(\d+)$/, n => (n === "1" ? "جواخير كبد" : `جواخير ${n}`)], [/^field-(.+)$/, n => `حقل ${({ burgan: "برقان", magwa: "المقوع", minagish: "المناقيش", raudhatain: "الروضتين", sabriya: "الصابرية" } as Record<string, string>)[n] ?? "نفط"}`],
  [/^border-(.+)$/, n => `منفذ ${({ abdali: "العبدلي", nuwaiseeb: "النويصيب", salmi: "السالمي" } as Record<string, string>)[n] ?? "الحدود"}`],
];
const arabicOf = (id: string): string | undefined => ARABIC[id] ?? SORTS.reduce<string | undefined>((a, [re, f]) => { const m = a ? null : re.exec(id); return m ? f(m[1]!) : a; }, undefined);

export class Places {
  /** areas people live in and know by name, one of each */
  readonly areas: Place[] = [];
  /** the landmarks: somewhere to go and see */
  readonly landmarks: Place[] = [];
  private readonly byId = new Map<string, Place>();

  constructor(names: readonly PlaceName[], sites: readonly Pick<Site, "id" | "name" | "kind" | "listed" | "x" | "z">[]) {
    const had = new Set<string>();
    for (const p of names) {
      if (p.kind !== "suburb" && p.kind !== "city" && p.kind !== "town" && p.kind !== "village") continue;
      if (!p.en || !p.ar || had.has(p.en)) continue;
      had.add(p.en);
      this.areas.push({ id: `area:${p.en}`, name: T(p.en, p.ar), kind: "area", x: p.x, z: p.z });
    }
    for (const s of sites) {
      // (the office towers are called after companies: they're on the map, not in the phone's lists)
      if (s.listed === false || (s.kind === "tower" && !ARABIC[s.id])) continue;
      const known = names.find(n => n.kind !== "landmark" && n.en === s.name && n.ar);
      this.landmarks.push({ id: s.id, name: T(s.name, arabicOf(s.id) ?? known?.ar ?? s.name), kind: s.kind, x: s.x, z: s.z });
    }
    for (const p of [...this.areas, ...this.landmarks]) this.byId.set(p.id, p);
  }

  get(id: string): Place | null { return this.byId.get(id) ?? null; }
  add(p: Place): void { this.byId.set(p.id, p); }
  drop(id: string): void { this.byId.delete(id); }
  area(en: string): Place | null { return this.byId.get(`area:${en}`) ?? null; }

  /** What people would call where this is: a landmark's name right by it, else the area's. */
  nameOf(at: Spot, by = 90): Text {
    let best: Place | null = null, d = by;
    for (const p of this.landmarks) { const o = Math.hypot(p.x - at.x, p.z - at.z); if (o < d) { d = o; best = p; } }
    return best?.name ?? this.areaOf(at)?.name ?? T("Out in the desert", "بالبر");
  }

  areaOf(at: Spot, within = 6000): Place | null {
    let best: Place | null = null, d = within;
    for (const p of this.areas) { const o = Math.hypot(p.x - at.x, p.z - at.z); if (o < d) { d = o; best = p; } }
    return best;
  }

  nearest(from: readonly Place[], at: Spot, n: number, least = 0): Place[] {
    return from.map(p => ({ p, d: Math.hypot(p.x - at.x, p.z - at.z) })).filter(o => o.d >= least).sort((a, b) => a.d - b.d).slice(0, n).map(o => o.p);
  }
}
