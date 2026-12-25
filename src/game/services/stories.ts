import type { Food } from "./energy";
import type { GatheringKind } from "./gatherings";
import type { StuffId } from "./stuff";
import { T, type Text } from "./text";

/**
 * What people write to you, and what you may answer: never typed, two or three ready replies, and
 * something comes of some of them. Each is short: a few lines and it's done.
 */
export interface Say { who: string; text: Text }
export interface Invite { kind: GatheringKind; /** the first of these places there is ("near:desert": the nearest camp) */ at: readonly string[]; hour: number; /** a day on or more; and how long, game minutes */ inDays: number; lasts: number; people: number; name: Text; /** what they say as you come */ hello: Text; food?: Food }
export interface Reply {
  say: Text;
  then?: readonly Say[];
  /** a place they send, for the map */
  pin?: readonly string[];
  invite?: Invite;
  /** money sent to you, fils; or from you (nothing happens if you haven't got it) */
  gift?: number; lend?: number;
  give?: { id: StuffId; n: number };
  /** something of yours they ask for (the reply isn't offered without it) */
  take?: { id: StuffId; n: number };
  more?: readonly Reply[];
}
export interface Story { id: string; /** a person's chat, or a group's */ chat: string; opens: readonly Say[]; replies: readonly Reply[]; /** hours it may begin */ from: number; to: number; /** only on these weekdays (0 Sunday) */ days?: readonly number[] }

const by = (who: string) => (en: string, ar: string): Say => ({ who, text: T(en, ar) });
const umm = by("grandmother-mubarakiya"), nasser = by("elder"), salem = by("dhow-captain"), khaled = by("kout-family-man"), reem = by("young-professional"), noura = by("walker");
const hamad = by("falconer"), ali = by("photographer"), sajid = by("mechanic"), rico = by("musician"), liza = by("nurse"), sayed = by("caretaker");

export const STORIES: readonly Story[] = [
  {
    id: "camp", chat: "camp", from: 9, to: 18, days: [2, 3, 4], opens: [khaled("Camp's up! Fire tonight. Who's coming?", "المخيم جاهز! الليلة شبة نار. منو جاي؟"), ali("Me. Stars will be clear, no city lights", "أنا. النجوم بتطلع واضحة، ماكو أنوار المدينة")],
    replies: [
      { say: T("I'm coming. Send the location", "أنا جاي. دز اللوكيشن"), then: [khaled("Sent! Come from the asphalt, the sand's soft on the left", "دزيته! ادخل من صوب الاسفلت، الرمل على اليسار ناعم")], invite: { kind: "camp", at: ["near:desert"], hour: 19, inDays: 0, lasts: 300, people: 7, name: T("Khaled's camp", "مخيم خالد"), hello: T("You came! Sit by the fire, the tea's ready", "حياك! اقعد عند النار، الجاي جاهز"), food: "meal" } },
      { say: T("Next week, inshallah", "الأسبوع الجاي إن شاء الله"), then: [khaled("Your place is kept", "مكانك محفوظ")] },
    ],
  },
  {
    id: "camp-wood", chat: "camp", from: 12, to: 20, days: [4, 5], opens: [khaled("We've run out of firewood", "خلص الحطب عندنا"), noura("And it's getting cold", "والجو قام يبرد")],
    replies: [
      { say: T("I've got a bundle. On my way", "عندي ربطة. جاي لكم"), take: { id: "firewood", n: 1 }, then: [khaled("You've saved the night. Here's for the wood", "أنقذت الليلة. وهذي قيمة الحطب")], gift: 4_000, invite: { kind: "camp", at: ["near:desert"], hour: 20, inDays: 0, lasts: 240, people: 6, name: T("The camp, with your firewood", "المخيم، وحطبك معاك"), hello: T("The firewood's here! Come and sit", "وصل الحطب! تعال اقعد"), food: "snack" } },
      { say: T("Order some: it's in the co-op app", "اطلبوا من تطبيق الجمعية"), then: [ali("To the middle of the desert? ... They do!", "لنص البر؟ ... إي يوصلون!")] },
    ],
  },
  {
    id: "diwaniya", chat: "diwaniya", from: 10, to: 19, opens: [nasser("The diwaniya's tonight. Coffee's on, and everyone asks after you", "الديوانية الليلة. القهوة جاهزة والكل يسأل عنك")],
    replies: [
      { say: T("I'd be honoured", "لي الشرف"), then: [nasser("The honour's ours. After Isha", "الشرف لنا. بعد العشا")], invite: { kind: "diwaniya", at: ["area:Rawda", "area:Kaifan", "area:Salmiya"], hour: 20, inDays: 0, lasts: 210, people: 9, name: T("Abu Nasser's diwaniya", "ديوانية أبو ناصر"), hello: T("Welcome, welcome! Pour him a coffee", "يا هلا ومرحبا! صبوا له قهوة"), food: "drink" } },
      { say: T("I can't tonight, forgive me", "ما أقدر الليلة، اعذرني"), then: [nasser("You're excused. The door's always open", "معذور. الباب دايم مفتوح")] },
    ],
  },
  {
    id: "diwaniya-fish", chat: "diwaniya", from: 9, to: 21, opens: [salem("In my day a zubaidi was this long", "على أيامنا الزبيدي كان طوله جذي"), hamad("It grows every year you tell it", "كل سنة تقولها يكبر شوي")],
    replies: [
      { say: T("I believe Bu Salem", "أنا مصدق بو سالم"), then: [salem("A person who understands!", "هذا اللي يفهم!")] },
      { say: T("Is there a photo?", "في صورة؟"), then: [salem("The camera wasn't big enough", "الكاميرا ما كفّت السمكة")] },
    ],
  },
  {
    id: "boat", chat: "dhow-captain", from: 7, to: 17, opens: [salem("I'm taking the boat out from Sharq tomorrow afternoon. The sea will be like glass", "باجر العصر بطلع بالطراد من شرق. البحر بيصير مثل الزجاج")],
    replies: [
      { say: T("Keep me a place", "احجز لي مكان"), then: [salem("Kept. By the fish market, don't be late: the tide waits for nobody", "محجوز. عند سوق السمك ولا تتأخر، الموج ما ينطر أحد")], invite: { kind: "boat", at: ["fishmarket", "sharq", "shaab"], hour: 16, inDays: 1, lasts: 150, people: 4, name: T("Bu Salem's boat", "طراد بو سالم"), hello: T("Welcome aboard! Smell that air", "حياك! شم هالهوا"), food: "snack" } },
      { say: T("I get seasick!", "أنا أدوخ بالبحر!"), then: [salem("Look at the horizon and eat a dry biscuit. Next time, then", "طالع الأفق وكل بسكوت ناشف. المرة الجاية")] },
    ],
  },
  {
    id: "pearl", chat: "dhow-captain", from: 8, to: 20, opens: [salem("I found something in my grandfather's chest. It was his, and he'd want it to be out in the world", "لقيت شي بمندوس يدي. كان له، ويبيه يشوف الدنيا")],
    replies: [
      { say: T("What is it?", "شنو هو؟"), then: [salem("A pearl. Small, but the sea made it, not a factory. Keep it", "دانة. صغيرة، بس البحر سواها مو المصنع. خلها عندك")], give: { id: "pearl", n: 1 } },
      { say: T("Keep it in the family", "خله للعيال"), then: [salem("You're a good one. Here, then: buy yourself breakfast", "انت أصيل. اخذ هذي وتريّق على حسابي")], gift: 5_000 },
    ],
  },
  {
    id: "lunch", chat: "grandmother-mubarakiya", from: 9, to: 13, opens: [umm("I've cooked too much machboos again. You're thin", "طبخت مجبوس وايد مرة ثانية. وانت ضعفان")],
    replies: [
      { say: T("I'm coming, Umm Khalid", "جايج يا أم خالد"), then: [umm("I'm at the souq with the tray. Bring your appetite", "أنا بالسوق ومعاي الصينية. تعال يوعان")], invite: { kind: "market", at: ["souq"], hour: 13, inDays: 0, lasts: 150, people: 4, name: T("Lunch with Umm Khalid", "غدا أم خالد"), hello: T("There you are! Eat, eat", "وصلت! كل، كل"), food: "meal" } },
      { say: T("I've just eaten, thank you", "توني متغدي، تسلمين"), then: [umm("That's what they all say. I'll keep you a plate", "كلهم يقولون جذي. بخلي لك صحن")] },
    ],
  },
  {
    id: "phone-help", chat: "grandmother-mubarakiya", from: 10, to: 20, opens: [umm("My grandson says I sent a voice note to four hundred people", "ولد بنتي يقول دزيت بصمة صوتية لأربعمية واحد"), umm("It was my recipe for gers ogaily", "كانت طريقة القرص عقيلي")],
    replies: [
      { say: T("Then four hundred people are lucky", "يا حظ الأربعمية"), then: [umm("Ha! God bless you. Here, get yourself something sweet", "هههه الله يحفظك. اخذ، اشتر لك شي حلو")], gift: 2_000 },
      { say: T("Send it to me too", "دزيها لي بعد"), then: [umm("Saffron, cardamom, and patience. That's all of it", "زعفران وهيل وصبر. هذا كل شي")] },
    ],
  },
  {
    id: "walk", chat: "walker", from: 9, to: 16, opens: [noura("Walk this evening? Green Island, an hour, then ice cream undoes it all", "نمشي العصر؟ الجزيرة الخضراء، ساعة، وبعدها آيس كريم يخرّب كل شي")],
    replies: [
      { say: T("Deal", "اتفقنا"), then: [noura("Five o'clock by the gate. Proper shoes!", "الساعة خمس عند الباب. البس جوتي زين!")], invite: { kind: "walk", at: ["green", "shaheed"], hour: 17, inDays: 0, lasts: 120, people: 3, name: T("Noura's walk", "مشية نورة"), hello: T("On time! Come on then", "على الموعد! يالله"), food: "snack" } },
      { say: T("It's too hot for me", "الجو حار علي"), then: [noura("That's what the shade's for. Tomorrow!", "عيل الظل ليش. باجر!")] },
    ],
  },
  {
    id: "sunset", chat: "photographer", from: 10, to: 16, opens: [ali("Forecast says a red sunset. The Towers, from the beach side. Bring your phone", "يقولون الغروب اليوم أحمر. الأبراج من صوب البحر. جيب تلفونك")],
    replies: [
      { say: T("Send me the exact spot", "دز لي المكان بالضبط"), pin: ["towers"], then: [ali("There. Ten minutes before, not after!", "هذا هو. قبل بعشر دقايق مو بعد!")] },
      { say: T("I'll take mine at Mutla", "أنا بصوّر بالمطلاع"), pin: ["mutla", "camp1"], then: [ali("Now I'm jealous. Pin's for the good side", "الحين غرت. هذا المكان الزين")] },
    ],
  },
  {
    id: "lens", chat: "photographer", from: 12, to: 23, opens: [ali("I'm short for a lens. Twenty KD till the weekend? Say no if it's awkward", "ناقصني لعدسة. عشرين دينار للويكند؟ قول لا إذا ما يناسبك")],
    replies: [
      { say: T("Sent. Pay me back in photos", "طرّشتها. ردها صور"), lend: 20_000, then: [ali("You're a prince. You'll have it back with a print", "ما تقصر. بتردلك ومعاها صورة")] },
      { say: T("I can't just now, sorry", "ما أقدر الحين، سامحني"), then: [ali("No harm done!", "عادي ولا يهمك!")] },
    ],
  },
  {
    id: "falcon", chat: "falconer", from: 6, to: 11, opens: [hamad("Training the bird at dawn tomorrow. Quiet people only", "باجر الفجر تدريب الطير. للهادين بس")],
    replies: [
      { say: T("I'll be very quiet", "بكون هادي وايد"), then: [hamad("Good. This place. No bright colours, no sudden moves", "زين. هذا المكان. لا ألوان فاقعة ولا حركة سريعة")], invite: { kind: "camp", at: ["mutla", "near:desert"], hour: 6, inDays: 1, lasts: 150, people: 3, name: T("Hamad's falcon at dawn", "طير حمد الفجر"), hello: T("Shh. Watch the sky", "اششش. طالع السما"), food: "drink" } },
      { say: T("Dawn?!", "الفجر؟!"), then: [hamad("The bird doesn't set an alarm either", "الطير بعد ما عنده منبه")] },
    ],
  },
  {
    id: "noise", chat: "mechanic", from: 8, to: 18, opens: [sajid("Sir, the noise in your car: was it tik-tik or tok-tok?", "أستاذ، صوت السيارة كان تك تك ولا طق طق؟")],
    replies: [
      { say: T("Tik-tik", "تك تك"), then: [sajid("Good! Only a stone in the tyre. Tok-tok is expensive", "الحمدلله! حصاة بالتاير. الطق طق غالي")] },
      { say: T("Tok-tok", "طق طق"), then: [sajid("Come to Shuwaikh when you can, no hurry. And don't turn the radio up to hide it", "تعال الشويخ متى ما قدرت. ولا تعلي الراديو عشان ما تسمعه")], pin: ["area:Shuwaikh Port"] },
    ],
  },
  {
    id: "gig", chat: "musician", from: 13, to: 20, opens: [rico("We play by the water tonight. Old songs, small stage, big heart", "الليلة نعزف عند البحر. أغاني قديمة ومسرح صغير وقلب كبير")],
    replies: [
      { say: T("I'll clap the loudest", "بصفق أكثر واحد"), then: [rico("Then I'll play the one you like", "عيل بعزف اللي تحبها")], invite: { kind: "concert", at: ["marina-crescent", "kout", "fountain"], hour: 20, inDays: 0, lasts: 180, people: 14, name: T("Rico's band by the sea", "فرقة ريكو على البحر"), hello: T("This one's for the friend at the back!", "هذي للي واقف ورا!") } },
      { say: T("Send me a recording", "دز لي تسجيل"), then: [rico("The recording has my neighbour's cat in it. Best part, honestly", "بالتسجيل صوت قطوة جارنا. أحلى شي فيه")] },
    ],
  },
  {
    id: "blood", chat: "nurse", from: 8, to: 15, opens: [liza("The blood bank's quiet this week. If you're well and you've eaten, come by some day", "بنك الدم هادي هالأسبوع. إذا انت بخير ومتغدي، مر علينا يوم")],
    replies: [
      { say: T("I will. Where?", "أكيد. وين؟"), pin: ["area:Jabriya"], then: [liza("Here. Drink water first, please", "هني. واشرب ماي قبل لو سمحت")] },
      { say: T("I gave last month", "تبرعت الشهر اللي طاف"), then: [liza("Then rest! And thank you", "عيل ارتاح! ومشكور")] },
    ],
  },
  {
    id: "lift", chat: "building", from: 7, to: 21, opens: [sayed("Good news: the lift works. Bad news: only going up", "الخبر الحلو: الأسانسير اشتغل. الخبر الثاني: بس يطلع فوق"), reem("Am Sayed. I'm on nine. In heels", "عم سيد. أنا بالتاسع. وبكعب")],
    replies: [
      { say: T("I'll bring everyone karak", "كرك على حسابي للكل"), lend: 1_500, then: [liza("Best neighbour", "أحسن جار"), sayed("God lengthen your life", "ربنا يطول عمرك")] },
      { say: T("Stairs are healthy", "الدرج صحة"), then: [reem("Muted.", "كتمت القروب.")] },
    ],
  },
  {
    id: "parcel", chat: "building", from: 9, to: 20, opens: [sayed("A parcel came for flat 12. There's no flat 12", "وصل طرد لشقة ١٢. وماكو شقة ١٢")],
    replies: [
      { say: T("What's in it?", "شنو فيه؟"), then: [sayed("It says kite, made by hand. No sender. It's yours if you want it", "مكتوب طيارة ورق شغل يد، وبدون مرسل. إذا تبيها فهي لك")], give: { id: "kite", n: 1 } },
      { say: T("Keep it downstairs a week", "خله تحت أسبوع"), then: [sayed("Yes sir. Next to the plant", "حاضر. جنب الزرعة")] },
    ],
  },
  {
    id: "meeting", chat: "young-professional", from: 9, to: 17, opens: [reem("Quick question. Coffee or a nap?", "سؤال سريع. قهوة ولا قيلولة؟")],
    replies: [
      { say: T("Coffee", "قهوة"), then: [reem("Correct. Sending you one's worth, you helped", "صح. وطرّشت لك قيمة وحدة، ساعدتني")], gift: 1_750 },
      { say: T("A nap", "قيلولة"), then: [reem("I'll put it in the calendar as 'strategy'", "بحطها بالكالندر باسم «استراتيجية»")] },
    ],
  },
  {
    id: "match", chat: "kout-family-man", from: 12, to: 18, days: [4, 5, 6], opens: [khaled("Match tonight at the stadium. I've a spare ticket and nobody to shout with", "المباراة الليلة بالاستاد. عندي تذكرة زايدة وماكو أحد أصارخ معاه")],
    replies: [
      { say: T("I'll shout with you", "أصارخ معاك"), then: [khaled("Gate two. Eat before, the queue is a match by itself", "بوابة ٢. تعش قبل، الطابور بروحه مباراة")], invite: { kind: "match", at: ["jaber", "ksc", "sadaqa"], hour: 19, inDays: 0, lasts: 150, people: 16, name: T("The match with Khaled", "المباراة مع خالد"), hello: T("There! They haven't scored yet, so it's your fault either way", "هلا! بعدهم ما سجلوا، والذنب ذنبك بالحالتين") } },
      { say: T("I'll watch at home", "بشوفها بالبيت"), then: [khaled("With the sound on, at least", "على الأقل علّي الصوت")] },
    ],
  },
];
