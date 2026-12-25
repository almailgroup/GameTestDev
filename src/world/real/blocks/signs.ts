/**
 * Real-size Kuwait's shop signs: made-up names (no real brands), Arabic over English or side by side,
 * by what the shop sells, all in one picture a sign's cell is read from, on boards of many colours. A shop's sign and its inside
 * (../interiors) go by the same list, so a pharmacy's sign has a pharmacy behind it.
 */
import * as THREE from "three";

/** what a shop is (new ones at the end: other layers keep these by number) */
export const SHOP_TYPES = ["baqala", "pharmacy", "bakery", "laundry", "barber", "phones", "restaurant", "cafe", "clothes", "electronics", "perfume", "coop", "gold", "tailor"] as const;
export type ShopType = (typeof SHOP_TYPES)[number];

/** a wall whose spec is this or more is a sign: its cell is the rest */
export const SIGN_BASE = 100;
export const SIGN_COLS = 4;
export const SIGN_ROWS = 24;
/** the picture holds letters alone, a set in each of its three colours: the board's colour and the letters' are the sign's own (material.ts), so one name can be on any board */
export const SIGN_PAGES = 3;

/** what a sign's letters are painted in, by number */
export const INKS = ["#ffffff", "#f6e3b8", "#e9c878", "#1b1b1b", "#1a8a4c", "#c8322b", "#1f63a8", "#4a2f1f", "#58c7ff", "#ff9a4c"] as const;
/** the boards: their colour and their letters' */
const BOARDS = {
  baqala: [["#1f7a3e", 0], ["#c8322b", 0], ["#f1c53a", 7], ["#2560a8", 0], ["#f4f1e8", 4], ["#e2702a", 0], ["#17604f", 1], ["#ffffff", 5]],
  pharmacy: [["#ffffff", 4], ["#1a8a4c", 0], ["#eaf4fb", 6], ["#1f63a8", 0], ["#0f7f86", 0], ["#dff0e4", 4]],
  bakery: [["#7a4a22", 1], ["#f6e8cc", 7], ["#a8472a", 0], ["#2b2320", 2], ["#e6b23c", 7], ["#5b6b4a", 1]],
  laundry: [["#2b86c4", 0], ["#ffffff", 6], ["#123f73", 8], ["#7fc3e6", 3], ["#6a4a9c", 0], ["#d9ecf2", 6]],
  barber: [["#1b1d22", 0], ["#8a1f26", 0], ["#f2efe7", 3], ["#24405f", 2], ["#3b2a20", 2], ["#2f4a3c", 1]],
  phones: [["#e23b2e", 0], ["#14161c", 8], ["#5b2d8e", 0], ["#ffffff", 5], ["#0f8f7f", 0], ["#f3c51f", 3]],
  restaurant: [["#a92a1c", 1], ["#1f5a34", 0], ["#f0a22c", 7], ["#26211e", 9], ["#2f6d8f", 0], ["#7a1f3d", 1], ["#f7f2e6", 5], ["#4a3a2c", 2]],
  cafe: [["#2f221a", 1], ["#f0e7d8", 7], ["#1d3b36", 1], ["#b6543a", 0], ["#141414", 0], ["#dcd3c4", 3], ["#6f7f6a", 0]],
  clothes: [["#ffffff", 3], ["#1b1b1b", 2], ["#9a3b5a", 0], ["#e7dcc9", 7], ["#2e4a6b", 0], ["#c9a24a", 3], ["#5f6f58", 0]],
  electronics: [["#1f57b0", 0], ["#f3c51f", 3], ["#14161c", 8], ["#c0272d", 0], ["#e8ecef", 6], ["#3a4a5a", 9]],
  perfume: [["#2a1d2e", 2], ["#5a1f2a", 1], ["#f3ead9", 7], ["#143b33", 2], ["#6d5a3a", 0]],
  coop: [["#1f7a3e", 0], ["#ffffff", 4], ["#1f5f9a", 0], ["#e2702a", 0]],
  gold: [["#5a1420", 2], ["#141414", 2], ["#123a34", 2], ["#f3e7c8", 7], ["#2b2350", 2]],
  tailor: [["#24405f", 0], ["#f0e9da", 3], ["#4a3a2c", 1], ["#7c2f3a", 0], ["#c9b27e", 3]],
  name: [["#2c2a27", 2], ["#e9e2d2", 7], ["#8a7a62", 0], ["#3b4a54", 0], ["#f4f2ec", 3], ["#5a2a24", 1]],
  trade: [["#e3b61f", 3], ["#d2372f", 0], ["#2f6fb5", 0], ["#3f9a52", 0], ["#e57b24", 0], ["#f1ece0", 5], ["#23282e", 2], ["#5a6470", 0]],
} as const satisfies Record<ShopType | "name" | "trade", readonly (readonly [string, number])[]>;
/** the board and the letters of a sign, by what it is and a number */
export function boardFor(type: ShopType | "name" | "trade", n: number): { col: string; ink: number } { const l = BOARDS[type], [col, ink] = l[(n >>> 0) % l.length]!; return { col, ink }; }

interface Sign { type: ShopType; ar: string; en: string }
const S = (type: ShopType, ar: string, en: string): Sign => ({ type, ar, en });

/** words shops here are called by (the sea's, the desert's, the old houses', somebody's uncle): each trade takes its own run of them */
const WORDS: readonly (readonly [string, string])[] = [
  ["العرفج", "Al Arfaj"], ["المحار", "Al Mahhar"], ["البغلة", "Al Baghla"], ["الشراع", "Al Shiraa"], ["القفال", "Al Gaffal"], ["النهام", "Al Nahham"], ["المرساة", "The Anchor"], ["الروشنة", "Al Roshna"],
  ["الليوان", "Al Liwan"], ["الحوش", "Al Hosh"], ["الدروازة", "Al Derwaza"], ["الوسم", "Al Wasm"], ["الثريا", "Thurayya"], ["سهيل", "Suhail"], ["القمرة", "Al Gamra"], ["الخزامى", "Al Khuzama"],
  ["الرمث", "Al Rimth"], ["الحباري", "Al Hubara"], ["القطا", "Al Gata"], ["الدلة", "Al Dallah"], ["الزعفران", "Zafaran"], ["البخنق", "Al Bukhnuq"], ["المرتعشة", "Al Murtasha"], ["السنبوك", "Al Sanbook"],
  ["بو ناصر", "Bu Nasser"], ["أم حمد", "Um Hamad"], ["العم صالح", "Uncle Saleh"], ["الخالة نورة", "Auntie Noura"], ["بو خليفة", "Bu Khalifa"], ["الظبي", "Al Dhabi"], ["الغدير", "Al Ghadeer"], ["الشط", "Al Shatt"],
  ["النخلة العودة", "The Old Palm"], ["الفرضة", "Al Furdha"], ["البرج القديم", "Old Tower"], ["الحداق", "Al Haddag"], ["الجليب", "Al Jleeb"], ["الكشتة", "Al Kashta"],
];
/** how a trade says itself round a name (#) */
const SAYS: Partial<Record<ShopType, readonly (readonly [string, string])[]>> = {
  baqala: [["بقالة #", "# Grocery"], ["تموينات #", "# Foodstuff"], ["ميني ماركت #", "# Mini Market"]],
  pharmacy: [["صيدلية #", "# Pharmacy"]],
  bakery: [["مخبز #", "# Bakery"], ["حلويات #", "# Sweets"]],
  laundry: [["مصبغة #", "# Laundry"], ["كي #", "# Pressing"]],
  barber: [["صالون #", "# Gents Salon"], ["حلاق #", "# Barber"]],
  phones: [["هواتف #", "# Phones"], ["# موبايل", "# Mobile"]],
  restaurant: [["مطعم #", "# Restaurant"], ["مشويات #", "# Grills"], ["مطبخ #", "# Kitchen"]],
  cafe: [["قهوة #", "# Coffee"], ["مقهى #", "# Café"]],
  clothes: [["أزياء #", "# Fashion"], ["عبايات #", "# Abayas"]],
  electronics: [["إلكترونيات #", "# Electronics"]],
  perfume: [["عطور #", "# Perfumes"], ["عود #", "# Oud"]],
  gold: [["مجوهرات #", "# Jewellery"], ["ذهب #", "# Gold"]],
  tailor: [["خياط #", "# Tailor"], ["أقمشة #", "# Textiles"]],
};
/** how many of each trade are named so (over the ones named by hand) */
const MORE: Partial<Record<ShopType, number>> = { baqala: 22, pharmacy: 8, bakery: 9, laundry: 8, barber: 8, phones: 8, restaurant: 12, cafe: 11, clothes: 10, electronics: 8, perfume: 9, gold: 13, tailor: 13 };

export const SIGNS: readonly Sign[] = [
  S("baqala", "بقالة النخيل", "Al Nakheel Baqala"), S("baqala", "بقالة أم سالم", "Um Salem Grocery"), S("baqala", "بقالة الديرة", "Al Deera Mini Market"), S("baqala", "بقالة نجمة الحي", "Star of the Block"),
  S("baqala", "بقالة السدرة", "Al Sidra Foodstuff"), S("baqala", "بقالة الركن", "Corner Grocery"), S("baqala", "بقالة الفريج", "Al Freej Market"), S("baqala", "تموين بيتنا", "Baitna Supplies"),
  S("pharmacy", "صيدلية المرزام", "Al Mirzam Pharmacy"), S("pharmacy", "صيدلية السدو", "Sadu Pharmacy"), S("pharmacy", "صيدلية الدهليز", "Al Dihleez Pharmacy"), S("pharmacy", "صيدلية النوير", "Al Nuwair Pharmacy"), S("pharmacy", "صيدلية النخلتين", "Two Palms Pharmacy"),
  S("bakery", "مخبز التنور", "Tannour Bakery"), S("bakery", "مخابز الصاج الكبير", "Big Saj Bakery"), S("bakery", "مخبز الجدة", "Grandma's Oven"), S("bakery", "فرن الحارة", "Hara Bakehouse"), S("bakery", "خبز اليوم", "Bread of the Day"),
  S("laundry", "مصبغة الموج", "Al Mouj Laundry"), S("laundry", "مصبغة الغيمة", "Cloud Dry Cleaning"), S("laundry", "مغسلة اللؤلؤ", "Pearl Laundry"), S("laundry", "مصبغة الدشداشة البيضاء", "White Dishdasha"), S("laundry", "كي وغسيل", "Steam & Press"),
  S("barber", "صالون الوجيه", "Al Wajeeh Barber"), S("barber", "حلاق الشباب", "Shabab Barbers"), S("barber", "صالون المقص الذهبي", "Golden Scissors"), S("barber", "صالون أبو علي", "Bu Ali Gents Salon"), S("barber", "ركن الأناقة", "Gents' Corner"),
  S("phones", "هواتف أبو سلك", "No Wires Phones"), S("phones", "نقطة موبايل", "Mobile Point"), S("phones", "عالم النقال", "World of Mobiles"), S("phones", "تصليح هواتف سريع", "Fast Fix Phones"), S("phones", "خط ساخن", "Hotline Mobiles"),
  S("restaurant", "مطعم المضيف", "Al Mudheef Restaurant"), S("restaurant", "مشاوي السيف البحري", "Seaside Skewers"), S("restaurant", "فلافل الساحة", "Falafel Square"), S("restaurant", "شاورما الجمر", "Jamr Shawarma"),
  S("restaurant", "مطعم البحار", "The Sailor's Kitchen"), S("restaurant", "بيت البرياني", "Biryani House"), S("restaurant", "مطعم لقمة هنية", "Hanya Bites"), S("restaurant", "مجبوس أول", "Awwal Machboos"),
  S("cafe", "قهوة ثالث فنجان", "Third Finjan Coffee"), S("cafe", "محمصة العصرية", "Asriya Roastery"), S("cafe", "كوب", "Koob Coffee"), S("cafe", "مقهى الضحى", "Dhuha Café"), S("cafe", "بن وهيل", "Bean & Hail"), S("cafe", "ركن الكرك", "Karak Corner"),
  S("clothes", "أزياء الرتاج", "Retaj Fashion"), S("clothes", "دشاديش الفارس", "Al Faris Dishdasha"), S("clothes", "بوتيك لمسة", "Lamsa Boutique"), S("clothes", "عبايات الدانة", "Dana Abayas"), S("clothes", "ملابس الصغار", "Little Ones' Wear"),
  S("electronics", "إلكترونيات الأفق", "Horizon Electronics"), S("electronics", "بيت الأجهزة", "Appliance House"), S("electronics", "تقنية بلس", "Taqniya Plus"), S("electronics", "كهرباء الخليج الحديثة", "Modern Gulf Electric"), S("electronics", "شاشات وصوتيات", "Screens & Sound"),
  S("perfume", "عطور المسك", "Musk Perfumes"), S("perfume", "بخور الدار", "Dar Bukhoor"), S("perfume", "دكان الطيب والمبخر", "The Mabkhar Shop"), S("perfume", "نفحات", "Nafahat"),
  S("gold", "سوار", "Siwar"), S("gold", "ميزان الذهب", "The Gold Scales"), S("tailor", "خياط أبو إبرة", "Bu Ibra Tailor"), S("tailor", "خيط وإبرة", "Needle & Thread"),
  S("coop", "الجمعية التعاونية", "Co-operative Society"), S("coop", "السوق المركزي", "Central Market"), S("coop", "جمعية الفريج", "Al Freej Co-op"), S("coop", "سوق الأهالي", "Al Ahali Market"), S("coop", "تعاونية الدار", "Al Dar Co-operative"), S("coop", "السوق الكبير", "The Big Market"),
  ...(Object.keys(MORE) as ShopType[]).flatMap((type, t) => Array.from({ length: MORE[type]! }, (_, k) => { const w = WORDS[(t * 11 + k) % WORDS.length]!, says = SAYS[type]!, q = says[k % says.length]!; return S(type, q[0].replace("#", w[0]), q[1].replace("#", w[1])); })),
];
/** what an apartment building's entrance says */
export const NAMES: readonly { ar: string; en: string }[] = [
  { ar: "عمارة الندى", en: "Al Nada Building" }, { ar: "برج المها", en: "Al Maha Residence" }, { ar: "عمارة الصفاة", en: "Al Safat Building" }, { ar: "سكن الريان", en: "Al Rayyan Flats" },
  { ar: "عمارة البدر", en: "Al Bader Building" }, { ar: "مجمع الهدى", en: "Al Huda Complex" }, { ar: "عمارة لؤلؤة", en: "Lulua House" }, { ar: "سكن المرجان", en: "Marjan Residence" },
  { ar: "عمارة السدرة", en: "Sidra House" }, { ar: "بناية الوفاء", en: "Al Wafa Building" }, { ar: "سكن النسيم", en: "Al Naseem Flats" }, { ar: "عمارة العرفج", en: "Arfaj Court" },
  { ar: "برج السلام", en: "Al Salam Tower" }, { ar: "مجمع الديرة", en: "Al Deera Complex" }, { ar: "عمارة الشمال", en: "North Wind House" }, { ar: "بناية بو سعد", en: "Bu Saad Building" },
  { ar: "سكن القمر", en: "Moon Residence" }, { ar: "عمارة الأصالة", en: "Al Asala Building" }, { ar: "برج المرقاب", en: "Mirgab View" }, { ar: "عمارة الفجر", en: "Al Fajr Building" },
];
/** what a workshop's bays say over their shutters */
export const TRADES: readonly { ar: string; en: string }[] = [
  { ar: "كراج الطريق", en: "Al Tareeq Garage" }, { ar: "تبديل زيوت", en: "Oil Change" }, { ar: "إطارات وبطاريات", en: "Tyres & Batteries" }, { ar: "سمكرة وصبغ", en: "Bodywork & Paint" }, { ar: "كهرباء سيارات", en: "Auto Electric" },
  { ar: "ميزان وفحص", en: "Alignment & Check" }, { ar: "قطع غيار", en: "Spare Parts" }, { ar: "حدادة ولحام", en: "Welding Works" }, { ar: "زجاج سيارات", en: "Car Glass" }, { ar: "نجارة", en: "Carpentry" }, { ar: "تكييف وتبريد", en: "Cooling & A/C" },
  { ar: "مواد بناء", en: "Building Materials" }, { ar: "رخام وجرانيت", en: "Marble & Granite" }, { ar: "أدوات صحية", en: "Sanitary Ware" }, { ar: "تنجيد وستائر", en: "Upholstery" }, { ar: "مخازن الوسم", en: "Al Wasm Stores" },
];
/** the first cell of the buildings' names, and of the workshops' */
export const NAME_CELL = SIGNS.length;
export const TRADE_CELL = NAME_CELL + NAMES.length;
/** the first of the badges that hang out by a shop's door: one a kind of shop (SHOP_TYPES), drawn square across its whole cell */
export const BADGE_CELL = TRADE_CELL + TRADES.length;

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
    case "gold": g.beginPath(); g.arc(0.5, 0.6, 0.2, 0, 7); g.lineWidth = 0.07; g.stroke(); g.beginPath(); for (const [x, y] of [[0.38, 0.22], [0.62, 0.22], [0.7, 0.32], [0.5, 0.46], [0.3, 0.32]] as const) g.lineTo(x, y); g.fill(); break;
    case "tailor": line(0.26, 0.78, 0.7, 0.22); g.beginPath(); g.arc(0.72, 0.2, 0.05, 0, 7); g.stroke(); g.beginPath(); g.moveTo(0.72, 0.24); g.bezierCurveTo(0.9, 0.5, 0.4, 0.5, 0.66, 0.8); g.stroke(); break;
    case "perfume": box(0.3, 0.42, 0.4, 0.4, 0.06); box(0.44, 0.3, 0.12, 0.12, 0); box(0.38, 0.2, 0.24, 0.1, 0.02); break;
    default: line(0.18, 0.28, 0.28, 0.28, 0.38, 0.62, 0.72, 0.62, 0.8, 0.36, 0.31, 0.36); for (const x of [0.43, 0.67]) { g.beginPath(); g.arc(x, 0.74, 0.05, 0, 7); g.fill(); }
  }
}

const BY = new Map<ShopType, number[]>();
SIGNS.forEach((s, k) => (BY.get(s.type) ?? BY.set(s.type, []).get(s.type)!).push(k));
/** how many names a kind of shop has */
export const signCount = (type: ShopType): number => BY.get(type)!.length;
/** a sign for a kind of shop, by a number (the numbers after it: other names, as long as there are any) */
export function signFor(type: ShopType, seed: number): number {
  const l = BY.get(type)!;
  return l[(seed >>> 0) % l.length]!;
}

let tex: THREE.CanvasTexture | null = null;
/** the signs' picture: white letters on black, a set in its red, one in its green, one in its blue */
export function signTexture(phone = false): THREE.Texture {
  if (tex) return tex;
  const W = phone ? 256 : 512, H = phone ? 48 : 96, c = document.createElement("canvas"), page = document.createElement("canvas"), PER = SIGN_COLS * SIGN_ROWS;
  c.width = page.width = W * SIGN_COLS; c.height = page.height = H * SIGN_ROWS;
  const all = c.getContext("2d")!, g = page.getContext("2d")!;
  const fit = (t: string, w: number, px: number, arabic: boolean): void => {
    const font = (s: number) => `${arabic ? 700 : 600} ${s}px ${arabic ? '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial' : '"Helvetica Neue", Arial'}, sans-serif`;
    g.direction = arabic ? "rtl" : "ltr";
    g.font = font(px);
    const m = g.measureText(t).width;
    if (m > w) g.font = font(Math.max(8, Math.floor(px * w / m)));
  };
  const one = (k: number, s: { ar: string; en: string }, type?: ShopType): void => {
    const x = (k % SIGN_COLS) * W, y = Math.floor(k % PER / SIGN_COLS) * H;
    g.save();
    g.beginPath(); g.rect(x, y, W, H); g.clip();
    // (a rim, or a line along its foot, or neither)
    g.fillStyle = g.strokeStyle = "#fff"; g.globalAlpha = 0.45; g.lineWidth = H * 0.03;
    if (k % 3 === 0) g.strokeRect(x + H * 0.07, y + H * 0.07, W - H * 0.14, H * 0.86);
    else if (k % 3 === 1) g.fillRect(x, y + H * 0.93, W, H * 0.07);
    g.globalAlpha = 1;
    g.textAlign = "center"; g.textBaseline = "middle";
    let x0 = x + H * 0.2, w = W - H * 0.4;
    if (type && (k % 3 !== 2 || type === "pharmacy")) {
      // (its trade's mark at one end)
      const S = H * 0.86, at = k % 2 ? x + H * 0.08 : x + W - S - H * 0.08;
      g.save(); g.translate(at, y + H * 0.07); g.scale(S, S); markOf(g, type, "#fff", "#000"); g.restore();
      if (k % 2) x0 += S; w -= S;
    }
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
  for (let q = 0; q < SIGN_PAGES; q++) {
    const mine = (k: number): boolean => Math.floor(k / PER) === q;
    g.globalCompositeOperation = "source-over"; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
    SIGNS.forEach((s, k) => { if (mine(k)) one(k, s, s.type); });
    NAMES.forEach((s, k) => { if (mine(NAME_CELL + k)) one(NAME_CELL + k, s); });
    TRADES.forEach((s, k) => { if (mine(TRADE_CELL + k)) one(TRADE_CELL + k, s); });
    SHOP_TYPES.forEach((t, i) => {
      const k = BADGE_CELL + i;
      if (!mine(k)) return;
      g.save(); g.translate((k % SIGN_COLS) * W, Math.floor(k % PER / SIGN_COLS) * H); g.scale(W, H);
      g.fillStyle = "#fff"; g.fillRect(0, 0, 1, 1); g.fillStyle = "#000"; g.fillRect(0.05, 0.05, 0.9, 0.9);
      markOf(g, t, "#fff", "#000");
      g.restore();
    });
    g.globalCompositeOperation = "multiply"; g.fillStyle = ["#f00", "#0f0", "#00f"][q]!; g.fillRect(0, 0, c.width, c.height);
    all.globalCompositeOperation = q ? "lighter" : "source-over"; all.drawImage(page, 0, 0);
  }
  page.width = page.height = 0;
  tex = new THREE.CanvasTexture(c);
  // (a mask, not a picture: its numbers are read as they are)
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}
