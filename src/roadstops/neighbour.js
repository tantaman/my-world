// The man in the stall next to yours.
//
// There's nearly always somebody in one of the stalls: his boots under the
// partition, his jeans round his ankles. Sit down next to him and, sooner or
// later, he talks to you. What about is one of a few bits, picked afresh
// each time you come in:
//
//   phone    "Hey. How's it going?" Answer him, and he keeps going: what are
//            you up to, do you want to come over later. Then: he'll have to
//            call you back, there's some weirdo in the next stall answering
//            everything he says.
//   paper    He's out of paper. His hand comes under the partition, palm up,
//            and waits. Pass him a roll, and you're a hero; don't, and he
//            says goodbye to his sock.
//   chatty   Long drive, huh? Where you headed? Do you ever think about how
//            we're all just passing through?
//   rival    He lets one go, and apologises. Every time you do, he answers
//            with a bigger one, until you outdo him.
//   shoes    He likes your shoes. He can see them, under the partition.
//            Where'd you get them? Then he hears himself.
//
// Whatever the bit, he hears you, and says so: a big one, a little one, a
// long strain, a long silence, the flush (wash your hands), walking out
// without one. And he makes noises of his own, shuffles his feet, and when
// he's done, flushes and goes.
//
// Nothing here knows about three.js or sound: it's told what you do
// (hear()) and how time goes (update()), and says what he does by emitting:
//
//   'say'     ({ text, quiet })   a line, aloud (quiet: muttered, not to you)
//   'sound'   (kind)              one of his: 'grunt', 'fart', 'big', 'plop',
//                                 'rustle', 'flush'
//   'hand'    (on)                his hand under the partition, or back
//   'shuffle' ()                  his feet move
//   'gone'    ()                  he's flushed and left
//
//   const guy = new Neighbour(seed)
//   guy.sitDown()             you've sat down in a stall beside him (or near: far)
//   guy.hear(what)            'fart', 'big', 'plop', 'strain' (with how long, s),
//                             'flush', 'leave' (going, having gone, without
//                             flushing: 'dirty'), 'wash', 'answer', 'paper'
//   guy.update(dt)
//   guy.asks                  what he's waiting for you to answer, if anything:
//                             { word ('answer', 'pass the paper'), reply }
//   guy.bit, guy.here

import { Emitter } from '../core/events.js';
import { mulberry32 } from '../noise.js';

export const BITS = ['phone', 'paper', 'chatty', 'rival', 'shoes'];
const FIRST = [4, 7]; // s after you sit down before he says anything
const WAIT_ANSWER = 9; // s he waits for an answer before he gives up on it
const REACT_AGAIN = 6; // s at least between one remark about what you're doing and the next
const QUIET_AFTER = 26; // s of nothing from you before he says something about it
const NOISES = [9, 22]; // s between noises of his own
const DONE_AFTER = 45; // s after his bit is over before he flushes and goes
const PER_CHAR = 0.065; // s a letter takes to say, near enough
const STRAIN_LONG = 3; // s: a strain this long, he roots for you

const SAY = {
  big: ['Whoa. Respect.', 'Somebody had the chili.', 'Jeez, buddy. You okay over there?', 'That one had a little echo to it.', 'I felt that one in my boots.', 'Hoo! Crack a window.'],
  small: ['Bless you.', 'Heh.', '…Excuse you.', 'Little squeaker.'],
  plop: ['Bombs away.', 'Splashdown.', 'Heh. Kerplunk.'],
  strain: ['You got this, man.', 'Push through it. You’re almost there.', 'Breathe, brother. Breathe.', 'Easy. Don’t pull something.'],
  quiet: ['…It’s real quiet over there.', 'You know it’s okay to just let it happen, right?', 'Stage fright? I get that.'],
  flush: ['Hey. Wash your hands.', 'Take it easy, man.', 'Safe travels, stall buddy.', 'Alright. Drive safe.'],
  dirty: ['Seriously? You’re not gonna flush?', 'Dude. DUDE. The handle.', 'Wow. Okay. Just gonna leave that, huh?'],
  wash: ['Good man.', 'Atta boy.'],
  leaving: ['Alright. Take it easy.', 'Welp. That’s me.', 'Good talk.'],
};

// What each bit is: steps, each a line (and maybe something to answer), and
// where it goes on an answer or without one. `after` is how long after the
// last step (s) a step comes.
const STEPS = {
  phone: [
    { after: 0, say: 'Hey. How’s it going?', ask: { word: 'answer', reply: 'Uh… fine, thanks?' }, yes: 1, no: 5 },
    { after: 1.2, say: 'Cool, cool. So what are you up to?', ask: { word: 'answer', reply: 'Just… sitting here. You know.' }, yes: 2, no: 6 },
    { after: 1.2, say: 'Nice. Hey, you wanna come over later? I’ll fire up the grill.', ask: { word: 'answer', reply: 'I… don’t think so, man.' }, yes: 3, no: 6 },
    { after: 1.6, say: 'Hang on, babe, I’ll have to call you back. There’s some weirdo in the next stall answering everything I say.' },
    { after: 7, say: '…No, I don’t know who he is. He just keeps talking.', quiet: true, end: true },
    { after: 1, say: '…Hello?', ask: { word: 'answer', reply: 'Uh… hi?' }, yes: 1, no: 6 },
    { after: 1, say: '…Sorry, babe, I lost you there. Bad signal. It’s a gas station bathroom.', quiet: true, end: true },
  ],
  paper: [
    { after: 0, say: 'Hey… buddy. Psst.' },
    { after: 1.6, say: 'You got any paper over there? I’m all out.', hand: true, ask: { word: 'pass the paper', reply: 'You pass a roll under the partition.' }, yes: 2, no: 3, wait: 16 },
    { after: 0.8, say: 'Oh, you’re a lifesaver. A true American hero. I owe you one.', hand: false, end: true },
    { after: 0, say: '…Okay. Okay. That’s fine. I’ll figure something out.', hand: false },
    { after: 4, sound: 'rustle' },
    { after: 1.5, say: 'Goodbye, sock. You were a good sock.', quiet: true, end: true },
  ],
  chatty: [
    { after: 0, say: 'Long drive, huh?', ask: { word: 'answer', reply: 'Yep.' }, yes: 1, no: 1 },
    { after: 1.4, say: 'Where you headed?', ask: { word: 'answer', reply: 'Next town over.' }, yes: 2, no: 5 },
    { after: 1.2, say: 'No kidding. Me too. Small world. …Small stall.' },
    { after: 6, say: 'You ever think about how we’re all just… passing through?', ask: { word: 'answer', reply: '…Not in here, no.' }, yes: 4, no: 6 },
    { after: 1, say: 'Yeah. Fair.', end: true },
    { after: 0.5, say: 'Cool. Cool cool cool.', next: 3, after2: 6 },
    { after: 0.5, say: '…Yeah. Me neither.', quiet: true, end: true },
  ],
  shoes: [
    { after: 0, say: 'Hey. …Nice shoes.', ask: { word: 'answer', reply: 'Uh. Thanks?' }, yes: 1, no: 3 },
    { after: 1.2, say: 'Where’d you get ’em?', ask: { word: 'answer', reply: 'I… don’t remember.' }, yes: 2, no: 3 },
    { after: 1.4, say: 'Cool. Cool. …I’m gonna stop looking at your shoes now.', end: true },
    { after: 0.8, say: '…Sorry. That’s weird, right? Talking about shoes. In here.', quiet: true },
    { after: 5, say: 'They are nice, though.', quiet: true, end: true },
  ],
  rival: [
    { after: 0, sound: 'big' },
    { after: 1.4, say: 'Ooh. Hoo. Sorry. Sorry about that.', end: true },
  ],
};

const RIVAL = { answer: ['Hah! Top that.', 'Amateur.', 'Oh, it’s like that, is it?'], beaten: 'Okay. Okay. You win, man. You win.' };

export class Neighbour extends Emitter {
  constructor(seed = 1, { bit = null } = {}) {
    super();
    this.rng = mulberry32(seed >>> 0);
    this.bit = bit || BITS[Math.floor(this.rng() * BITS.length)];
    this.here = true;
    this.seated = false; // whether you're sat down beside him
    this.t = 0;
    this.step = -1; // where he is in his bit
    this.nextAt = Infinity; // when the next step comes
    this.nextStep = 0;
    this.asks = null;
    this.askUntil = 0;
    this.quietUntil = 0; // he's talking until then
    this.reactAt = -Infinity; // when he last remarked on what you did
    this.heardAt = 0; // when you last did anything he could hear
    this.saidQuiet = false;
    this.ended = false; // his bit is over
    this.endedAt = 0;
    this.noiseAt = NOISES[0] + this.rng() * (NOISES[1] - NOISES[0]);
    this.rivalry = 0; // how many times he's answered you, in 'rival'
    this.paperAsked = false;
  }

  // You've sat down beside him.
  sitDown(far = false) {
    if (!this.here) return;
    this.seated = true;
    this.far = far;
    this.heardAt = this.t;
    if (this.step < 0 && !this.ended) {
      this.nextStep = 0;
      this.nextAt = this.t + FIRST[0] + this.rng() * (FIRST[1] - FIRST[0]);
    }
  }

  // You've got up.
  standUp() {
    this.seated = false;
    if (this.asks) this._unask();
  }

  // Something he could hear you do.
  hear(what, size = 0) {
    if (!this.here) return;
    const t = this.t;
    this.heardAt = t;
    if (what === 'answer' && this.asks && this.asks.word === 'answer') return this._answered(true);
    if (what === 'paper' && this.asks && this.asks.word === 'pass the paper') return this._answered(true);
    if (this.bit === 'rival' && (what === 'fart' || what === 'big') && this.seated) return this._rival(what === 'big' || size > 0.75);
    // remarks, not over his own talking or while he waits for an answer
    const free = t >= this.quietUntil && !this.asks && t - this.reactAt >= REACT_AGAIN;
    const remark = (list, chance = 1) => {
      if (!free || this.rng() > chance) return;
      this.reactAt = t;
      this._say(this._pick(list));
    };
    if (what === 'big') remark(SAY.big);
    else if (what === 'fart') remark(SAY.small, 0.55);
    else if (what === 'plop') remark(SAY.plop, 0.3);
    else if (what === 'strain' && size >= STRAIN_LONG) remark(SAY.strain, 0.8);
    else if (what === 'flush') {
      this.reactAt = -Infinity;
      if (t >= this.quietUntil || this.asks) {
        this._unask();
        this._say(this._pick(SAY.flush));
      }
    } else if (what === 'leave' && size) {
      this._unask();
      this._say(this._pick(SAY.dirty));
    } else if (what === 'wash') remark(SAY.wash, 0.7);
  }

  update(dt) {
    if (!this.here) return;
    this.t += dt;
    const t = this.t;
    // something he asked, given up on
    if (this.asks && t > this.askUntil) this._answered(false);
    // the next step of his bit, while you're sat beside him
    if (this.seated && !this.asks && t >= this.nextAt && t >= this.quietUntil - 0.2) this._go(this.nextStep);
    // a long silence from you
    if (this.seated && !this.saidQuiet && !this.asks && t - this.heardAt > QUIET_AFTER && t >= this.quietUntil) {
      this.saidQuiet = true;
      this._say(this._pick(SAY.quiet));
    }
    // noises of his own, and his feet
    if (t >= this.noiseAt) {
      this.noiseAt = t + NOISES[0] + this.rng() * (NOISES[1] - NOISES[0]);
      if (t >= this.quietUntil && !this.asks) this.emit('sound', this._pick(['grunt', 'plop', 'fart', 'rustle', 'grunt']));
      this.emit('shuffle');
    }
    // done: he flushes and goes (not while you're mid-conversation)
    if (this.ended && !this.asks && t - this.endedAt > DONE_AFTER && t >= this.quietUntil) this.leave();
  }

  // He's done: flushes, says so, and goes.
  leave() {
    if (!this.here) return;
    this._unask();
    this.emit('sound', 'flush');
    if (this.seated) this._say(this._pick(SAY.leaving));
    this.here = false;
    this.emit('gone');
  }

  // ── his bit ──
  _go(i) {
    const steps = STEPS[this.bit];
    const s = steps[i];
    this.nextAt = Infinity;
    if (!s) return this._end();
    this.step = i;
    if (s.hand !== undefined) this._hand(s.hand);
    if (s.sound) this.emit('sound', s.sound);
    if (s.say) this._say(s.say, s.quiet);
    if (s.ask) {
      this.asks = s.ask;
      this.askUntil = this.quietUntil + (s.wait ?? WAIT_ANSWER);
      this.onYes = s.yes;
      this.onNo = s.no;
      return;
    }
    if (s.end) return this._end();
    // on to the next (or the one it says)
    const n = s.next ?? i + 1;
    const after = s.next !== undefined ? s.after2 : (steps[n]?.after ?? 0);
    this.nextStep = n;
    this.nextAt = Math.max(this.t, this.quietUntil) + after;
  }

  _answered(yes) {
    const steps = STEPS[this.bit];
    const n = yes ? this.onYes : this.onNo;
    if (this.asks && this.asks.word === 'pass the paper') this._hand(false);
    this._unask();
    if (n === undefined) return this._end();
    this.nextStep = n;
    this.nextAt = Math.max(this.t, this.quietUntil) + (steps[n]?.after ?? 1);
  }

  // His hand out under the partition, or back (said once each way).
  _hand(on) {
    if (!!this.handOut === on) return;
    this.handOut = on;
    this.emit('hand', on);
  }

  _unask() {
    this.asks = null;
    this.onYes = this.onNo = undefined;
  }

  _end() {
    if (this.ended) return;
    this.ended = true;
    this.endedAt = this.t;
  }

  _rival(big) {
    const t = this.t;
    if (this.rivalry >= 3 || (big && this.rivalry >= 1)) {
      if (this.rivalry < 99) {
        this.rivalry = 99;
        this.quietUntil = Math.max(this.quietUntil, t + 1.2);
        this._say(RIVAL.beaten);
        this._end();
      }
      return;
    }
    this.rivalry++;
    this.emit('sound', 'big');
    this.quietUntil = t + 1.6;
    this._say(this._pick(RIVAL.answer));
  }

  _say(text, quiet = false) {
    const start = Math.max(this.t, this.quietUntil);
    this.quietUntil = start + 0.6 + text.length * PER_CHAR;
    this.emit('say', { text, quiet });
  }

  _pick(list) {
    return list[Math.floor(this.rng() * list.length)];
  }
}
