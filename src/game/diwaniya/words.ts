import type { Person } from "../../world/real/diwaniyas/company";
import type { Sort } from "../../world/real/diwaniyas/keepers";
import { T, type Text } from "../services/text";

/** What's said at a gathering: Kuwaiti, with English under it. (No politics, nobody real, no wagers.) */
export const SALAM = T("As-salamu alaykum, all", "السلام عليكم يا جماعة");
export const REPLY = T("Wa alaykum as-salam wa rahmat Allah!", "وعليكم السلام ورحمة الله وبركاته!");
export const SAY_SALAM = T("Greet the room", "سلّم على الجماعة");
export const HELLO: readonly Text[] = [
  T("Hala hala! Welcome, the house is yours.", "يا هلا ومرحبا، البيت بيتك"), T("Come in, come in. You've honoured us.", "اقلط اقلط، شرفتنا"), T("Welcome. You've brought light to the diwaniya.", "حياك الله، نورت الديوانية"), T("A thousand welcomes. Come in out of the street.", "ألف مرحبا، تفضل"),
];
export const SIT_HERE = T("Come, sit up here, by us.", "اقلط فوق، حياك يمّنا");
export const COFFEE = T("Coffee. Please.", "سمّ، قهوة"), TEA = T("Tea. Please.", "سمّ، چاي"), MORE = T("There you are.", "سمّ");
export const TAKE_COFFEE = T("Take the coffee", "خذ القهوة"), TAKE_TEA = T("Take the tea", "خذ الچاي");
export const SHAKE = T("Shake the cup: that's enough", "هز الفنيال: بس"), ENOUGH = T("Enough, thank you. May it always be so.", "بس، دايمة إن شاء الله");
export const HEALTH: readonly Text[] = [T("God bless you.", "الله يسلمك"), T("Good health to you.", "بالعافية"), T("Your health.", "عليك بالعافية")];
export const HAVE_DATE = T("Have a date", "خذ تمرة"), DATE = T("They're from our own palms.", "من نخل بيتنا، بالعافية");
export const BYE = {
  goes: T("Excuse me, all. Good night.", "اسمحوا لي يا جماعة، تصبحون على خير"),
  host: [T("Go safely. Come any night, the door's open.", "بحفظ الله، حياك أي ليلة والباب مفتوح"), T("You've honoured us. Don't be a stranger.", "شرفتنا، لا تقطعنا"), T("In God's keeping. We'll expect you.", "في أمان الله، ننطرك المرة الياية")] as readonly Text[],
};
/** at the door of the women's evening, to a man */
export const WOMENS = T("It's the women's evening here. Go safely, brother.", "الليلة ديوانية النسوان، الله يحفظك يا أخوي");
export const greetText = (_who: Person): Text => T("As-salamu alaykum", "السلام عليكم");

const common: readonly Text[] = [
  T("The weather's turned lovely these nights.", "الجو حلو هالأيام"), T("How's work treating you?", "شلون الدوام وياك؟"), T("The traffic on the Fifth Ring tonight, don't ask.", "زحمة الدائري الخامس الليلة، لا تسأل"),
  T("Another coffee for him, he's hardly sat down.", "صب له بعد، توه قاعد"), T("My youngest starts at the university this year.", "أصغر عيالي بيدش الجامعة هالسنة"),
];
/** what the talk's about, by the room */
export const CHAT: Record<Sort, readonly Text[]> = {
  sadu: [T("This cushion was my grandmother's weaving.", "هالمسند من سدو يدتي"), T("We'll set the camp up early this winter.", "بنبني المخيم بدري هالشتا"), T("The desert after rain, there's nothing like its smell.", "البر عقب المطر، ريحته ما لها مثيل"), ...common],
  grand: [T("My son's wedding is next month, you're all to come.", "عرس ولدي الشهر الياي، كلكم معزومين"), T("They've finished the new road by the co-op at last.", "أخيراً خلصوا الشارع يم الجمعية"), T("He's just back from the umrah. God accept it.", "توه راد من العمرة، تقبل الله"), ...common],
  young: [T("One more match, then I'm really going.", "گيم واحد بس وأمشي، صج"), T("Who parked across my car?", "منو صاف ورا سيارتي؟"), T("The burgers are ten minutes away, he swears.", "البرگر باجي له عشر دقايق، يحلف"), T("Bro, that was offside and you know it.", "يا معوّد أوفسايد وانت تدري"), ...common],
  books: [T("Read us the last two lines again.", "عيد علينا آخر بيتين"), T("I found that edition in the old book market, half eaten.", "لقيت هالطبعة بسوق الكتب، نصها ماكلته العثة"), T("A poem's like coffee: a little, and strong.", "الشعر مثل القهوة: قليل وثقيل"), ...common],
  sea: [T("My father dived from that very dhow.", "أبوي كان يغوص من هالبوم"), T("The zubaidi are in. I saw them landed at dawn.", "الزبيدي وصل، شفته بالنقعة الفير"), T("A north wind tomorrow. Nobody goes out.", "باچر شمال، محد يدخل البحر"), ...common],
  hunt: [T("She came back to the glove from two kilometres.", "ردت على الدس من كيلوين"), T("He slept in the desert with one blanket, that one.", "هذا نايم بالبر ببطانية وحدة"), T("The young camel took third at the show.", "الحوار خذا الثالث بالمزاين"), ...common],
  oud: [T("Tune it down a touch. There.", "رخّه شوي... إي چذي"), T("Nobody claps like the old sailors did.", "محد يصفق مثل النهّامة أول"), T("Play us the one from last week.", "عزف لنا مال الأسبوع اللي طاف"), ...common],
  club: [T("Ninety minutes, and he scores in the last one.", "تسعين دقيقة، ويحطها بآخر دقيقة"), T("The league's wide open this year.", "الدوري هالسنة مفتوح"), T("We play Thursday at the park. You're in goal.", "نلعب الخميس بالحديقة، وانت حارس"), ...common],
  elders: [T("We walked to school across the mudflats, all of us.", "كنا نمشي للمدرسة من فوق السباخ"), T("There were nine houses in this whole street.", "كان بهالشارع تسع بيوت بس"), T("Your turn. And take your time, he always does.", "دورك، وعلى مهلك، هو دايماً مطوّل"), ...common],
  tent: [T("The wind's in the flap again, tie it down.", "الهوا يلعب بالرواق، اربطه"), T("In a tent you sleep properly.", "بالخيمة النوم نوم"), ...common],
};
