// Everything a player can set for themselves (D-170), in one list: the page Settings (prefs.tsx) is drawn from it, and the
// C# version takes the same names, the same words and the same places in the save. What only a program can do (the size of
// the window, how the graphics card draws) is a group of its own there, "Graphics", between General and Sound.
// The keys of the group Keys are in keymap.ts.
import { MOTION_KEY } from './art/motion.ts';
import { KEYS_KEY } from './keymap.ts';

export type PrefId = 'name' | 'motion' | 'fullscreen' | 'sound' | 'music' | 'effects' | 'signals' | 'band' | 'speak' | 'emotes' | 'theme' | 'back' | 'cloth' | 'coin' | 'frame' | 'title' | 'keys';
export type GroupId = 'general' | 'sound' | 'look' | 'keys';
export type Pref = {
  id: PrefId;
  name: string;
  /** One short sentence, always the same one. */
  about?: string;
  /** Where it is saved (localStorage, and the save file of the programs); within it, for those that share a place. */
  save?: string;
  field?: string;
  choices?: readonly (readonly [value: string, name: string])[];
};
export const PREFS: readonly { id: GroupId; name: string; prefs: readonly Pref[] }[] = [
  { id: 'general', name: 'General', prefs: [
    { id: 'name', name: 'Your name', about: 'The others see it online.', save: 'wizard.name' },
    { id: 'motion', name: 'Animations', about: 'With less motion nothing flies, turns or shakes. The game stays the same.', save: MOTION_KEY,
      choices: [['device', 'As this device says'], ['all', 'All animations'], ['less', 'Less motion']] },
    { id: 'fullscreen', name: 'Full screen', about: 'The game has the whole screen.' },
  ] },
  { id: 'sound', name: 'Sound', prefs: [
    { id: 'sound', name: 'All sound', save: 'wizard.sound.v2', field: 'muted, volume' },
    { id: 'music', name: 'Music', save: 'wizard.sound.v2', field: 'music, musicVolume' },
    { id: 'effects', name: 'Effects', about: 'Cards, characters, fights.', save: 'wizard.sound.v2', field: 'effects, effectsVolume' },
    { id: 'signals', name: 'Signals', about: 'Buttons, your turn, jingles.', save: 'wizard.sound.v2', field: 'signals, signalsVolume' },
    { id: 'band', name: 'Band', about: 'Who plays the music.', save: 'wizard.sound.v2', field: 'band' },
    { id: 'speak', name: 'Read chat messages aloud', save: 'jg-chat', field: 'speak' },
    { id: 'emotes', name: 'Emotes have a sound', save: 'jg-chat', field: 'emoteSounds' },
  ] },
  { id: 'look', name: 'Look', prefs: [
    { id: 'theme', name: 'Theme', about: 'Only you see it. Colours, numbers and rules are the same in all of them.', save: 'jg-look' },
    { id: 'back', name: 'Card back', save: 'jg-back' },
    { id: 'cloth', name: 'Tablecloth', save: 'jg-cloth' },
    { id: 'coin', name: 'Coin', about: 'It decides a draw, and Double or Nothing.', save: 'jg-coin' },
    { id: 'frame', name: 'Your plate', about: 'The frame around your own plate at the table.', save: 'jg-frame' },
    { id: 'title', name: 'Your title', about: 'Below your name when you meet a boss.', save: 'jg-title' },
  ] },
  { id: 'keys', name: 'Keys', prefs: [{ id: 'keys', name: 'Keys', save: KEYS_KEY }] },
];
export const pref = (id: PrefId): Pref => PREFS.flatMap((g) => g.prefs).find((p) => p.id === id)!;
