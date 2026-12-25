/** What the action key does at a door or a lift, said on the screen as the vehicles' prompt is. */
import { handIcon, handKind } from "../../../playground/ui/padIcons";

export class DoorPrompt {
  private readonly el = document.createElement("div");
  private key = "";
  constructor(stage: HTMLElement) {
    this.el.className = "drive-prompt";
    this.el.hidden = true;
    stage.append(this.el);
  }
  /** `device`: what's being played with (Input's "controller", "touch", "keyboard") */
  show(what: string | null, device: string): void {
    const key = `${what}|${device}|${handKind()}`;
    if (key === this.key) return;
    this.key = key;
    this.el.hidden = !what;
    if (!what) return;
    const floor = what === "choose a floor" || what.startsWith("floor ");
    this.el.innerHTML = device === "controller" ? (floor ? `${handIcon("↑↓")} ${what.split(":")[0]}` : `${handIcon("Y")} ${what}`) : device === "touch" ? `Tap <b>Open</b> to ${what}` : `Press <kbd>E</kbd> to ${what}`;
  }
}
