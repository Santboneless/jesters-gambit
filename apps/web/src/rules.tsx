// "How to play": an illustrated rules guide. Every example is drawn with the real game
// components (cards, shields, trump panel), so it always matches what players see in a game.
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Card, Suit } from '@wizard/game-engine';
import { ScoreShield, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { MiniCard, PixelCard, SPECIAL_LETTERS } from './art/PixelCard.tsx';
import { FIGURES } from './art/data.ts';

let uid = 0;
const n = (suit: Suit, rank: number): Card => ({ id: `r${uid++}-${suit}${rank}`, kind: 'number', suit, rank });
const W = (): Card => ({ id: `r${uid++}-W`, kind: 'wizard' });
const J = (): Card => ({ id: `r${uid++}-J`, kind: 'jester' });

const SUIT_ORDER: Suit[] = ['hearts', 'spades', 'clubs', 'diamonds'];
const SYMBOL_NAME: Record<Suit, string> = { hearts: 'sword', spades: 'shield', clubs: 'leaf', diamonds: 'crown', white: 'pearl', black: 'tower' };

function Shot({ caption, children, className = '' }: { caption: string; children: ReactNode; className?: string }) {
  return (
    <figure className={`shot ${className}`}>
      <div className="shot-frame">{children}</div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Played({ who, card, won, note }: { who: string; card: Card; won?: boolean; note?: string }) {
  return (
    <figure className={`played ${won ? 'won' : ''}`}>
      <span className="cardwrap">
        <PixelCard card={card} />
      </span>
      <figcaption>
        {who}
        {note && <span className="played-note">{note}</span>}
      </figcaption>
    </figure>
  );
}

function MiniSeat({ name, score, bid, won, delta, active }: { name: string; score: number; bid?: number; won?: number; delta?: number; active?: boolean }) {
  return (
    <div className={`seat ${active ? 'active' : ''}`}>
      <span className="turn-flag">{active ? 'TURN' : ''}</span>
      <span className="shield-frame">
        {delta !== undefined && <span className={`delta static ${delta >= 0 ? 'pos' : 'neg'}`}>{delta >= 0 ? `+${delta}` : delta}</span>}
        <ScoreShield score={score} label={`${name}: ${score} points`} />
      </span>
      <span className="seat-name">{name}</span>
      {bid !== undefined && <span className="seat-stats">bid {bid} · won {won ?? 0}</span>}
    </div>
  );
}

function TrumpBox({ card, label, why, suit }: { card?: Card; label: string; why?: string; suit?: Suit }) {
  return (
    <aside className="trump-panel">
      <span className="trump-title">Trump</span>
      {card ? (
        <span className="cardwrap trump-card still">
          <PixelCard card={card} />
        </span>
      ) : (
        <span className="trump-empty still">No card</span>
      )}
      <span className="trump-name" style={suit ? suitVars(suit) : undefined}>
        {suit && <SuitIcon suit={suit} size={18} />} {label}
      </span>
      {why && <span className="trump-why">{why}</span>}
    </aside>
  );
}

const CHAPTERS = [
  ['goal', 'The goal'],
  ['cards', 'The cards'],
  ['rounds', 'Rounds'],
  ['trump', 'Trump'],
  ['bidding', 'Bidding'],
  ['playing', 'Playing a trick'],
  ['winning', 'Who wins a trick'],
  ['scoring', 'Scoring'],
  ['ties', 'Ties: the dice duel'],
  ['modes', 'Special modes'],
  ['online', 'Playing online'],
] as const;

export function Rules({ onClose }: { onClose: () => void }) {
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.focus();
    window.scrollTo({ top: 0 });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const jump = (id: string) => document.getElementById(`rules-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="rules" ref={top} tabIndex={-1} aria-labelledby="rules-title">
      <div className="rules-head">
        <h1 id="rules-title">How to play</h1>
        <button className="primary" onClick={onClose}>Back to the game</button>
      </div>
      <p className="rules-lead">
        A trick-taking game for 3 to 6 players (7 to 12 in the experimental mode). Each round you predict exactly how many
        tricks you will win. Guess right and you score; miss and you lose points.
      </p>
      <nav className="rules-toc" aria-label="Chapters">
        {CHAPTERS.map(([id, title], i) => (
          <button key={id} className="chip" onClick={() => jump(id)}>
            {i + 1}. {title}
          </button>
        ))}
      </nav>

      <Section id="goal" n={1} title="The goal">
        <p>
          Before each round, every player <b>bids</b>: how many tricks they think they will win. You only score when you hit
          your bid <b>exactly</b>. Winning more tricks than you bid is just as bad as winning fewer.
        </p>
        <p>After the last round, the player with the most points wins.</p>
        <Shot caption="Ana bid 1 and has won 1: on target. Ben bid 0 but already won a trick: he will lose points.">
          <div className="shields">
            <MiniSeat name="Ana" score={60} bid={1} won={1} />
            <MiniSeat name="Ben" score={-10} bid={0} won={1} active />
            <MiniSeat name="Cleo" score={40} bid={2} won={0} />
          </div>
        </Shot>
      </Section>

      <Section id="cards" n={2} title="The cards">
        <p>
          The deck has <b>four suits</b>. Each suit has a colour <i>and</i> a symbol, so you can tell them apart even without
          colour: {SUIT_ORDER.map((s, i) => (
            <span key={s}>
              <b style={suitVars(s)} className="suit-word">{SUIT_NAME[s]}</b> ({SYMBOL_NAME[s]}){i < 3 ? ', ' : '.'}
            </span>
          ))}
        </p>
        <p>
          Each suit runs from <b>1</b> (the Gnome) to <b>13</b> (the Dragon). Higher numbers beat lower ones.
        </p>
        <Shot caption="Ranks 1 to 13: the stronger the creature, the higher the card." className="wide">
          <div className="ladder">
            {Array.from({ length: 13 }, (_, i) => i + 1).map((r) => (
              <span key={r} className="cardwrap" title={`${r}: ${FIGURES[r]?.name}`}>
                <PixelCard card={n(SUIT_ORDER[r % 4]!, r)} />
              </span>
            ))}
          </div>
        </Shot>
        <p>There are also two kinds of special cards, 4 of each:</p>
        <div className="specials">
          <Shot caption={`Wizard (${SPECIAL_LETTERS.wizard}): wins the trick. If several Wizards are played, the first one wins.`}>
            <Played who="Wizard" card={W()} />
          </Shot>
          <Shot caption={`Jester (${SPECIAL_LETTERS.jester}): always loses, unless every card in the trick is a Jester.`}>
            <Played who="Jester" card={J()} />
          </Shot>
        </div>
        <p className="muted">You may play a Wizard or a Jester at any time, even when you could follow the colour.</p>
      </Section>

      <Section id="rounds" n={3} title="Rounds">
        <p>
          Round 1 deals <b>1 card</b> to each player, round 2 deals <b>2 cards</b>, and so on. The game ends when all cards are
          dealt. The dealer moves one seat to the left each round.
        </p>
        <table className="rules-table">
          <thead><tr><th>Players</th><th>3</th><th>4</th><th>5</th><th>6</th><th>7–12</th></tr></thead>
          <tbody><tr><th>Rounds</th><td>20</td><td>15</td><td>12</td><td>10</td><td>10 (bigger deck)</td></tr></tbody>
        </table>
        <Shot caption="Each new round is announced and the cards are dealt into your hand.">
          <div className="herald still">
            <span className="herald-title">Round 4</span>
            <span className="herald-sub">4 cards each</span>
          </div>
        </Shot>
      </Section>

      <Section id="trump" n={4} title="Trump">
        <p>
          After dealing, the next card of the deck is turned up. Its suit is <b>trump</b> for the whole round: any trump card
          beats every card of the other suits.
        </p>
        <div className="shots-row">
          <Shot caption="A Gold card is turned up: Gold is trump this round.">
            <TrumpBox card={n('diamonds', 6)} label="Gold" suit="diamonds" />
          </Shot>
          <Shot caption="A Jester or a Wizard is turned up, or it is the last round: no fixed trump.">
            <TrumpBox card={J()} label="Each trick's lead colour" why="Jester turned up" />
          </Shot>
        </div>
        <div className="house">
          <b>House rule (default):</b> when there is no fixed trump, nobody chooses one. In each trick, the colour of the first
          card played is the colour to beat. <span className="muted">The host can switch to the official rule in the lobby: if a Wizard is turned
          up, the dealer chooses the trump suit.</span>
        </div>
      </Section>

      <Section id="bidding" n={5} title="Bidding">
        <p>
          Look at your cards and the trump, then say how many tricks you will win. Bidding starts with the player left of the
          dealer and goes around the table. Everyone can see the bids. <b>0 is a valid bid!</b>
        </p>
        <Shot caption="It's your turn to bid: choose a number from 0 to the number of cards in your hand.">
          <div className="prompt">
            <h2>Your turn: how many tricks will you win?</h2>
            <div className="row center">
              {[0, 1, 2, 3].map((b) => (
                <button key={b} className="bid" tabIndex={-1} aria-hidden="true">{b}</button>
              ))}
            </div>
          </div>
        </Shot>
        <p className="muted">
          Optional house rule (off by default): the last bidder may not make the bids add up to the number of cards, so
          someone is guaranteed to miss.
        </p>
      </Section>

      <Section id="playing" n={6} title="Playing a trick">
        <p>
          The player left of the dealer leads the first trick; after that, whoever won the last trick leads. Everyone plays one
          card. The first coloured card sets the <b>lead colour</b>:
        </p>
        <ul className="rules-list">
          <li>If you have the lead colour, you must play it…</li>
          <li>…or a Wizard or Jester (always allowed)…</li>
          <li>…or, <b>house rule (default)</b>, a <b>trump</b>, even if you could follow.</li>
          <li>If you have neither the lead colour nor trump, play anything.</li>
        </ul>
        <Shot caption="Crimson was led and Azure is trump. You may play your Crimson cards, your Azure trump or your Jester. The Verdant Troll is greyed out: you can't play it now." className="wide">
          <div className="scene-play">
            <div className="trick-cards">
              <Played who="Cleo" card={n('hearts', 7)} note="leads" />
            </div>
            <div className="hand demo">
              {[
                [n('hearts', 2), true],
                [n('hearts', 13), true],
                [n('spades', 12), true],
                [n('clubs', 9), false],
                [J(), true],
              ].map(([c, legal]) => (
                <span key={(c as Card).id} className={`cardbtn ${legal ? 'legal' : 'illegal'}`}>
                  <PixelCard card={c as Card} />
                </span>
              ))}
            </div>
          </div>
        </Shot>
        <p className="muted">The game only lets you click cards you're allowed to play, so you can't break this rule by accident.</p>
      </Section>

      <Section id="winning" n={7} title="Who wins a trick">
        <ol className="rules-list">
          <li>The <b>first Wizard</b> played wins.</li>
          <li>Otherwise the <b>highest trump</b> wins.</li>
          <li>Otherwise the <b>highest card of the lead colour</b> wins. Other colours never win.</li>
          <li>If everyone played a Jester, the <b>first Jester</b> wins.</li>
        </ol>
        <div className="shots-grid">
          <Shot caption="Azure is trump: Ana's small Azure 4 beats the Crimson Queen.">
            <div className="trick-cards">
              <Played who="Cleo" card={n('hearts', 9)} />
              <Played who="Dan" card={n('hearts', 11)} />
              <Played who="Ana" card={n('spades', 4)} won note="wins" />
            </div>
          </Shot>
          <Shot caption="No trump played: the highest Crimson wins. The Verdant 13 doesn't follow the colour, so it can't win.">
            <div className="trick-cards">
              <Played who="Cleo" card={n('hearts', 5)} />
              <Played who="Dan" card={n('clubs', 13)} />
              <Played who="Ana" card={n('hearts', 8)} won note="wins" />
            </div>
          </Shot>
          <Shot caption="Two Wizards: the first one played wins.">
            <div className="trick-cards">
              <Played who="Cleo" card={n('diamonds', 13)} />
              <Played who="Dan" card={W()} won note="wins" />
              <Played who="Ana" card={W()} />
            </div>
          </Shot>
          <Shot caption="Only Jesters: the first Jester wins.">
            <div className="trick-cards">
              <Played who="Cleo" card={J()} won note="wins" />
              <Played who="Dan" card={J()} />
              <Played who="Ana" card={J()} />
            </div>
          </Shot>
        </div>
        <p className="muted">A Wizard or Jester led doesn't set the colour: the first coloured card after it does, and everyone after that must follow it (the Wizard still wins). With the "Colour after a Wizard lead" rule ticked off (official rules), nobody has to follow after a Wizard lead. The table always shows the colour to follow.</p>
      </Section>

      <Section id="scoring" n={8} title="Scoring">
        <div className="score-rules">
          <div className="score-rule good"><b>Exactly right</b><span>20 points + 10 per trick won</span></div>
          <div className="score-rule bad"><b>Wrong</b><span>−10 points per trick you were off</span></div>
        </div>
        <table className="rules-table">
          <thead><tr><th>Bid</th><th>Won</th><th>Points</th></tr></thead>
          <tbody>
            <tr><td>0</td><td>0</td><td className="pos">+20</td></tr>
            <tr><td>2</td><td>2</td><td className="pos">+40</td></tr>
            <tr><td>3</td><td>1</td><td className="neg">−20</td></tr>
            <tr><td>0</td><td>2</td><td className="neg">−20</td></tr>
          </tbody>
        </table>
        <Shot caption="At the end of each round, the shields count up or down to the new scores, and the summary shows what everyone earned.">
          <div className="shields">
            <MiniSeat name="Ana" score={80} delta={40} />
            <MiniSeat name="Ben" score={-30} delta={-20} />
            <MiniSeat name="Cleo" score={60} delta={20} />
          </div>
        </Shot>
      </Section>

      <Section id="ties" n={9} title="Ties: the dice duel">
        <p>
          If two or more players share the highest total at the end, they settle it with a <b>20-sided die</b>. One after
          another they each pick a different number from 1 to 20, then the die is rolled: the player whose number comes up
          <b> wins the game</b>. Nobody picked it? Everyone picks again, and the first to pick changes every roll.
        </p>
      </Section>

      <Section id="modes" n={10} title="Special modes">
        <p>
          The host can switch on <b>experimental modifiers</b> in the lobby (also in solo and practice). They are off unless
          ticked, a badge in the game's header shows which are on, and they can be combined.
        </p>
        <dl className="modes-list">
          <dt>Half-blind bidding</dt>
          <dd>
            While bidding, half your cards (rounded down) lie face down for you, but everyone else sees them, and you see
            theirs under their seats. All cards turn over when the last bid is in.
            <span className="modes-example" aria-label="Example: under Ben's seat you see the two cards he can't see">
              <span className="seat-hidden-label">Ben can't see</span>
              <MiniCard card={{ id: 'x1', kind: 'number', suit: 'hearts', rank: 12 }} />
              <MiniCard card={{ id: 'x2', kind: 'wizard' }} />
            </span>
          </dd>
          <dt>Teams</dt>
          <dd>Even player counts. You play with the player sitting opposite you; everyone still scores alone and the team with the higher total wins.</dd>
          <dt>Side bets</dt>
          <dd>With your bid, you may also bet how many tricks one other player wins. It stays secret until the round ends and scores like a bid, with 20 more points if your bid and your side bet are both exact.</dd>
          <dt>Double-edged sword</dt>
          <dd>From round 3, after the bids each player may change one other player's bid by any amount; their own bid moves twice as far in the same direction. Or they decline.</dd>
          <dt>Absolute chaos</dt>
          <dd>After the bids every hand passes to the left, with its bid: you play your right neighbour's cards. Exact: both of you score. Too few tricks: the bidder loses points; too many: the player holding the cards does.</dd>
          <dt>Wizard Extreme</dt>
          <dd>A separate game (choose it in a room's lobby, or play it against bots from the home page): predict your tricks by colour with seals, give one back for every trick you win, and keep your penalty points low. Crimson is always trump; the fewest points win.</dd>
          <dt>Deck and length</dt>
          <dd>Add the colours <b>Pearl</b> (white) and <b>Onyx</b> (black), change the number of cards per colour, or play fewer rounds. Extra colours play exactly like the other four.</dd>
        </dl>
      </Section>

      <Section id="online" n={11} title="Playing online">
        <ul className="rules-list">
          <li>One player creates a room and shares the <b>invite link</b> (or the 4-letter room code).</li>
          <li>The host picks the rules in the lobby and starts the game when 3 to 12 players are in. Short of players? The host can add <b>bots</b> (easy, medium or hard).</li>
          <li>Lost connection or refreshed the page? You come straight back to your seat and your cards. If you are away for 15 seconds on your turn, a <b>medium bot</b> plays for you until you return.</li>
          <li>Switched device? Join the room again with the <b>same name</b> to take your seat back.</li>
          <li>Want to play alone? <b>Play vs bots</b> on the home page, or <b>Practice on one screen</b> to try the rules.</li>
        </ul>
      </Section>

      <div className="rules-foot">
        <button className="primary" onClick={onClose}>Back to the game</button>
      </div>
    </div>
  );
}

function Section({ id, n: num, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section id={`rules-${id}`} className="rules-section" style={{ '--n': num } as CSSProperties}>
      <h2>
        <span className="rules-num">{num}</span> {title}
      </h2>
      {children}
    </section>
  );
}
