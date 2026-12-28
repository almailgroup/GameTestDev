import { both } from "../../kit/index";
import { orderApp } from "../shared/order";

/** Zanbeel: the co-op's shelves, brought to where you are (or to your camp). */
export default orderApp({ which: "grocery", title: both("Need something?", "ناقصك شي؟"), shops: both("Shops near you", "الجمعيات القريبة"), add: both("Choose something", "اختر شيئاً") });
