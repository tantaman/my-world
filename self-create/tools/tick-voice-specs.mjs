/**
 * The voices made for "Tick", as asked of ElevenLabs' voice design. A role with
 * `from` is a remix: the same character in another state, so Tick coming apart
 * still sounds like Tick. `text` is what each candidate reads (100-1000 chars).
 */
export const SPECS = {
  tick: {
    name: 'Tick',
    description:
      'A small cartoon robot office clerk in an animated short. Young adult male voice, light, boyish tenor with a bright, slightly nasal timbre. Earnest, eager to please, a little naive. American accent, lively expressive delivery with a wide pitch range. Clean studio recording, perfect audio quality.',
    text: "Good morning! Let's check on those orders! Order four eighteen is open. Got it! Oh no, wait. The order changed? I just wrote that down! Okay, okay, I gotta go check again.",
  },
  'tick-frantic': {
    name: 'Tick (frantic)',
    from: 'tick',
    pitch: -1.2, // semitones: the remix came out high, and the moods push it higher
    description:
      'The same character, now in a full panic: higher pitched, tense and strained, breathless and very fast, voice cracking and wobbling, on the edge of tears and shouting.',
    text: "Run! Check! Write it down! Wait, which one is new? Again?! No no no, it changed again! Stop moving! Open? Refunded? Which is it?! Too many notes! I can't keep up!",
  },
  rindle: {
    name: 'Rindle',
    description:
      'A serene and kindly guide spirit in an animated short, a calm oasis. Mature woman with a warm, low, velvety, rounded voice. Unhurried and perfectly steady, even pitch, soft but clear, deeply reassuring, with a gentle smile. Neutral American accent. Close, intimate microphone, perfect audio quality.',
    text: "Hi there. I'm Rindle. Just write one live query, and take a breath. When your result changes, I'll wake you. There is nothing to chase, and nothing to check. Everything is current.",
    guidance: 4,
  },
  frog: {
    name: 'Frog troublemaker',
    description:
      'A mischievous little cartoon frog troublemaker. Squeaky, croaky, nasal character voice with a cheeky grin in it, high pitched, playful and smug, relishing bad news. Clean studio recording, perfect audio quality.',
    text: "Cancelled! Oh, did you write that down already? What a pity. Cancelled, refunded, shipped, who knows? I changed it again, and I will change it again after that!",
  },
  kettle: {
    name: 'Kettle shopkeeper',
    description:
      'A big grumpy cartoon kettle shopkeeper. Gruff, deep, raspy male voice, loud and blunt with a hot-tempered bark, like a market trader boiling over and shouting across a busy street. Clean studio recording, perfect audio quality.',
    text: "Sold out! All gone! Twelve left? There is nothing left! You should have been here a minute ago. Sold out, I said! Come back tomorrow, or don't come back at all!",
  },
};
