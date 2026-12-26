// Settings (D-170): one dialog with four pages, from the main menu and from the Menu of a running game, which goes on
// behind it as it was. What there is to set, and what it is called, is a list of its own (prefslist.ts, keymap.ts).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { chosenMotion, setMotion, useMotion } from './art/motion.ts';
import type { Motion } from './art/motion.ts';
import { isClassic } from './art/theme.ts';
import { setChatPrefs, useChatPrefs } from './chatprefs.ts';
import { loadName, saveName } from './connection.ts';
import { ControllerList } from './controllerhints.tsx';
import { Modal } from './dialog.tsx';
import { Volumes } from './fx/SoundControl.tsx';
import { play } from './fx/audio.ts';
import { ACTIONS, USUAL, bind, changed, refusal, setKeymap, useKeymap, written } from './keymap.ts';
import type { ActionId } from './keymap.ts';
import { catchKey, choose, hasKeys, nearest, onArrows, ready, useController } from './keys.ts';
import { Looks } from './lookpicker.tsx';
import { fullScreen } from './platform.ts';
import { PREFS, pref } from './prefslist.ts';
import type { GroupId, PrefId } from './prefslist.ts';
import './prefs.css';

const NAME_LENGTH = 20;
/** The arrows go from one thing to the next on the whole dialog, although it is long enough to scroll: it follows. */
const ARROWS = onArrows((a) => {
  const at = document.activeElement;
  const box = at?.closest('.prefs');
  if (!box || !(at instanceof HTMLElement)) return false;
  choose(nearest(at, [...box.querySelectorAll<HTMLElement>('button, input')].filter(ready), a));
});

/** `at`: the page it opens with. `back`: in a game, to its Menu. */
export function Prefs({ at = 'general', onClose, back }: { at?: GroupId; onClose: () => void; back?: () => void }) {
  const pad = useController();
  // In the lessons everybody sees the old cards, and phones have no keys.
  const groups = PREFS.filter((g) => (g.id === 'look' ? !isClassic() : g.id === 'keys' ? hasKeys || pad : true));
  const [page, setPage] = useState<GroupId>(groups.some((g) => g.id === at) ? at : 'general');
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current!.scrollTop = 0; }, [page]);
  const nameOf = (id: GroupId, name: string) => (id === 'keys' && pad ? 'Controller' : name);
  return (
    <Modal title="Settings" className="prefs" onClose={onClose} keys={{ ...ARROWS, settings: onClose, ...(groups.some((g) => g.id === 'keys') ? { menuKeys: () => (page === 'keys' ? onClose() : setPage('keys')) } : {}) }}>
      <div className="prefs-tabs" role="tablist" aria-label="Settings">
        {groups.map((g) => (
          <button key={g.id} role="tab" id={`prefs-${g.id}`} aria-selected={page === g.id} aria-controls="prefs-page" {...(page === g.id ? { 'data-autofocus': true } : {})} onClick={() => setPage(g.id)}>{nameOf(g.id, g.name)}</button>
        ))}
      </div>
      <div className="prefs-page" id="prefs-page" role="tabpanel" aria-labelledby={`prefs-${page}`} ref={body}>
        {page === 'general' && <General />}
        {page === 'sound' && <SoundPage />}
        {page === 'look' && <Looks />}
        {page === 'keys' && (pad ? <ControllerList /> : <KeysPage />)}
      </div>
      <div className="modal-actions">
        {back && <button onClick={back}>Menu</button>}
        <button className="primary" onClick={onClose}>{back ? 'Resume game' : 'Done'}</button>
      </div>
    </Modal>
  );
}

/** One thing to set: its name, what it does, and then what there is to press. */
function Row({ id, children }: { id: PrefId; children: ReactNode }) {
  const { name, about } = pref(id);
  return (
    <section className="pref" aria-labelledby={`pref-${id}`}>
      <div><h3 id={`pref-${id}`}>{name}</h3>{about && <p className="muted">{about}</p>}</div>
      {children}
    </section>
  );
}

function General() {
  const [name, setName] = useState(loadName);
  const motion = useMotion();
  const [full, setFull] = useState(fullScreen.now);
  useEffect(() => fullScreen.onChange(() => setFull(fullScreen.now())), []);
  return (
    <>
      <Row id="name">
        <input value={name} maxLength={NAME_LENGTH} placeholder="e.g. Sam" aria-labelledby="pref-name" onChange={(e) => { setName(e.target.value); saveName(e.target.value.trim()); }} />
      </Row>
      <Row id="motion">
        <div className="pref-ways" role="radiogroup" aria-labelledby="pref-motion">
          {pref('motion').choices!.map(([value, label]) => (
            <button key={value} role="radio" aria-checked={motion === value} className={motion === value ? 'on' : ''} onClick={() => { if (chosenMotion() !== value) { setMotion(value as Motion); play('toggle'); } }}>{label}</button>
          ))}
        </div>
      </Row>
      {fullScreen.possible() && (
        <Row id="fullscreen">
          <div className="pref-ways" role="radiogroup" aria-labelledby="pref-fullscreen">
            {[false, true].map((on) => <button key={String(on)} role="radio" aria-checked={full === on} className={full === on ? 'on' : ''} onClick={() => fullScreen.set(on)}>{on ? 'On' : 'Off'}</button>)}
          </div>
        </Row>
      )}
    </>
  );
}

function SoundPage() {
  const { speak, emoteSounds } = useChatPrefs();
  return (
    <>
      <Volumes />
      <section className="pref-ticks">
        <label className="check"><input type="checkbox" checked={speak} onChange={(e) => setChatPrefs({ speak: e.target.checked })} />{pref('speak').name}</label>
        <label className="check"><input type="checkbox" checked={emoteSounds} onChange={(e) => setChatPrefs({ emoteSounds: e.target.checked })} />{pref('emotes').name}</label>
      </section>
    </>
  );
}

const nameOf = (id: ActionId) => ACTIONS.find((a) => a.id === id)!.name;
/** Click a line, press a key. What happened, or why not, always stands in the same line above the list. */
function KeysPage() {
  const map = useKeymap();
  const [waiting, setWaiting] = useState<ActionId | null>(null);
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!waiting) return;
    return catchKey((key) => {
      if (key === null || key === 'escape') { setWaiting(null); setSaid(''); return; }
      const no = refusal(key, waiting);
      if (no) { play('error'); return setSaid(no); }
      const next = bind(map, waiting, key);
      setKeymap(next.map);
      play('select');
      const { from } = next;
      setSaid(`${written(key)} is now: ${nameOf(waiting)}.${from ? ` ${nameOf(from)} ${next.map[from] ? `has ${written(next.map[from])} instead` : 'has no key any more'}.` : ''}`);
      setWaiting(null);
    });
  }, [waiting, map]);
  return (
    <>
      <p className={`keys-said ${waiting ? 'waits' : ''}`} role="status">{said || (waiting ? `Press the new key for: ${nameOf(waiting)}. Esc leaves it as it is.` : 'Click a line, then press the key you want.')}</p>
      <ul className="keys-list">
        {ACTIONS.map((a) => (
          <li key={a.id}>
            <button className={waiting === a.id ? 'waits' : ''} data-action={a.id} aria-label={`${a.name}: ${waiting === a.id ? 'press a key' : written(map[a.id]) || 'no key'}`}
              onBlur={() => { if (waiting === a.id) { setWaiting(null); setSaid(''); } }}
              onClick={() => { setSaid(''); setWaiting(waiting === a.id ? null : a.id); }}>
              <span>{a.name}</span><kbd>{waiting === a.id ? '…' : written(map[a.id]) || '–'}</kbd>
            </button>
          </li>
        ))}
      </ul>
      <p className="keys-always muted">Always the same: <kbd>Esc</kbd> Menu, close, back · <kbd>1</kbd> to <kbd>9</kbd> a bid or a card · arrows and <kbd>Enter</kbd> choose and press</p>
      <button disabled={!Object.keys(changed(map)).length} onClick={() => { setKeymap(USUAL); setSaid('All keys are as usual again.'); }}>Back to the usual keys</button>
    </>
  );
}
