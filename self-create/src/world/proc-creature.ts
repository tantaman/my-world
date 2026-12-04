import type { BiomeId } from './biomes.ts';

export type CreatureDisposition = 'friendly' | 'neutral' | 'enemy';

export interface GeneratedCreatureSpec {
  readonly id: string;
  readonly prefix: string;
  readonly name: string;
  readonly title: string;
  readonly biome: BiomeId;
  readonly disposition: CreatureDisposition;
  readonly gait: string;
  readonly color: string;
  readonly greeting: string;
  readonly source: string;
}

interface PalettePreset {
  readonly body: string;
  readonly shade: string;
  readonly ink: string;
  readonly belly: string;
  readonly accent: string;
  readonly accentInk: string;
  readonly glow: string;
  readonly metal: string;
}

const BIOME_PALETTES_CREATURE: Readonly<Record<BiomeId, readonly PalettePreset[]>> = {
  fields: [
    { body: '#f5b82e', shade: '#cc8c12', ink: '#573604', belly: '#fff4c2', accent: '#e85d3f', accentInk: '#59180a', glow: '#ffe866', metal: '#94a3b8' },
    { body: '#e07a3c', shade: '#b5541d', ink: '#4d1d06', belly: '#ffe8cc', accent: '#4ea862', accentInk: '#123d1b', glow: '#ffd166', metal: '#d4a34a' },
    { body: '#9bc949', shade: '#729e28', ink: '#294008', belly: '#f2f7b8', accent: '#f28b30', accentInk: '#592905', glow: '#fff078', metal: '#b8945e' },
    { body: '#f2e1c2', shade: '#cfb78e', ink: '#4f3e24', belly: '#fffaf0', accent: '#d94848', accentInk: '#540e0e', glow: '#ffb84d', metal: '#e6a82e' },
    { body: '#5fb0cf', shade: '#3983a1', ink: '#103545', belly: '#e3f6fc', accent: '#f5a623', accentInk: '#593604', glow: '#7ef9ff', metal: '#e2b659' },
    { body: '#c45b47', shade: '#943826', ink: '#401109', belly: '#fce0d4', accent: '#ffd147', accentInk: '#594206', glow: '#ff8a47', metal: '#64748b' },
  ],
  forest: [
    { body: '#49ad5b', shade: '#2c823c', ink: '#0d3b16', belly: '#d7f7c8', accent: '#f2a93b', accentInk: '#573405', glow: '#a6ff70', metal: '#a87c4f' },
    { body: '#8f6240', shade: '#664024', ink: '#291608', belly: '#edd5b4', accent: '#6cd957', accentInk: '#17470e', glow: '#ffe066', metal: '#d9a441' },
    { body: '#2f9c88', shade: '#1a7061', ink: '#08332b', belly: '#ccf7ed', accent: '#f26a4b', accentInk: '#57180a', glow: '#66ffdf', metal: '#e0b34c' },
    { body: '#7c8f43', shade: '#586926', ink: '#212909', belly: '#e7f0be', accent: '#e3568a', accentInk: '#540d28', glow: '#c8ff59', metal: '#8c96a6' },
    { body: '#5a6ea8', shade: '#3b4d82', ink: '#151e3d', belly: '#dce6ff', accent: '#f7c948', accentInk: '#594205', glow: '#78d5ff', metal: '#d49a3a' },
    { body: '#b54c5e', shade: '#872c3c', ink: '#3d0b14', belly: '#ffd9e0', accent: '#7bd968', accentInk: '#16450d', glow: '#ff96b0', metal: '#c9a66b' },
  ],
  meadow: [
    { body: '#ff7eb6', shade: '#d94f8d', ink: '#5e1134', belly: '#ffe3f0', accent: '#ffd147', accentInk: '#5c4404', glow: '#fff07c', metal: '#f5b841' },
    { body: '#7ee05a', shade: '#51b52f', ink: '#184708', belly: '#e8ffbd', accent: '#ff6e91', accentInk: '#5e0f24', glow: '#fff380', metal: '#f0b429' },
    { body: '#69c2ff', shade: '#3894d6', ink: '#0d3a5e', belly: '#e0f4ff', accent: '#ff9f43', accentInk: '#5c2d04', glow: '#9bf6ff', metal: '#ffd166' },
    { body: '#b48cff', shade: '#8559db', ink: '#2f1463', belly: '#efe6ff', accent: '#56e39f', accentInk: '#0e4f30', glow: '#f5c2ff', metal: '#f2c14e' },
    { body: '#ffd152', shade: '#db9f1d', ink: '#573803', belly: '#fff7d6', accent: '#ff6b6b', accentInk: '#5c1212', glow: '#fff59d', metal: '#94a3b8' },
    { body: '#ff9b71', shade: '#d96c41', ink: '#591e09', belly: '#ffece3', accent: '#4ecdc4', accentInk: '#0d4743', glow: '#ffe66d', metal: '#e9c46a' },
  ],
  swamp: [
    { body: '#409e8d', shade: '#237062', ink: '#093029', belly: '#c7f5eb', accent: '#d957ff', accentInk: '#470a59', glow: '#66ffd9', metal: '#84969e' },
    { body: '#6e5ca8', shade: '#493880', ink: '#1a1038', belly: '#dfd6ff', accent: '#7aff59', accentInk: '#194a0c', glow: '#b8ff66', metal: '#c29b48' },
    { body: '#5a8048', shade: '#3c5c2e', ink: '#15260d', belly: '#d4e8b8', accent: '#ff7b3b', accentInk: '#591f05', glow: '#b8ff4d', metal: '#737f8c' },
    { body: '#4b6b7d', shade: '#2f4959', ink: '#0f1f29', belly: '#cee4f0', accent: '#ff5286', accentInk: '#590b24', glow: '#5ef2ff', metal: '#b8964f' },
    { body: '#8f4779', shade: '#632650', ink: '#29091f', belly: '#f7d2ec', accent: '#52e3c2', accentInk: '#0b473a', glow: '#ff85ea', metal: '#9ca3af' },
    { body: '#374859', shade: '#202d3b', ink: '#091017', belly: '#b8ccd9', accent: '#ff5c33', accentInk: '#521104', glow: '#ffe14d', metal: '#d4a13b' },
  ],
};

const NAME_PREFIX: Readonly<Record<BiomeId, readonly string[]>> = {
  fields: ['Sun', 'Hay', 'Clover', 'Barley', 'Amber', 'Breeze', 'Copper', 'Honey', 'Pebble', 'Grain', 'Pip', 'Scare'],
  forest: ['Moss', 'Fern', 'Acorn', 'Bramble', 'Pine', 'Oak', 'Bark', 'Lichen', 'Twig', 'Cedar', 'Stump', 'Rustle'],
  meadow: ['Petal', 'Dew', 'Bloom', 'Pip', 'Daisy', 'Fluff', 'Honey', 'Butter', 'Spark', 'Lumi', 'Nectar', 'Twinkle'],
  swamp: ['Bog', 'Mire', 'Gloom', 'Spore', 'Murk', 'Toad', 'Fen', 'Ooze', 'Sludge', 'Reedy', 'Wisp', 'Creek'],
};

const NAME_SUFFIX: readonly string[] = [
  'ling', 'hop', 'puff', 'kin', 'snout', 'cap', 'bot', 'imp', 'bop', 'bug', 'nib', 'maw', 'pip', 'claw', 'fox', 'shell', 'wick', 'tot',
];

const TITLES: Readonly<Record<CreatureDisposition, readonly string[]>> = {
  friendly: ['Meadow Guide', 'Happy Wanderer', 'Kind Tinker', 'Trail Buddy', 'Lantern Keeper', 'Picnic Pal'],
  neutral: ['Shy Forager', 'Hill Grazer', 'Quiet Nibbler', 'Drift Critter', 'Sleepy Scout', 'Pebble Collector'],
  enemy: ['Wild Scrapper', 'Thorn Raider', 'Camp Bruiser', 'Grumpy Fiend', 'Bog Stalker', 'Ruin Guardian'],
};

const GREETINGS: Readonly<Record<CreatureDisposition, readonly string[]>> = {
  friendly: [
    'HIYA, TRAVELER!',
    'WHAT A LOVELY DAY!',
    'WANT SOME COMPANY?',
    'WAIT UP, FRIEND!',
    'I FOUND A SHINY ROCK!',
    'TOGETHER WE ARE UNSTOPPABLE!',
  ],
  neutral: [
    '*sniffs flowers*',
    'hm? just passing by...',
    '*munch munch*',
    'please no bonking.',
    'nice boots you got.',
    '*happy chirp*',
  ],
  enemy: [
    'HEY! MY TURF!',
    'GET OUTTA HERE!',
    'READY TO RUMBLE?!',
    'GRRRR... INTRUDER!',
    'OOH, A CHALLENGER!',
    'NO TRESPASSING!',
  ],
};

const MELEE_NAMES = ['Bonk Bash', 'Wild Swipe', 'Horn Slam', 'Tackle Pop', 'Branch Whack', 'Claw Snap', 'Stomp Crunch'];
const RANGED_NAMES = ['Seed Shot', 'Spore Orb', 'Spark Bolt', 'Pebble Toss', 'Bubble Lob', 'Star Disc', 'Thorn Dart'];
const DASH_NAMES = ['Zip Hop', 'Bush Roll', 'Quick Skitter', 'Gust Dash', 'Pounce Blur', 'Spring Step'];
const EMOTE_NAMES = ['Cheer Spin', 'Leaf Wave', 'War Howl', 'Happy Honk', 'Spark Flourish', 'Chirp Dance'];

const SOUNDS_BY_STYLE = [
  ':sound/frog-croak',
  ':sound/bubble-pop',
  ':sound/owl-chime',
  ':sound/toaster-ding',
  ':sound/spore-pop',
  ':sound/electric-zap',
  ':sound/kettle-whistle',
  ':sound/shutter-snap',
  ':sound/pipe-clang',
  ':sound/boss-roar',
];

/** Tiny self-contained SplitMix32 PRNG for deterministic creature assembly. */
function makeRng(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
  return {
    float: next,
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)] as T,
    chance: (p: number) => next() < p,
  };
}

function f(n: number): string {
  return n.toFixed(2);
}

/**
 * Generates a completely unique, clean, live-editable pure SCL creature
 * deterministically from `(seed, biome, disposition)`.
 */
export function generateWildCreatureScl(opts: {
  readonly seed: number;
  readonly biome: BiomeId;
  readonly disposition: CreatureDisposition;
  readonly elite?: boolean;
}): GeneratedCreatureSpec {
  const { seed, biome, disposition, elite = false } = opts;
  const rng = makeRng(seed);

  const hashSlug = ((seed >>> 0) % 1679616).toString(36).padStart(4, '0');
  const prefix = `w${hashSlug}`;
  const id = `being/wild-${hashSlug}`;

  const palList = BIOME_PALETTES_CREATURE[biome];
  const pal = rng.pick(palList);

  const baseName = `${rng.pick(NAME_PREFIX[biome])}${rng.pick(NAME_SUFFIX)}`;
  const name = elite ? `Elder ${baseName}` : baseName;
  const title = elite ? 'Ancient Guardian' : rng.pick(TITLES[disposition]);
  const greeting = rng.pick(GREETINGS[disposition]);

  const bodyKind = rng.int(0, 5); // round, barrel, boxy, pear, crystal, shell
  const headKind = rng.int(0, 5); // twin-mound, cyclops, round, snout, cap-head, tv-head
  const topperKind = rng.int(0, 7); // horns, ears, antennae, sprout, mush-cap, halo, crown, mohawk
  const backKind = rng.int(0, 4); // wings, pack, spikes, tail, ring
  const weaponKind = rng.int(0, 5); // club, staff, blade, blaster, flower/bell, claws
  const gaitPool: readonly ('biped' | 'waddle' | 'quadruped' | 'spider' | 'hover')[] =
    bodyKind === 4 ? ['hover', 'biped'] : ['biped', 'waddle', 'quadruped', 'spider', 'hover'];
  const gait = rng.pick(gaitPool);

  const sc = elite ? 1.24 : rng.range(0.86, 1.12);
  const voiceSfx = rng.pick(SOUNDS_BY_STYLE);
  const voicePitch = f(rng.range(0.78, 1.38));

  // Stats tuned for fun, crisp exploration pacing
  const baseHp = elite ? rng.int(260, 320) : disposition === 'enemy' ? rng.int(115, 175) : rng.int(145, 205);
  const speed = f(elite ? rng.range(4.4, 5.2) : rng.range(4.0, 5.8));
  const poise = elite ? 105 : rng.int(50, 82);
  const armor = elite ? 11 : rng.int(2, 8);
  const radius = f(0.58 * sc);
  const mass = Math.round(52 * sc);

  const meleeDmg = elite ? 28 : disposition === 'enemy' ? rng.int(13, 21) : rng.int(16, 23);
  const rangedDmg = elite ? 20 : rng.int(11, 17);
  const projSpeed = f(rng.range(14.5, 19.5));
  const projKind = rng.int(0, 3); // orb, disc, crystal, spore

  const meleeName = rng.pick(MELEE_NAMES);
  const rangedName = rng.pick(RANGED_NAMES);
  const dashName = rng.pick(DASH_NAMES);
  const emoteName = rng.pick(EMOTE_NAMES);

  // ── Body Form Geometry ──
  const torsoY = gait === 'hover' ? 0.96 * sc : gait === 'quadruped' ? 0.62 * sc : 0.74 * sc;
  const rx = (bodyKind === 2 ? 0.38 : 0.44) * sc;
  const ry = (bodyKind === 3 ? 0.46 : 0.39) * sc;
  const rz = (gait === 'quadruped' ? 0.56 : 0.39) * sc;
  const neckY = torsoY + ry * 0.92;
  const neckZ = gait === 'quadruped' ? rz * 0.62 : 0.02;

  let torsoForm = '';
  if (bodyKind === 0) {
    torsoForm = `
              (paint body   (at [0 ${f(torsoY)} 0] (ellipsoid [${f(rx)} ${f(ry)} ${f(rz)}])))
              (paint belly  (at [0 ${f(torsoY - 0.04 * sc)} ${f(rz * 0.50)}] (ellipsoid [${f(rx * 0.72)} ${f(ry * 0.72)} ${f(rz * 0.62)}])))
              (paint accent (at [0 ${f(torsoY - ry * 0.50)} 0] (torus {:major ${f(rx * 0.88)} :minor ${f(0.042 * sc)}})))`;
  } else if (bodyKind === 1) {
    torsoForm = `
              (paint body   (at [0 ${f(torsoY)} 0] (cylinder {:r ${f(rx * 0.94)} :h ${f(ry * 1.85)} :round ${f(0.11 * sc)}})))
              (paint metal  (at [0 ${f(torsoY + ry * 0.42)} 0] (torus {:major ${f(rx * 0.92)} :minor ${f(0.04 * sc)}})))
              (paint metal  (at [0 ${f(torsoY - ry * 0.42)} 0] (torus {:major ${f(rx * 0.92)} :minor ${f(0.04 * sc)}})))
              (paint glow   (at [0 ${f(torsoY)} ${f(rx * 0.92)}] (sphere ${f(0.12 * sc)})))`;
  } else if (bodyKind === 2) {
    torsoForm = `
              (paint body   (at [0 ${f(torsoY)} 0] (box [${f(rx * 2.0)} ${f(ry * 1.95)} ${f(rz * 1.85)}] {:round ${f(0.12 * sc)}})))
              (paint belly  (at [0 ${f(torsoY)} ${f(rz * 0.90)}] (box [${f(rx * 1.25)} ${f(ry * 1.05)} ${f(0.12 * sc)}] {:round ${f(0.04 * sc)}})))
              (paint accent (at [0 ${f(torsoY - ry * 0.65)} ${f(rz * 0.92)}] (box [${f(rx * 0.55)} ${f(0.11 * sc)} ${f(0.10 * sc)}] {:round ${f(0.03 * sc)}})))`;
  } else if (bodyKind === 3) {
    torsoForm = `
              (paint body
                (smooth-union ${f(0.12 * sc)}
                  (at [0 ${f(torsoY - 0.10 * sc)} 0] (ellipsoid [${f(rx * 1.08)} ${f(ry * 0.78)} ${f(rz * 1.04)}]))
                  (at [0 ${f(torsoY + 0.16 * sc)} 0] (ellipsoid [${f(rx * 0.80)} ${f(ry * 0.72)} ${f(rz * 0.80)}]))))
              (paint belly (at [0 ${f(torsoY - 0.08 * sc)} ${f(rz * 0.58)}] (ellipsoid [${f(rx * 0.68)} ${f(ry * 0.58)} ${f(rz * 0.52)}])))`;
  } else if (bodyKind === 4) {
    torsoForm = `
              (paint body   (at [0 ${f(torsoY)} 0] (prism {:sides 6 :r ${f(rx * 0.96)} :h ${f(ry * 1.75)}})))
              (paint glow   (at [0 ${f(torsoY)} ${f(rx * 0.84)}] (sphere ${f(0.14 * sc)})))
              (paint metal  (at [0 ${f(torsoY - ry * 0.86)} 0] (rot [180 0 0] (cone {:r ${f(rx * 0.72)} :h ${f(0.34 * sc)}}))))`;
  } else {
    torsoForm = `
              (paint body   (at [0 ${f(torsoY)} 0] (ellipsoid [${f(rx * 1.04)} ${f(ry * 0.92)} ${f(rz * 1.05)}])))
              (paint accent (at [0 ${f(torsoY + 0.08 * sc)} ${f(-rz * 0.25)}] (ellipsoid [${f(rx * 1.02)} ${f(ry * 0.88)} ${f(rz * 0.88)}])))
              (paint belly  (at [0 ${f(torsoY - 0.04 * sc)} ${f(rz * 0.58)}] (ellipsoid [${f(rx * 0.72)} ${f(ry * 0.64)} ${f(rz * 0.50)}])))`;
  }

  // ── Head Form Geometry (eyes mathematically flush with front face!) ──
  const hr = 0.36 * sc;
  const lid = disposition === 'enemy' ? '0.28' : disposition === 'neutral' ? '0.14' : '0.0';
  const lidTilt = disposition === 'enemy' ? '18' : '0';
  const cheekColor = disposition === 'friendly' ? 'accent' : 'belly';
  let headForm = '';
  let topY = hr * 1.65;

  if (headKind === 0) {
    topY = 0.54 * sc;
    headForm = `
              (paint body
                (smooth-union ${f(0.10 * sc)}
                  (at [0 ${f(0.22 * sc)} 0] (ellipsoid [${f(0.46 * sc)} ${f(0.30 * sc)} ${f(0.38 * sc)}]))
                  (mirror :x (at [${f(0.21 * sc)} ${f(0.46 * sc)} ${f(0.08 * sc)}] (sphere ${f(0.17 * sc)})))))
              (mirror :x (at [${f(0.21 * sc)} ${f(0.47 * sc)} ${f(0.20 * sc)}]
                (eye {:r ${f(0.125 * sc)} :pupil 0.46 :lid ${lid} :lid-tilt ${lidTilt} :lid-color (rgb "${pal.body}")})))
              (paint dark (at [0 ${f(0.14 * sc)} ${f(0.36 * sc)}] (ellipsoid [${f(0.22 * sc)} ${f(0.06 * sc)} ${f(0.06 * sc)}])))`;
  } else if (headKind === 1) {
    topY = 0.56 * sc;
    headForm = `
              (paint body  (at [0 ${f(0.28 * sc)} 0] (sphere ${f(0.35 * sc)})))
              (paint metal (at [0 ${f(0.30 * sc)} ${f(0.30 * sc)}] (rot [90 0 0] (torus {:major ${f(0.19 * sc)} :minor ${f(0.042 * sc)}}))))
              (at [0 ${f(0.30 * sc)} ${f(0.30 * sc)}]
                (eye {:r ${f(0.17 * sc)} :pupil 0.44 :lid ${lid} :lid-color (rgb "${pal.accent}")}))
              (paint accent (at [0 ${f(0.08 * sc)} ${f(0.31 * sc)}] (ellipsoid [${f(0.14 * sc)} ${f(0.045 * sc)} ${f(0.045 * sc)}])))`;
  } else if (headKind === 2) {
    topY = 0.56 * sc;
    headForm = `
              (paint body (at [0 ${f(0.26 * sc)} 0] (ellipsoid [${f(0.41 * sc)} ${f(0.34 * sc)} ${f(0.36 * sc)}])))
              (mirror :x (at [${f(0.17 * sc)} ${f(0.30 * sc)} ${f(0.31 * sc)}]
                (eye {:r ${f(0.115 * sc)} :pupil 0.48 :lid ${lid} :lid-tilt ${lidTilt} :lid-color (rgb "${pal.body}")})))
              (mirror :x (paint ${cheekColor} (at [${f(0.27 * sc)} ${f(0.18 * sc)} ${f(0.26 * sc)}] (sphere ${f(0.065 * sc)}))))
              (paint dark (at [0 ${f(0.15 * sc)} ${f(0.35 * sc)}] (ellipsoid [${f(0.13 * sc)} ${f(0.045 * sc)} ${f(0.04 * sc)}])))`;
  } else if (headKind === 3) {
    topY = 0.54 * sc;
    headForm = `
              (paint body
                (smooth-union ${f(0.09 * sc)}
                  (at [0 ${f(0.26 * sc)} 0] (ellipsoid [${f(0.37 * sc)} ${f(0.31 * sc)} ${f(0.35 * sc)}]))
                  (at [0 ${f(0.18 * sc)} ${f(0.30 * sc)}] (ellipsoid [${f(0.21 * sc)} ${f(0.15 * sc)} ${f(0.21 * sc)}]))))
              (paint dark (at [0 ${f(0.22 * sc)} ${f(0.49 * sc)}] (ellipsoid [${f(0.08 * sc)} ${f(0.055 * sc)} ${f(0.045 * sc)}])))
              (mirror :x (at [${f(0.17 * sc)} ${f(0.34 * sc)} ${f(0.29 * sc)}]
                (eye {:r ${f(0.105 * sc)} :pupil 0.48 :lid ${lid} :lid-tilt ${lidTilt} :lid-color (rgb "${pal.body}")})))`;
  } else if (headKind === 4) {
    topY = 0.70 * sc;
    headForm = `
              (paint belly  (at [0 ${f(0.24 * sc)} 0] (cylinder {:r ${f(0.30 * sc)} :h ${f(0.40 * sc)} :round ${f(0.09 * sc)}})))
              (paint accent (at [0 ${f(0.51 * sc)} 0] (ellipsoid [${f(0.55 * sc)} ${f(0.24 * sc)} ${f(0.53 * sc)}])))
              (paint belly  (radial 5 (at [${f(0.33 * sc)} ${f(0.59 * sc)} 0] (sphere ${f(0.085 * sc)}))))
              (mirror :x (at [${f(0.13 * sc)} ${f(0.23 * sc)} ${f(0.28 * sc)}]
                (eye {:r ${f(0.098 * sc)} :pupil 0.50 :lid ${lid} :lid-tilt ${lidTilt} :lid-color (rgb "${pal.belly}")})))`;
  } else {
    topY = 0.58 * sc;
    headForm = `
              (paint body  (at [0 ${f(0.28 * sc)} 0] (box [${f(0.72 * sc)} ${f(0.54 * sc)} ${f(0.56 * sc)}] {:round ${f(0.10 * sc)}})))
              (paint dark  (at [0 ${f(0.28 * sc)} ${f(0.26 * sc)}] (box [${f(0.54 * sc)} ${f(0.36 * sc)} ${f(0.08 * sc)}] {:round ${f(0.04 * sc)}})))
              (mirror :x (paint glow (at [${f(0.14 * sc)} ${f(0.30 * sc)} ${f(0.30 * sc)}] (sphere ${f(0.082 * sc)}))))
              (paint glow  (at [0 ${f(0.18 * sc)} ${f(0.30 * sc)}] (box [${f(0.20 * sc)} ${f(0.045 * sc)} ${f(0.03 * sc)}] {:round 0.01})))`;
  }

  // ── Head Topper / Ornament ──
  let headChildJoint = '';
  let topperInHead = '';
  if (topperKind === 0) {
    topperInHead = `
              (mirror :x (paint belly (at [${f(0.24 * sc)} ${f(topY - 0.04 * sc)} 0] (rot [10 0 -24] (cone {:r ${f(0.10 * sc)} :h ${f(0.42 * sc)}})))))`;
  } else if (topperKind === 1) {
    headChildJoint = `
          (joint :ear-l {:at [${f(0.22 * sc)} ${f(topY - 0.04 * sc)} 0] :role :ear :side :left :phase 0.0}
            (part :${prefix}-el {:form (paint body (rot [-10 0 -18] (tapered-capsule {:from [0 0 0] :to [${f(0.10 * sc)} ${f(0.38 * sc)} 0] :r1 ${f(0.10 * sc)} :r2 ${f(0.045 * sc)}})))}))
          (joint :ear-r {:at [${f(-0.22 * sc)} ${f(topY - 0.04 * sc)} 0] :role :ear :side :right :phase 0.5}
            (part :${prefix}-er {:form (paint body (rot [-10 0 18] (tapered-capsule {:from [0 0 0] :to [${f(-0.10 * sc)} ${f(0.38 * sc)} 0] :r1 ${f(0.10 * sc)} :r2 ${f(0.045 * sc)}})))}))`;
  } else if (topperKind === 2) {
    headChildJoint = `
          (joint :ant {:at [0 ${f(topY)} 0] :role :antenna :side :center :phase 0.0}
            (part :${prefix}-ant {:form (union
              (paint metal (capsule {:from [0 0 0] :to [0 ${f(0.34 * sc)} ${f(0.08 * sc)}] :r ${f(0.032 * sc)}}))
              (paint glow  (at [0 ${f(0.38 * sc)} ${f(0.10 * sc)}] (sphere ${f(0.095 * sc)}))))}))`;
  } else if (topperKind === 3) {
    topperInHead = `
              (paint accent (at [0 ${f(topY)} 0] (cylinder {:r ${f(0.035 * sc)} :h ${f(0.24 * sc)}})))
              (mirror :x (paint accent (at [${f(0.14 * sc)} ${f(topY + 0.14 * sc)} 0] (rot [0 0 -28] (ellipsoid [${f(0.14 * sc)} ${f(0.06 * sc)} ${f(0.08 * sc)}])))))`;
  } else if (topperKind === 4 && headKind !== 4) {
    topperInHead = `
              (paint accent (at [0 ${f(topY - 0.04 * sc)} 0] (cone {:r ${f(0.42 * sc)} :h ${f(0.44 * sc)}})))
              (paint metal  (at [0 ${f(topY - 0.04 * sc)} 0] (torus {:major ${f(0.38 * sc)} :minor ${f(0.04 * sc)}})))`;
  } else if (topperKind === 5) {
    topperInHead = `
              (paint glow (at [0 ${f(topY + 0.18 * sc)} 0] (torus {:major ${f(0.24 * sc)} :minor ${f(0.04 * sc)}})))`;
  } else if (topperKind === 6) {
    topperInHead = `
              (paint metal (at [0 ${f(topY + 0.02 * sc)} 0] (cylinder {:r ${f(0.22 * sc)} :h ${f(0.14 * sc)} :round 0.02})))
              (paint metal (radial 5 (at [${f(0.16 * sc)} ${f(topY + 0.08 * sc)} 0] (cone {:r ${f(0.055 * sc)} :h ${f(0.18 * sc)}}))))`;
  } else {
    topperInHead = `
              (paint accent (at [0 ${f(topY + 0.02 * sc)} ${f(-0.04 * sc)}] (box [${f(0.10 * sc)} ${f(0.26 * sc)} ${f(0.48 * sc)}] {:round ${f(0.04 * sc)}})))`;
  }

  // ── Back Accessory ──
  let backJoint = '';
  if (backKind === 0) {
    backJoint = `
     (joint :wing-l {:at [${f(rx * 0.72)} ${f(torsoY + 0.16 * sc)} ${f(-rz * 0.65)}] :role :wing :side :left :phase 0.0}
       (part :${prefix}-wl {:form (paint accent (at [${f(0.26 * sc)} ${f(0.10 * sc)} ${f(-0.08 * sc)}] (rot [0 -16 -18] (ellipsoid [${f(0.28 * sc)} ${f(0.22 * sc)} ${f(0.06 * sc)}]))))}))
     (joint :wing-r {:at [${f(-rx * 0.72)} ${f(torsoY + 0.16 * sc)} ${f(-rz * 0.65)}] :role :wing :side :right :phase 0.5}
       (part :${prefix}-wr {:form (paint accent (at [${f(-0.26 * sc)} ${f(0.10 * sc)} ${f(-0.08 * sc)}] (rot [0 16 18] (ellipsoid [${f(0.28 * sc)} ${f(0.22 * sc)} ${f(0.06 * sc)}]))))}))`;
  } else if (backKind === 1) {
    backJoint = `
     (joint :pack {:at [0 ${f(torsoY + 0.04 * sc)} ${f(-rz * 0.96)}] :role :prop :side :center}
       (part :${prefix}-pk {:form (union
         (paint accent (box [${f(0.42 * sc)} ${f(0.44 * sc)} ${f(0.24 * sc)}] {:round ${f(0.07 * sc)}}))
         (paint metal  (at [0 ${f(0.12 * sc)} ${f(-0.11 * sc)}] (box [${f(0.20 * sc)} ${f(0.10 * sc)} ${f(0.06 * sc)}] {:round 0.02}))))}))`;
  } else if (backKind === 2) {
    backJoint = `
     (joint :tail {:at [0 ${f(torsoY - 0.16 * sc)} ${f(-rz * 0.88)}] :role :tail :phase 0.25}
       (part :${prefix}-tl {:form (union
         (paint body (tapered-capsule {:from [0 0 0] :to [0 ${f(0.14 * sc)} ${f(-0.52 * sc)}] :r1 ${f(0.11 * sc)} :r2 ${f(0.05 * sc)}}))
         (paint glow (at [0 ${f(0.18 * sc)} ${f(-0.56 * sc)}] (sphere ${f(0.11 * sc)}))))}))`;
  } else if (backKind === 3) {
    torsoForm += `
              (paint accent (at [0 ${f(torsoY + 0.16 * sc)} ${f(-rz * 0.88)}] (rot [-60 0 0] (cone {:r ${f(0.11 * sc)} :h ${f(0.28 * sc)}}))))
              (paint accent (at [0 ${f(torsoY - 0.06 * sc)} ${f(-rz * 0.92)}] (rot [-82 0 0] (cone {:r ${f(0.10 * sc)} :h ${f(0.25 * sc)}}))))`;
  } else {
    torsoForm += `
              (paint metal (at [0 ${f(torsoY + 0.10 * sc)} ${f(-rz * 0.98)}] (rot [90 0 0] (torus {:major ${f(0.26 * sc)} :minor ${f(0.04 * sc)}}))))`;
  }

  // ── Held Weapon / Prop on Right Arm (angled outward for 3/4 readability!) ──
  let propForm = '';
  if (weaponKind === 0) {
    propForm = `
                  (at [${f(-0.22 * sc)} ${f(-0.14 * sc)} ${f(0.22 * sc)}]
                    (rot [22 0 30]
                      (union
                        (paint metal  (cylinder {:r ${f(0.042 * sc)} :h ${f(0.68 * sc)} :round 0.015}))
                        (paint accent (at [0 ${f(0.36 * sc)} 0] (box [${f(0.26 * sc)} ${f(0.22 * sc)} ${f(0.22 * sc)}] {:round ${f(0.05 * sc)}}))))))`;
  } else if (weaponKind === 1) {
    propForm = `
                  (at [${f(-0.22 * sc)} ${f(-0.12 * sc)} ${f(0.22 * sc)}]
                    (rot [18 0 26]
                      (union
                        (paint metal (cylinder {:r ${f(0.04 * sc)} :h ${f(0.84 * sc)} :round 0.015}))
                        (paint glow  (at [0 ${f(0.46 * sc)} 0] (sphere ${f(0.15 * sc)}))))))`;
  } else if (weaponKind === 2) {
    propForm = `
                  (at [${f(-0.22 * sc)} ${f(-0.14 * sc)} ${f(0.24 * sc)}]
                    (rot [35 0 28]
                      (union
                        (paint metal  (cylinder {:r ${f(0.045 * sc)} :h ${f(0.32 * sc)} :round 0.015}))
                        (paint accent (at [0 ${f(0.14 * sc)} 0] (box [${f(0.22 * sc)} ${f(0.06 * sc)} ${f(0.08 * sc)}] {:round 0.02})))
                        (paint belly  (at [0 ${f(0.42 * sc)} 0] (box [${f(0.11 * sc)} ${f(0.52 * sc)} ${f(0.045 * sc)}] {:round 0.02}))))))`;
  } else if (weaponKind === 3) {
    propForm = `
                  (at [${f(-0.22 * sc)} ${f(-0.20 * sc)} ${f(0.26 * sc)}]
                    (rot [80 0 18]
                      (union
                        (paint metal (cylinder {:r ${f(0.10 * sc)} :h ${f(0.36 * sc)} :round 0.03}))
                        (paint glow  (at [0 ${f(0.19 * sc)} 0] (sphere ${f(0.095 * sc)}))))))`;
  } else if (weaponKind === 4 || disposition === 'friendly') {
    propForm = `
                  (at [${f(-0.22 * sc)} ${f(-0.12 * sc)} ${f(0.22 * sc)}]
                    (rot [20 0 28]
                      (union
                        (paint accent (cylinder {:r ${f(0.035 * sc)} :h ${f(0.58 * sc)} :round 0.01}))
                        (paint glow   (at [0 ${f(0.34 * sc)} 0] (sphere ${f(0.10 * sc)})))
                        (paint belly  (at [0 ${f(0.34 * sc)} 0] (radial 5 (at [${f(0.12 * sc)} 0 0] (sphere ${f(0.065 * sc)}))))))))`;
  } else {
    propForm = `
                  (paint belly (at [${f(-0.20 * sc)} ${f(-0.28 * sc)} ${f(0.28 * sc)}] (rot [122 0 0] (cone {:r ${f(0.07 * sc)} :h ${f(0.28 * sc)}}))))
                  (paint belly (at [${f(-0.10 * sc)} ${f(-0.28 * sc)} ${f(0.29 * sc)}] (rot [122 10 0] (cone {:r ${f(0.065 * sc)} :h ${f(0.26 * sc)}}))))`;
  }

  // ── Arms & Legs matching gait ──
  const armJoints =
    gait === 'quadruped'
      ? ''
      : `
     (joint :arm-right {:at [${f(-rx * 0.98)} ${f(torsoY + 0.12 * sc)} ${f(0.04 * sc)}] :role :arm-right :side :right :phase 0.5}
       (part :${prefix}-ar
         {:form (union
                  (paint body   (capsule {:from [0 0 0] :to [${f(-0.18 * sc)} ${f(-0.22 * sc)} ${f(0.16 * sc)}] :r ${f(0.095 * sc)}}))
                  (paint accent (at [${f(-0.20 * sc)} ${f(-0.24 * sc)} ${f(0.19 * sc)}] (sphere ${f(0.115 * sc)})))${propForm})}))
     (joint :arm-left {:at [${f(rx * 0.98)} ${f(torsoY + 0.12 * sc)} ${f(0.04 * sc)}] :role :arm-left :side :left :phase 0.0}
       (part :${prefix}-al
         {:form (union
                  (paint body   (capsule {:from [0 0 0] :to [${f(0.18 * sc)} ${f(-0.22 * sc)} ${f(0.14 * sc)}] :r ${f(0.095 * sc)}}))
                  (paint accent (at [${f(0.20 * sc)} ${f(-0.24 * sc)} ${f(0.17 * sc)}] (sphere ${f(0.115 * sc)}))))}))`;

  let legJoints = '';
  if (gait === 'quadruped') {
    const lx = f(rx * 0.62);
    const ly = f(0.38 * sc);
    const lz = f(rz * 0.58);
    legJoints = `
     (joint :leg-fl {:at [${lx} ${ly} ${lz}] :role :leg :side :left :phase 0.0}
       (part :${prefix}-fl {:form (union (paint body (capsule {:from [0 0 0] :to [0 ${f(-0.28 * sc)} 0] :r ${f(0.105 * sc)}})) (paint accent (at [0 ${f(-0.32 * sc)} ${f(0.05 * sc)}] (sphere ${f(0.12 * sc)}))))}))
     (joint :leg-fr {:at [-${lx} ${ly} ${lz}] :role :leg :side :right :phase 0.5}
       (part :${prefix}-fr {:form (union (paint body (capsule {:from [0 0 0] :to [0 ${f(-0.28 * sc)} 0] :r ${f(0.105 * sc)}})) (paint accent (at [0 ${f(-0.32 * sc)} ${f(0.05 * sc)}] (sphere ${f(0.12 * sc)}))))}))
     (joint :leg-bl {:at [${lx} ${ly} -${lz}] :role :leg :side :left :phase 0.25}
       (part :${prefix}-bl {:form (union (paint body (capsule {:from [0 0 0] :to [0 ${f(-0.28 * sc)} 0] :r ${f(0.105 * sc)}})) (paint accent (at [0 ${f(-0.32 * sc)} ${f(0.05 * sc)}] (sphere ${f(0.12 * sc)}))))}))
     (joint :leg-br {:at [-${lx} ${ly} -${lz}] :role :leg :side :right :phase 0.75}
       (part :${prefix}-br {:form (union (paint body (capsule {:from [0 0 0] :to [0 ${f(-0.28 * sc)} 0] :r ${f(0.105 * sc)}})) (paint accent (at [0 ${f(-0.32 * sc)} ${f(0.05 * sc)}] (sphere ${f(0.12 * sc)}))))}))`;
  } else if (gait === 'spider') {
    const sy = f(torsoY - 0.16 * sc);
    const zs = [-0.26 * sc, 0, 0.26 * sc];
    const parts: string[] = [];
    for (let i = 0; i < 3; i++) {
      const phL = ((i * 0.33) % 1).toFixed(2);
      const phR = (((i * 0.33) + 0.5) % 1).toFixed(2);
      parts.push(
        `     (joint :sp-l${i} {:at [${f(rx * 0.80)} ${sy} ${f(zs[i])}] :role :leg :side :left :phase ${phL}}
       (part :${prefix}-sl${i} {:form (paint metal (tapered-capsule {:from [0 0 0] :to [${f(0.36 * sc)} ${f(-0.48 * sc)} ${f(zs[i] * 0.4)}] :r1 ${f(0.075 * sc)} :r2 ${f(0.04 * sc)}}))}))`,
        `     (joint :sp-r${i} {:at [${f(-rx * 0.80)} ${sy} ${f(zs[i])}] :role :leg :side :right :phase ${phR}}
       (part :${prefix}-sr${i} {:form (paint metal (tapered-capsule {:from [0 0 0] :to [${f(-0.36 * sc)} ${f(-0.48 * sc)} ${f(zs[i] * 0.4)}] :r1 ${f(0.075 * sc)} :r2 ${f(0.04 * sc)}}))}))`,
      );
    }
    legJoints = '\n' + parts.join('\n');
  } else if (gait === 'hover') {
    legJoints = `
     (joint :thruster {:at [0 ${f(torsoY - ry * 0.96)} 0] :role :tail :phase 0.0}
       (part :${prefix}-hv {:form (union
         (paint metal (cylinder {:r ${f(0.22 * sc)} :h ${f(0.12 * sc)} :round 0.02}))
         (paint glow  (at [0 ${f(-0.14 * sc)} 0] (sphere ${f(0.14 * sc)}))))}))`;
  } else {
    legJoints = `
     (joint :leg-left {:at [${f(0.22 * sc)} ${f(0.40 * sc)} 0] :role :leg :side :left :phase 0.0}
       (part :${prefix}-ll {:form (union
         (paint body   (tapered-capsule {:from [0 0 0] :to [${f(0.04 * sc)} ${f(-0.27 * sc)} 0] :r1 ${f(0.13 * sc)} :r2 ${f(0.10 * sc)}}))
         (paint accent (at [${f(0.05 * sc)} ${f(-0.32 * sc)} ${f(0.08 * sc)}] (ellipsoid [${f(0.16 * sc)} ${f(0.105 * sc)} ${f(0.22 * sc)}]))))}))
     (joint :leg-right {:at [${f(-0.22 * sc)} ${f(0.40 * sc)} 0] :role :leg :side :right :phase 0.5}
       (part :${prefix}-lr {:form (union
         (paint body   (tapered-capsule {:from [0 0 0] :to [${f(-0.04 * sc)} ${f(-0.27 * sc)} 0] :r1 ${f(0.13 * sc)} :r2 ${f(0.10 * sc)}}))
         (paint accent (at [${f(-0.05 * sc)} ${f(-0.32 * sc)} ${f(0.08 * sc)}] (ellipsoid [${f(0.16 * sc)} ${f(0.105 * sc)} ${f(0.22 * sc)}]))))}))`;
  }

  // ── Projectile Geometry ──
  const projForm =
    projKind === 0
      ? `(paint glow (sphere 0.21))`
      : projKind === 1
        ? `(union (paint accent (cylinder {:r 0.25 :h 0.08 :round 0.02})) (paint glow (sphere 0.11)))`
        : projKind === 2
          ? `(paint glow (prism {:sides 5 :r 0.20 :h 0.34}))`
          : `(union (paint glow (sphere 0.19)) (paint metal (rot [90 0 0] (torus {:major 0.22 :minor 0.035}))))`;

  const aggroRange = disposition === 'enemy' ? (elite ? 18 : 13.5) : 15;
  const safeGreeting = greeting.replace(/"/g, '\\"');
  const staggerLine =
    disposition === 'friendly' ? 'WHOA, DIZZY!' : disposition === 'neutral' ? 'EEK! STOP!' : 'OOF... NOT DONE!';
  const deathLine =
    disposition === 'friendly' ? 'NEED A NAP...' : disposition === 'neutral' ? 'squeak...' : 'RETREATING...!';

  const source = `(ns workshop.wild-${hashSlug})

;; Procedurally generated ${biome} ${disposition} — ${name} (${title})
;; Seed: ${seed >>> 0} • Live-edit any hex, shape, stat, or brain line!

(def body   {:color (rgb "${pal.body}") :shade (rgb "${pal.shade}") :ink (rgb "${pal.ink}") :rim 0.46})
(def belly  {:color (rgb "${pal.belly}") :ink (rgb "${pal.ink}")})
(def accent {:color (rgb "${pal.accent}") :ink (rgb "${pal.accentInk}") :rim 0.38})
(def metal  {:color (rgb "${pal.metal}") :ink (rgb "#242c3b") :metallic 0.55})
(def glow   {:color (rgb "${pal.glow}") :ink (rgb "${pal.accentInk}") :emissive (rgb "${pal.glow}") :emissive-strength 0.45})
(def dark   {:color (rgb "#222838") :ink (rgb "#0c0f17")})

(defprojectile :proj/${prefix}-shot
  {:form ${projForm}
   :radius 0.24 :speed ${projSpeed} :gravity 0.35 :homing ${elite ? '32' : '0'} :lifetime 2.2
   :damage ${rangedDmg} :poise-damage ${Math.round(rangedDmg * 0.8)} :knockback 4.8
   :color (rgb "${pal.glow}")})

(defability :ability/${prefix}-melee
  {:name "${meleeName}" :verb :melee :style :swing
   :move-policy :slow :move-speed-mult 0.6 :cooldown 0.62 :range [0 3.2]
   :stages
   [{:name :windup :kind :telegraph :duration 0.14
     :on-start (fn [{:keys [self]}] [[:sound/play :sound/wrench-swing {:at (:pos self) :pitch ${voicePitch} :gain 0.55}]])}
    {:name :hit :kind :active :duration 0.16 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 (let [hit (v+ (:pos self) (vrot-y [0 0.9 1.4] (:yaw self)))]
                   [[:damage/cone {:range 3.1 :angle 115 :amount ${meleeDmg} :poise ${Math.round(meleeDmg * 1.1)} :knockback 7.2}]
                    [:fx/emit :burst {:at hit :count 7 :color (rgb "${pal.glow}")}]
                    [:sound/play ${voiceSfx} {:at hit :pitch ${voicePitch} :gain 0.5}]]))}
    {:name :recover :kind :recovery :duration 0.20}]})

(defability :ability/${prefix}-ranged
  {:name "${rangedName}" :verb :ranged :style :shoot
   :move-policy :free :cooldown 1.35 :range [0 18.0]
   :stages
   [{:name :aim :kind :telegraph :duration 0.12}
    {:name :fire :kind :active :duration 0.14
     :on-start (fn [{:keys [self state]}]
                 (let [origin (v+ (:pos self) (vrot-y [0 1.05 0.55] (:yaw self)))
                       angles (if (= (:phase state) 2) [-12 12] [0])]
                   (conj
                     (vec (for [a angles]
                            [:projectile/fire :proj/${prefix}-shot {:at origin :dir (vrot-y [0 0 1] (+ (:yaw self) a))}]))
                     [:sound/play :sound/bolt-toss {:at origin :pitch ${voicePitch} :gain 0.55}])))}
    {:name :recover :kind :recovery :duration 0.16}]})

(defability :ability/${prefix}-dash
  {:name "${dashName}" :verb :dash :style :dodge
   :move-policy :free :interruptible false :cooldown 1.45 :range [0 4.5]
   :stages
   [{:name :zip :kind :active :duration 0.22 :lock-facing true
     :on-start (fn [{:keys [self]}]
                 [[:sound/play :sound/dash-whoosh {:at (:pos self) :pitch ${voicePitch} :gain 0.5}]
                  [:fx/emit :burst {:at (:pos self) :count 6 :color (rgb "${pal.body}")}]])}
    {:name :recover :kind :recovery :duration 0.10}]})

(defability :ability/${prefix}-emote
  {:name "${emoteName}" :verb :emote :style :taunt
   :move-policy :slow :cooldown 2.2 :range [0 3.0]
   :stages
   [{:name :cheer :kind :active :duration 0.50
     :on-start (fn [{:keys [self]}]
                 [[:say "${safeGreeting}" :duration 2.2]
                  [:sound/play ${voiceSfx} {:at (:pos self) :pitch ${voicePitch} :gain 0.65}]
                  [:fx/emit :shockwave {:at (:pos self) :radius 3.2 :color (rgb "${pal.glow}")}]])}]})

(defbeing :${id}
  {:name "${name}"
   :tags #{:wild :${biome} :${disposition}${elite ? ' :boss' : ''}}
   :stats {:hp ${baseHp} :poise ${poise} :armor ${armor} :speed ${speed} :run-mult 1.42 :turn-rate 500 :jump-speed 9.2 :radius ${radius} :mass ${mass}}
   :locomotion {:gait :${gait} :stride 1.95 :step-height 0.26 :waddle ${gait === 'waddle' ? '0.62' : '0.32'}}
   :senses {:vision-range ${aggroRange} :aggro-radius ${aggroRange}}
   :abilities [:ability/${prefix}-melee :ability/${prefix}-ranged :ability/${prefix}-dash :ability/${prefix}-emote]
   :state {:phase 1}

   :body
   (part :torso
     {:role :torso :mass 26
      :form (union${torsoForm})}

     (joint :neck {:at [0 ${f(neckY)} ${f(neckZ)}] :role :head}
       (part :head
         {:role :head :mass 15
          :form (union${headForm}${topperInHead})}${headChildJoint}))${backJoint}${armJoints}${legJoints})

   :brain
   {:initial :combat :tick-rate 7
    :states
    {:combat
     {:tick
      (fn [{:keys [self state target]}]
        (when (some? target)
          (cond
            (and (= (:phase state) 1) (< (:hp-ratio self) 0.48))
            [[:state/assoc :phase 2]
             [:say "${safeGreeting}" :duration 2.0]
             [:sound/play ${voiceSfx} {:at (:pos self) :pitch ${voicePitch} :gain 0.65}]
             [:fx/emit :shockwave {:at (:pos self) :radius 3.8 :color (rgb "${pal.glow}")}]
             [:buff/apply (:id self) {:stat :speed :mult 1.22 :duration 999}]]
            (<= (:dist target) 3.0)
            [[:face (:pos target)] [:cast :ability/${prefix}-melee {:target (:pos target)}]]
            (and (>= (:dist target) 4.6) (<= (:dist target) 15.0) (rng/chance 0.30))
            [[:face (:pos target)] [:cast :ability/${prefix}-ranged {:target (:pos target)}]]
            :else
            [[:move/toward (:pos target) :speed 0.96 :stop-dist 2.3]])))}}
    :on {:stagger (fn [_] [[:say "${staggerLine}" :duration 1.6]])
         :death   (fn [{:keys [self]}] [[:say "${deathLine}" :duration 2.0]
                                        [:sound/play ${voiceSfx} {:at (:pos self) :pitch 0.65 :gain 0.6}]])}}})
`;

  return {
    id,
    prefix,
    name,
    title,
    biome,
    disposition,
    gait,
    color: pal.body,
    greeting,
    source,
  };
}
