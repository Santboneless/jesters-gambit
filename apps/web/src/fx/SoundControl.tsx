// Speaker button (mute / unmute) with a volume slider that opens beside it.
import { useEffect, useRef, useState } from 'react';
import { play, setSoundSettings, useSoundSettings } from './audio.ts';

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
  const { muted, volume, music, musicVolume } = useSoundSettings();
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

  const waves = muted || volume === 0 ? 0 : volume < 0.5 ? 1 : 2;
  return (
    <div className={`sound-ctl ${open ? 'open' : ''}`} ref={box}>
      <button
        className="sound-btn"
        aria-label={muted ? 'Sound off. Click to turn it on' : 'Sound on. Click to mute'}
        title={muted ? 'Sound off' : 'Sound on'}
        aria-pressed={!muted}
        onClick={() => {
          setSoundSettings({ muted: !muted, ...(muted && volume === 0 ? { volume: 0.5 } : {}) });
          setOpen(true);
          if (muted) setTimeout(() => play('select'), 30);
        }}
      >
        <Speaker waves={waves} />
      </button>
      {open && (
        <div className="sound-panel">
          <label className="sound-row">
            <span className="sound-label">Sound</span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              aria-label="Volume"
              value={Math.round((muted ? 0 : volume) * 100)}
              onChange={(e) => setSoundSettings({ volume: Number(e.target.value) / 100, muted: e.target.value === '0' })}
              onPointerUp={() => play('chip')}
              onKeyUp={() => play('chip')}
            />
            <span className="sound-pct">{muted ? 'off' : `${Math.round(volume * 100)}%`}</span>
          </label>
          <div className="sound-row">
            <label className="sound-label sound-music">
              <input type="checkbox" checked={music} onChange={(e) => setSoundSettings({ music: e.target.checked })} />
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
            <span className="sound-pct">{music ? `${Math.round(musicVolume * 100)}%` : 'off'}</span>
          </div>
        </div>
      )}
    </div>
  );
}
