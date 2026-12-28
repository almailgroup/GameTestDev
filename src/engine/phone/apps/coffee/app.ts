import { both } from "../../kit/index";
import { orderApp } from "../shared/order";

/** Shafta: coffee and something sweet, brought to where you are. */
export default orderApp({ which: "coffee", title: both("Coffee?", "قهوة؟"), shops: both("Coffee shops", "المقاهي"), add: both("Choose a drink", "اختر مشروباً") });
