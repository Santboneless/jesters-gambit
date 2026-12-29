// Solo mode: you against computer players, entirely in the browser (no server needed).
import type { OpenRules } from './howto.tsx';
import type { Twist } from './modes.ts';
import { useEffect, useState } from 'react';
import { cardsInRound, createConfig, gameWinner, getPlayerView } from '@wizard/game-engine';
import type { BotLevel, GameState, Player } from '@wizard/game-engine';
import { DEFAULT_SETTINGS, MAX_NAME_LENGTH, deckOptions } from '@wizard/shared-types';
import type { GameSettings } from '@wizard/shared-types';
import { BOT_NAMES } from './botnames.ts';
import { BotLevelPicker, BOT_LEVEL_INFO, botTag } from './bots.tsx';
import { loadName, onNameSaved } from './connection.ts';
import { GameFacts, GameLength, ModeBox, OptionFields, OptionsPanel, Problem, activeOptions, configOf, problemOf } from './settings.tsx';
import { GameTable } from './table.tsx';
import { SoloEmotes } from './soloemotes.tsx';
import { useKeys } from './keys.ts';
import { YOU } from './daily.ts';
import { FREE, freeBegun } from './savekinds.ts';
import type { FreeFrom, FreeTable } from './savekinds.ts';
import { useStats } from './stats.ts';
import { Waiting, useSavedGame } from './usesave.tsx';

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

/**
 * The first game of somebody who has just arrived (D-143): two easy bots as in the tutorial, and rounds of one to five cards,
 * about five minutes. You bid and lead first, so nobody has to be waited for.
 */
const FIRST = { bots: 2, rounds: 5, level: 'easy' } as const;
function firstGame(): FreeFrom {
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  const players: Player[] = [{ id: YOU, name: loadName() || 'You' }, ...names.slice(0, FIRST.bots).map((name, i) => ({ id: `bot${i + 1}`, name, bot: true as const }))];
  const config = createConfig({ playerCount: players.length, ...deckOptions({ ...DEFAULT_SETTINGS, rounds: FIRST.rounds }), firstDealer: FIRST.bots });
  return { players, config, seed: randomSeed(), levels: Object.fromEntries(players.slice(1).map((p) => [p.id, FIRST.level])) };
}

/** `onExit`: to the home page. `onBack`: to the solo page. `first`: starts with the first game instead of the settings. `preset`: the settings open with this mode switched on. */
export function SoloMode({ onExit, onBack, onRules, first = false, preset = null }: { onExit: () => void; onBack: () => void; onRules: OpenRules; first?: boolean; preset?: Twist | null }) {
  const { table: solo, over, error, offer, goOn, start, leave, act, next, makeRoom, question, menu } = useSavedGame(FREE, {
    what: 'game', begun: freeBegun, lost: (t) => <>Your last game is still open: {standOf(t)} It can't be continued after that.</>,
  });
  // Straight to the first game. A page that is loaded again is at its table already; and if an older game waits, that comes first.
  const [opening, setOpening] = useState(first && !solo);
  useEffect(() => {
    if (!opening) return;
    makeRoom(() => start(firstGame()));
    setOpening(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useStats(solo && { id: solo.id, against: 'bots', you: YOU, config: solo.from.config, history: solo.state.history, won: over ? gameWinner(solo.state) === YOU : null });

  if (!solo) return opening ? null : <>{question}<SoloSetup onStart={(from) => makeRoom(() => start(from))} onBack={onBack} onRules={onRules} preset={preset} offer={offer} onGoOn={goOn} /></>;

  const game = solo.state;
  const { players, levels } = solo.from;
  const view = getPlayerView(game, YOU);
  // Same players, same rules, a new shuffle and a new first dealer.
  const restart = () => makeRoom(() => start({ ...solo.from, config: { ...solo.from.config, firstDealer: Math.floor(Math.random() * players.length) }, seed: randomSeed() }));
  const tags = Object.fromEntries(Object.entries(levels).map(([id, l]) => [id, botTag(l)]));

  return (
    <>
    {question}
    <GameTable
      key={solo.id}
      view={view}
      onAction={act}
      error={error}
      seatTags={tags}
      record={{ id: solo.id, against: 'bots', bots: Object.values(levels) }}
      menu={{
        title: `Free play vs ${players.length - 1} bots`,
        onNewGame: restart,
        onRules: () => onRules('glance'),
        onMainMenu: onExit,
        ...menu,
        beside: { label: 'Emotes', button: <SoloEmotes players={players} you={YOU} /> },
      }}
      roundOverExtra={
        // Solo: you decide when to move on (online, the server deals after a short countdown).
        <button className="primary next-round-btn" autoFocus onClick={next}>
          Next round: deal {cardsInRound(game.config, game.round + 1)} {cardsInRound(game.config, game.round + 1) === 1 ? 'card' : 'cards'}
        </button>
      }
      gameOverExtra={
        <div className="row center">
          <button className="primary" onClick={restart}>Play again</button>
          <button onClick={leave}>Change settings</button>
          <button onClick={onExit}>Main menu</button>
        </div>
      }
    />
    </>
  );
}

/** "round 3 of 15 against 3 bots, 40 points so far." */
function standOf({ state: g, from }: FreeTable): string {
  const points = g.scores[YOU] ?? 0;
  return `round ${g.round} of ${g.config.rounds} against ${from.players.length - 1} bots${g.history.length ? `, ${points} ${Math.abs(points) === 1 ? 'point' : 'points'} so far` : ''}.`;
}

/** `preset`: the page opens with this mode switched on. It stands at the top, with its example and its lesson, and stays there if it is switched off. */
function SoloSetup({ onStart, onBack, onRules, preset, offer, onGoOn }: {
  onStart: (from: FreeFrom) => void; onBack: () => void; onRules: OpenRules; preset: Twist | null;
  /** The game that waits here. */
  offer: FreeTable | null; onGoOn: () => void;
}) {
  // Your online name if you have one; solo names are never saved, so "You" can't leak into online play.
  const [name, setName] = useState(() => loadName() || 'You');
  useEffect(() => onNameSaved((saved) => setName(saved || 'You')), []);
  /** Everybody at the table, you included: from 7 on it is a big table. */
  const [count, setCount] = useState(preset?.seats ?? 4);
  const [level, setLevel] = useState<BotLevel>('medium');
  const [settings, setSettings] = useState<GameSettings>(() => ({ ...DEFAULT_SETTINGS, ...preset?.set }));
  const change = (patch: Partial<GameSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const s = settings;
  const problem = problemOf(s, count);
  useKeys({ Escape: onBack });

  const start = () => {
    const me = name.trim().slice(0, MAX_NAME_LENGTH) || 'You';
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, count - 1);
    const botPlayers = names.map((n, i) => ({ id: `bot${i + 1}`, name: n, bot: true as const }));
    // You sit at a random seat among the bots.
    const seats: GameState['players'] = [...botPlayers];
    seats.splice(Math.floor(Math.random() * count), 0, { id: YOU, name: me });
    const config = configOf(s, count, Math.floor(Math.random() * count));
    onStart({ players: seats, config, seed: randomSeed(), levels: Object.fromEntries(botPlayers.map((b) => [b.id, level])) });
  };
  const same = { settings: s, onChange: change, onPlayers: setCount, playerCount: count };

  return (
    <div className="setup setup-wide roomy game-setup">
      <header className="setup-head">
        <h1>Free play</h1>
        <p className="muted">You against bots. They see no more than a player in their seat would.</p>
      </header>
      {offer && <Waiting title="Your game is waiting:" label="Go on playing" onGo={onGoOn}>{standOf(offer)}</Waiting>}
      {preset && <ModeBox id={preset.id} {...same} big />}
      <div className="setup-cols">
        <section className="setup-col" aria-labelledby="setup-players">
          <h2 className="col-title" id="setup-players">Players</h2>
          <div className="who">
            <label>
              Your name
              <input value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Opponents
              <select value={count - 1} onChange={(e) => setCount(Number(e.target.value) + 1)}>
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => <option key={n} value={n}>{n} bots{n > 5 ? ', big table' : ''}</option>)}
              </select>
            </label>
          </div>
          <BotLevelPicker value={level} onChange={setLevel} name="solo-level" />
        </section>
        <section className="setup-col" aria-labelledby="setup-game">
          <h2 className="col-title" id="setup-game">The game</h2>
          <GameLength settings={s} onChange={change} playerCount={count} />
          <GameFacts playerCount={count} settings={s} />
        </section>
      </div>
      <OptionsPanel active={activeOptions(s, count)} seen={preset?.name}>
        <OptionFields {...same} without={preset?.id} />
      </OptionsPanel>
      <div className="row setup-actions">
        <button className="primary start-btn" disabled={!!problem} onClick={start}>
          Start: you vs {count - 1} {BOT_LEVEL_INFO[level].title.toLowerCase()} bots
        </button>
        <button className="rules-btn" onClick={() => onRules()}>How to play</button>
        <button onClick={onBack}>Back</button>
        <Problem>{problem}</Problem>
      </div>
    </div>
  );
}
