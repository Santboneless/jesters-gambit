// Somebody is there but doesn't play (D-156). The host can take them out of the lobby; during a game, once everybody has
// waited for a while, a bot plays for them until they are back. Ranked matches have a clock of their own (ranked.tsx).
import { useEffect, useState } from 'react';
import { IDLE_AFTER_MS } from '@wizard/shared-types';
import type { ClientMessage, RoomView } from '@wizard/shared-types';
import { ConfirmDialog } from './dialog.tsx';

/** Beside "Waiting for Ben to play…": only for those who can do something about it, and only after a while. */
export function LetABotPlay({ room, me, actor, step, send }: { room: RoomView; me: string; actor: string | null; /** Another one as soon as somebody has moved. */ step: string | undefined; send: (m: ClientMessage) => void }) {
  const late = room.players.find((p) => p.id === actor);
  const mine = room.players.find((p) => p.id === me);
  // Whoever has lost the line gets a bot by itself.
  const asks = !room.ranked && !!late && late.id !== me && !late.bot && late.connected && !late.standIn && !!(mine?.isHost || late.isHost);
  const [long, setLong] = useState(false);
  useEffect(() => {
    setLong(false);
    if (!asks) return;
    const t = setTimeout(() => setLong(true), IDLE_AFTER_MS);
    return () => clearTimeout(t);
  }, [asks, step]);
  if (!asks || !long) return null;
  return <button className="bot-instead" title={`Until ${late.name} is back`} onClick={() => send({ t: 'botFor', playerId: late.id })}>Let a bot play</button>;
}

/** For whoever comes back to a table where a bot has their seat. */
export function BotHasYourSeat({ onBack }: { onBack: () => void }) {
  return <div className="banner bot-banner" role="alert">You were away, so a bot is playing for you. <button onClick={onBack}>I'm back</button></div>;
}

/** The host's "remove" beside a person in the lobby. */
export function RemovePerson({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button className="link remove-bot" aria-label={`Remove ${name}`} onClick={() => setAsking(true)}>remove</button>
      {asking && (
        <ConfirmDialog title={`Remove ${name} from the room?`} message="They can come back with the invite link." confirmLabel="Remove" cancelLabel="Keep"
          onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onRemove(); }} />
      )}
    </>
  );
}
