import { Messages } from "../../../../game/services/messages";
import type { Text } from "../../../../game/services/text";
import { badge, both, button, cell, col, empty, face, gap, group, note, scroll, spot, talk, type App, type Node, type PageDef, type Say, type Words } from "../../kit/index";
import { did, farText, givenOnce, goThere, when, withServices, type Services } from "../shared";

type Chat = ReturnType<Services["messages"]["chats"]>[number];

/** Messages: who's written, and one chat, answered with one of what there is to say. */
export default withServices((app: App, s: Services) => {
  const m = s.messages, given = givenOnce(app);
  // (a group's, with who said it)
  const nameOf = (id: string): Text => Messages.nameOf(id);
  const picture = (c: Chat, size: number): Node => (c.group ? spot("people", "accent", size) : face(c.name, size));
  const lastOf = (c: Chat): Words => {
    const l = c.lines.at(-1)!;
    if (c.typing) return both("Writing…", "يكتب…");
    if (l.who === "") return both(`You: ${l.text.en}`, `أنت: ${l.text.ar}`);
    if (!c.group) return l.text;
    const n = nameOf(l.who);
    return both(`${n.en}: ${l.text.en}`, `${n.ar}: ${l.text.ar}`);
  };

  const chat = (id: string): PageDef => ({
    title: nameOf(id), fixed: true, about: id, watch: () => [m],
    build: page => {
      const c = m.read(id), said: Say[] = [];
      let was = "?";
      for (const l of c.lines.slice(-40)) {
        said.push({ mine: l.who === "", text: l.text, ...(c.group && l.who && l.who !== was ? { who: nameOf(l.who) } : {}) });
        was = l.who;
        const p = l.pin ? m.pin(l.pin) : null;
        if (p) said.push({ place: p.name, on: () => goThere(app, page, p.name, farText(s, p), () => m.goTo(l.pin!)) });
      }
      return col({ grow: 1 },
        scroll({ grow: 1, key: "chat", end: true, pad: [0, 4] }, said.length ? talk(said) : empty("chat", both("Nothing said yet", "ما في كلام بعد")), c.typing && note(both("Writing…", "يكتب…"), { pad: [6, 6] })),
        c.replies.length > 0 && col({ gap: 8, pad: [0, 10, 0, 0] }, ...c.replies.slice(0, 3).map((r, i) => button(r, () => { did(app, page, m.reply(id, i)); page.refresh(); }, { kind: i ? "soft" : "main", first: i === 0, key: `say-${i}-${r.en.length}`, size: "body", h: 50 }))));
    },
  });

  return {
    title: app.card.name, watch: () => [m],
    shown: page => { const id = given(); if (id && m.chats().some(c => c.id === id)) page.push(chat(id)); },
    build: page => {
      const l = m.chats();
      if (!l.length) return empty("chat", both("No messages yet. Somebody will write to you soon", "ما في رسائل بعد. بيكتبون لك قريب"));
      return group(...l.map(c => cell(c.name, {
        key: `chat-${c.id}`, h: 78, lead: picture(c, 48), note: lastOf(c), on: () => page.push(chat(c.id)),
        end: col({ align: "end", gap: 5 }, note(when(c.lines.at(-1)!.at, s.clock.now), { size: 16, lines: 1 }), c.unread > 0 ? badge(c.unread) : gap(22)),
      })));
    },
  };
});
