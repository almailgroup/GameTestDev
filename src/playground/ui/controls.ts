import type { Device } from "../../engine/core/Input";
import { mapHints } from "../../world/kuwait/mapPad";

/**
 * Every control there is, once: the Controls screen of the menu, the short hints, the README's tables
 * and (with the developers' own added: playground/dev) their help line all read it here. A control
 * changed in the game is changed here too.
 */

/** the keys or buttons that do it (any one of them; a pad's by their Xbox names, as padIcons draws them), and what it does */
export type Control = readonly [keys: readonly string[], what: string];
export interface ControlGroup { title: string; controls: readonly Control[] }

const map = (device: Device): Control[] => mapHints(device).map(([keys, what]) => [keys, what] as const);

export const CONTROLS: Record<Device, readonly ControlGroup[]> = {
  keyboard: [
    { title: "On foot", controls: [
      [["WASD", "Arrows"], "Walk"],
      [["Shift"], "Run (hold); tap it twice and hold to sprint"],
      [["Space"], "Jump, or climb what's in front; hanging from an edge, pull up"],
      [["C"], "Crouch, or stand up; at a run, slide"],
      [["Drag"], "Look round; double-click for mouse look, Esc lets go"],
      [["Scroll"], "Camera nearer or further"],
      [["Click"], "Punch"],
      [["Q", "Right mouse"], "Aim (hold); the right button with mouse look on"],
      [["E"], "Open a door, use a lift, get in a vehicle, push one from behind, pick things up, read a menu or a plaque, sit down, take the coffee or tea you're offered (shake the cup when you've had enough), put wood on a camp's fire, hire a buggy, dig a stuck car out of the sand, lean on a wall or a rail, board the ferry"],
      [["V"], "First person, or from behind"],
      [["B"], "Bring a vehicle"],
      [["M"], "Phone"],
      [["X"], "Use what's to hand from your pocket; held, see what there is (1 to 4 use one at once)"],
      [["U"], "Your last gesture (a wave to start with); held, choose one"],
      [["Z"], "Guard: up just as a punch comes, it's turned aside; with a way to go, a step aside; held near the police, hands up; tapped by a wall, keep close along it; carrying something, put it down; hanging from an edge, let go"],
      [["L"], "Push whoever's in front of you"],
      [["G"], "Greet whoever's in front of you, or a whole diwaniya as you come in"],
      [["I"], "Ask them the way"],
      [["H"], "Say sorry, or goodbye"],
    ] },
    { title: "In the water", controls: [
      [["WASD", "Arrows"], "Swim (walk in from a beach, or jump in)"],
      [["Shift"], "Swim faster, a crawl (hold); tap it twice and hold, flat out"],
      [["Space"], "Climb out at a wall, a pier or rocks; from under water, come up"],
      [["C"], "Dive, or come up"],
      [["Drag"], "Look round"],
    ] },
    { title: "At the wheel", controls: [
      [["W", "↑"], "Accelerate"],
      [["S", "↓"], "Brake; stopped, reverse"],
      [["W", "S"], "Both held, standing still: a burnout; steer to swing the tail round, let go of S to launch"],
      [["A", "D", "←", "→"], "Steer"],
      [["Space"], "Handbrake"],
      [["E"], "Get out"],
      [["B"], "Horn"],
      [["F"], "Double flash the headlamps"],
      [["Z"], "Left turn signal"],
      [["C"], "Right turn signal"],
      [["X"], "Hazard lights"],
      [["V"], "View from the driver's seat, or behind the car"],
      [["U"], "YouTube on the car's screen"],
      [["Drag"], "Look round"],
      [["Scroll"], "Camera nearer or further"],
    ] },
    { title: "Flying a plane", controls: [
      [["↑", "↓", "←", "→"], "Fly: nose down or up; bank left or right; it holds what you leave"], [["W"], "More power; in the air it stays where you leave it; a fighter's at full, kept held: the afterburner"], [["S"], "Less power; on the ground brake, then reverse; at the gate, held, pushed back"],
      [["A", "D"], "Rudder, and the nose wheel"], [["Space"], "Wheel brakes; a fighter with its wheels up: fire (hold, for the cannon)"], [["C"], "A fighter's next weapon: cannon, missile, bomb"], [["G"], "Gear up or down"], [["R", "F"], "Flaps in or out"], [["B"], "Spoilers"], [["X"], "Autopilot; before a runway it lands; on the ground, to the runway"],
      [["Drag"], "Look round"], [["V"], "The view: behind, closer, flight deck, wing, tail, fly-by"], [["L"], "Lights"], [["H"], "Landing cross on or off"], [["I"], "A fighter's list of controls on or off"], [["E"], "Enter Plane; stopped, get out"],
    ] },
    { title: "Driving a boat", controls: [
      [["W"], "Go"], [["S"], "Slow down; astern"], [["A", "D"], "Steer"], [["Drag"], "Look round"], [["Scroll"], "Camera nearer or further"],
      [["V"], "The view: behind, at the helm, over the bow"], [["L"], "Lights"], [["F"], "Stopped out on the water: fish from the deck"], [["E"], "Get on, by a boat or in the water beside it; get off, onto a pier, a beach or into the water"],
    ] },
    { title: "Fishing", controls: [
      [["Space", "Click"], "Hold to draw back, let go to cast; strike when the float goes under; hold to reel in, ease off when it pulls hard"],
      [["A", "D"], "Lean the rod against a fish"], [["E"], "By the water with a rod, fish; with a catch held up, keep it"], [["Z"], "Let the catch go; with the line in, put the rod away"], [["Drag"], "Look round"],
    ] },
    { title: "The ferry", controls: [
      [["E"], "At the end of its pier, get on it, to Failaka or back; aboard, hurry the crossing along"],
    ] },
    { title: "Anywhere", controls: [
      [["P", "Esc"], "Menu: settings, viewpoints, controls"],
      [["Tab"], "Map"],
      [["O"], "Fly over the map"],
      [["K"], "Photo mode"],
      [["N"], "Sound on or off"],
      [["0"], "Playing online: who's in the session, and their ping"],
      [["T"], "Playing online: write to everybody"],
      [["J"], "The command centre: declare war, choose targets, jets and the HIMARS"],
      [["Y"], "The launch panel: the air base's Patriots, and the HIMARS at a target you pick on the map"],
    ] },
    { title: "Map", controls: map("keyboard") },
    { title: "Flying", controls: [
      [["WASD"], "Fly"], [["Drag"], "Look round"], [["Space", "E"], "Up"], [["C", "Q"], "Down"], [["Shift"], "Faster"], [["Scroll"], "Speed"],
      [["L"], "Place names on or off"], [["Enter"], "Land here"], [["O", "Esc"], "Back to where you were"],
    ] },
    { title: "Photo mode", controls: [
      [["WASD"], "Move the camera"], [["Drag"], "Look round"], [["Space", "E"], "Up"], [["C", "Q"], "Down"], [["Shift"], "Faster"], [["Scroll", "[", "]"], "Zoom"],
      [["Z", "X"], "The hour, back or on"], [["F"], "Next look"], [["B"], "Blur"], [["Enter"], "Save the photo"], [["H"], "Hide the panel"], [["R"], "Start again"], [["K", "Esc"], "Back to the game"],
    ] },
    { title: "Phone", controls: [
      [["Click", "Drag"], "Press, scroll and swipe on its screen"], [["Arrows"], "Move about"], [["Enter"], "Choose"], [["Esc", "Backspace"], "Back"], [["X"], "The page's second button"], [["Q", "E"], "Tabs, and the home screen's pages"],
      [["R"], "Apps that are open"], [["T"], "Quick settings"], [["+", "−"], "Zoom a map or the camera"], [["M"], "Put it away"], [["WASD"], "Walk with it in your hand"],
    ] },
  ],
  controller: [
    { title: "On foot", controls: [
      [["LS"], "Walk"],
      [["RT"], "Run (hold)"],
      [["L3"], "Crouch, or stand up; running, sprint; sprinting, slide"],
      [["RS"], "Look round"],
      [["R3"], "Camera behind you; held, bring a vehicle"],
      [["A"], "Jump, or climb what's in front; hanging from an edge, pull up"],
      [["X"], "Punch; held, a heavy one"],
      [["RB"], "Push whoever's in front of you"],
      [["B"], "Guard: up just as a punch comes, it's turned aside; with the stick, a step out of the way; held near the police, hands up; tapped by a wall, keep close along it; carrying something, put it down; hanging from an edge, let go"],
      [["LT"], "Aim (hold)"],
      [["Touchpad", "LB"], "First person, or from behind"],
      [["Y"], "Open a door, use a lift, get in a vehicle, push one from behind, pick things up, read a menu or a plaque, sit down, take the coffee or tea you're offered (shake the cup when you've had enough), put wood on a camp's fire, hire a buggy, dig a stuck car out of the sand, lean on a wall or a rail, board the ferry"],
      [["↑"], "Phone; in a lift, a floor up"],
      [["←"], "Use what's to hand from your pocket; held, choose with the right stick"],
      [["→"], "Your last gesture (a wave to start with); held, choose with the right stick"],
      [["LT", "X"], "Both held, somebody in front of you: greet them (or a whole diwaniya, coming in)"],
      [["LT", "Y"], "Both held: ask them the way"],
      [["LT", "B"], "Both held: say sorry, or goodbye"],
      [["↓"], "Camera nearer or further; in a lift, a floor down"],
    ] },
    { title: "In the water", controls: [
      [["LS"], "Swim (walk in from a beach, or jump in)"],
      [["RT"], "Swim faster, a crawl (hold); L3 with it, flat out"],
      [["A"], "Climb out at a wall, a pier or rocks; from under water, come up"],
      [["L3"], "Dive, or come up"],
      [["RS"], "Look round"],
    ] },
    { title: "At the wheel", controls: [
      [["RT"], "Accelerate"],
      [["LT"], "Brake; stopped, reverse"],
      [["RT", "LT"], "Both held, standing still: a burnout; steer to swing the tail round, let go of LT to launch"],
      [["LS"], "Steer"],
      [["A"], "Handbrake"],
      [["Y"], "Get out"],
      [["RS"], "Look round"],
      [["L3"], "Horn"],
      [["R3"], "Double flash the headlamps"],
      [["←"], "Left turn signal"],
      [["→"], "Right turn signal"],
      [["↓"], "Hazard lights"],
      [["Touchpad", "LB"], "View from the driver's seat, or behind the car"],
      [["↑"], "YouTube on the car's screen; with it up, the D-pad moves about it, A plays, B closes"],
      [["RB"], "Camera nearer or further"],
    ] },
    { title: "Flying a plane", controls: [
      [["LS"], "Fly: nose down or up; bank left or right; it holds what you leave"], [["RT"], "More power; in the air it stays where you leave it; a fighter's at full, kept held: the afterburner"], [["LT"], "Less power; on the ground brake, then reverse; at the gate, held, pushed back"],
      [["LB", "RB"], "Rudder, and the nose wheel"], [["A"], "Wheel brakes; a fighter with its wheels up: fire (hold, for the cannon)"], [["↑"], "Gear up or down"], [["← →"], "Flaps in or out"], [["↓"], "Spoilers"], [["X"], "Autopilot; before a runway it lands; on the ground, to the runway"],
      [["RS"], "Look round"], [["Touchpad", "R3"], "The view: behind, closer, flight deck, wing, tail, fly-by"], [["L3"], "Lights"], [["B"], "Landing cross on or off; a fighter with its wheels up: the next weapon"], [["Y"], "Enter Plane; stopped, get out"],
    ] },
    { title: "Driving a boat", controls: [
      [["RT"], "Go"], [["LT"], "Slow down; astern"], [["LS"], "Steer"], [["RS"], "Look round"], [["RB"], "Camera nearer or further"],
      [["Touchpad", "R3"], "The view: behind, at the helm, over the bow"], [["L3"], "Lights"], [["X"], "Stopped out on the water: fish from the deck"], [["Y"], "Get on, by a boat or in the water beside it; get off, onto a pier, a beach or into the water"],
    ] },
    { title: "Fishing", controls: [
      [["RT"], "Hold to draw back, let go to cast; strike when the float goes under; hold to reel in, ease off when it pulls hard"],
      [["LS"], "Lean the rod against a fish"], [["Y"], "By the water with a rod, fish; with a catch held up, keep it"], [["B"], "Let the catch go; with the line in, put the rod away"], [["RS"], "Look round"],
    ] },
    { title: "The ferry", controls: [
      [["Y"], "At the end of its pier, get on it, to Failaka or back; aboard, hurry the crossing along"],
    ] },
    { title: "Anywhere", controls: [[["Menu"], "Menu: settings, viewpoints, controls, photo mode, flying, the command centre, the chat (Profile), the Patriots' and the HIMARS' launches"], [["View"], "Map"]] },
    { title: "Map", controls: map("controller") },
    { title: "Flying", controls: [[["LS"], "Fly"], [["RS"], "Look round"], [["RT"], "Up"], [["LT"], "Down"], [["L3"], "Faster (hold)"], [["LB", "RB"], "Speed"], [["X"], "Place names on or off"], [["A"], "Land here"], [["B"], "Back to where you were"]] },
    { title: "Photo mode", controls: [
      [["LS"], "Move the camera"], [["RS"], "Look round"], [["RT"], "Up"], [["LT"], "Down"], [["L3"], "Faster (hold)"], [["LB", "RB"], "Zoom"], [["← →"], "The hour, back or on"],
      [["↑", "↓"], "Look"], [["R3"], "Blur"], [["A"], "Save the photo"], [["Y"], "Hide the panel"], [["X"], "Start again"], [["B"], "Back to the game"],
    ] },
    { title: "Phone", controls: [
      [["↑", "↓", "← →"], "Move about"], [["A"], "Choose"], [["B"], "Back; held, the home screen"], [["X"], "The page's second button"], [["LB", "RB"], "Tabs, and the home screen's pages"], [["RS"], "Scroll, or move a map"],
      [["LT", "RT"], "Zoom a map or the camera"], [["View"], "Apps that are open"], [["Menu"], "Quick settings"], [["LS"], "Walk with it in your hand"],
    ] },
  ],
  touch: [
    { title: "On foot", controls: [
      [["Left side"], "Touch and push: walk; to the edge, run"],
      [["Right side"], "Drag to look round"],
      [["Jump"], "Jump, or climb what's in front; hanging from an edge, pull up"],
      [["Punch"], "Punch"],
      [["Crouch"], "Crouch, or stand up; by a wall, keep close along it; at a run, slide; hanging from an edge, let go"],
      [["Pocket"], "Use what's to hand; held, choose"],
      [["Gesture"], "Wave, thumbs up, one moment, and others"],
      [["Greet", "Ask", "Sorry"], "By whoever you walk up to; coming into a diwaniya, Greet is for all of them"],
      [["Block", "Push"], "In a fight; Block held near the police, hands up"],
      [["Get in", "Open"], "There when a vehicle, a door, a seat, a glass held out to you, a fire or a rail is"],
    ] },
    { title: "In the water", controls: [
      [["Left side"], "Touch and push: swim; to the edge, a crawl"],
      [["Jump"], "Climb out at a wall, a pier or rocks; from under water, come up"],
      [["Crouch"], "Dive, or come up"],
    ] },
    { title: "At the wheel", controls: [
      [["Wheel"], "Turn it with your left thumb; it straightens when you let go"],
      [["Gas"], "Accelerate"],
      [["Brake"], "Brake; stopped, reverse"],
      [["Gas", "Brake"], "Both held, standing still: a burnout; let go of Brake to launch"],
      [["Handbrake"], "Handbrake"],
      [["Get out"], "Get out"],
      [["Right side"], "Drag to look round"],
    ] },
    { title: "Flying a plane", controls: [
      [["Left side"], "Touch and pull down: nose up; to the sides, bank"], [["Power"], "More power (hold); in the air it stays where you leave it; a fighter's at full, kept held: the afterburner"], [["Brake"], "Less power; on the ground brake, then reverse; at the gate, held, pushed back"],
      [["◀", "▶"], "Rudder, and the nose wheel (hold)"], [["Gear"], "Gear up or down"], [["Flaps −", "Flaps +"], "Flaps in or out"], [["Spoilers"], "Spoilers"], [["Auto", "Runway"], "The autopilot; on the ground, to the runway"],
      [["Fire", "Weapon"], "In a fighter with its wheels up: fire (hold, for the cannon); the next weapon"], [["Right side"], "Drag to look round"], [["Enter Plane", "Get out"], "There by a plane's nose, and once it's stopped"],
    ] },
    { title: "Driving a boat", controls: [
      [["Left side"], "Touch and move sideways: steer"], [["Gas"], "Go (hold)"], [["Astern"], "Slow down; astern (hold)"], [["Lights"], "Lights"], [["Fish"], "Stopped out on the water: fish from the deck"],
      [["Get on", "Get off"], "By a boat or in the water beside it; off onto a pier, a beach or into the water"], [["Right side"], "Drag to look round"],
    ] },
    { title: "Fishing", controls: [
      [["Cast"], "Hold to draw back, let go to cast"], [["Strike"], "When the float goes under"], [["Reel"], "Hold to reel in, ease off when it pulls hard"], [["Left side"], "Touch and move sideways: lean the rod against a fish"],
      [["Keep", "Let go"], "With a catch held up"], [["Put away"], "Put the rod away"], [["Right side"], "Drag to look round"],
    ] },
    { title: "The ferry", controls: [
      [["Get in"], "At the end of its pier, get on it, to Failaka or back"], [["Hurry"], "Aboard, hurry the crossing along"],
    ] },
    { title: "Along the top", controls: [
      [["Map"], "Drag to move, pinch to zoom; tap a place to make it your destination"],
      [["Phone"], "Your phone: use its screen as your own; Phone again puts it away"],
      [["Car"], "Bring a vehicle"],
      [["View"], "First person, or from behind (walking and driving); flying a plane or in a boat, the next view"],
      [["Fly"], "Fly over the map: the stick, Up, Down, Fast, Land"],
      [["Photo"], "Photo mode: the stick, Up and Down; tap the screen to bring the panel back"],
      [["Menu"], "Map, viewpoints, settings, controls, the command centre, the chat (Profile), the Patriots' and the HIMARS' launches"],
      [["Speaker"], "Sound on or off"],
      [["⛶"], "Full screen, where the browser has it"],
    ] },
    { title: "Photo mode", controls: [
      [["Left side"], "Touch and push: move the camera"],
      [["Right side"], "Drag to look round"],
      [["Up", "Down"], "The camera up or down (hold)"],
      [["Panel"], "The zoom, the hour, the look; save the photo, or leave"],
      [["Hide"], "Puts the panel away; tap the screen to bring it back"],
    ] },
  ],
};
export const CONTROL_TABS: readonly { id: Device; title: string }[] = [{ id: "keyboard", title: "Keyboard" }, { id: "controller", title: "Controller" }, { id: "touch", title: "Touch" }];

/** The short hint as the game starts, and the first time at the wheel (a touch screen's buttons say it themselves: none). */
export function hintFor(device: Device, driving: boolean): readonly Control[] {
  if (device === "touch") return [];
  const all = CONTROLS[device], wheel = all.find(g => g.title === "At the wheel")!.controls, any = all.find(g => g.title === "Anywhere")!.controls;
  const menu: Control = [[any[0]![0][0]!], "Menu and controls"];
  if (!driving) return [menu];
  const of = (what: string) => wheel.find(c => c[1] === what)!;
  return [of("Handbrake"), of("Get out"), of("Horn"), menu];
}

/** The tables in the README, between its two marks (tests/controls.test.ts keeps them the same). */
export function readmeControls(): string {
  const cell = (s: string) => (s === "`" ? "`` ` ``" : `\`${s}\``).replace(/\|/g, "\\|");
  const xbox: Record<string, string> = { LS: "Left stick", RS: "Right stick", L3: "Left stick pressed", R3: "Right stick pressed", "↑": "D-pad up", "↓": "D-pad down", "←": "D-pad left", "→": "D-pad right", "← →": "D-pad left, right" };
  const out: string[] = [];
  for (const { id, title } of CONTROL_TABS) {
    out.push(`#### ${title}`, "");
    if (id === "controller") out.push("By an Xbox controller's names; a PlayStation one's Cross, Circle, Square and Triangle are A, B, X and Y, its L1, R1, L2 and R2 are LB, RB, LT and RT, and Create and Options are View and Menu.", "");
    for (const g of CONTROLS[id]) {
      out.push(`| ${g.title} | |`, "| --- | --- |");
      for (const [keys, what] of g.controls) out.push(`| ${keys.map(k => (id === "controller" ? xbox[k] ?? k : id === "touch" ? k : cell(k))).join(", ")} | ${what} |`);
      out.push("");
    }
  }
  return out.join("\n").trim();
}
