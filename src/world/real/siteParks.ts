/**
 * The builders of sitesParks.ts's places, by `build` key: Boulevard Park and its shopping building
 * (siteBoulevard.ts), Al Shaheed Park's second phase (siteShaheed2.ts), Murouj (siteMurouj.ts), and
 * the Al-Qurain Martyrs and Tareq Rajab museums (siteMuseums.ts).
 */
import type { Kit } from "../kit/Kit";
import type { SiteCtx } from "./siteBuilders";
import { boulevardMall, boulevardPark } from "./siteBoulevard";
import { murouj } from "./siteMurouj";
import { qurain, qurainTank, tareqRajab } from "./siteMuseums";
import { racecourse } from "./siteRacecourse";
import { shaheedGate, shaheedPhase2, shaheedWest } from "./siteShaheed2";

export const PARK_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>> = {
  boulevard: boulevardPark, boulevardMall,
  shaheed2: shaheedPhase2, shaheed2gate: shaheedGate, shaheed2west: shaheedWest,
  murouj, qurain, qurainTank, tareq: tareqRajab, golf: racecourse,
};
