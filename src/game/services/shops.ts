import type { Food } from "./energy";
import type { StuffId } from "./stuff";
import { T, type Text } from "./text";

/**
 * What can be ordered, and from where. The shops are the streets' own (the made-up names over the
 * doors in src/world/real/blocks/signs.ts); each has branches in a few areas of the map. Prices are
 * in fils, as such things cost in Kuwait.
 */
export type ShopApp = "food" | "coffee" | "grocery";

export interface Item {
  id: string;
  name: Text;
  fils: number;
  /** something to eat or drink there and then ... */
  food?: Food;
  /** ... or to keep, and how many of it */
  stuff?: StuffId;
  n?: number;
}

export interface ShopDef {
  id: string;
  app: ShopApp;
  name: Text;
  /** what it's known for, two or three words */
  line: Text;
  /** the areas (map names) it has a branch in */
  areas: readonly string[];
  /** its best first: what "the usual" is before there is one */
  items: readonly Item[];
}

const eat = (food: Food) => (id: string, en: string, ar: string, fils: number): Item => ({ id, name: T(en, ar), fils, food });
const meal = eat("meal"), snack = eat("snack"), drink = eat("drink");
const keep = (id: string, en: string, ar: string, fils: number, stuff: StuffId, n = 1): Item => ({ id, name: T(en, ar), fils, stuff, n });

export const SHOPS: readonly ShopDef[] = [
  // ---- meals -------------------------------------------------------------------------------------
  {
    id: "machboos", app: "food", name: T("Awwal Machboos", "مجبوس أول"), line: T("Kuwaiti home cooking", "أكل كويتي بيتي"), areas: ["Sharq", "Salmiya", "Farwaniya", "Jahra", "Sabah Al Salem"],
    items: [
      meal("chicken-machboos", "Chicken machboos", "مجبوس دياي", 2_500), meal("lamb-machboos", "Lamb machboos", "مجبوس لحم", 3_750), meal("fish-mutabbaq", "Mutabbaq zubaidi", "مطبق زبيدي", 5_500), meal("jireesh", "Jireesh", "جريش", 1_750),
      meal("harees", "Harees", "هريس", 1_750), snack("sambosa", "Sambousa, five", "سمبوسة، خمس حبات", 1_000), snack("lugaimat", "Lugaimat", "لقيمات", 1_250), drink("laban", "Laban", "لبن", 250),
    ],
  },
  {
    id: "shawarma", app: "food", name: T("Jamr Shawarma", "شاورما الجمر"), line: T("Shawarma off the coals", "شاورما على الجمر"), areas: ["Salmiya", "Hawally", "Jabriya", "Khaitan", "Mahboula", "Jahra"],
    items: [
      snack("chicken-shawarma", "Chicken shawarma", "شاورما دياي", 500), snack("meat-shawarma", "Meat shawarma", "شاورما لحم", 600), meal("shawarma-plate", "Shawarma plate", "صحن شاورما", 1_750), meal("arabi", "Arabic shawarma, cut", "شاورما عربي مقطع", 1_900),
      snack("fries", "Fries", "بطاط", 500), snack("hummus", "Hummus", "حمص", 650), drink("ayran", "Ayran", "عيران", 300),
    ],
  },
  {
    id: "burgers", app: "food", name: T("Hanya Bites", "مطعم لقمة هنية"), line: T("Burgers and wraps", "برغر وسندويشات"), areas: ["Shaab", "Salmiya", "Mishrif", "Jaber Al-Ahmad", "Al-Fintas"],
    items: [
      meal("burger", "Cheeseburger", "تشيز برغر", 1_950), meal("double-burger", "Double burger", "دبل برغر", 2_750), meal("chicken-burger", "Crispy chicken burger", "برغر دياي كرسبي", 2_000), snack("sliders", "Three little burgers", "ثلاث برغر صغار", 1_850),
      snack("loaded-fries", "Loaded fries", "بطاط بالجبن", 1_250), snack("date-shake", "Date milkshake", "ميلك شيك تمر", 1_500), drink("lemonade", "Lemon and mint", "ليمون ونعناع", 1_000),
    ],
  },
  {
    id: "biryani", app: "food", name: T("Biryani House", "بيت البرياني"), line: T("Biryani and curries", "برياني وكاري"), areas: ["Farwaniya", "Jileeb Al-Shiyukh", "Hawally", "Fahaheel", "Salmiya"],
    items: [
      meal("chicken-biryani", "Chicken biryani", "برياني دياي", 1_500), meal("mutton-biryani", "Mutton biryani", "برياني لحم", 2_250), meal("butter-chicken", "Butter chicken", "بتر تشيكن", 1_900), meal("dal", "Dal and rice", "دال وعيش", 1_000),
      snack("paratha", "Two parathas", "براتا حبتين", 400), snack("samosa", "Samosas, three", "سمبوسة، ثلاث حبات", 450), drink("mango-lassi", "Mango lassi", "لاسي مانجو", 750),
    ],
  },
  {
    id: "seafood", app: "food", name: T("The Sailor's Kitchen", "مطعم البحار"), line: T("Fish and shrimp", "سمك وربيان"), areas: ["Sharq", "Fahaheel", "Shaab"],
    items: [
      meal("grilled-hamour", "Grilled hamour", "هامور مشوي", 4_750), meal("shrimp-machboos", "Shrimp machboos", "مجبوس ربيان", 4_250), meal("fried-zubaidi", "Fried zubaidi", "زبيدي مقلي", 5_250), snack("shrimp-wrap", "Shrimp wrap", "سندويش ربيان", 1_750),
      snack("fish-soup", "Fish soup", "شوربة سمك", 1_250), drink("orange", "Orange juice", "عصير برتقال", 900),
    ],
  },
  {
    id: "grill", app: "food", name: T("Seaside Skewers", "مشاوي السيف البحري"), line: T("Grills", "مشاوي"), areas: ["Bnaid Al Qar", "Qurain", "Sabah Al Salem", "Jahra", "Sabah Al Ahmad Marine City"],
    items: [
      meal("mixed-grill", "Mixed grill", "مشاوي مشكلة", 3_500), meal("tikka", "Meat tikka", "تكة لحم", 2_750), meal("kebab", "Kebab and bread", "كباب وخبز", 2_000), meal("shish-tawook", "Shish tawook", "شيش طاووق", 2_000),
      snack("fattoush", "Fattoush", "فتوش", 1_000), snack("lentil-soup", "Lentil soup", "شوربة عدس", 750), drink("cola", "Cold drink", "بارد", 250),
    ],
  },
  {
    id: "falafel", app: "food", name: T("Falafel Square", "فلافل الساحة"), line: T("Breakfast, all day", "ريوق طول اليوم"), areas: ["Mirqab", "Hawally", "Salmiya", "Farwaniya", "Mahboula"],
    items: [
      snack("falafel-wrap", "Falafel sandwich", "سندويش فلافل", 350), snack("foul", "Foul with oil", "فول بالزيت", 600), meal("breakfast", "Breakfast tray", "صينية ريوق", 2_250), snack("eggs-tomato", "Eggs and tomato", "بيض وطماط", 750),
      snack("cheese-manakish", "Cheese manakish", "مناقيش جبن", 600), drink("tea-milk", "Tea with milk", "جاي حليب", 200),
    ],
  },
  // ---- coffee and sweets ---------------------------------------------------------------------------
  {
    id: "finjan", app: "coffee", name: T("Third Finjan Coffee", "قهوة ثالث فنجان"), line: T("Specialty coffee", "قهوة مختصة"), areas: ["Sharq", "Salmiya", "Yarmouk", "Shaab", "Mishrif"],
    items: [
      drink("spanish-latte", "Iced Spanish latte", "سبانش لاتيه بارد", 1_750), drink("v60", "V60", "في ٦٠", 2_000), drink("flat-white", "Flat white", "فلات وايت", 1_500), drink("arabic-coffee", "Arabic coffee, a pot", "دلة قهوة عربية", 2_500),
      snack("saffron-cake", "Saffron cake", "كيكة زعفران", 1_900), snack("croissant", "Croissant", "كرواسون", 1_100),
    ],
  },
  {
    id: "karak", app: "coffee", name: T("Karak Corner", "ركن الكرك"), line: T("Karak and chapati", "كرك وجباتي"), areas: ["Hawally", "Jahra", "Farwaniya", "Sabah Al Salem", "Al-Fintas", "Shuwaikh Port"],
    items: [
      drink("karak", "Karak", "كرك", 250), drink("karak-saffron", "Saffron karak", "كرك زعفران", 400), drink("karak-flask", "A flask of karak", "ترمس كرك", 2_250), snack("chapati-cheese", "Cheese chapati", "جباتي جبن", 500),
      snack("chapati-egg", "Egg chapati", "جباتي بيض", 500), snack("balaleet", "Balaleet", "بلاليط", 1_250), drink("tea-mint", "Mint tea", "جاي نعناع", 200),
    ],
  },
  {
    id: "roastery", app: "coffee", name: T("Asriya Roastery", "محمصة العصرية"), line: T("Roasted this afternoon", "محمصة اليوم"), areas: ["Jabriya", "Qurtuba", "Salmiya", "Fahaheel", "Jaber Al-Ahmad"],
    items: [
      drink("iced-latte", "Iced latte", "آيس لاتيه", 1_600), drink("cappuccino", "Cappuccino", "كابتشينو", 1_500), drink("cold-brew", "Cold brew", "كولد برو", 1_900), drink("hot-chocolate", "Hot chocolate", "هوت شوكلت", 1_600),
      snack("cookie", "Date cookie", "كوكيز تمر", 750), snack("cheesecake", "Cheesecake", "تشيز كيك", 2_100),
    ],
  },
  {
    id: "sweets", app: "coffee", name: T("Grandma's Oven", "مخبز الجدة"), line: T("Sweets and gers ogaily", "حلويات وقرص عقيلي"), areas: ["Mirqab", "Faiha", "Bayan", "Jahra", "Sabah Al Salem"],
    items: [
      snack("gers", "Gers ogaily", "قرص عقيلي", 2_500), snack("rahash", "Rahash", "رهش", 1_750), snack("darabeel", "Darabeel", "درابيل", 1_500), snack("kunafa", "Cheese kunafa", "كنافة جبن", 1_750),
      snack("ghraiba", "Ghraiba", "غريبة", 1_250), drink("saffron-milk", "Saffron milk", "حليب زعفران", 500),
    ],
  },
  // ---- the co-op and the baqala ---------------------------------------------------------------------
  {
    id: "coop", app: "grocery", name: T("Co-operative Society", "الجمعية التعاونية"), line: T("The co-op", "الجمعية"), areas: ["Qadsiya", "Rawda", "Salwa", "Bayan", "Khaitan", "Jahra", "Sabah Al Salem", "Jaber Al-Ahmad", "Al-Fintas"],
    items: [
      keep("water-12", "Water, 12 bottles", "ماي، ١٢ غرشة", 600, "water", 12), keep("dates", "A box of dates", "علبة تمر", 1_250, "dates", 1), keep("coffee-beans", "Coffee and cardamom", "قهوة وهيل", 1_900, "coffee", 1), keep("rice", "Rice, 5 kg", "عيش ٥ كيلو", 2_750, "rice", 1),
      snack("crisps", "Crisps", "بطاط جبس", 200), snack("ice-cream", "Ice cream", "آيس كريم", 350), snack("fruit", "Cut fruit", "فواكه مقطعة", 1_250), drink("juice", "Cold juice", "عصير بارد", 250),
    ],
  },
  {
    id: "baqala", app: "grocery", name: T("Al Freej Market", "بقالة الفريج"), line: T("The shop round the corner", "البقالة القريبة"), areas: ["Hawally", "Salmiya", "Farwaniya", "Mahboula", "Jabriya", "Sharq", "Fahaheel", "Jileeb Al-Shiyukh"],
    items: [
      drink("water-cold", "Cold water", "ماي بارد", 100), drink("energy-cola", "Cold drink", "بارد", 200), snack("sandwich", "Cheese sandwich", "سندويش جبن", 350), snack("biscuits", "Biscuits", "بسكوت", 150),
      keep("water-6", "Water, 6 bottles", "ماي، 6 غراش", 350, "water", 6), keep("ice", "A bag of ice", "كيس ثلج", 500, "ice", 1), keep("charcoal-s", "Charcoal", "فحم", 1_000, "charcoal", 1),
    ],
  },
  {
    id: "camp", app: "grocery", name: T("Baitna Supplies", "تموين بيتنا"), line: T("Everything for the camp", "كل شي للمخيم"), areas: ["Rai", "Jahra", "Subiya", "Fahaheel", "Sabah Al Ahmad Marine City", "Salmiya"],
    items: [
      keep("firewood", "Firewood, a bundle", "حطب، ربطة", 1_500, "firewood", 1), keep("firewood-3", "Firewood, three bundles", "حطب، ثلاث ربطات", 4_000, "firewood", 3), keep("charcoal", "Charcoal, 5 kg", "فحم ٥ كيلو", 2_000, "charcoal", 1), keep("water-24", "Water, 24 bottles", "ماي، ٢٤ غرشة", 1_150, "water", 24),
      keep("fuel", "Fuel for the generator", "وقود للمولد", 1_000, "fuel", 1), keep("tea-things", "Tea, sugar and a pot", "جاي وشكر وقوري", 2_500, "tea", 1), keep("marshmallows", "Marshmallows", "مارشميلو", 750, "marshmallows", 1),
      keep("rod", "Fishing rod, reel and line", "سنارة وبكرة وخيط", 8_000, "rod", 1),
    ],
  },
];
