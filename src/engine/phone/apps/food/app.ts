import { both } from "../../kit/index";
import { orderApp } from "../shared/order";

/** Jidrek: a meal, brought to where you are. */
export default orderApp({ which: "food", title: both("Hungry?", "جوعان؟"), shops: both("Restaurants", "المطاعم"), add: both("Choose a dish", "اختر طبقاً") });
