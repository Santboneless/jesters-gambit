// The text for the group chat after a daily deal (D-130). It is about how you did, never about the cards or the bots:
// whoever reads it may still have this deal to play. Pure (test/sharetext.test.ts); the button is in daily.tsx.
import { gameWinner } from '@wizard/game-engine';
import type { GameState } from '@wizard/game-engine';
import { YOU, dayLabel, resultOf, resultText } from './daily.ts';
import type { DailyResult } from './daily.ts';

/** Where the game can be found. The game has no public address yet; once it does, put it here and it ends every text. */
const LINK: string | null = null;

/** 1 to 4. With as many points as somebody else you share the place, unless a dice duel decided the game. */
export function placeOf(game: GameState): number {
  const mine = game.scores[YOU] ?? 0;
  const winner = gameWinner(game);
  return 1 + game.players.filter((p) => p.id !== YOU && ((game.scores[p.id] ?? 0) > mine || ((game.scores[p.id] ?? 0) === mine && p.id === winner))).length;
}
const PLACES = ['1st', '2nd', '3rd', '4th'];

/**
 * `game`: the finished game. Without it (its moves can't be read any more), or if it isn't the one that counted, the text
 * has only what was written down as the result. `streak`: "3 days in a row", or nothing.
 */
export function shareText(date: string, result: DailyResult, game: GameState | null, streak = '', link = LINK): string {
  const own = game?.phase === 'gameOver' ? resultOf(game) : null;
  const known = own && own.points === result.points && own.hits === result.hits ? game : null;
  const [points, bids] = resultText(result).split(', ') as [string, string];
  return [
    `Jester's Gambit, ${dayLabel(date)}`,
    known ? `${points}, ${PLACES[placeOf(known) - 1]} of ${known.players.length}` : points,
    // Told apart by their shape as well, not only by red and green.
    `${known ? `${known.history.map((h) => (h.bids[YOU] === h.tricksWon[YOU] ? '✅' : '❌')).join('')} ` : ''}${bids}`,
    streak,
    link,
  ].filter(Boolean).join('\n');
}
