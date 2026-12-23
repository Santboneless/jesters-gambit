// "How to play": an illustrated rules guide. Every example is drawn with the real game
// components (cards, shields, trump panel), so it always matches what players see in a game.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Card, Suit } from '@wizard/game-engine';
import { ScoreShield, SUIT_NAME, SuitIcon, suitVars } from './art/Pixel.tsx';
import { chosenLook, specialName, useClassicLook } from './art/theme.ts';
import { MiniCard, PixelCard, SPECIAL_LETTERS, figureName } from './art/PixelCard.tsx';
import { Seal } from './extreme.tsx';
import { play } from './fx/audio.ts';
import { TutorialGame, TutorialPage } from './tutorial.tsx';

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
  ['online', 'Playing online'],
] as const;

const EXP_CHAPTERS = [
  ['about', 'How they work'],
  ['wheel', "The Jester's wheel"],
  ['big', 'Big tables: 7 to 12 players'],
  ['deck', 'Deck and length'],
  ['halfblind', 'Half-blind bidding'],
  ['teams', 'Teams'],
  ['sidebets', 'Side bets'],
  ['sword', 'Double-edged sword'],
  ['chaos', 'Absolute chaos'],
  ['base-changes', 'Changing a base rule'],
  ['combine', 'Combining modes'],
  ['extreme', 'Wizard Extreme'],
] as const;

export type RulesPage = 'tutorial' | 'base' | 'options';
const TITLES: Record<RulesPage, string> = { tutorial: 'How to play', base: 'The rules', options: 'Additional modes and options' };

export function Rules({ onClose, page: initialPage = 'tutorial' }: { onClose: () => void; page?: RulesPage }) {
  useClassicLook();
  const [page, setPage] = useState<RulesPage>(initialPage);
  /** The tutorial's lesson at the table; null: the pages. */
  const [lesson, setLesson] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (lesson !== null) return; // the table has a menu of its own
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, lesson]);
  useEffect(() => {
    top.current?.focus();
    window.scrollTo({ top: 0 });
  }, [page, lesson]);

  const jump = (id: string) => document.getElementById(`rules-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const chapters = page === 'base' ? CHAPTERS : page === 'options' ? EXP_CHAPTERS : [];
  const switchTo = (p: RulesPage) => {
    if (p === page) return;
    play('page');
    setPage(p);
  };

  if (lesson !== null) return <TutorialGame at={lesson} onLesson={setLesson} onClose={() => { setPage('tutorial'); setLesson(null); }} />;

  return (
    <div className="rules" ref={top} tabIndex={-1} aria-labelledby="rules-title">
      <div className="rules-head">
        <h1 id="rules-title">{TITLES[page]}</h1>
        <button className={page === 'tutorial' ? '' : 'primary'} onClick={onClose}>Back</button>
      </div>
      <div className="rules-tabs" role="tablist" aria-label="Rules">
        {([['tutorial', 'Tutorial'], ['base', 'The rules'], ['options', 'Additional modes and options']] as const).map(([id, name]) => (
          <button key={id} role="tab" aria-selected={page === id} className={page === id ? 'on' : ''} onClick={() => switchTo(id)}>{name}</button>
        ))}
      </div>
      {page === 'tutorial' ? <TutorialPage onPlay={(i) => { play('page'); setLesson(i); }} onRules={() => switchTo('base')} /> : page === 'base' ? (
        <p className="rules-lead">
          A trick-taking game for 3 to 6 players. Each round you predict exactly how many tricks you will win. Guess right
          and you score; miss and you lose points.
        </p>
      ) : (
        <p className="rules-lead">
          Extra rules, bigger tables, changes to the base rules and a different game. They are all off unless you switch
          them on, so you only need this page if your table wants to try something new.
        </p>
      )}
      {chosenLook() !== 'medieval' && (
        <p className="look-note">
          The rules are explained with the cards of The Old Kingdom. In your theme the Wizard ({SPECIAL_LETTERS.wizard}) is
          the <b>{specialName('wizard', chosenLook())}</b> and the Jester ({SPECIAL_LETTERS.jester}) is the <b>{specialName('jester', chosenLook())}</b>.
        </p>
      )}
      {chapters.length > 0 && <nav className="rules-toc" aria-label="Chapters">
        {chapters.map(([id, title], i) => (
          <button key={id} className="chip" onClick={() => jump(id)}>
            {i + 1}. {title}
          </button>
        ))}
      </nav>}

      {page === 'base' ? <BaseRules onOptions={() => switchTo('options')} /> : page === 'options' ? <OptionRules /> : null}

      <div className="rules-foot">
        {page === 'base' && <button onClick={() => switchTo('options')}>Additional modes and options</button>}
        {page === 'options' && <button onClick={() => switchTo('base')}>The rules</button>}
        {page !== 'tutorial' && <button className="primary" onClick={onClose}>Back</button>}
      </div>
    </div>
  );
}

function BaseRules({ onOptions }: { onOptions: () => void }) {
  return (
    <>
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
              <span key={r} className="cardwrap" title={`${r}: ${figureName(r)}`}>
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
          <thead><tr><th>Players</th><th>3</th><th>4</th><th>5</th><th>6</th></tr></thead>
          <tbody><tr><th>Rounds</th><td>20</td><td>15</td><td>12</td><td>10</td></tr></tbody>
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
          <b>No fixed trump?</b> Then nobody chooses one. In each trick, the colour of the first coloured card is the one to
          beat, and only that colour (or a Wizard) can win.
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
      </Section>

      <Section id="playing" n={6} title="Playing a trick">
        <p>
          The player left of the dealer leads the first trick; after that, whoever won the last trick leads. Everyone plays one
          card. The first coloured card sets the <b>lead colour</b>:
        </p>
        <ul className="rules-list">
          <li>If you have the lead colour, you must play it…</li>
          <li>…or a Wizard or Jester (always allowed)…</li>
          <li>…or a <b>trump</b>, even if you could follow.</li>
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
        <p className="muted">A Wizard or Jester led doesn't set the colour: the first coloured card after it does, and everyone after that must follow it (the Wizard still wins). The table always shows the colour to follow.</p>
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

      <Section id="online" n={10} title="Playing online">
        <ul className="rules-list">
          <li>One player creates a room and shares the <b>invite link</b> (or the 4-letter room code).</li>
          <li>The host picks the rules in the lobby and starts the game when 3 to 12 players are in. Short of players? The host can add <b>bots</b> (easy, medium or hard).</li>
          <li>Lost connection or refreshed the page? You come straight back to your seat and your cards. If you are away for 15 seconds on your turn, a <b>medium bot</b> plays for you until you return.</li>
          <li>Switched device? Join the room again with the <b>same name</b> to take your seat back.</li>
          <li>Want to play alone, or try the rules first? <b>Solo</b> on the home page.</li>
          <li>In a game, the <b>Menu</b> button (top right) has the scoreboard, the sound settings and the way out.</li>
          <li>Lost track of whose turn it is? Every time the turn passes, a small <b>turn wheel</b> turns up above the prompt: the player before on the left, whose turn it is under the pointer, the next player on the right.</li>
        </ul>
      </Section>

      <div className="house">
        <b>Want something different?</b> Bigger tables (7 to 12 players), extra colours, team play, side bets, changes to
        the base rules and Wizard Extreme are under <b>Additional game modes and options</b> in the setup screens.{' '}
        <button className="link" onClick={onOptions}>Read about them</button>
      </div>
    </>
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

/** The page on every additional mode and option, with examples. */
function OptionRules() {
  const pearl = n('white', 7);
  const onyx = n('black', 11);
  return (
    <>
      <Section id="about" n={1} title="How they work">
        <p>
          When you set up a game (solo, or the host in an online lobby), press <b>Additional game modes and options</b> to see them. The
          panel stays closed unless something in it is switched on, and it lists what is on, so everybody at the table knows.
        </p>
        <ul className="rules-list">
          <li>Everything here is <b>off unless ticked</b>, and the modes can be <b>combined</b> (see chapter 11).</li>
          <li>In the game, a <b>badge</b> next to the round number shows each mode that is on.</li>
          <li>Everything else follows the normal rules.</li>
          <li>Bots play every mode: they make side bets, swing the sword and help their partner.</li>
        </ul>
        <Shot caption="The header of a game with two modes on.">
          <div className="bar">
            <span className="round">Round 4 / 15</span>
            <span className="mod-badge">Side bets</span>
            <span className="mod-badge">Teams</span>
          </div>
        </Shot>
      </Section>

      <Section id="wheel" n={2} title="The Jester's wheel">
        <p>
          Can't choose? Let the Jester do it. Round 1 is a plain round; from <b>round 2</b> every round has <b>one special
          rule</b>, announced when the cards are dealt and shown next to the round number. The same rule never comes twice in
          a row.
        </p>
        <table className="rules-table">
          <thead><tr><th>The wheel lands on</th><th>This round only</th></tr></thead>
          <tbody>
            <tr><td>Half-blind</td><td>some of your cards are face down while you bid</td></tr>
            <tr><td>Side bets</td><td>bet 10 points on another player's tricks</td></tr>
            <tr><td>Sword (from round 3)</td><td>change someone's bid; yours moves twice as far</td></tr>
            <tr><td>Chaos</td><td>after the bids, every hand passes to the left</td></tr>
            <tr><td>Double points</td><td>everything you win or lose counts twice</td></tr>
          </tbody>
        </table>
        <p className="muted">The rules themselves are explained below. A mode that is ticked anyway counts in every round and isn't on the wheel.</p>
      </Section>

      <Section id="big" n={3} title="Big tables: 7 to 12 players">
        <p>
          With more than 6 players the 60-card deck is too small, so the game switches to the <b>expanded mode</b>: a bigger
          deck with higher numbers and more Wizards and Jesters, and always <b>10 rounds</b> (round 10 deals 10 cards to
          everyone). In solo, pick the size under <b>Big table</b>; online, just have 7 to 12 players (or bots) in the room.
        </p>
        <table className="rules-table">
          <thead><tr><th>Players</th><th>7</th><th>8</th><th>9</th><th>10</th><th>11</th><th>12</th></tr></thead>
          <tbody>
            <tr><th>Numbers</th><td>1–15</td><td>1–18</td><td>1–20</td><td>1–23</td><td>1–25</td><td>1–27</td></tr>
            <tr><th>Wizards / Jesters</th><td>5</td><td>5</td><td>5</td><td>5</td><td>6</td><td>6</td></tr>
            <tr><th>Deck</th><td>70</td><td>82</td><td>90</td><td>102</td><td>112</td><td>120</td></tr>
          </tbody>
        </table>
        <Shot caption="Above the Dragon: Griffin (14) to Titan (30). Frames show the tier: silver 14–19, gold 20–25, iridescent 26–30." className="wide">
          <div className="ladder">
            {[14, 17, 19, 20, 22, 25, 26, 27, 30].map((r) => (
              <span key={r} className="cardwrap" title={`${r}: ${figureName(r)}`}>
                <PixelCard card={n(SUIT_ORDER[r % 4]!, r)} />
              </span>
            ))}
          </div>
        </Shot>
        <p>
          With 12 players you can also compare three decks: <b>Balanced</b> (1–27, 6 Wizards, 6 Jesters), <b>More
          specials</b> (1–26, 8 and 8) and <b>Fewer specials</b> (1–28, 4 and 4).
        </p>
        <p className="muted">
          Example: 8 players, round 10. 80 cards are dealt and 2 stay in the deck; the next one is turned up for trump as
          usual. On a phone, the seats become small chips so your cards still fit on the screen.
        </p>
      </Section>

      <Section id="deck" n={4} title="Deck and length">
        <p>
          <b>Extra colours</b> add one or two suits: <b style={suitVars('white')} className="suit-word">Pearl</b> (white,
          a pearl) and <b style={suitVars('black')} className="suit-word">Onyx</b> (black, a tower). They play exactly like the
          other four: they can be led, must be followed and can be trump.
        </p>
        <div className="shots-row">
          <Shot caption="Pearl 7: a fifth colour.">
            <Played who="Pearl" card={pearl} />
          </Shot>
          <Shot caption="Onyx 11: a sixth colour.">
            <Played who="Onyx" card={onyx} />
          </Shot>
          <Shot caption="Onyx can be trump, like any colour.">
            <TrumpBox card={n('black', 4)} label="Onyx" suit="black" />
          </Shot>
        </div>
        <p>
          <b>Cards per colour</b> (5 to 30) makes every suit shorter or longer. The game keeps its usual number of
          rounds, or fewer if the deck is too small. <b>Rounds</b> lets you play fewer or, with a big deck, more (up to 20);
          the last round played still has no trump card.
        </p>
        <table className="rules-table">
          <thead><tr><th>Players</th><th>Deck</th><th>Cards</th><th>Rounds</th></tr></thead>
          <tbody>
            <tr><td>4</td><td>+ Pearl &amp; Onyx</td><td>6 × 13 + 8 = 86</td><td>15 (up to 20)</td></tr>
            <tr><td>3</td><td>10 per colour</td><td>4 × 10 + 8 = 48</td><td>16</td></tr>
            <tr><td>5</td><td>standard, Rounds: 6</td><td>60</td><td>6 (of 12)</td></tr>
          </tbody>
        </table>
        <p className="muted">The line under the settings always shows the deck, the number of rounds and about how long it takes.</p>
      </Section>

      <Section id="halfblind" n={5} title="Half-blind bidding">
        <p>
          After the deal, half of every hand (rounded down, never more than 3 cards) lies <b>face down for its owner</b>, but face up for everybody
          else. You bid without seeing those cards, while you can see the cards the others can't see. When the last bid
          is in, all cards turn over and the round is played as usual.
        </p>
        <table className="rules-table">
          <thead><tr><th>Round</th><th>1</th><th>2–3</th><th>4–5</th><th>6 and later</th></tr></thead>
          <tbody><tr><th>Hidden from you</th><td>0</td><td>1</td><td>2</td><td>3</td></tr></tbody>
        </table>
        <Shot caption="Round 4: under Ben's seat you see the two cards he can't see. He doesn't know he holds a Wizard; you do.">
          <div className="seat-hidden">
            <span className="seat-hidden-label">Ben can't see</span>
            <MiniCard card={{ id: 'x1', kind: 'number', suit: 'hearts', rank: 12 }} />
            <MiniCard card={{ id: 'x2', kind: 'wizard' }} />
          </div>
        </Shot>
        <p className="muted">Tip: the others' hidden cards are known cards. A Wizard you can see under someone's seat can't be in your hand.</p>
      </Section>

      <Section id="teams" n={6} title="Teams">
        <p>
          For an even number of players. You play with the player sitting <b>opposite</b> you. Everyone still bids, plays and
          scores alone, and you can't see your partner's cards, but at the end the <b>team total</b> (both scores added) decides.
        </p>
        <table className="rules-table">
          <thead><tr><th>Players</th><th>Teams</th></tr></thead>
          <tbody>
            <tr><td>4</td><td>seats 1 &amp; 3, 2 &amp; 4</td></tr>
            <tr><td>6</td><td>1 &amp; 4, 2 &amp; 5, 3 &amp; 6</td></tr>
          </tbody>
        </table>
        <p className="muted">
          Example: Ana 120 and Cleo 40 make Team A 160; Ben 90 and Dan 80 make Team B 170. Team B wins, even though Ana
          has the best score. A tie between teams goes to the dice duel, with all players of the tied teams.
        </p>
      </Section>

      <Section id="sidebets" n={7} title="Side bets">
        <p>
          With your bid you may also bet how many tricks <b>one other player</b> wins this round (or choose "No bet"). Side
          bets stay <b>secret</b> until the round ends. If you are right you win <b>10 points</b>, if not you lose <b>10</b>,
          however far off you were. So bet when you know something, not every time.
        </p>
        <table className="rules-table">
          <thead><tr><th colSpan={2}>Round 3: you bid 1 and bet that Anna wins 0</th><th>Points</th></tr></thead>
          <tbody>
            <tr><td>You win 1</td><td>Anna wins 0</td><td className="pos">30 + 10 = +40</td></tr>
            <tr><td>You win 2</td><td>Anna wins 0</td><td >−10 + 10 = 0</td></tr>
            <tr><td>You win 0</td><td>Anna wins 1</td><td className="neg">−10 − 10 = −20</td></tr>
          </tbody>
        </table>
      </Section>

      <Section id="sword" n={8} title="Double-edged sword">
        <p>
          From <b>round 3</b>, after all bids are in, each player may change <b>one other player's bid</b> by
          any amount <i>k</i>. Their <b>own</b> bid then changes by <b>2<i>k</i></b> in the same direction. Or they decline. Whoever bid
          last goes first. No bid may go below 0 or above the cards in hand (the game only offers the changes that are allowed).
        </p>
        <table className="rules-table">
          <thead><tr><th>Round</th><th>Before</th><th>Change</th><th>After</th></tr></thead>
          <tbody>
            <tr><td>4</td><td>Ana 0 · Ben 1 · Cleo 2</td><td>Ana gives Ben +1</td><td>Ana 2 · Ben 2 · Cleo 2</td></tr>
            <tr><td>5</td><td>Ana 3 · Ben 2</td><td>Ana gives Ben −1</td><td>Ana 1 · Ben 1</td></tr>
          </tbody>
        </table>
        <p className="muted">
          Seats show the earlier bid ("was 1"). The host can also choose that each player may be targeted at most once per
          round. "Bids can't add up" only applies to the bids as first placed.
        </p>
      </Section>

      <Section id="chaos" n={9} title="Absolute chaos">
        <p>
          You bid on your own cards. Then <b>every hand passes to the left</b>, and its bid goes with it: you play your right
          neighbour's cards, trying to win exactly their bid. Everyone scores twice each round, as <b>bidder</b> and as{' '}
          <b>holder</b>:
        </p>
        <ul className="rules-list">
          <li><b>Exact:</b> the bidder and the holder both get 20 + 10 per trick.</li>
          <li><b>Too few</b> tricks: the bidder gets −10 per missing trick, the holder nothing.</li>
          <li><b>Too many</b> tricks: the holder gets −10 per extra trick, the bidder nothing.</li>
        </ul>
        <table className="rules-table">
          <thead><tr><th colSpan={2}>Round 2: Ana bids 1, then Ben plays Ana's cards</th><th>Ana</th><th>Ben</th></tr></thead>
          <tbody>
            <tr><td colSpan={2}>Ben wins 0</td><td className="neg">−10</td><td>0</td></tr>
            <tr><td colSpan={2}>Ben wins 1</td><td className="pos">+30</td><td className="pos">+30</td></tr>
            <tr><td colSpan={2}>Ben wins 2</td><td>0</td><td className="neg">−10</td></tr>
          </tbody>
        </table>
      </Section>

      <Section id="base-changes" n={10} title="Changing a base rule">
        <p>Used to playing it another way? Four base rules can be changed for a game:</p>
        <table className="rules-table left">
          <thead><tr><th>Option</th><th>Our game</th><th>With the option on</th></tr></thead>
          <tbody>
            <tr><td>The dealer picks trump</td><td>A Wizard is turned up: no fixed trump, the colour led is the one to beat</td><td>The dealer chooses the trump colour. Jester or last round: no trump</td></tr>
            <tr><td>Trump only when you can't follow</td><td>You may always play trump</td><td>Trump only without a card of the colour that was led</td></tr>
            <tr><td>Any card after a Wizard</td><td>The first colour after a Wizard must be followed</td><td>After a Wizard opened the trick, everyone plays what they like</td></tr>
            <tr><td>Bids can't add up</td><td>Every bid is allowed</td><td>The last bidder may not make the bids add up to the number of cards, so someone always misses</td></tr>
          </tbody>
        </table>
      </Section>

      <Section id="combine" n={11} title="Combining modes">
        <p>All modes can be switched on together (teams still need an even number of players). A round then goes:</p>
        <ol className="rules-list">
          <li>Deal, and half-blind hides cards.</li>
          <li>Bids, with side bets.</li>
          <li>Double-edged sword (from round 3).</li>
          <li>Half-blind cards turn over.</li>
          <li>Chaos passes every hand to the left.</li>
          <li>Play, then scoring.</li>
        </ol>
      </Section>

      <Section id="extreme" n={12} title="Wizard Extreme">
        <p>
          A <b>different game</b> for 3 to 5 players, after the spin-off of the same name. Play it against bots (in free play, under
          Additional game modes and options) or online (the host chooses it as the room's game). You predict how many tricks you win{' '}
          <b>and in which colours</b>, and the <b>fewest penalty points</b> win.
        </p>
        <ul className="rules-list">
          <li>
            <b>Cards:</b> five colours of 1–9 (3 players), 1–12 (4) or 1–15 (5), no Wizards or Jesters; everyone gets 15 cards.{' '}
            <b style={suitVars('hearts')} className="suit-word">Crimson</b> is always trump.
          </li>
          <li><b>Rounds:</b> as many as players (6 with 3 players).</li>
          <li>
            <b>Predict:</b> in turn, take one seal for every trick you expect to win, in that trick's colour (pool: 5 Crimson,
            3 of each other colour). No seals means you expect none. Or become the <b>black magician</b> (one per round): no seals.
          </li>
          <li>
            <b>Empty pool:</b> the seal is taken from the player holding the most of that colour, who gets a <b>white seal</b>{' '}
            (a joker) instead.
          </li>
          <li><b>Play:</b> follow the colour if you can; otherwise play anything, Crimson trumps.</li>
          <li>
            <b>Give back:</b> win a trick, return one seal of the led colour (a Crimson that trumped: Crimson or the led
            colour; a white seal fits any trick). No fitting seal: you take a <b>black seal</b> (at most 6 per round).
          </li>
        </ul>
        <div className="shots-row">
          <Shot caption="Seals: coloured, white (joker) and black (penalty).">
            <span className="xseals">
              <Seal kind="hearts" n={2} />
              <Seal kind="diamonds" n={1} />
              <Seal kind="white" n={1} />
              <Seal kind="black-seal" n={1} />
            </span>
          </Shot>
        </div>
        <table className="rules-table">
          <thead><tr><th>Left at the end of a round</th><th>Penalty</th></tr></thead>
          <tbody>
            <tr><td>each coloured seal</td><td>2</td></tr>
            <tr><td>each black seal</td><td>3</td></tr>
            <tr><td>each white seal</td><td>4</td></tr>
            <tr><td>black magician</td><td>7 minus the black seals the others took (never below 0; easier variant: 5)</td></tr>
          </tbody>
        </table>
        <p className="muted">
          Example: you take 2 Crimson and 1 Gold. You win a Crimson trick and a Gold trick and give back one of each; one
          Crimson seal is left: 2 penalty points. Had you also won an Azure trick with no Azure seal, you would take a black
          seal: 2 + 3 = 5.
        </p>
      </Section>
    </>
  );
}
