/**
 * Real-size Kuwait's shop signs: made-up names (no real brands), Arabic over English or side by side,
 * by what the shop sells, all in one picture a sign's cell is read from. A shop's sign and its inside
 * (../interiors) go by the same list, so a pharmacy's sign has a pharmacy behind it.
 */
import * as THREE from "three";

/** what a shop is */
export const SHOP_TYPES = ["baqala", "pharmacy", "bakery", "laundry", "barber", "phones", "restaurant", "cafe", "clothes", "electronics", "perfume", "coop"] as const;
export type ShopType = (typeof SHOP_TYPES)[number];

/** a wall whose spec is this or more is a sign: its cell is the rest */
export const SIGN_BASE = 100;
export const SIGN_COLS = 4;
export const SIGN_ROWS = 24;

interface Sign { type: ShopType; ar: string; en: string; bg: string; fg: string; mark?: string }
const S = (type: ShopType, bg: string, fg: string, ar: string, en: string, mark?: string): Sign => (mark ? { type, ar, en, bg, fg, mark } : { type, ar, en, bg, fg });

export const SIGNS: readonly Sign[] = [
  S("baqala", "#1f7a3e", "#ffffff", "بقالة النخيل", "Al Nakheel Baqala"), S("baqala", "#c8322b", "#ffffff", "بقالة أم سالم", "Um Salem Grocery"), S("baqala", "#f1c53a", "#7a1f1a", "بقالة الديرة", "Al Deera Mini Market"),
  S("baqala", "#2560a8", "#ffffff", "بقالة نجمة الحي", "Star of the Block"), S("baqala", "#f4f1e8", "#1f7a3e", "بقالة السدرة", "Al Sidra Foodstuff"), S("baqala", "#e2702a", "#ffffff", "بقالة الركن", "Corner Grocery"),
  S("baqala", "#17604f", "#f3d98a", "بقالة الفريج", "Al Freej Market"), S("baqala", "#ffffff", "#c8322b", "تموين بيتنا", "Baitna Supplies"),
  S("pharmacy", "#ffffff", "#1a8a4c", "صيدلية المرزام", "Al Mirzam Pharmacy", "+"), S("pharmacy", "#1a8a4c", "#ffffff", "صيدلية السدو", "Sadu Pharmacy", "+"), S("pharmacy", "#eaf4fb", "#1f63a8", "صيدلية الدهليز", "Al Dihleez Pharmacy", "+"),
  S("pharmacy", "#1f63a8", "#ffffff", "صيدلية النوير", "Al Nuwair Pharmacy", "+"), S("pharmacy", "#0f7f86", "#ffffff", "صيدلية النخلتين", "Two Palms Pharmacy", "+"),
  S("bakery", "#7a4a22", "#f6e3b8", "مخبز التنور", "Tannour Bakery"), S("bakery", "#f6e8cc", "#7a3b18", "مخابز الصاج الكبير", "Big Saj Bakery"), S("bakery", "#a8472a", "#ffffff", "مخبز الجدة", "Grandma's Oven"),
  S("bakery", "#2b2320", "#e9b85c", "فرن الحارة", "Hara Bakehouse"), S("bakery", "#e6b23c", "#4a2a12", "خبز اليوم", "Bread of the Day"),
  S("laundry", "#2b86c4", "#ffffff", "مصبغة الموج", "Al Mouj Laundry"), S("laundry", "#ffffff", "#2b6fae", "مصبغة الغيمة", "Cloud Dry Cleaning"), S("laundry", "#123f73", "#9fd3f2", "مغسلة اللؤلؤ", "Pearl Laundry"),
  S("laundry", "#7fc3e6", "#12324f", "مصبغة الدشداشة البيضاء", "White Dishdasha"), S("laundry", "#6a4a9c", "#ffffff", "كي وغسيل", "Steam & Press"),
  S("barber", "#1b1d22", "#ffffff", "صالون الوجيه", "Al Wajeeh Barber"), S("barber", "#8a1f26", "#ffffff", "حلاق الشباب", "Shabab Barbers"), S("barber", "#f2efe7", "#1b1d22", "صالون المقص الذهبي", "Golden Scissors"),
  S("barber", "#24405f", "#e6d3a0", "صالون أبو علي", "Bu Ali Gents Salon"), S("barber", "#3b2a20", "#e7c78b", "ركن الأناقة", "Gents' Corner"),
  S("phones", "#e23b2e", "#ffffff", "هواتف أبو سلك", "No Wires Phones"), S("phones", "#14161c", "#58c7ff", "نقطة موبايل", "Mobile Point"), S("phones", "#5b2d8e", "#ffffff", "عالم النقال", "World of Mobiles"),
  S("phones", "#ffffff", "#e23b2e", "تصليح هواتف سريع", "Fast Fix Phones"), S("phones", "#0f8f7f", "#ffffff", "خط ساخن", "Hotline Mobiles"),
  S("restaurant", "#a92a1c", "#ffe6b0", "مطعم المضيف", "Al Mudheef Restaurant"), S("restaurant", "#1f5a34", "#ffffff", "مشاوي السيف البحري", "Seaside Skewers"), S("restaurant", "#f0a22c", "#3a1a0c", "فلافل الساحة", "Falafel Square"),
  S("restaurant", "#26211e", "#ff8a3c", "شاورما الجمر", "Jamr Shawarma"), S("restaurant", "#2f6d8f", "#ffffff", "مطعم البحار", "The Sailor's Kitchen"), S("restaurant", "#7a1f3d", "#f7dba7", "بيت البرياني", "Biryani House"),
  S("restaurant", "#f7f2e6", "#a92a1c", "مطعم لقمة هنية", "Hanya Bites"), S("restaurant", "#c33a2c", "#fff3d2", "مجبوس أول", "Awwal Machboos"),
  S("cafe", "#2f221a", "#e8cfa6", "قهوة ثالث فنجان", "Third Finjan Coffee"), S("cafe", "#f0e7d8", "#4a2f1f", "محمصة العصرية", "Asriya Roastery"), S("cafe", "#1d3b36", "#f0e7d8", "كوب", "Koob Coffee"),
  S("cafe", "#b6543a", "#fff4e4", "مقهى الضحى", "Dhuha Café"), S("cafe", "#141414", "#ffffff", "بن وهيل", "Bean & Hail"), S("cafe", "#dcd3c4", "#1d1d1d", "ركن الكرك", "Karak Corner"),
  S("clothes", "#ffffff", "#1b1b1b", "أزياء الرتاج", "Retaj Fashion"), S("clothes", "#1b1b1b", "#e9d5ae", "دشاديش الفارس", "Al Faris Dishdasha"), S("clothes", "#9a3b5a", "#ffffff", "بوتيك لمسة", "Lamsa Boutique"),
  S("clothes", "#e7dcc9", "#5a3b2a", "عبايات الدانة", "Dana Abayas"), S("clothes", "#2e4a6b", "#ffffff", "ملابس الصغار", "Little Ones' Wear"), S("clothes", "#c9a24a", "#1b1b1b", "خياط أبو إبرة", "Bu Ibra Tailor"),
  S("electronics", "#1f57b0", "#ffffff", "إلكترونيات الأفق", "Horizon Electronics"), S("electronics", "#f3c51f", "#14161c", "بيت الأجهزة", "Appliance House"), S("electronics", "#14161c", "#7fe36a", "تقنية بلس", "Taqniya Plus"),
  S("electronics", "#c0272d", "#ffffff", "كهرباء الخليج الحديثة", "Modern Gulf Electric"), S("electronics", "#e8ecef", "#1f57b0", "شاشات وصوتيات", "Screens & Sound"),
  S("perfume", "#2a1d2e", "#e9c878", "عطور المسك", "Musk Perfumes"), S("perfume", "#5a1f2a", "#f1d9a6", "بخور الدار", "Dar Bukhoor"), S("perfume", "#f3ead9", "#7a5a24", "دكان الطيب والمبخر", "The Mabkhar Shop"),
  S("perfume", "#143b33", "#e9c878", "نفحات", "Nafahat"),
  S("coop", "#1f7a3e", "#ffffff", "الجمعية التعاونية", "Co-operative Society"), S("coop", "#ffffff", "#1f7a3e", "السوق المركزي", "Central Market"),
];
/** what an apartment building's entrance says */
export const NAMES: readonly { ar: string; en: string }[] = [
  { ar: "عمارة الندى", en: "Al Nada Building" }, { ar: "برج المها", en: "Al Maha Residence" }, { ar: "عمارة الصفاة", en: "Al Safat Building" }, { ar: "سكن الريان", en: "Al Rayyan Flats" },
  { ar: "عمارة البدر", en: "Al Bader Building" }, { ar: "مجمع الهدى", en: "Al Huda Complex" }, { ar: "عمارة لؤلؤة", en: "Lulua House" }, { ar: "سكن المرجان", en: "Marjan Residence" },
];
/** what a workshop's bays say over their shutters */
export const TRADES: readonly { ar: string; en: string; bg: string; fg: string }[] = [
  { ar: "كراج الطريق", en: "Al Tareeq Garage", bg: "#e3b61f", fg: "#1b1b1b" }, { ar: "تبديل زيوت", en: "Oil Change", bg: "#d2372f", fg: "#ffffff" }, { ar: "إطارات وبطاريات", en: "Tyres & Batteries", bg: "#2f6fb5", fg: "#ffffff" },
  { ar: "سمكرة وصبغ", en: "Bodywork & Paint", bg: "#3f9a52", fg: "#ffffff" }, { ar: "كهرباء سيارات", en: "Auto Electric", bg: "#e57b24", fg: "#ffffff" }, { ar: "ميزان وفحص", en: "Alignment & Check", bg: "#f1ece0", fg: "#a8231c" },
  { ar: "قطع غيار", en: "Spare Parts", bg: "#23282e", fg: "#f0c33c" }, { ar: "حدادة ولحام", en: "Welding Works", bg: "#5a6470", fg: "#ffffff" },
];
/** the first cell of the buildings' names, and of the workshops' */
export const NAME_CELL = SIGNS.length;
export const TRADE_CELL = NAME_CELL + NAMES.length;
/** the first of the badges that hang out by a shop's door: one a kind of shop (SHOP_TYPES), drawn square across its whole cell */
export const BADGE_CELL = TRADE_CELL + TRADES.length;
const BADGES: Record<ShopType, [string, string]> = {
  baqala: ["#1f7a3e", "#ffffff"], pharmacy: ["#ffffff", "#1a8a4c"], bakery: ["#7a4a22", "#f6e3b8"], laundry: ["#2b86c4", "#ffffff"], barber: ["#1b1d22", "#e6d3a0"], phones: ["#e23b2e", "#ffffff"],
  restaurant: ["#a92a1c", "#ffe6b0"], cafe: ["#2f221a", "#e8cfa6"], clothes: ["#9a3b5a", "#ffffff"], electronics: ["#1f57b0", "#ffffff"], perfume: ["#2a1d2e", "#e9c878"], coop: ["#1f7a3e", "#ffffff"],
};

/** a trade's mark in one colour, on a square 1 × 1 */
function markOf(g: CanvasRenderingContext2D, type: ShopType, fg: string, bg: string): void {
  const box = (x: number, y: number, w: number, h: number, r = 0.03): void => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }, line = (...p: number[]): void => { g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let k = 2; k < p.length; k += 2) g.lineTo(p[k]!, p[k + 1]!); g.stroke(); };
  g.fillStyle = g.strokeStyle = fg; g.lineWidth = 0.05; g.lineCap = g.lineJoin = "round";
  switch (type) {
    case "pharmacy": box(0.4, 0.2, 0.2, 0.6); box(0.2, 0.4, 0.6, 0.2); break;
    case "cafe": g.beginPath(); g.moveTo(0.24, 0.42); g.lineTo(0.68, 0.42); g.quadraticCurveTo(0.68, 0.76, 0.46, 0.76); g.quadraticCurveTo(0.24, 0.76, 0.24, 0.42); g.fill(); g.beginPath(); g.arc(0.69, 0.54, 0.09, -1.4, 1.6); g.stroke(); for (const x of [0.36, 0.5]) { g.beginPath(); g.moveTo(x, 0.35); g.bezierCurveTo(x + 0.06, 0.29, x - 0.05, 0.25, x + 0.02, 0.18); g.stroke(); } break;
    case "bakery": g.beginPath(); g.ellipse(0.5, 0.55, 0.32, 0.19, 0, 0, 7); g.fill(); g.strokeStyle = bg; for (const x of [0.36, 0.5, 0.64]) line(x - 0.04, 0.47, x + 0.04, 0.62); break;
    case "laundry": box(0.24, 0.2, 0.52, 0.6, 0.06); g.fillStyle = bg; g.beginPath(); g.arc(0.5, 0.56, 0.17, 0, 7); g.fill(); box(0.3, 0.26, 0.2, 0.05); g.fillStyle = fg; g.beginPath(); g.arc(0.5, 0.56, 0.17, 0.2, Math.PI - 0.2); g.fill(); break;
    case "barber": for (const e of [-1, 1]) { line(0.5 + e * 0.17, 0.2, 0.5 - e * 0.13, 0.62); g.beginPath(); g.arc(0.5 - e * 0.18, 0.7, 0.09, 0, 7); g.stroke(); } break;
    case "phones": box(0.34, 0.16, 0.32, 0.68, 0.06); g.fillStyle = bg; box(0.38, 0.24, 0.24, 0.46, 0.01); break;
    case "restaurant": line(0.36, 0.2, 0.36, 0.8); line(0.27, 0.2, 0.27, 0.36, 0.36, 0.44, 0.45, 0.36, 0.45, 0.2); g.beginPath(); g.ellipse(0.64, 0.32, 0.08, 0.13, 0, 0, 7); g.fill(); line(0.64, 0.4, 0.64, 0.8); break;
    case "clothes": g.beginPath(); for (const [x, y] of [[0.36, 0.2], [0.18, 0.34], [0.26, 0.48], [0.34, 0.42], [0.3, 0.82], [0.7, 0.82], [0.66, 0.42], [0.74, 0.48], [0.82, 0.34], [0.64, 0.2], [0.5, 0.29]] as const) g.lineTo(x, y); g.fill(); break;
    case "electronics": g.beginPath(); for (const [x, y] of [[0.56, 0.14], [0.28, 0.56], [0.48, 0.56], [0.42, 0.86], [0.72, 0.42], [0.52, 0.42]] as const) g.lineTo(x, y); g.fill(); break;
    case "perfume": box(0.3, 0.42, 0.4, 0.4, 0.06); box(0.44, 0.3, 0.12, 0.12, 0); box(0.38, 0.2, 0.24, 0.1, 0.02); break;
    default: line(0.18, 0.28, 0.28, 0.28, 0.38, 0.62, 0.72, 0.62, 0.8, 0.36, 0.31, 0.36); for (const x of [0.43, 0.67]) { g.beginPath(); g.arc(x, 0.74, 0.05, 0, 7); g.fill(); }
  }
}

const BY = new Map<ShopType, number[]>();
SIGNS.forEach((s, k) => (BY.get(s.type) ?? BY.set(s.type, []).get(s.type)!).push(k));
/** a sign for a kind of shop, by a seed */
export function signFor(type: ShopType, seed: number): number {
  const l = BY.get(type)!;
  return l[(seed >>> 0) % l.length]!;
}

let tex: THREE.CanvasTexture | null = null;
/** the signs' picture */
export function signTexture(phone = false): THREE.Texture {
  if (tex) return tex;
  const W = phone ? 256 : 512, H = phone ? 48 : 96, c = document.createElement("canvas");
  c.width = W * SIGN_COLS; c.height = H * SIGN_ROWS;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2b2f33"; g.fillRect(0, 0, c.width, c.height);
  const fit = (t: string, w: number, px: number, arabic: boolean): void => {
    const font = (s: number) => `${arabic ? 700 : 600} ${s}px ${arabic ? '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial' : '"Helvetica Neue", Arial'}, sans-serif`;
    g.direction = arabic ? "rtl" : "ltr";
    g.font = font(px);
    const m = g.measureText(t).width;
    if (m > w) g.font = font(Math.max(8, Math.floor(px * w / m)));
  };
  const one = (k: number, s: { ar: string; en: string; bg: string; fg: string; mark?: string }, type?: ShopType): void => {
    const x = (k % SIGN_COLS) * W, y = Math.floor(k / SIGN_COLS) * H;
    g.save();
    g.beginPath(); g.rect(x, y, W, H); g.clip();
    g.fillStyle = s.bg; g.fillRect(x, y, W, H);
    // (a soft light from above, a rim)
    const sh = g.createLinearGradient(0, y, 0, y + H);
    sh.addColorStop(0, "rgba(255,255,255,0.14)"); sh.addColorStop(0.5, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(0,0,0,0.16)");
    g.fillStyle = sh; g.fillRect(x, y, W, H);
    g.strokeStyle = s.fg; g.globalAlpha = 0.45; g.lineWidth = H * 0.03;
    if (k % 3 === 0) g.strokeRect(x + H * 0.07, y + H * 0.07, W - H * 0.14, H * 0.86);
    else if (k % 3 === 1) { g.fillStyle = s.fg; g.fillRect(x, y + H * 0.93, W, H * 0.07); }
    g.globalAlpha = 1;
    g.fillStyle = s.fg; g.textAlign = "center"; g.textBaseline = "middle";
    let x0 = x + H * 0.2, w = W - H * 0.4;
    if (type && !s.mark && k % 3 !== 2) {
      // (its trade's mark at one end)
      const S = H * 0.86, at = k % 2 ? x + H * 0.08 : x + W - S - H * 0.08;
      g.save(); g.translate(at, y + H * 0.07); g.scale(S, S); markOf(g, type, s.fg, s.bg); g.restore();
      g.fillStyle = s.fg; if (k % 2) x0 += S; w -= S;
    }
    if (s.mark) { g.fillRect(x + H * 0.42, y + H * 0.2, H * 0.2, H * 0.6); g.fillRect(x + H * 0.22, y + H * 0.4, H * 0.6, H * 0.2); x0 += H * 0.8; w -= H * 0.8; }
    if (k % 2) {
      // Arabic on the right, English on the left
      fit(s.ar, w * 0.5, H * 0.5, true); g.fillText(s.ar, x0 + w * 0.74, y + H * 0.48);
      fit(s.en, w * 0.44, H * 0.3, false); g.fillText(s.en, x0 + w * 0.23, y + H * 0.52);
    } else {
      fit(s.ar, w, H * 0.46, true); g.fillText(s.ar, x0 + w / 2, y + H * 0.35);
      fit(s.en, w, H * 0.25, false); g.fillText(s.en, x0 + w / 2, y + H * 0.76);
    }
    g.restore();
  };
  SIGNS.forEach((s, k) => one(k, s, s.type));
  NAMES.forEach((s, k) => one(NAME_CELL + k, { ...s, bg: ["#2c2a27", "#e9e2d2"][k % 2]!, fg: ["#d9b873", "#3a2f22"][k % 2]! }));
  TRADES.forEach((s, k) => one(TRADE_CELL + k, s));
  SHOP_TYPES.forEach((t, i) => {
    const k = BADGE_CELL + i, [bg, fg] = BADGES[t];
    g.save(); g.translate((k % SIGN_COLS) * W, Math.floor(k / SIGN_COLS) * H); g.scale(W, H);
    g.fillStyle = fg; g.fillRect(0, 0, 1, 1); g.fillStyle = bg; g.fillRect(0.05, 0.05, 0.9, 0.9);
    markOf(g, t, fg, bg);
    g.restore();
  });
  tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
