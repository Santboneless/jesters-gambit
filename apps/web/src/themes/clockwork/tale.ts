// The tale of story mode as it goes in the Clockwork Court (packages/game-engine/src/tale.ts has the old kingdom's).
// The thread here: a key with your name on it that fits nothing. Everybody in this city is wound up by somebody else, and
// nobody talks about it. The Automaton was built to lose and wanted to stop; the one who built it wants somebody better for it.
import type { Tale } from '@wizard/game-engine';

export const TALE: Tale = {
  world: [
    'This is the Clockwork Court, a city of brass and fog. The trams run on steam and some of the houses can walk. At five everybody takes tea, whatever happens to be on fire.',
    'Everything in this city ticks, and nobody asks why. One talks about cards instead. You say how many tricks you will win, and then you win exactly so many. It is considered good manners.',
  ],
  letter: 'The Telegram',
  begin: [
    'One foggy evening the telegraph rattles in every house of the city. COME AND PLAY ME. STOP. I SHALL NOT LOSE ANY MORE. STOP. It is signed by the Automaton from the old fair.',
    'Everybody knows it. It was built to lose, one penny a game, and it has lost every evening for thirty years. Then one night it opened its own back and changed the wires.',
    'With your telegram comes a small brass key. Your name is on it, and it fits nothing in the house. So you take your coat and your cards and ask for the way to the fair. People pull down their shutters.',
  ],
  by: 'Some tables are not for today. You take the last tram, get off one stop too late and walk on in the fog. Nobody whistles after you. The tram goes back, too.',
  end: [
    'It takes all night to hand out the keys. The Triplets get three and mix them up at once. The Night Express gets one as big as a door. “And who winds me now?” asks Mouse No. 9. You give him his key.',
    'The Automaton still plays at the fair, one penny a game. Some evenings it wins, some evenings it loses, and nobody knows before. The Inventor comes on Thursdays. She loses, takes notes, and laughs a little louder every week.',
    'Your own key hangs on a nail at home. It fits nothing, and that is quite all right. Then there is a knock at the door, and a smell of steam and biscuits, and you put one more chair at the table.',
  ],
  stops: {
    goblin: {
      place: 'Chimney Row',
      arrive: 'The way begins on the roofs, where the fog is thinner. Behind a chimney Stoker Stan and Mouse No. 9 are playing for their last buttons. Somebody small and black has all the others. “Evening, guv,” says Smudge. “Lovely pockets.”',
      after: 'Smudge turns his sack over: buttons, purses, a wig, and your key. “You can keep that one, guv,” he says. “It ticks at night.” Mouse No. 9 knows the way down. It goes through a hole. A very big one.',
    },
    golem: {
      place: 'The Big Hole',
      arrive: 'Big Doug has dug here since Monday. Nobody asked him to. Boiler Bruno throws a spanner at him to say hello, and it bounces off. “He only feels the big ones,” says Mouse No. 9, and sits down on a bucket.',
      after: 'Doug lifts you out on his shovel. “Found a cellar down there,” he says. “Nothing but keys. Thousands. Every one with a name, every one on a hook. One hook was empty.” He fills that hole in again, quite quickly for him.',
    },
    giant: {
      place: 'The Glass Gardens',
      arrive: 'Yesterday there were greenhouses here. Today there are footprints. Sweep Sid and Dragonfly Dee have found seats in the last tree. “He stamps when he wins a trick!” shouts Sid. “It is only joy! But mind your toes!”',
      after: 'Lofty lets a ladder down, and from his hat you see the whole city: railway, harbour, clock tower, fair. Behind the fair stands a workshop with a light under the roof. “Somebody hammers in there,” he says. “All night, every night.”',
    },
    queen: {
      place: 'The Tea Room',
      arrive: 'Lofty puts you down on the terrace of the best tea room in the city, and on a small cake. The Baroness looks at your boots. Tycoon Theo looks at the bill. “Here one follows the colour,” she says. “Sugar?”',
      after: '“I have known that Automaton since it was new,” says the Baroness. “It asked me once how one stops. One laughed, of course.” She stirs for a long time. “One has not slept well since. Ask at the laboratory.”',
    },
    witch: {
      place: 'The Laboratory',
      arrive: 'Half of the laboratory is missing, and nobody mentions it. Lab Rat Lou lends you his goggles. Boiler Bruno plays from behind the door. “My experiment makes nothing at all,” says Professor Nil proudly. “But somebody always gets hurt.”',
      after: 'The Professor puts your key under the big glass. “A cog with a star,” she says. “The same stamp is on my kettle. And on…” She looks at her own wrist, and pulls the sleeve down. “You should take the tram. Now.”',
    },
    hydra: {
      place: 'The Old Fort',
      arrive: 'The tram stops at the old fort, because somebody has shot the rails away. “HALT!” shouts the cannon. “No, I say halt!” “I SAID IT FIRST!” Three barrels, one fuse, and you stand right in front of it.',
      after: '“It came by here, your Automaton,” says the left barrel. “Laughing.” “Leaking,” says the right one. “Out of the eyes.” The middle one is quiet for once. “It kept looking behind it,” it says. “Now run, or you will miss your train.”',
    },
    dragon: {
      place: 'The Night Express',
      arrive: 'NEXT STOP: HARBOUR, says the train. OR THE SEA. Stoker Stan is shovelling. Tycoon Theo sits in first class, which is a little on fire. It starts slowly. From the fifth round on it is not slow any more.',
      after: 'Out of steam, one metre before the water. “I WAS A HORSE ONCE,” it says, very quietly for a train. “SOMEBODY IMPROVED ME.” It does not know who. It only remembers a lamp, cold hands, and somebody humming.',
    },
    kraken: {
      place: 'The Harbour',
      arrive: 'The harbour is black with oil, and something in it says ping. Captain Kelp has lost his hat down there, and Stoker Stan nearly a train. “Five colours today,” says Old Bubbles. “The fifth one does not wash out.”',
      after: 'They pump Old Bubbles dry, and with the water comes a mail bag. In it are telegrams, hundreds, never delivered. The Automaton must have thrown them in. On each of them it has scratched: PLEASE DO NOT COME.',
    },
    crusader: {
      place: 'The Sea Bed',
      arrive: 'The road goes on under water, in a borrowed diving suit. Marksman Maud and Old Barnacle wave at you, slowly. In front of the tunnel stands Captain Brine. “My harpoon has a hook at both ends,” he says. “Blub. I promised.”',
      after: '“We never guarded its table,” says Brine. “We guard you. The Automaton asked us to. There is one key that fits nobody yet, it said, and she will build something to go with it.” Who is she? “Blub,” says Brine, and opens the tunnel.',
    },
    basilisk: {
      place: 'The Steam Pipes',
      arrive: 'Behind the tunnel come the pipes, and the pipes are full of steam. Cyclist Cy has been looking for the way out since spring. “Half your cardsss are enough for you,” says something warm above your head. “We can sssee the ressst.”',
      after: 'Hissandra lets off some steam and feels better. “Every Sssunday sssomebody windsss me up,” she says. “A hand, through the wall. I never asssked whossse.” She looks at you from all sides. “And nobody windsss you? How ressstful.”',
    },
    sphinx: {
      place: 'The Clock Tower',
      arrive: 'It is four minutes to eight. In here it always is. Watchmaker Wim is oiling, the Baroness is yawning. “You sit down there and sigh,” reads Meridian from his diary. “And I win a small bet. Shall we?”',
      after: '“I can see every hour but one,” says Meridian. “Tomorrow evening, at the fair, there is a hole in my diary. It has your shape.” He holds the big hand still, so that you are not late. “You will need a stamp. Two doors down.”',
    },
    demon: {
      place: 'The Furnace Office',
      arrive: 'Nobody gets into the better streets without a stamp from Cinder & Partners. Their office is an oven with a desk in it. “Here nobody works alone,” says Cinder, and hires you a partner: Carousel Cleo, who is new to straight lines.',
      after: 'The books of the firm lie open. Everybody in the city pays, and the Automaton paid most: one defeat, every evening, for thirty years. Who gets it all? Only a cog with a star. “I am coming along,” says Cleo. “Straight on, for once.”',
    },
    king: {
      place: 'The Golden Spoon',
      arrive: 'One table, seven chairs, and you know them all: Stan, Max, Cy, Lab Rat Lou, Mouse No. 9. They have put their savings into Theodore T. Tycoon. Whenever one of them plays badly his shares fall, and so does his face.',
      after: 'After the pudding Theodore turns round and lifts his jacket. Between his shoulders there is a keyhole. “We all have one,” he says. “It is not a subject for the table.” Now they all look at your back. You have none.',
    },
    siren: {
      place: 'The Scrapyard',
      arrive: 'Your key begins to pull at its string. “Do come closer,” says Baron Cling. Everything sticks to him: spoons, Marksman Maud, and cards, always two at a time. Surgeon Silas holds on to a tree. It is an iron tree.',
      after: 'The Baron lets go of everything at once. It takes a while. “I pull at all of you,” he says, “but something pulls at me, too. From up there.” He means the light under the roof. Behind the last heap stands an old theatre.',
    },
    lich: {
      place: 'The Old Theatre',
      arrive: 'It has been closed for years. On the stage stand a horn and three chairs. Cyclist Cy took a wrong turn at the harbour. “I know this evening, darling,” sings a voice without a singer. “Every wrong note does me good.”',
      after: '“I was a singer,” says Miss Echo. “I lost a game of cards to a very kind lady. She said my voice would be kept for ever. And it was.” The record turns for a while without a sound. “The fair is next door, darling.”',
    },
    jester: {
      place: 'The Old Fair',
      arrive: 'One lamp is on, above a box with a red curtain. Tin Tim and the Baroness have taken seats. The Automaton turns its head all the way round. “HEL-LO!” it says. And then, very quietly: “Go home.” Something clicks, and the rules change.',
      after: '“I only sent the telegrams,” says the Automaton. It has lost, and it is happy. “I wanted to stop. She said: then find me somebody better.” Behind the fair the hammering has stopped. Somebody puts down her tools.',
    },
    wizard: {
      place: 'The Workshop',
      arrive: 'She brings her own lamp, and there is oil on her fingers. The Automaton and Miss Echo sit down as well. They have to. “Your key was easy,” she says kindly. “The rest of you I must see at work first.”',
      after: '“Do that again,” says the Inventor. She turns her notes round and round. “It is not on any of my drawings.” Then she begins to laugh. It creaks. She takes a ring from her belt, and there are thousands of keys on it.',
    },
  },
};
