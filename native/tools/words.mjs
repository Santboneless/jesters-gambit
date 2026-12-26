// Reads the words of the web app's own pages, so that nobody has to write them a second time: "How to play" (rules.tsx)
// and the Jester's welcome (intro.tsx). The pages stay as they are. They are called like any function, with a `react` that
// only notes down what they return; what they draw with (cards, shields, colours) comes back as a name with its values.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as engine from '../../packages/game-engine/src/index.ts';

const web = new URL('../../apps/web/src/', import.meta.url);
const SUITS = ['hearts', 'diamonds', 'clubs', 'spades', 'white', 'black'];
const LETTERS = 'HDCSWB';
/** The seals of Sealed Fate, in the order of SealedTable.Seal. */
const SEALS = [...engine.EXTREME_COLOURS, 'white', 'black-seal'];

const h = (type, props, ...children) => ({ type, props: { ...props, children } });
const Fragment = ({ children }) => children;
/** Something of the web app that isn't needed here: a component by this name, or a function that does nothing. */
const stub = (name) => Object.defineProperty(() => null, 'name', { value: name });
const module_ = (known) => new Proxy(known, { get: (o, k) => (k in o ? o[k] : stub(String(k))) });

/** A module of the web app, with everything it declares at its top level under `names`. `first`: what the first useState begins with. */
function load(file, names, first) {
  let states = 0;
  const react = {
    createContext: () => ({ Provider: Fragment }), useContext: () => () => {}, useRef: () => ({ current: null }), useCallback: (f) => f, useEffect() {}, useLayoutEffect() {},
    useState: (v) => [states++ === 0 && first !== undefined ? first : typeof v === 'function' ? v() : v, () => {}],
  };
  const known = {
    react, '@wizard/game-engine': engine, 'react-dom': { createPortal: (x) => x },
    './art/theme.ts': { chosenLook: () => 'medieval', activeLook: () => 'medieval' },
    './lessons.ts': { lessonsDone: () => new Set() }, './platform.ts': { storage: { get: () => null, set() {} } }, './keys.ts': { hasKeys: true },
  };
  const read = (p) => {
    if (p === './art/Pixel.tsx') return module_({ SUIT_NAME: constant('art/Pixel.tsx', 'SUIT_NAME'), suitVars: (suit) => ({ suit }) });
    if (p === './art/PixelCard.tsx') return module_({ SPECIAL_LETTERS: constant('art/PixelCard.tsx', 'SPECIAL_LETTERS') });
    return known[p] && p !== '@wizard/game-engine' ? module_(known[p]) : known[p] ?? module_({});
  };
  return run(file, names, read);
}
function run(file, names, read) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(file, web), 'utf8'), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' },
  });
  return new Function('require', 'exports', 'h', 'Fragment', 'document', `${outputText}\nreturn { ${names.map((n) => `${n}: typeof ${n} === 'undefined' ? exports.${n} : ${n}`).join(', ')} };`)(read, {}, h, Fragment, {});
}
const constant = (file, name) => run(file, [name], () => module_({}))[name];

// ---- walking through what a page returned -----------------------------------------------------------------------------
/** These are drawn by the C# version itself; everything else is opened until only plain elements are left. */
const OWN = ['Section', 'Shot', 'Played', 'MiniSeat', 'TrumpBox', 'PixelCard', 'MiniCard', 'Seal', 'KeyList', 'Spoken'];
const named = (x, name) => typeof x?.type === 'function' && x.type.name === name;
/** The elements inside, components opened, without the empty places React allows and without what only the browser has (chat, ranked play). */
function inside(x) {
  return [x].flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true && c !== '' && !is(c, 'browser-only'))
    .flatMap((c) => (typeof c === 'object' && typeof c.type === 'function' && !OWN.includes(c.type.name) ? inside(c.type(c.props)) : [c]));
}
const kids = (x) => inside(x.props.children);
const is = (x, cls) => typeof x === 'object' && (x.props?.className ?? '').split(' ').includes(cls);
/** Every element of the tree that fits. */
const all = (x, fits) => inside(x).flatMap((c) => (typeof c !== 'object' ? [] : [...(fits(c) ? [c] : []), ...all(c.props.children, fits)]));
const one = (x, fits, what) => { const f = all(x, fits)[0]; if (!f) throw new Error(`the web page has no ${what} any more`); return f; };

/** Words with their marks: {b bold}, {g good}, {r bad} and {0 the colour of the first suit}, as Draw.Para reads them. */
function text(x) {
  // Spaces stand outside the marks.
  const mark = (m, t) => t.replace(/^(\s*)([^]*?)(\s*)$/, (_, before, words, after) => `${before}{${m} ${words}}${after}`);
  const raw = (c) => {
    if (typeof c !== 'object') return String(c);
    const t = kids(c).map(raw).join('');
    return c.props.style?.suit ? mark(SUITS.indexOf(c.props.style.suit), t) : c.type === 'b' ? mark('b', t) : t;
  };
  const t = inside(x).map(raw).join('').replace(/\s+/g, ' ').trim();
  if (/\{[^}]*\{/.test(t)) throw new Error(`a mark inside another: ${t}`);
  return t;
}
const cardId = (c) => (c.kind === 'wizard' ? 'Z1' : c.kind === 'jester' ? 'N1' : `${LETTERS[SUITS.indexOf(c.suit)]}${c.rank}`);
/** Without what isn't set. */
const set = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false));

const played = (x) => set({ card: cardId(x.props.card), who: x.props.who, note: x.props.note, won: x.props.won });
/** The picture of an example. */
function picture(shot) {
  const x = inside(shot.props.children);
  const find = (name) => all(x, (c) => named(c, name));
  const div = x[0];
  if (named(div, 'TrumpBox')) return { trump: set({ card: div.props.card && cardId(div.props.card), label: div.props.label, why: div.props.why, suit: div.props.suit && SUITS.indexOf(div.props.suit) }) };
  if (is(div, 'shields')) return { seats: find('MiniSeat').map(({ props: { children, ...p } }) => set(p)) };
  if (is(div, 'ladder')) return { ladder: find('PixelCard').map((c) => cardId(c.props.card)) };
  if (is(div, 'scene-play')) return { played: find('Played').map(played), hand: all(x, (c) => is(c, 'cardbtn')).map((c) => ({ card: cardId(one(c, (q) => named(q, 'PixelCard'), 'card').props.card), can: is(c, 'legal') })) };
  if (is(div, 'herald')) return { sign: kids(div).map(text) };
  if (is(div, 'prompt')) return { ask: text(one(div, (c) => c.type === 'h2', 'question')), bids: all(div, (c) => c.type === 'button').map(text) };
  if (is(div, 'seat-hidden')) return { unseen: find('MiniCard').map((c) => cardId(c.props.card)), label: text(kids(div)[0]) };
  if (is(div, 'bar')) return { bar: kids(div).map(text) };
  if (is(div, 'xseals')) return { seals: find('Seal').map(({ props: { kind, n } }) => ({ kind: SEALS.indexOf(kind), n })) };
  const cards = find('Played');
  if (cards.length === 0) throw new Error(`an example nobody can draw: ${text(shot.props.caption)}`);
  return { played: cards.map(played) };
}
const shot = (x) => ({ caption: text(x.props.caption), ...picture(x) });
const cell = (c) => {
  const t = is(c, 'pos') ? `{g ${text(c)}}` : is(c, 'neg') ? `{r ${text(c)}}` : text(c);
  return c.props.colSpan ? { text: t, over: c.props.colSpan } : t;
};
/** One paragraph, list, table or example of a chapter. */
function block(x) {
  if (named(x, 'Shot')) return { shots: [shot(x)] };
  if (named(x, 'KeyList')) return { keys: true };
  if (x.type === 'p') return set({ p: text(x), quiet: is(x, 'muted') });
  if (x.type === 'ul' || x.type === 'ol') return set({ list: kids(x).map(text), numbered: x.type === 'ol' });
  if (x.type === 'table') return { table: all(x, (c) => c.type === 'tr').map((r) => kids(r).map(cell)), ...set({ head: all(x, (c) => c.type === 'thead').length > 0, left: is(x, 'left') }) };
  if (is(x, 'house')) return { note: text(x) };
  if (is(x, 'score-rules')) return { points: kids(x).map((r) => kids(r).map((c) => text(kids(c)))) };
  const shots = all(x, (c) => named(c, 'Shot'));
  if (x.type === 'div' && shots.length > 0) return { shots: shots.map(shot) };
  throw new Error(`a part of "How to play" nobody can draw: <${x.type?.name ?? x.type} class="${x.props.className ?? ''}">`);
}

/**
 * "How to play": its parts with their chapters. `leave`: chapters left out, by id. `other`: what is said differently here,
 * [as it is there, as it is here]; it fails when the page no longer says so, instead of keeping the wrong words in silence.
 */
export function howToPlay(leave, other) {
  const { Rules, GROUPS, lessonsFor } = load('rules.tsx', ['Rules', 'GROUPS', 'lessonsFor']);
  const page = one(Rules({ onClose() {} }), (x) => is(x, 'guide-main'), 'text');
  const lead = (box) => text(one(box, (x) => is(x, 'rules-lead'), 'first words'));
  const parts = [];
  for (const x of kids(page)) {
    if (is(x, 'guide-part')) parts.push({ title: text(x), lead: '', chapters: [] });
    else if (is(x, 'rules-lead')) parts.at(-1).lead = text(x);
    else if (named(x, 'Section') && !leave.includes(x.props.id)) {
      const { id, title, children } = x.props;
      const name = GROUPS.flatMap((g) => g.items).find((i) => i[0] === id)[1];
      parts.at(-1).chapters.push({ id, name, title, lessons: lessonsFor(id).map((l) => l.id), blocks: inside(children).map(block) });
    }
  }
  if (parts.length !== 2 || parts.some((p) => !p.lead || p.chapters.length < 5)) throw new Error('"How to play" is built in another way now');
  let json = JSON.stringify({ title: text(one(page, (x) => x.type === 'h1', 'title')), lessons: lead(one(page, (x) => is(x, 'guide-lessons'), 'lessons')), parts });
  for (const [there, here] of other) {
    const [from, to] = [there, here].map((t) => JSON.stringify(t).slice(1, -1));
    if (json.split(from).length !== 2) throw new Error(`"How to play" no longer says exactly once: ${there}`);
    json = json.replace(from, () => to);
  }
  return JSON.parse(json);
}

/** What the Jester says to somebody who has never played, and the two answers. (In the browser there is a third between them, a first game at once: D-143.) */
export function welcome() {
  const { Intro } = load('intro.tsx', ['Intro'], 'jester');
  const box = one(Intro({ onDone() {} }), (x) => is(x, 'intro-says'), 'welcome');
  const spoken = one(box, (x) => named(x, 'Spoken'), 'words of the Jester').props.text;
  const [learn, , skip] = all(box, (x) => x.type === 'button').map(text);
  return { says: spoken.map((t) => (typeof t === 'string' ? t : t.b)).join(''), learn, skip, note: 'You find my lessons under How to play whenever you like.' };
}
