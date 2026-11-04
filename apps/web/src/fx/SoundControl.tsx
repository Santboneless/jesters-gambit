// Speaker button that opens the sound menu: Sound on/off + volume, Music on/off + volume.
// Outside a game it sits in the top-right corner; in a game the same panel is in the Menu (hidden here).
import { useEffect, useRef, useState } from 'react';
import { play, setSoundSettings, useAudioReady, useSoundSettings } from './audio.ts';

/** 12×12 pixel speaker; `waves` = 0 (muted, with a cross), 1 or 2. */
function Speaker({ waves }: { waves: 0 | 1 | 2 }) {
  return (
    <svg viewBox="0 0 12 12" width="22" height="22" shapeRendering="crispEdges" aria-hidden="true">
      <path d="M1 4h2v4H1zM3 4h1v4H3zM4 3h1v6H4zM5 2h1v8H5z" fill="currentColor" />
      {waves === 0 && <path d="M7 4h1v1H7zM8 5h1v1H8zM9 6h1v1H9zM10 7h1v1h-1zM10 4h1v1h-1zM9 5h1v1H9zM8 6h1v1H8zM7 7h1v1H7z" fill="currentColor" />}
      {waves >= 1 && <path d="M7 5h1v2H7z" fill="currentColor" />}
      {waves >= 2 && <path d="M9 3h1v1H9zM10 4h1v4h-1zM9 8h1v1H9z" fill="currentColor" />}
    </svg>
  );
}

export function SoundControl() {
  const { muted, volume } = useSoundSettings();
  const ready = useAudioReady();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  const off = muted || volume === 0;
  const waves = off ? 0 : volume < 0.5 ? 1 : 2;
  return (
    <div className={`sound-ctl ${open ? 'open' : ''}`} ref={box}>
      {/* The speaker only opens the menu; muting is a tick box inside it. */}
      <button
        className={`sound-btn ${ready ? '' : 'waiting'}`}
        aria-label="Sound and music settings"
        aria-expanded={open}
        title={off ? 'Sound is off' : 'Sound and music'}
        onClick={() => setOpen((o) => !o)}
      >
        <Speaker waves={waves} />
      </button>
      {!ready && !open && <span className="sound-hint">Tap anywhere for sound</span>}
      {open && <SoundPanel />}
    </div>
  );
}

/** The Sound and Music rows: under the speaker button, and in the in-game menu. */
export function SoundPanel() {
  const { muted, volume, music, musicVolume } = useSoundSettings();
  const off = muted || volume === 0;
  return (
    <div className="sound-panel">
      <div className="sound-row">
        <label className="sound-label sound-music">
          <input
            type="checkbox"
            checked={!off}
            onChange={(e) => {
              setSoundSettings({ muted: !e.target.checked, ...(e.target.checked && volume === 0 ? { volume: 0.7 } : {}) });
              if (e.target.checked) setTimeout(() => play('select'), 30);
            }}
          />
          Sound
        </label>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label="Sound volume"
          disabled={muted}
          value={Math.round(volume * 100)}
          onChange={(e) => setSoundSettings({ volume: Number(e.target.value) / 100 })}
          onPointerUp={() => play('chip')}
          onKeyUp={() => play('chip')}
        />
        <span className="sound-pct">{off ? 'off' : `${Math.round(volume * 100)}%`}</span>
      </div>
      <div className="sound-row">
        <label className="sound-label sound-music">
          <input
            type="checkbox"
            checked={music && musicVolume > 0}
            onChange={(e) => setSoundSettings({ music: e.target.checked, ...(e.target.checked && musicVolume === 0 ? { musicVolume: 0.6 } : {}) })}
          />
          Music
        </label>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          aria-label="Music volume"
          disabled={!music}
          value={Math.round(musicVolume * 100)}
          onChange={(e) => setSoundSettings({ musicVolume: Number(e.target.value) / 100 })}
        />
        <span className="sound-pct">{music && musicVolume > 0 ? `${Math.round(musicVolume * 100)}%` : 'off'}</span>
      </div>
      {muted && music && <p className="sound-note">Music is silent while Sound is off.</p>}
    </div>
  );
}
