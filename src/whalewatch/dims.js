// How big the tour boat and its pier are, in one place, so that what draws
// them (boat.js, landing.js) and what finds where they can go (sites.js) can
// never disagree. Metres. No three.js in here: the tests read it.
//
// The boat's own frame: the origin on the waterline amidships, +z toward the
// bow, +x to port (the left, looking at the bow), +y up. She lies at her
// berth with her port side to the pier.

export const BOAT = {
  length: 21, // m, bow to stern
  beam: 6.2, // m across, the widest
  draft: 0.9, // m below the waterline
  deck: 1.35, // m above the waterline: the main deck, which the pier's is level with
  upper: 4.45, // m above the waterline: the open observation deck up on top
  bow: 10.5, // m: z of the stem
  stern: -10.5, // m: z of the transom
};
export const HALF_BEAM = BOAT.beam / 2;

// The pier head, a platform along the boat's port side: FENDER of gap between
// the hull and its edge, the platform HEAD.wid wide and HEAD.len long, centred
// along her.
export const FENDER = 0.3;
export const HEAD = { len: 26, wid: 3.4 };
// How far (m, on her +x) the middle of the pier head is from her middle.
export const HEAD_OFF = HALF_BEAM + FENDER + HEAD.wid / 2;
// Where along her (z) the opening in her port rail is, which you step through
// from the pier head onto the deck.
export const GANGWAY = { z: -1.5, wid: 1.4 };

// The pier from the shore out to the head, and what it stands on.
export const PIER = { wid: 2.4, rail: 1.05 }; // m across its planks; how high its rail stands over them
// The ticket kiosk stands on the shore this far (m) back from where the pier
// leaves it, along the pier's line.
export const KIOSK_BACK = 7;

// Water the boat wants under her keel, and clear of the banks (m): at her
// berth, going over a shoal (a river's mouth: a few metres of it, slowly,
// the skipper knows the channel; she draws less going over it, planing),
// and either side of her middle line.
export const NEEDS = {
  deep: BOAT.draft + 1.1,
  shoal: BOAT.draft - 0.35,
  clear: HALF_BEAM + 0.7,
};
