import { T, type Text } from "./text";

/**
 * Who's in the phone: a dozen of the people who go about the game's Kuwait (engine/character/people/
 * cast.ts has the rest of them; `id` is theirs there). Nobody real.
 */
export interface Person { id: string; name: Text; job: Text; /** when they answer the phone, hours */ up: readonly [from: number, to: number]; /** how they pick up */ hello: Text }

const P = (id: string, en: string, ar: string, jobEn: string, jobAr: string, up: [number, number], helloEn: string, helloAr: string): Person => ({ id, name: T(en, ar), job: T(jobEn, jobAr), up, hello: T(helloEn, helloAr) });

export const PEOPLE: readonly Person[] = [
  P("grandmother-mubarakiya", "Umm Khalid", "أم خالد", "Grandmother, at the souq every morning", "يدّة، كل صباح بالسوق", [6, 21], "Hala, dear! Have you eaten?", "هلا يمّه! تغديت؟"),
  P("elder", "Abu Nasser", "أبو ناصر", "Keeps a diwaniya", "راعي ديوانية", [7, 23.5], "Hala wallah! The door's open, come by", "هلا والله! الباب مفتوح، تعال"),
  P("dhow-captain", "Bu Salem", "بو سالم", "Old dhow captain", "نوخذة قديم", [5, 21], "Ya hala. The sea's calm today", "يا هلا. البحر اليوم هادي"),
  P("kout-family-man", "Khaled", "خالد", "Camps every weekend", "كل ويكند بالبر", [8, 24], "Hala bu shabab! What's the plan?", "هلا بالطيب! شنو الخطة؟"),
  P("young-professional", "Reem", "ريم", "Analyst, always in a hurry", "محللة، دايم مستعجلة", [7, 23], "Hi! I'm between two meetings, tell me quickly", "هلا! بين اجتماعين، قول بسرعة"),
  P("walker", "Noura", "نورة", "Walks the Gulf Road every evening", "تمشي على شارع الخليج كل عصر", [8, 23], "Hala! I'm out walking, can you hear the sea?", "هلا! قاعدة أمشي، تسمع البحر؟"),
  P("falconer", "Hamad", "حمد", "Falconer", "صقّار", [5, 22], "Hala. Quietly, the falcon's asleep", "هلا. شوي شوي، الطير نايم"),
  P("photographer", "Ali", "علي", "Photographer", "مصور", [10, 26], "Hey! Look at the light right now", "هلا! شوف الإضاءة الحين"),
  P("mechanic", "Sajid", "ساجد", "Mechanic in Shuwaikh", "ميكانيكي بالشويخ", [7, 20], "Hello sir! What noise is it making?", "هلا! شنو صوت السيارة؟"),
  P("musician", "Rico", "ريكو", "Plays in a hotel band", "عازف بفرقة", [12, 26], "Hey! Hold on, let me put the guitar down", "هلا! لحظة أحط الجيتار"),
  P("nurse", "Liza", "ليزا", "Nurse", "ممرضة", [6, 22], "Hello! Is everyone all right?", "هلا! الكل بخير؟"),
  P("caretaker", "Am Sayed", "عم سيد", "Looks after your building", "حارس العمارة", [5, 22], "Good to hear you! The lift works again", "أهلاً يا باشا! الأسانسير اشتغل"),
];
export const person = (id: string): Person | undefined => PEOPLE.find(p => p.id === id);
/** Are they awake at this hour? (to 26: two in the morning) */
export const awake = (p: Person, hour: number): boolean => (hour >= p.up[0] && hour < p.up[1]) || (p.up[1] > 24 && hour < p.up[1] - 24);

/** groups, and who writes in them */
export const GROUPS: Record<string, { name: Text; who: readonly string[] }> = {
  camp: { name: T("Thursday camp", "كشتة الخميس"), who: ["kout-family-man", "photographer", "walker"] },
  diwaniya: { name: T("Abu Nasser's diwaniya", "ديوانية أبو ناصر"), who: ["elder", "dhow-captain", "falconer"] },
  building: { name: T("The building", "أهل العمارة"), who: ["caretaker", "nurse", "young-professional"] },
};
