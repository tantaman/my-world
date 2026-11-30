// The jet ski you rent: how big it is, how you sit on it, and how it carries
// you (Player.carrier).
//
// It is a boat for the purposes of the water (a keel, so it keeps off the
// shallows, and a bow, so it won't nose onto a beach), but nothing like
// one to ride: quick to get up to speed, quick to turn, and fast. Speeds are
// m/s, distances m.

export const SKI = {
  name: 'jet ski',
  a: 'a jet ski',
  // its size: overall length and beam, and how deep it sits in the water
  len: 3.3,
  beam: 1.15,
  draft: 0.12,
  // where you sit: how far back of the middle, and how high over the keel
  seat: { z: -0.35, y: 0.62 },
  // astride it, leaning forward onto the bars
  pose: { spread: 0.2, hang: 0.34, fwd: 0.48, lean: 0.22, reins: 1 },
  carrier: {
    walk: 0.8, // pushing off the bottom, aground
    run: 1.2,
    swim: 15, // on the throttle
    swimRun: 27, // ...flat out (shift)
    depth: 0.1,
    keel: 0.32,
    bow: 1.4,
    jump: 0,
    radius: 0.6,
    height: 1.8,
    eye: 1.55,
    back: 3.6,
    agility: 1.15,
    turn: 2.7,
    push: 0.5,
    fly: null,
  },
};

// How far (m) from a ski's hull you can climb onto it from.
export const BOARD_REACH = 2.6;
// Within this far (m) of the dock, getting off puts you on it.
export const DOCK_REACH = 5;
// How fast (m/s) it has to be going to throw up a rooster tail.
export const SPRAY_FROM = 3;
// m/s to km/h, for the dial.
export const KMH = 3.6;
