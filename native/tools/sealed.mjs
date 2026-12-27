// Sealed Fate (extreme.ts) for parity.mjs: whole games of the browser version with 3, 4 and 5 players. Everything that is
// decided by a bot is written down, also where another move is played then: in every second game the players often do
// something else, so that seals run out, are taken from others and stay behind. Moves the rules refuse are tried as well.
// Tests/SealedTests.cs plays the same games in C# and has to get the same table, the same views and the same decisions.
import { EXTREME_COLOURS as COLOURS, applyExtremeAction, chooseExtremeBotMove, createExtremeConfig, createExtremeGame, createRng, extremeCurrentPlayer, getExtremeView, roundSeed, viewSealSources } from '../../packages/game-engine/src/index.ts';

const PHASES = ['predict', 'playing', 'returnSeal', 'roundOver', 'gameOver'];
const opt = (x) => (x === null || x === undefined ? '-' : x);
const seals = (s) => (s ? `${COLOURS.map((c) => s.colours[c]).join('.')}.${s.white}.${s.black}` : '-');
const place = (seal) => (seal === 'white' ? 5 : COLOURS.indexOf(seal));

/** Everything about the table and what each player sees of it; Describe() in SealedTests.cs writes the same. */
export function describe(s) {
  const seat = (id) => s.players.findIndex((p) => p.id === id);
  const by = (r) => s.players.map((p) => r[p.id]).join(',');
  const trick = (cards) => cards.map((p) => seat(p.playerId) + p.card.id).join(' ');
  const turn = extremeCurrentPlayer(s);
  return [
    PHASES.indexOf(s.phase), s.round, s.dealerIndex, turn === null ? '-' : seat(turn), s.leaderIndex, s.players.map((p) => s.hands[p.id].map((c) => c.id).join(' ')).join('/'), COLOURS.map((c) => s.pool[c]).join('.'), s.players.map((p) => seals(s.seals[p.id])).join('/'), s.players.map((p) => seals(s.predicted[p.id])).join('/'),
    s.magician === null ? '-' : seat(s.magician), s.blackLeft, trick(s.currentTrick), s.lastTrick ? `${trick(s.lastTrick.cards)}>${seat(s.lastTrick.winner)}` : '-', by(s.tricksWon), (s.pendingReturn?.options ?? []).map(place).join('.'), by(s.penalties),
    s.history.map((r) => [r.round, r.magician === null ? '-' : seat(r.magician), s.players.map((p) => `${seals(r.predicted[p.id])}/${seals(r.left[p.id])}`).join(' '), by(r.tricksWon), by(r.penalty), by(r.totals)].join(';')).join('!'),
    ...s.players.map((p) => {
      const v = getExtremeView(s, p.id);
      return [v.hand.map((c) => c.id).join(' '), v.legalCardIds.join(' '), v.returnOptions.map(place).join('.'), v.players.map((q) => `${q.handCount}.${q.predicted ? 1 : 0}.${q.tricksWon}.${q.penalty}`).join(' '), v.winners.map(seat).join('.')].join(';');
    }),
  ].join('|');
}
function code(m) {
  switch (m.type) {
    case 'predict': return `P${COLOURS.map((c) => opt(m.seals[c] ?? 0)).join('.')}`;
    case 'takeMagician': return 'M';
    case 'play': return `p${m.cardId}`;
    case 'returnSeal': return `r${place(m.seal)}`;
    default: return 'n';
  }
}

/** Lines for games.txt: E players start seed, then for every step: the hash of the table, moves that are refused (x), where a wish would come from (q), the bot's move, and the move that is made, if it is another one (=). */
export function* sealedLines({ hash }, games = 24) {
  const seen = { doomsayer: 0, taken: 0, refused: 0, choice: 0, white: 0, trumped: 0, none: 0 };
  for (let g = 0; g < games; g++) {
    const dice = createRng(roundSeed(44, g));
    const any = (n) => Math.floor(dice() * n);
    const n = 3 + (g % 3);
    const wild = g % 2 === 1;
    const start = g % 4 === 0 ? 7 : 4 + any(6);
    const seed = any(4294967296);
    let s = createExtremeGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), config: createExtremeConfig(n, start), seed });
    const words = ['E', n, start, seed];
    for (let step = 0; ; step++) {
      words.push(hash(describe(s)));
      if (s.phase === 'gameOver') break;
      const turn = extremeCurrentPlayer(s);
      // Things that may not be done now, by anybody: whatever the rules refuse is written down.
      if (dice() < 0.25) {
        const seat = any(n);
        const wish = Object.fromEntries(COLOURS.map((c) => [c, any(4) * (dice() < 0.2 ? 5 : 1) - (dice() < 0.05 ? 1 : 0)]));
        const hands = s.players.flatMap((p) => s.hands[p.id]);
        const tries = [{ type: 'predict', seals: wish }, { type: 'takeMagician' }, { type: 'returnSeal', seal: ['white', ...COLOURS][any(6)] }, { type: 'startNextRound' }, ...(hands.length ? [{ type: 'play', cardId: hands[any(hands.length)].id }] : [])];
        for (const who of new Set([seat, ...(turn ? [s.players.findIndex((p) => p.id === turn)] : [])])) for (const a of tries) {
          if (applyExtremeAction(s, { ...a, playerId: `p${who}` }).ok) continue;
          seen.refused++;
          words.push(`x${who}:${code(a)}`);
        }
      }
      if (s.phase === 'roundOver') { words.push('n'); s = applyExtremeAction(s, { type: 'startNextRound' }).state; continue; }
      const view = getExtremeView(s, turn);
      if (s.phase === 'predict') for (let k = 0; k < 3; k++) {
        const want = Object.fromEntries(COLOURS.map((c) => [c, any(6)]));
        const from = viewSealSources(view, want);
        words.push(`q${COLOURS.map((c) => want[c]).join('.')}:${from ? from.map((t) => `${COLOURS.indexOf(t.colour)}<${t.from.slice(1)}`).join(',') : '-'}`);
      }
      const bot = chooseExtremeBotMove(view, createRng(roundSeed(seed, 5000 + step)));
      words.push(code(bot));
      let move = bot;
      if (wild && dice() < 0.6) {
        if (s.phase === 'predict') {
          const seals = Object.fromEntries(COLOURS.map((c) => [c, any(4)]));
          move = dice() < 0.1 ? { type: 'predict', seals: {} } : viewSealSources(view, seals) ? { type: 'predict', seals } : bot;
        } else if (s.phase === 'returnSeal') move = { type: 'returnSeal', seal: view.returnOptions[any(view.returnOptions.length)] };
        else move = { type: 'play', cardId: view.legalCardIds[any(view.legalCardIds.length)] };
        words.push(`=${code(move)}`);
      }
      if (move.type === 'takeMagician') seen.doomsayer++;
      if (move.type === 'predict' && viewSealSources(view, move.seals).length) seen.taken++;
      if (move.type === 'predict' && !Object.values(move.seals).some(Boolean)) seen.none++;
      if (move.type === 'returnSeal') { seen.choice++; if (move.seal === 'white') seen.white++; if (view.returnOptions.filter((o) => o !== 'white').length > 1) seen.trumped++; }
      const r = applyExtremeAction(s, { ...move, playerId: turn });
      if (!r.ok) throw new Error(`${r.error.message} (Sealed Fate ${g}, step ${step})`);
      s = r.state;
    }
    yield words.join(' ');
  }
  if (Object.values(seen).some((k) => !k)) throw new Error(`not everything was seen: ${JSON.stringify(seen)}`);
}
