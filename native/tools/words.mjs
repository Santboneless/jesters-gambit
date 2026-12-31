// Reads the words of the web app's own pages, so that nobody has to write them a second time: "How to play" (howto.tsx)
// and the Jester's welcome (intro.tsx). The pages stay as they are. They are called like any function, with a `react` that
// only notes down what they return; what they draw with (cards, shields, colours) comes back as a name with its values.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as engine from '../../packages/game-engine/src/index.ts';
import * as modes from '../../apps/web/src/modes.ts';

const web = new URL('../../apps/web/src/', import.meta.url);
const SUITS = ['hearts', 'diamonds', 'clubs', 'spades', 'white', 'black'];

const h = (type, props, ...children) => ({ type, props: { ...props, children } });
const Fragment = ({ children }) => children;
/** Something of the web app that isn't needed here: a component by this name, or a function that does nothing. */
const stub = (name) => Object.defineProperty(() => null, 'name', { value: name });
const module_ = (known) => new Proxy(known, { get: (o, k) => (k in o ? o[k] : stub(String(k))) });

/** A module of the web app, with everything it declares at its top level under `names`. `first`: what the first useState begins with; `done`: the lessons that are finished; `look`: the theme that is worn. */
function load(file, names, { first, done = [], look = 'medieval' } = {}) {
  let states = 0;
  const react = {
    createContext: () => ({ Provider: Fragment }), useContext: () => () => {}, useRef: () => ({ current: null }), useCallback: (f) => f, useEffect() {}, useLayoutEffect() {},
    useState: (v) => [states++ === 0 && first !== undefined ? first : typeof v === 'function' ? v() : v, () => {}],
  };
  const known = {
    react, '@wizard/game-engine': engine, 'react-dom': { createPortal: (x) => x },
    './art/theme.ts': { chosenLook: () => look, activeLook: () => look, say: (t) => t, specialName: (kind) => `<${kind}>` },
    './lessons.ts': { lessonsDone: () => new Set(done) }, './modes.ts': modes, './platform.ts': { storage: { get: () => null, set() {} } }, './keys.ts': { hasKeys: true },
  };
  const read = (p) => {
    if (p === './art/Pixel.tsx') return module_({ SUIT_NAME: constant('art/Pixel.tsx', 'SUIT_NAME'), suitVars: (suit) => ({ suit }) });
    if (p === './pagehead.tsx') return module_(run('pagehead.tsx', ['PageHead'], () => module_({})));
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
const OWN = ['WatchButton', 'LessonButton', 'Tile', 'PixelCard', 'MiniCard', 'ModeSign', 'Spoken'];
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
/** Without what isn't set. */
const set = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false));

const cell = (c) => {
  const t = is(c, 'pos') ? `{g ${text(c)}}` : is(c, 'neg') ? `{r ${text(c)}}` : text(c);
  return c.props.colSpan ? { text: t, over: c.props.colSpan } : t;
};
/** One paragraph, list or table. */
function block(x) {
  if (x.type === 'p') return set({ p: text(x), quiet: is(x, 'muted') });
  if (x.type === 'ul' || x.type === 'ol') return set({ list: kids(x).map(text), numbered: x.type === 'ol' });
  if (x.type === 'table') return { table: all(x, (c) => c.type === 'tr').map((r) => kids(r).map(cell)) };
  throw new Error(`a part of "How to play" nobody can draw: <${x.type?.name ?? x.type} class="${x.props.className ?? ''}">`);
}

/** "How to play": the game in three pictures, the two doors to everything there is, and what one looks up in the middle of a game. */
export function howToPlay() {
  const page = (more) => load('howto.tsx', ['HowTo'], { first: null, ...more }).HowTo({ onClose() {} });
  const x = page();
  const part = (id) => one(x, (c) => c.props?.id === id, id);
  const heading = (c) => text(one(c, (h) => h.type === 'h2', 'heading'));
  const tiles = (c) => all(c, (t) => named(t, 'Tile')).map(({ props: { id, lesson, name, line } }) => ({ id, lesson: lesson ?? id, name, line }));
  const game = one(x, (c) => is(c, 'how-game'), 'game');
  const steps = all(one(game, (c) => is(c, 'how-steps'), 'pictures'), (c) => c.type === 'p').map(text);
  const lessons = all(game, (c) => c.type === 'h3').map(text);
  // What stands on the door to the lessons depends on how many are done.
  const door = (done) => text(all(page({ done }), (c) => named(c, 'LessonButton') && is(c, 'how-door'))[0]);
  const ids = engine.LESSONS.map((l) => l.id);
  const [first, on, again] = [[], ids.slice(0, 2), ids].map(door);
  if (steps.length !== 3 || lessons.length !== 2 || !on.endsWith(' 3')) throw new Error('"How to play" is built in another way now');
  const glance = part('how-glance');
  return {
    title: text(one(x, (c) => c.type === 'h1', 'title')), steps, watch: text(one(game, (c) => named(c, 'WatchButton'), 'example')), play: { first, on: on.replace(/3$/, '{n}'), again },
    clothes: text(one(page({ look: 'clockwork' }), (c) => is(c, 'look-note'), 'word about the clothes')), lessons,
    places: kids(one(x, (c) => c.type === 'nav', 'list of places')).map(text),
    modes: { title: heading(part('how-modes')), lead: text(one(part('how-modes'), (c) => is(c, 'how-lead'), 'lead')), tiles: tiles(part('how-modes')) },
    bosses: { title: heading(part('how-bosses')), tiles: tiles(part('how-bosses')) },
    glance: { title: heading(glance), columns: kids(one(glance, (c) => is(c, 'glance'), 'card')).map((c) => { const [h, ...rest] = kids(c); return { title: text(h), blocks: rest.map(block) }; }) },
  };
}

/** What the Jester says to somebody who has never played, and the two answers. (In the browser there is a third between them, a first game at once: D-143.) */
export function welcome() {
  const { Intro } = load('intro.tsx', ['Intro'], { first: 'jester' });
  const box = one(Intro({ onDone() {} }), (x) => is(x, 'intro-says'), 'welcome');
  const spoken = one(box, (x) => named(x, 'Spoken'), 'words of the Jester').props.text;
  const [learn, , skip] = all(box, (x) => x.type === 'button').map(text);
  return { says: spoken.map((t) => (typeof t === 'string' ? t : t.b)).join(''), learn, skip, note: 'You find my lessons under How to play whenever you like.' };
}
