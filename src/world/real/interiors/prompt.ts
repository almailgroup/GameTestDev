/** What the action key does at a door or a lift, said on the screen as the vehicles' prompt is. */
import { padIcon } from "../../../playground/ui/padIcons";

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
    const key = `${what}|${device}`;
    if (key === this.key) return;
    this.key = key;
    this.el.hidden = !what;
    if (!what) return;
    this.el.innerHTML = device === "controller" ? `${padIcon("Y")} ${what}` : device === "touch" ? `Tap <b>Open</b> to ${what}` : `Press <kbd>E</kbd> to ${what}`;
  }
}
