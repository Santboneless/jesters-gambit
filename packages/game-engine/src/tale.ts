// The tale of story mode (D-196): one story from the first letter to the last table, told in small pieces along the way.
// Every boss has a place where it sits, what you find when you get there, and what happens when it is beaten, which leads on
// to the next one. Another theme tells its own (apps/web/src/themes/*/tale.ts); test/tale.test.ts and the web's tale.test.ts
// look after the length: nobody reads more than a few lines before a game of cards.
//
// The thread: your letter holds an empty card with your name on its back. What it is for comes out bit by bit: the cards are
// older than the Jester (Clod), somebody else writes his letters (Maud, Wanda), he himself tried to drown them (the lake), and
// those on the way don't guard his table, they guard you (Sir Cole). Who loses to the one behind him ends up on a card.

import type { StoryBossId } from './boss.ts';

export type Stop = {
  /** The name of the place, with its article where it has one: "The Quarry". */
  place: string;
  /** Read when you get there for the first time. */
  arrive: string;
  /** Read after the first win. */
  after: string;
};
export type Tale = {
  /** The first two pages of the book, before the letter: what kind of world this is, and what cards are to it (D-205). */
  world: readonly [string, string];
  /** What brings the invitation: the title of the first pages. */
  letter: string;
  /** Page by page, before the first boss, and after the last one. */
  begin: readonly string[];
  end: readonly string[];
  /** When you go on without having beaten somebody (D-198): it fits every boss. */
  by: string;
  stops: Record<StoryBossId, Stop>;
};
/** No piece of the tale is longer: on a phone on its side there is room for no more. */
export const TALE_WORDS = 45;

export const TALE: Tale = {
  world: [
    'This is the Old Kingdom. There is a castle on the hill, a dragon on the mountain, and something in every bog. The roads are bad, the soup is good, and after dark everybody bolts the door.',
    'Nobody goes to war here any more. For three hundred years every quarrel has been settled at a table, with a pack of cards. You say how many tricks you will win. Then you win exactly so many.',
  ],
  letter: 'The Letter',
  begin: [
    'One evening in autumn there is a letter under every door in the kingdom. “Come to my table and beat me,” it says, “if you can.” It is signed by the Jester, with a drawing of himself, laughing.',
    'Yours has something in it that nobody else has got: a playing card. On the back stands your name. The front is empty.',
    "Nobody can tell you what it means. So you put your grandmother's old pack of cards in your pocket, lock the door and ask for the way to the Jester. People point to the hills. Then they close their windows.",
  ],
  by: 'Some tables are not for today. You take the long way round, at night, with your shoes in your hand. Nobody calls after you. The way back will still be there.',
  end: [
    'The faces step out of the pack, one by one: a thief with your purse, a giant who hits his head, a queen who has seen nothing. “You are free,” you tell them. Nobody leaves. Somebody asks who deals.',
    'The old man gets a chair between Pip and the Hydra. He loses nine games in a row and has never had such an evening. The Jester writes new letters, all by himself. “Come if you like,” they say. “There is cake.”',
    "The hat hangs on a nail at home, above your grandmother's pack. The empty card is still empty, and it may stay so. Then there is a knock at the door, and you put one more chair at the table.",
  ],
  stops: {
    goblin: {
      place: 'The Old Road',
      arrive: 'At the first milestone three people play on a barrel. Gnome Gus and Peasant Pip have no coats any more. The third one wears both. “New player!” says Grik, and one of his hands is already in your pocket.',
      after: 'Grik gives back the coats, and your purse. He looks at the empty card for a long time, and does not steal it. “Grik takes everything,” he says. “Not that.” Gus comes along as far as the quarry.',
    },
    golem: {
      place: 'The Quarry',
      arrive: 'The road goes through a quarry, and a large part of the quarry is sitting on it. “Old Clod,” says Gus. “You can tickle him all day. He only notices when it is a lot at once.” Troll Tor is dealing already.',
      after: 'Clod moves aside. It takes until evening. He turns one of your cards in his big fingers. “Old,” he says. “Older than Jester. Somebody dealt… before him.” Then he sits down among the flowers. The road climbs.',
    },
    giant: {
      place: 'The High Hills',
      arrive: 'There is a new pond in the hills. It has five toes. Peasant Pip is waving from under a table as big as a barn. “He stamps his feet when he wins a trick,” he shouts. “Every time! So do not let him!”',
      after: 'When Bertram wakes up he puts you on his shoulder. You see it all from there: bog, lake, desert, sea. And far away, behind a striped tent, a tower with one bright window. “That light,” he says, “is never out.”',
    },
    queen: {
      place: 'The Summer Castle',
      arrive: 'Bertram puts you down in the middle of the royal roses. Queen Maud looks at your shoes. King Ralf looks at the cake. “At our table one follows the colour,” says the Queen. “We hope that is clear.”',
      after: "The Queen has a letter as well. She found it in her great-grandmother's desk: the same words, the same hand, a hundred years old. “The Jester is thirty-four,” she says. “We find that odd.” Behind the roses begins the bog.",
    },
    witch: {
      place: 'The Bog',
      arrive: 'Beside a pot as big as a cottage sit Archer Ash and Troll Tor, and dare not get up. “Nothing for me, dears,” says Wanda, and stirs. “But one of us will burn their tongue. The recipe says so.”',
      after: 'Wanda sniffs at your letter. “My ink,” she says. “Blackberries and midnight. I sell it to one customer only, and he does not wear bells.” She will not say more. She gives you a lamp for the way out.',
    },
    hydra: {
      place: 'The Crossroads',
      arrive: 'Where the bog ends stands a signpost. It has three arms. No: three necks. “Left!” says one. “Right!” says another. “Lunch!” says the one in the middle, and there all three agree for once.',
      after: '“The Jester came by here,” says the left head. “Laughing.” “Crying,” says the right one. The one in the middle thinks. “He was alone,” it says, “and he kept looking behind him.” Then all three point up the mountain.',
    },
    dragon: {
      place: 'The Burnt Mountain',
      arrive: 'Nothing grows up here, but it is nice and warm. Griffin Greta and Troll Tor sit there with wet towels on their heads. “We begin gently,” says Ignara. “From the fifth round on I breathe out.”',
      after: "“I burnt the Jester's cards once,” says Ignara. “Every one. In the morning they were whole again. No fool can do that.” She lights your lamp for you, very carefully. Down in the valley lies a lake, as black as ink.",
    },
    kraken: {
      place: 'The Black Lake',
      arrive: 'It is black as ink because it is ink. The ferry has eight arms and no boat. Siren Sal and Goblin Grub are holding on to the table. “There is a fifth colour down here,” says Little Dot. “I made it myself!”',
      after: 'Somebody has pulled the plug, and the lake runs out. On the ground lies a sack with a bell on it. In it are letters, hundreds, never delivered. On each of them the Jester has written: “Please do not come.”',
    },
    crusader: {
      place: 'The Long Bridge',
      arrive: "Queen Maud's coach stands in front of the bridge, and Brother Ambrose preaches patience. Nobody may cross. Sir Cole has sworn it. “This will hurt you,” he says and draws his sword, “and it will hurt me, too.”",
      after: '“We never guarded his table from you,” says Sir Cole. “We guard you from his table. The Jester begged us to. Whoever sits down there and loses never quite goes home.” He steps aside. You think of the card, and walk on.',
    },
    basilisk: {
      place: 'The Stone Garden',
      arrive: 'The garden is full of statues with cards in their hands. Archer Ash keeps his eyes shut. So does Sir Kay, who has been looking for the Jester for three years. “Half your cardsss are enough,” says Vesper. “Do not look at the ressst.”',
      after: '“Not my work,” says Vesper about the statues. “They looked like that when they came back from a game. Sssomebody keepsss what he winsss.” A cold tail touches your empty card. “And here isss sssome room.”',
    },
    sphinx: {
      place: 'The Desert',
      arrive: 'Nine days of sand, and then a paw as big as a house. In its shade sit King Ralf and Nell the Necromancer. “She asks the questions here,” whispers the King. “And then she bets on the answers.” Neferu smiles.',
      after: 'Now you may ask one question. “Who dealt the first card?” Neferu is silent for a very long time. “All the others,” she says at last, “ask me how to win.” King Ralf coughs. “Come to dinner,” he says. “Past the lawyer, then left.”',
    },
    demon: {
      place: "The Lawyer's Office",
      arrive: 'It is a small office with a very warm floor. Nobody gets past without a signature, and nobody signs alone. Dax has found you a partner: Unicorn Una. She has read the small print, and she looks worried.',
      after: 'Under the torn paper lies an old one. The Jester has signed it: he must carry letters until somebody wins. The second name is under a blot of ink, and the blot moves when you look. “I am coming with you,” says Una.',
    },
    king: {
      place: "The King's Hall",
      arrive: '“You came!” Seven chairs, one roast, and you know everybody: Pip, Greta, Ambrose, Ash, Nell. King Ralf has promised them a perfect evening. Whenever a guest looks silly he goes a little paler.',
      after: "At midnight the King puts his crown beside the cheese. “We have all played him,” he says. “Not the Jester. The other one. We lost. Look at your cards.” You look. The king on the card is wearing Ralf's slippers.",
    },
    siren: {
      place: 'The Singing Cliffs',
      arrive: 'No ship sails while Nerine sings, and she never stops. Every note comes back from the cliffs, and so does every card: you meet them all twice here. Una hums along. Archer Ash has wax in his ears.',
      after: '“I am on a card, too,” says Nerine. “When somebody plays it I must come and sing. We all must, even out of the bath.” She sings the wind round, for you alone, and the ship sails to the island.',
    },
    lich: {
      place: 'The Quiet Island',
      arrive: 'One crypt, one table, one candle. Nell is here to see the family. Sir Kay has lost his way again. “I remember every game,” says Mortimer, “the first one, too. Make a few mistakes for me. They keep me fresh.”',
      after: '“Nine hundred years ago I sat in your chair,” says Mortimer. “I had an empty card in my pocket. Then I lost, and it was not empty any more.” He gives you his candle. “The tent is behind the hill. Bid well.”',
    },
    jester: {
      place: 'The Striped Tent',
      arrive: 'A thousand candles, one table. Dax has a seat already, and an Archmage who does not look at you. The Jester laughs with everything but his eyes. “You can still go home,” he whispers. Then he spins the wheel.',
      after: 'The Jester laughs until he cries, or the other way round. “I only carried the letters,” he says. One by one the candles go out. In the tower behind the tent there is still light. It moves. Somebody is coming down the stairs.',
    },
    wizard: {
      place: 'The First Table',
      arrive: "An old man with a lamp takes the Jester's chair. He has a tall hat, and ink on his fingers. The Jester and Mortimer sit down as well. They have to. “I have kept a card empty for you,” he says kindly.",
      after: 'He looks at the last trick, and then at you. “I always knew every card before I dealt it,” he says. “It was so very dull. Yours I never knew.” He takes off his hat and puts it down in front of you.',
    },
  },
};
/** Its texts one after the other, with where they stand: for the tests. */
export const taleTexts = (t: Tale): [string, string][] => [
  ...t.world.map((x, i): [string, string] => [`world ${i + 1}`, x]),
  ...t.begin.map((x, i): [string, string] => [`begin ${i + 1}`, x]), ['by', t.by],
  ...Object.entries(t.stops).flatMap(([id, s]): [string, string][] => [[`${id}, arrive`, s.arrive], [`${id}, after`, s.after]]),
  ...t.end.map((x, i): [string, string] => [`end ${i + 1}`, x]),
];
