// A mode's sign (D-158), and the word that a way to play has never been tried here.
import { MODE_SIGNS } from './art/modesigns.ts';
import type { SignId } from './art/modesigns.ts';
import { Sprite } from './art/Pixel.tsx';

export const ModeSign = ({ id, className = '' }: { id: SignId; className?: string }) => <Sprite rows={MODE_SIGNS[id]} className={`mode-sign ${className}`} />;
export const NewTag = () => <span className="new-tag">New</span>;
