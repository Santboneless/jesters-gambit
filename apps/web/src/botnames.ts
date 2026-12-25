// Who sits at the table in free play and in the daily deal.
export const BOT_NAMES = ['Gnome Gus', 'Grik the Goblin', 'Peasant Pip', 'Archer Ash', 'Brother Ambrose', 'Witch Wanda', 'Sir Kay', 'Crusader Cole', 'Troll Tor', 'Nell the Necromancer', 'Queen Maud the Fair', 'King Ralf'];

const TITLES = /^(Gnome|Peasant|Archer|Brother|Witch|Sir|Crusader|Troll|Necro|Queen|King|Griffin|Demon) (?=\p{Lu})/u;
/** For the small notes under a name, where the whole one stands elsewhere: "Queen Maud the Fair" is Maud there, "Grik the Goblin" is Grik. */
export const shortName = (name: string): string => name.replace(/ the \p{Lu}\S*$/u, '').replace(TITLES, '');
