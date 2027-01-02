// Speaker button that opens the sound menu: all sound, and below it music, effects and signals, each on/off and how loud.
// Outside a game it sits in the top-right corner, in a game in the top bar (menu.tsx; the corner is hidden then).
import { useEffect, useRef, useState } from 'react';
import { useKeys } from '../keys.ts';
import { useShortcuts } from '../keymap.ts';
import { getSoundSettings, play, setSoundSettings, useAudioReady, useBands, useSoundSettings } from './audio.ts';
import type { SampleName } from './audio.ts';

/** 24×24 pixel speaker; `waves` = 0 (muted, with a cross), 1 or 2. */
function Speaker({ waves }: { waves: 0 | 1 | 2 }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M2 9h4V8h2V7h1V6h1V5h1V4h2v16h-2v-1h-1v-1H9v-1H8v-1H6v-1H2z" fill="currentColor" />
      {waves === 0 && <path d="M15 8h2v1h1v1h1v1h1v-1h1V9h1V8h2v2h-1v1h-1v1h-1v1h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-1v1h-1v1h-1v1h-2v-2h1v-1h1v-1h1v-1h-1v-1h-1v-1h-1z" fill="currentColor" />}
      {waves >= 1 && <path d="M15 8h1v1h1v2h1v2h-1v2h-1v1h-1v-2h1v-4h-1z" fill="currentColor" />}
      {waves >= 2 && <path d="M17 4h2v1h1v2h1v3h1v4h-1v3h-1v2h-1v1h-2v-1h1v-2h1v-3h1v-4h-1V7h-1V5h-1z" fill="currentColor" />}
    </svg>
  );
}

/** Sound and music off, or on again (a key does that, too). */
export function toggleSound(): void {
  const { muted, volume } = getSoundSettings();
  const off = muted || volume === 0;
  setSoundSettings({ muted: !off, ...(off && volume === 0 ? { volume: 0.7 } : {}) });
  if (off) setTimeout(() => play('select'), 30);
}

/** `inBar`: one of the buttons of the game's top bar. */
export function SoundControl({ inBar = false }: { inBar?: boolean }) {
  const { muted, volume } = useSoundSettings();
  const ready = useAudioReady();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { title } = useShortcuts();
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  useKeys({ Escape: () => setOpen(false) }, { on: open });

  const off = muted || volume === 0;
  const waves = off ? 0 : volume < 0.5 ? 1 : 2;
  return (
    <div className={`${inBar ? 'sound-tool' : 'sound-ctl'} ${open ? 'open' : ''}`} ref={box}>
      {/* The speaker only opens the menu; muting is a tick box inside it. */}
      <button
        className={`${inBar ? 'tool' : 'sound-btn'} ${ready ? '' : 'waiting'}`}
        aria-label="Sound and music settings"
        aria-expanded={open}
        title={title(off ? 'Sound is off' : 'Sound and music', 'sound')}
        onClick={() => setOpen((o) => !o)}
      >
        <Speaker waves={waves} />
      </button>
      {!ready && !off && !open && !inBar && <span className="sound-hint">{matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} anywhere for sound</span>}
      {open && <SoundPanel />}
    </div>
  );
}

/** Under the speaker button. */
const SoundPanel = () => <div className="sound-panel"><Volumes /></div>;

/** One kind of sound: on or off, and how loud. `back`: how loud it is when it is switched on at 0 %. */
function Row({ label, name, on, volume, back, dim = false, heard, set }: {
  label: string; name: string; on: boolean; volume: number; back: number;
  /** All sound is off. */
  dim?: boolean;
  /** What is played when it has been changed. */
  heard?: SampleName; set: (on: boolean, volume: number) => void;
}) {
  const plays = on && volume > 0;
  const sample = () => { if (heard) play(heard); };
  return (
    <div className={`sound-row ${dim ? 'dim' : ''}`}>
      <label className="sound-label sound-music">
        <input type="checkbox" checked={plays} onChange={(e) => { set(e.target.checked, volume || back); if (e.target.checked) setTimeout(sample, 30); }} />
        {label}
      </label>
      <input type="range" min={0} max={100} step={5} aria-label={name} disabled={!on} value={Math.round(volume * 100)}
        onChange={(e) => set(on, Number(e.target.value) / 100)} onPointerUp={sample} onKeyUp={sample} />
      <span className="sound-pct">{plays ? `${Math.round(volume * 100)}%` : 'off'}</span>
    </div>
  );
}

/** All the rows, and who plays the music where a theme has more than one band: under the speaker and in Settings. */
export function Volumes() {
  const { muted, volume, music, musicVolume, effects, effectsVolume, signals, signalsVolume } = useSoundSettings();
  const { bands, playing } = useBands();
  const dim = muted || volume === 0;
  return (
    <>
      <Row label="All sound" name="Sound volume" on={!muted} volume={volume} back={0.7} heard="chip" set={(on, v) => setSoundSettings({ muted: !on, volume: v })} />
      <Row label="Music" name="Music volume" {...{ dim }} on={music} volume={musicVolume} back={0.6} set={(on, v) => setSoundSettings({ music: on, musicVolume: v })} />
      <Row label="Effects" name="Effects volume" {...{ dim }} on={effects} volume={effectsVolume} back={1} heard="play" set={(on, v) => setSoundSettings({ effects: on, effectsVolume: v })} />
      <Row label="Signals" name="Signals volume" {...{ dim }} on={signals} volume={signalsVolume} back={1} heard="turn" set={(on, v) => setSoundSettings({ signals: on, signalsVolume: v })} />
      {bands.length > 1 && (
        <div className="sound-bands" role="radiogroup" aria-label="Band">
          <span className="sound-label">Band</span>
          {bands.map((b) => (
            <label key={b.id} className="sound-music">
              <input type="radio" name="band" checked={b.id === playing} onChange={() => setSoundSettings({ band: b.id })} />
              {b.name}
            </label>
          ))}
        </div>
      )}
      {/* (In Settings it always has its room, so that nothing moves when you switch the sound off.) */}
      <p className="sound-note">{dim ? 'Nothing is heard while all sound is off.' : 'Effects: cards, characters, fights. Signals: buttons, your turn, jingles.'}</p>
    </>
  );
}
