// Small signs for the buttons of the menus, beside those of the theme (lookpicker.tsx) and the statistics (stats.ts).
import type { Grid } from './art/data.ts';

/** A cup, for the achievements. */
export const CUP_ICON: Grid = ['................', '...KKKKKKKKKK...', '.KKKLbbbbbbwKKK.', '.KbKLbbbbbbwKwK.', '.KbKLbbbbbbwKwK.', '.KbbKLbbbbwKbwK.', '..KKKLbbbbwKKK..', '....KLbbbbwK....', '.....KLbbwK.....', '......KbwK......', '......KbwK......', '.....KKKKKK.....', '....KLLbbbwK....', '....KbbbbwwK....', '....KKKKKKKK....', '................'];
/** A cogwheel, for the settings. */
export const COG_ICON: Grid = ['......KKKK......', '..KK..KLmK..KK..', '.KLmKKLmmmKKLmK.', '.KmmLLmmmmmmmsK.', '..KLmmmmmmmmsK..', '..KLmmKKKKmmsK..', 'KKLmmK....KmmsKK', 'KLmmmK....KmmmsK', 'KmmmmK....KmmmsK', 'KKmmmK....KmmsKK', '..KmmmKKKKmmsK..', '..KmmmmmmmmmsK..', '.KmmmmmmmmmsmsK.', '.KmsKKmmmsKKssK.', '..KK..KssK..KK..', '......KKKK......'];
export const ICON_COLOURS = { K: '#1d1622', L: '#fff0a8', b: '#f4c542', w: '#b07a1e', m: '#a9b4c6', s: '#6d7890' };
export const COG_COLOURS = { ...ICON_COLOURS, L: '#dfe6f0' };
/** Done: beside an achievement that is yours, and on the sign of a deal that has been played. */
export const TICK: Grid = ['.......KK', '......KGK', 'KK...KGK.', 'KGK.KGK..', '.KGKGK...', '..KGK....', '...K.....'];
