/* The WhatFlix catalogue.
   id    short, permanent (it is saved in people's lists and in shared links, so never rename one)
   t     title          y  year, or years for a series     k  'film' or 'tv'
   m     minutes: the whole film, or roughly one episode   by who made it
   g     genres         v  vibes (see VIBES)               slow  true for a slow burner
   line  the pitch
   A new title also needs a poster in posters.js; without one it gets a plain striped poster. */

const VIBES = {
  feel: 'Feel-good',
  think: 'Thought-provoking',
  dark: 'Dark & twisty',
  funny: 'Properly funny',
  tense: 'Edge of your seat',
  cry: 'Have a good cry',
  weird: 'Gloriously weird',
};

const TITLES = [
  { id: 'paddington-2', t: 'Paddington 2', y: '2017', k: 'film', m: 103, by: 'Paul King', g: ['comedy', 'family'], v: ['feel', 'funny', 'cry'], line: 'A small bear goes to prison and improves it. As close to a perfect film as marmalade allows.' },
  { id: 'eeaao', t: 'Everything Everywhere All at Once', y: '2022', k: 'film', m: 139, by: 'Daniel Kwan & Daniel Scheinert', g: ['sci-fi', 'action', 'comedy'], v: ['weird', 'cry', 'funny'], line: 'A tax audit becomes a fight across every universe, and then a film about your mum.' },
  { id: 'the-bear', t: 'The Bear', y: '2022–2026', k: 'tv', m: 32, by: 'Christopher Storer', g: ['drama', 'comedy'], v: ['tense', 'cry'], line: 'A fine-dining chef inherits his brother’s sandwich shop, and everybody shouts “corner!”' },
  { id: 'succession', t: 'Succession', y: '2018–2023', k: 'tv', m: 60, by: 'Jesse Armstrong', g: ['drama', 'comedy'], v: ['dark', 'funny', 'tense'], line: 'Four terrible siblings want one terrible job. Nobody has ever been insulted this well.' },
  { id: 'poor-things', t: 'Poor Things', y: '2023', k: 'film', m: 141, by: 'Yorgos Lanthimos', g: ['comedy', 'sci-fi', 'drama'], v: ['weird', 'funny', 'think'], line: 'Bella Baxter discovers the world, custard tarts and free will, in roughly that order.' },
  { id: 'spider-verse', t: 'Spider-Man: Into the Spider-Verse', y: '2018', k: 'film', m: 117, by: 'Bob Persichetti, Peter Ramsey & Rodney Rothman', g: ['animation', 'action', 'family'], v: ['feel', 'funny'], line: 'Miles Morales takes a leap of faith and a comic book comes alive around him.' },
  { id: 'parasite', t: 'Parasite', y: '2019', k: 'film', m: 132, by: 'Bong Joon-ho', g: ['thriller', 'drama', 'comedy'], v: ['dark', 'tense', 'think'], line: 'One family talks its way into another family’s house. Go in knowing nothing else.' },
  { id: 'fleabag', t: 'Fleabag', y: '2016–2019', k: 'tv', m: 27, by: 'Phoebe Waller-Bridge', g: ['comedy', 'drama'], v: ['funny', 'cry'], line: 'Twelve episodes, one guinea pig café and a priest. You can finish it by Sunday.' },
  { id: 'budapest', t: 'The Grand Budapest Hotel', y: '2014', k: 'film', m: 99, by: 'Wes Anderson', g: ['comedy', 'crime', 'adventure'], v: ['funny', 'feel'], line: 'A concierge, a lobby boy and a stolen painting, all iced like a cake.' },
  { id: 'get-out', t: 'Get Out', y: '2017', k: 'film', m: 104, by: 'Jordan Peele', g: ['horror', 'thriller'], v: ['dark', 'tense', 'think'], line: 'Meeting the parents, but worse. You’ll never stir a cup of tea the same way.' },
  { id: 'severance', t: 'Severance', y: '2022–', k: 'tv', m: 50, by: 'Dan Erickson', g: ['sci-fi', 'thriller', 'mystery'], v: ['weird', 'think', 'dark'], line: 'Your work self and your home self have never met. Your work self has questions.' },
  { id: 'spirited-away', t: 'Spirited Away', y: '2001', k: 'film', m: 125, by: 'Hayao Miyazaki', g: ['animation', 'fantasy', 'family'], v: ['weird', 'feel'], line: 'A ten-year-old gets a job in a bathhouse for spirits. Do not eat the buffet.' },
  { id: 'fury-road', t: 'Mad Max: Fury Road', y: '2015', k: 'film', m: 120, by: 'George Miller', g: ['action', 'sci-fi', 'adventure'], v: ['tense'], line: 'A two-hour car chase with a man playing a flame-throwing guitar. No notes.' },
  { id: 'knives-out', t: 'Knives Out', y: '2019', k: 'film', m: 130, by: 'Rian Johnson', g: ['mystery', 'comedy', 'crime'], v: ['funny', 'tense'], line: 'A dead novelist, a dreadful family, a great jumper and a doughnut hole.' },
  { id: 'ted-lasso', t: 'Ted Lasso', y: '2020–', k: 'tv', m: 40, by: 'Bill Lawrence, Jason Sudeikis & co', g: ['comedy', 'sport'], v: ['feel', 'funny', 'cry'], line: 'An American who knows nothing about football is hired to manage a London club. He bakes.' },
  { id: 'arrival', t: 'Arrival', y: '2016', k: 'film', m: 116, by: 'Denis Villeneuve', g: ['sci-fi', 'drama'], v: ['think', 'cry'], slow: true, line: 'Aliens land and the first person we send for is a linguist. Then it breaks your heart.' },
  { id: 'wilderpeople', t: 'Hunt for the Wilderpeople', y: '2016', k: 'film', m: 101, by: 'Taika Waititi', g: ['comedy', 'adventure'], v: ['feel', 'funny'], line: 'A foster kid and a grump go missing in the New Zealand bush. Majestical.' },
  { id: 'derry-girls', t: 'Derry Girls', y: '2018–2022', k: 'tv', m: 23, by: 'Lisa McGee', g: ['comedy'], v: ['funny', 'feel'], line: 'Teenagers, nuns and the nineties. The Troubles are happening, but so is the school trip.' },
  { id: 'midsommar', t: 'Midsommar', y: '2019', k: 'film', m: 147, by: 'Ari Aster', g: ['horror', 'drama'], v: ['dark', 'weird'], slow: true, line: 'The break-up film to end all break-ups, in broad daylight, with flowers.' },
  { id: 'shaun', t: 'Shaun of the Dead', y: '2004', k: 'film', m: 99, by: 'Edgar Wright', g: ['comedy', 'horror'], v: ['funny'], line: 'The dead rise. The plan is to go to the pub and wait for it all to blow over.' },
  { id: 'dark', t: 'Dark', y: '2017–2020', k: 'tv', m: 55, by: 'Baran bo Odar & Jantje Friese', g: ['sci-fi', 'mystery', 'thriller'], v: ['dark', 'think', 'weird'], slow: true, line: 'A boy vanishes near a cave in Germany. Keep a family tree to hand. You will need it.' },
  { id: 'past-lives', t: 'Past Lives', y: '2023', k: 'film', m: 106, by: 'Celine Song', g: ['romance', 'drama'], v: ['cry', 'think'], slow: true, line: 'Two childhood sweethearts, twenty-four years and one very long wait for an Uber.' },
  { id: 'back-to-the-future', t: 'Back to the Future', y: '1985', k: 'film', m: 116, by: 'Robert Zemeckis', g: ['sci-fi', 'comedy', 'adventure'], v: ['feel', 'funny'], line: 'If you’ve somehow never seen it, tonight is the night. If you have, same.' },
  { id: 'chernobyl', t: 'Chernobyl', y: '2019', k: 'tv', m: 65, by: 'Craig Mazin', g: ['drama', 'history'], v: ['dark', 'tense', 'think'], line: 'Five episodes about the cost of lies. Superb, and you’ll need something silly afterwards.' },
  { id: 'lady-bird', t: 'Lady Bird', y: '2017', k: 'film', m: 94, by: 'Greta Gerwig', g: ['comedy', 'drama'], v: ['feel', 'cry', 'funny'], line: 'Senior year in Sacramento. Ring your mum when it finishes.' },
  { id: 'ex-machina', t: 'Ex Machina', y: '2014', k: 'film', m: 108, by: 'Alex Garland', g: ['sci-fi', 'thriller'], v: ['think', 'dark', 'tense'], slow: true, line: 'A coder, a billionaire and a robot in a lovely house. Also, a dance number.' },
  { id: 'schitts-creek', t: 'Schitt’s Creek', y: '2015–2020', k: 'tv', m: 22, by: 'Dan & Eugene Levy', g: ['comedy'], v: ['feel', 'funny'], line: 'A rich family loses everything but a town they bought as a joke. Stick with series one.' },
  { id: 'wall-e', t: 'WALL·E', y: '2008', k: 'film', m: 98, by: 'Andrew Stanton', g: ['animation', 'sci-fi', 'family'], v: ['feel', 'cry', 'think'], line: 'The last robot on Earth falls in love. Barely a word for forty minutes, and you won’t notice.' },
  { id: 'the-thing', t: 'The Thing', y: '1982', k: 'film', m: 109, by: 'John Carpenter', g: ['horror', 'sci-fi'], v: ['dark', 'tense'], line: 'Twelve men, one Antarctic base, and something that can look like any of them.' },
  { id: 'aftersun', t: 'Aftersun', y: '2022', k: 'film', m: 101, by: 'Charlotte Wells', g: ['drama'], v: ['cry', 'think'], slow: true, line: 'A dad, a daughter and a package holiday, remembered. It creeps up on you.' },
  { id: 'twin-peaks', t: 'Twin Peaks', y: '1990–1991', k: 'tv', m: 47, by: 'David Lynch & Mark Frost', g: ['mystery', 'drama'], v: ['weird', 'dark'], slow: true, line: 'Who killed Laura Palmer? Also, how is the coffee, and why is that man dancing?' },
  { id: 'lebowski', t: 'The Big Lebowski', y: '1998', k: 'film', m: 117, by: 'Joel & Ethan Coen', g: ['comedy', 'crime'], v: ['funny', 'weird'], line: 'Someone ruins the Dude’s rug. It really tied the room together.' },
  { id: 'eternal-sunshine', t: 'Eternal Sunshine of the Spotless Mind', y: '2004', k: 'film', m: 108, by: 'Michel Gondry', g: ['romance', 'sci-fi', 'drama'], v: ['cry', 'weird', 'think'], line: 'He has her erased from his memory, then changes his mind halfway through.' },
  { id: 'shadows', t: 'What We Do in the Shadows', y: '2019–2024', k: 'tv', m: 25, by: 'Jemaine Clement', g: ['comedy', 'horror', 'fantasy'], v: ['funny', 'weird'], line: 'Centuries-old vampires share a house on Staten Island and still can’t do the bins.' },
  { id: 'jaws', t: 'Jaws', y: '1975', k: 'film', m: 124, by: 'Steven Spielberg', g: ['thriller', 'adventure'], v: ['tense'], line: 'The mayor says the beach stays open. The mayor is wrong.' },
  { id: 'moonlight', t: 'Moonlight', y: '2016', k: 'film', m: 111, by: 'Barry Jenkins', g: ['drama', 'romance'], v: ['cry', 'think'], slow: true, line: 'One boy’s life in three chapters. Quiet, blue and enormous.' },
  { id: 'harry-sally', t: 'When Harry Met Sally…', y: '1989', k: 'film', m: 96, by: 'Rob Reiner', g: ['romance', 'comedy'], v: ['feel', 'funny'], line: 'Can men and women be friends? Twelve years, several jumpers and one sandwich later…' },
  { id: 'alien', t: 'Alien', y: '1979', k: 'film', m: 117, by: 'Ridley Scott', g: ['horror', 'sci-fi'], v: ['tense', 'dark'], slow: true, line: 'Seven crew, one cat, one passenger nobody invited. Follow quarantine rules.' },
  { id: 'portrait', t: 'Portrait of a Lady on Fire', y: '2019', k: 'film', m: 121, by: 'Céline Sciamma', g: ['romance', 'drama', 'history'], v: ['cry', 'think'], slow: true, line: 'A painter must study a bride in secret. Every glance lands like a car crash.' },
  { id: 'dune', t: 'Dune', y: '2021', k: 'film', m: 155, by: 'Denis Villeneuve', g: ['sci-fi', 'adventure'], v: ['think', 'tense'], slow: true, line: 'Sand, spice and very large worms. Watch it on the biggest screen in the house.' },
];
