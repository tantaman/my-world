// What the guide says: at the pier, getting aboard, on the way out (down the
// river, across the harbour, out to sea), when there's a whale to see and
// each thing it does, and on the way home. In the guide's own words, and a
// guide's way of saying where to look: a clock position from the bow, and
// how far.
//
//   SAYS            the lines, by when they're said
//   clockWord(rel)  "two o'clock" for a thing rel radians off the bow (+ to port)
//   yards(m)        a distance as a guide says it
//   sightLine(w)    the words for a pod that has come up: { kind, count, calf,
//                   rel, dist, first, n } (n: how many pods so far)
//   REACT           what's said when one does something, by what it did
//   pick(list, rnd) one of a list
//
// No three.js in here: the tests read it.

import { SPECIES } from './species.js';

export const pick = (list, rnd = Math.random) => list[Math.floor(rnd() * list.length)];

export const SAYS = {
  hello: ['Morning! Whale watching? You’ve picked a good day for it. Come on aboard, there’s room for everybody.', 'Hello there! We’re just about to head out. Step aboard when you’re ready: mind the gap.'],
  back: ['Back again? The whales will be glad of the company. Come aboard.', 'Good to see you again! Let’s see who’s out there today.'],
  board: 'Welcome aboard, folks! Stay on the decks, hold on when she’s moving, and keep your eyes on the water. If you spot a blow, sing out!',
  castOff: 'Casting off! We’ve got a bit of a run to where they’ve been seen. The bow’s the best place to see them from, or the top deck, up the stairs at the back.',
  // down a river or across a harbour: said as you come to each share (at) of the way before the open sea
  river: [
    { at: 0.15, line: 'Slow all the way down the river, I’m afraid: there’s a no-wake limit here. Once we’re out in open water she’ll fairly fly.' },
    { at: 0.5, line: 'Keep an eye on the banks. Herons, kingfishers, sometimes a seal right up the river after the salmon.' },
    { at: 0.85, line: 'Can you feel it? That’s the swell coming in from the open sea. We’re nearly out.' },
  ],
  out: 'And there’s the open sea. Hold on to your hats: I’m opening her up.',
  // crossing the sea: a share (at) of the way from there to the whales
  along: [
    { at: 0.12, line: 'Lookouts, lookouts! The best way to find a whale is to look for the blow: a puff of mist, hanging over the water. On a calm day you can see it from a mile off.' },
    { at: 0.38, line: 'Out here the water goes from muddy to a good deep blue. The deeper the water, the more food, and the more food, the more whales.' },
    { at: 0.6, line: 'A whale’s tail is its engine: it beats up and down, not side to side like a fish. Their ancestors walked on land, and it’s the reason.' },
    { at: 0.82, line: 'Nearly there. I’ll slow her down when we’re close. The rule is we don’t chase them: they come to us.' },
  ],
  quiet: ['Nothing yet. They’re out here somewhere. Keep watching.', 'Quiet today. Look for a blow, or for a fin cutting the water.', 'Eyes on the water. Sometimes they come up when you’re not looking.'],
  turn: 'That’s all the time we have with them. Everybody hold on: we’re going to turn her round and head for home.',
  home: 'Heading home, folks. If you’ve got photos, I’d love to see them.',
  done: 'That’s the tour! Thank you all for coming. Mind the gap as you step off, and if you liked it, tell your friends. The whales will be here tomorrow.',
  early: 'Heading back early? No problem. I’ll tell the skipper.',
  none: 'Well. They were here yesterday, honestly. That’s whale watching: nobody tells the whales when we’re coming.',
  tail: 'The tails are the whale’s fingerprint, you know: every one’s marked differently.',
};

// What's said when a whale does something, by what it did. {name} is what
// kind it is.
export const REACT = {
  blow: ['There’s a blow!', 'Blow! Right there!', 'Did you see that? A blow!'],
  fluke: ['Flukes! Look at that: that’s the tail coming up, she’s going deep.', 'There go the flukes! That’s a deep dive: she’ll be down for a while.', 'Tail up! Get the cameras!'],
  breach: ['BREACH! Did you see that?! Oh, that’s a first for today!', 'She’s breaching! Look at her go!', 'There! A full breach! Forty tons of whale in the air!'],
  slap: ['Tail slap! Hear that? That’s how they talk to each other.', 'Listen to that slap. They can hear it for miles.'],
  spyhop: ['She’s spyhopping! Having a look at us: just her head, straight up out of the water.', 'Look, she’s popped her head up to see us. That’s a spyhop. She’s as curious about us as we are about her.'],
  song: ['Listen! Can you hear them? That’s the whales, calling.'],
};

// Where a thing is, from the way the boat points: a clock position. rel is
// radians off the bow, positive to port (the left).
export function clockWord(rel) {
  const tau = Math.PI * 2;
  const turn = ((rel % tau) + tau) % tau; // 0 ahead, counter-clockwise
  let hour = Math.round(((tau - turn) % tau) / (Math.PI / 6)) % 12;
  if (hour === 0) hour = 12;
  const names = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  return `${names[hour]} o’clock`;
}

// The side as the guide says it, from a clock position, for when it's near
// enough ahead or astern to say so.
export function sideWord(rel) {
  const a = Math.abs(((rel + Math.PI) % (Math.PI * 2)) - Math.PI);
  if (a < 0.2) return 'dead ahead';
  if (a > Math.PI - 0.25) return 'right behind us';
  return rel > 0 ? 'off the port side' : 'off the starboard side';
}

export const yards = (m) => Math.max(10, Math.round((m * 1.0936) / 10) * 10);

const plural = (n, one, many) => (n === 1 ? one : many);

// The words for a pod that's just come up: what it is, how many, where.
export function sightLine({ kind, count, calf = false, rel, dist, first = true, n = 0 }, rnd = Math.random) {
  const sp = SPECIES[kind];
  const name = sp ? sp.name : 'whale';
  const cap = (t) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;
  const where = `${clockWord(rel)}, about ${yards(dist)} yards`;
  if (!first) return `And there! ${cap(where)}.`;
  const lead = n === 0 ? pick(['Whale!', 'There she blows!', 'Blow! Got one!'], rnd) : pick(['Another one!', 'And over here!', 'Look, there’s more!'], rnd);
  if (count === 1) return `${lead} Off to the ${sideOf(rel)}: ${where}. That’s ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}.`;
  const who = calf ? `${count} ${plural(count, name, `${name}s`)}, and I think that’s a calf with them` : `${count} ${plural(count, name, `${name}s`)}`;
  return `${lead} ${cap(where)}: ${who}.`;
}

const sideOf = (rel) => (Math.abs(rel) < 0.35 ? 'front' : Math.abs(rel) > Math.PI - 0.4 ? 'back' : rel > 0 ? 'left' : 'right');

// A fact about the kind of whale, one the guide hasn't said, from its table.
export function factFor(kind, said = new Set(), rnd = Math.random) {
  const sp = SPECIES[kind];
  if (!sp || !sp.says) return null;
  const fresh = sp.says.filter((s) => !said.has(s));
  if (!fresh.length) return null;
  const line = pick(fresh, rnd);
  said.add(line);
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}
