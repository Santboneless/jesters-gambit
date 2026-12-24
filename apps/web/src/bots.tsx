// Shared bits for computer players: level names and the Easy / Medium / Hard picker.
import type { BotLevel } from '@wizard/game-engine';

export const BOT_LEVEL_INFO: Record<BotLevel, { title: string; desc: string }> = {
  easy: { title: 'Easy', desc: 'Rough bids, often plays a random card. Good for learning.' },
  medium: { title: 'Medium', desc: 'Plays sensibly to make its bid, but forgets earlier tricks.' },
  hard: { title: 'Hard', desc: 'Remembers every card played and reads the other bids.' },
};
/** From here, not from the engine: that would bring the bots themselves to the first page (D-107). */
const LEVELS = Object.keys(BOT_LEVEL_INFO) as BotLevel[];

/** Label shown under a bot's score shield, e.g. "BOT · HARD". */
export function botTag(level: BotLevel): string {
  return `BOT · ${BOT_LEVEL_INFO[level].title.toUpperCase()}`;
}

/** Three tick-style choices, the same look as the rule options. */
export function BotLevelPicker({ value, onChange, name, legend = 'Bot difficulty' }: {
  value: BotLevel;
  onChange: (l: BotLevel) => void;
  name: string;
  legend?: string;
}) {
  return (
    <fieldset className="rule-choice bot-levels">
      <legend>{legend}</legend>
      {LEVELS.map((l) => (
        <label key={l} className={`rule-toggle ${value === l ? 'on' : ''}`}>
          <input type="radio" name={name} value={l} checked={value === l} onChange={() => onChange(l)} />
          <span className="rule-text">
            <b>{BOT_LEVEL_INFO[l].title}{l === 'medium' ? ' (default)' : ''}</b>
            <span className="rule-desc">{BOT_LEVEL_INFO[l].desc}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
