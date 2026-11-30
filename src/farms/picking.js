// What's picked, and what you have of it. No three.js, and no game: the tests
// read it.
//
//   Picker    the fruit on a farm, ripe or picked: which is nearest your hand,
//             picking it, and growing it back after a while
//   Basket    what you've picked and what you've been given to eat
//
// A Picker is handed a farm's items (grounds.js: { kind, x, y, z, ... }, in
// the farm's frame) and `show(item, picked)` to say what a picked one looks
// like; it keeps them in a grid so that finding the nearest to your hand costs
// the few round it, not all of them.

const CELL = 3; // m
export const REGROW = 420; // s a picked fruit takes to grow back
export const REGROW_SOME = 0.5; // s between looks at what's due to grow back

export class Picker {
  constructor(items, show = () => {}) {
    this.items = items;
    this.show = show;
    this.grid = new Map();
    for (const it of items) {
      const k = this._key(Math.floor(it.x / CELL), Math.floor(it.z / CELL));
      let cell = this.grid.get(k);
      if (!cell) this.grid.set(k, (cell = []));
      cell.push(it);
    }
    this.gone = []; // the picked, oldest first, with when they were
    this.clock = 0;
    this._look = 0;
  }

  _key(i, j) {
    return `${i},${j}`;
  }

  // The ripe fruit nearest (x, y, z) within `reach` m, of these kinds (any, if
  // none are named), or null.
  nearest(x, y, z, reach, kinds = null) {
    const i0 = Math.floor((x - reach) / CELL);
    const i1 = Math.floor((x + reach) / CELL);
    const j0 = Math.floor((z - reach) / CELL);
    const j1 = Math.floor((z + reach) / CELL);
    let best = null;
    let bestD = reach;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cell = this.grid.get(this._key(i, j));
        if (!cell) continue;
        for (const it of cell) {
          if (it.picked || (kinds && !kinds.includes(it.kind))) continue;
          const d = Math.hypot(it.x - x, it.y - y, it.z - z);
          if (d < bestD) {
            bestD = d;
            best = it;
          }
        }
      }
    }
    return best ? { item: best, d: bestD } : null;
  }

  // Take it off its tree (or plant, or vine).
  pick(item) {
    if (item.picked) return false;
    item.pickedAt = this.clock;
    this.show(item, true);
    this.gone.push(item);
    return true;
  }

  // How many are ripe, and how many are gone.
  count(kind = null) {
    let ripe = 0;
    for (const it of this.items) if (!it.picked && (!kind || it.kind === kind)) ripe++;
    return ripe;
  }

  // Time goes by: what was picked long enough ago grows back, a few at a time.
  update(dt) {
    this.clock += dt;
    this._look -= dt;
    if (this._look > 0 || !this.gone.length) return;
    this._look = REGROW_SOME;
    let back = 0;
    while (this.gone.length && back < 6) {
      const it = this.gone[0];
      if (!it.picked) {
        this.gone.shift();
        continue;
      }
      if (this.clock - it.pickedAt < REGROW) break;
      this.gone.shift();
      this.show(it, false);
      back++;
    }
  }

  // All of it ripe again (a farm stood up afresh).
  restore() {
    for (const it of this.gone) if (it.picked) this.show(it, false);
    this.gone.length = 0;
  }
}

// ── What you have ───────────────────────────────────────────────────────────
// What each thing is called, one and several, and what eating it is called;
// `eat` is the order you'd eat things in (a treat before the fruit you picked).
export const THINGS = {
  caramel: { one: 'a caramel apple', many: 'caramel apples', verb: 'eat', treat: true, eat: 0 },
  donut: { one: 'a cider donut', many: 'cider donuts', verb: 'eat', treat: true, eat: 1 },
  cider: { one: 'a cup of hot cider', many: 'cups of hot cider', verb: 'drink', treat: true, eat: 2 },
  pie: { one: 'a slice of apple pie', many: 'slices of apple pie', verb: 'eat', treat: true, eat: 3 },
  peach: { one: 'a peach', many: 'peaches', verb: 'eat', eat: 4 },
  strawberry: { one: 'a strawberry', many: 'strawberries', verb: 'eat', eat: 5 },
  apple: { one: 'an apple', many: 'apples', verb: 'eat', eat: 6 },
  pumpkin: { one: 'a pumpkin', many: 'pumpkins', verb: null, eat: 99 },
  painted: { one: 'a painted pumpkin', many: 'painted pumpkins', verb: null, eat: 99 },
};
export const KINDS = Object.keys(THINGS);

export class Basket {
  constructor() {
    this.counts = Object.fromEntries(KINDS.map((k) => [k, 0]));
    this.picked = Object.fromEntries(['apple', 'peach', 'strawberry', 'pumpkin'].map((k) => [k, 0])); // all that ever you have
  }

  add(kind, n = 1) {
    if (!(kind in this.counts)) return 0;
    this.counts[kind] += n;
    if (kind in this.picked) this.picked[kind] += n;
    return this.counts[kind];
  }

  take(kind, n = 1) {
    if (!(kind in this.counts) || this.counts[kind] < n) return false;
    this.counts[kind] -= n;
    return true;
  }

  has(kind) {
    return this.counts[kind] || 0;
  }

  // How many of the fruit you've picked you have.
  get fruit() {
    return this.counts.apple + this.counts.peach + this.counts.strawberry;
  }

  // What you'd eat next: the first of what you have, in the order of THINGS' `eat`.
  edible() {
    let best = null;
    for (const [k, t] of Object.entries(THINGS)) if (t.verb && this.counts[k] > 0 && (!best || t.eat < THINGS[best].eat)) best = k;
    return best;
  }

  // Everything you have, as a list for the pack: [{ kind, n, one, many }]
  list() {
    return KINDS.filter((k) => this.counts[k] > 0).map((k) => ({ kind: k, n: this.counts[k], ...THINGS[k] }));
  }

  // 'a basket of 3 apples and 2 peaches'
  describe() {
    const parts = this.list().map((t) => `${t.n} ${t.n === 1 ? t.one.replace(/^an? /, '') : t.many}`);
    if (!parts.length) return 'nothing';
    return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  }

  // For a save: plain numbers.
  collect() {
    return { counts: { ...this.counts }, picked: { ...this.picked } };
  }

  restore(raw) {
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(9999, Math.floor(v)) : 0);
    for (const k of KINDS) this.counts[k] = n(raw && raw.counts && raw.counts[k]);
    for (const k of Object.keys(this.picked)) this.picked[k] = n(raw && raw.picked && raw.picked[k]);
  }
}

// What picking a kind of fruit is called, and what to say of it.
export const PICKING = {
  apple: { word: 'pick the apples', one: 'an apple', sound: 'farm-pick', reach: 1.75 },
  peach: { word: 'pick the peaches', one: 'a peach', sound: 'farm-pick', reach: 1.75 },
  strawberry: { word: 'pick strawberries', one: 'a strawberry', sound: 'farm-berry', reach: 1.3 },
  pumpkin: { word: 'pick a pumpkin', one: 'a pumpkin', sound: 'farm-pumpkin', reach: 1.5 },
};
export const PICK_EVERY = 0.38; // s between pickings while you hold the key
