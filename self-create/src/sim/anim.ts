import type {
  ActionStyle,
  ActionVerb,
  CompiledBeing,
  CompiledRigJoint,
  CompiledRigPart,
  RigRole,
} from '../ir/being-ir.ts';

const DEG2RAD = Math.PI / 180;

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export interface SpringChannel {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
}

export interface ActiveActionAnim {
  readonly verb: ActionVerb;
  readonly style: ActionStyle;
  readonly stageKind: 'telegraph' | 'active' | 'recovery';
  readonly stageProgress: number; // 0..1
  readonly poseName: string | null;
}

export interface AnimPose {
  readonly rootOffset: [number, number, number];
  readonly rootRot: [number, number, number];
  readonly rootScale: [number, number, number];
  readonly joints: Map<string, [number, number, number]>;
}

export interface AnimState {
  gaitPhase: number;
  idleTime: number;
  prevVelX: number;
  prevVelY: number;
  prevVelZ: number;
  prevYaw: number;
  squashY: number;
  squashVel: number;
  hitFlash: number;
  flinchTime: number;
  springs: Map<string, SpringChannel>;
  jointAngles: Map<string, [number, number, number]>;
  pose: AnimPose;
}

export function createAnimState(): AnimState {
  return {
    gaitPhase: 0,
    idleTime: 0,
    prevVelX: 0,
    prevVelY: 0,
    prevVelZ: 0,
    prevYaw: 0,
    squashY: 1.0,
    squashVel: 0,
    hitFlash: 0,
    flinchTime: 0,
    springs: new Map(),
    jointAngles: new Map(),
    pose: {
      rootOffset: [0, 0, 0],
      rootRot: [0, 0, 0],
      rootScale: [1, 1, 1],
      joints: new Map(),
    },
  };
}

export function triggerSquash(anim: AnimState, targetY: number, velImpulse = 0): void {
  anim.squashY = clamp(targetY, 0.55, 1.45);
  anim.squashVel += velImpulse;
}

export function triggerHitFlash(anim: AnimState, duration = 0.11): void {
  anim.hitFlash = Math.max(anim.hitFlash, duration);
  anim.flinchTime = Math.max(anim.flinchTime, 0.18);
  triggerSquash(anim, 0.82, -1.2);
}

export interface AnimStepInput {
  readonly dt: number;
  readonly being: CompiledBeing;
  readonly velX: number;
  readonly velY: number;
  readonly velZ: number;
  readonly yaw: number; // radians
  readonly grounded: boolean;
  readonly alive: boolean;
  readonly deathTime: number;
  readonly staggered: boolean;
  readonly lookYawOffset: number; // radians relative to entity yaw
  readonly activeAction: ActiveActionAnim | null;
  readonly manualPose: string | null;
}

function computeActionRecipeRoot(
  action: ActiveActionAnim,
  outRotDeg: [number, number, number],
  outOffset: [number, number, number],
): void {
  const { verb, style, stageKind, stageProgress: t } = action;
  const eTele = easeOutCubic(t);
  const eAct = easeOutBack(t);
  const eRec = 1 - easeInOutQuad(t);

  if (verb === 'melee' && style === 'swing') {
    if (stageKind === 'telegraph') {
      outRotDeg[0] += lerp(0, -10, eTele);
      outRotDeg[1] += lerp(0, -34, eTele);
    } else if (stageKind === 'active') {
      outRotDeg[0] += lerp(-10, 14, eAct);
      outRotDeg[1] += lerp(-34, 46, eAct);
    } else {
      outRotDeg[0] += 14 * eRec;
      outRotDeg[1] += 46 * eRec;
    }
    return;
  }

  if ((verb === 'melee' && style === 'slam') || verb === 'aoe') {
    if (stageKind === 'telegraph') {
      outRotDeg[0] += lerp(0, -24, eTele);
      outOffset[1] += lerp(0, 0.08, eTele);
    } else if (stageKind === 'active') {
      outRotDeg[0] += lerp(-24, 28, eAct);
      outOffset[1] += lerp(0.08, -0.10, eAct);
    } else {
      outRotDeg[0] += 28 * eRec;
      outOffset[1] += -0.10 * eRec;
    }
    return;
  }

  if (verb === 'melee' && style === 'spin') {
    if (stageKind === 'telegraph') {
      outRotDeg[1] += lerp(0, -45, eTele);
    } else if (stageKind === 'active') {
      outRotDeg[1] += lerp(-45, 360, t);
    }
    return;
  }

  if (verb === 'ranged') {
    if (stageKind === 'telegraph') {
      outRotDeg[0] += lerp(0, -14, eTele);
    } else if (stageKind === 'active') {
      outRotDeg[0] += lerp(-14, -20, Math.sin(t * Math.PI));
    } else {
      outRotDeg[0] += -8 * eRec;
    }
    return;
  }

  if (verb === 'dash') {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    outRotDeg[0] += 30 * k;
    outOffset[1] -= 0.06 * k;
    return;
  }

  if (verb === 'emote' && (style === 'roar' || style === 'taunt')) {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    const shake = stageKind === 'active' ? Math.sin(t * Math.PI * 10) * 6 : 0;
    outRotDeg[0] += -24 * k;
    outRotDeg[2] += shake;
    outOffset[1] += 0.06 * k;
    return;
  }

  if (verb === 'block') {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    outRotDeg[0] += 10 * k;
    outOffset[1] -= 0.08 * k;
  }
}

function computeActionRecipeJoint(
  action: ActiveActionAnim,
  role: RigRole | null,
  side: 'left' | 'right' | 'center',
): [number, number, number] {
  const { verb, style, stageKind, stageProgress: t } = action;
  const eTele = easeOutCubic(t);
  const eAct = easeOutBack(t);
  const eRec = 1 - easeInOutQuad(t);
  const s = side === 'left' ? 1 : -1;

  const isArm = role === 'arm-right' || role === 'arm-left' || role === 'arm';
  const isRightArm = role === 'arm-right' || (role === 'arm' && side === 'right');
  const isLeftArm = role === 'arm-left' || (role === 'arm' && side === 'left');

  if (verb === 'melee' && style === 'swing') {
    if (isRightArm) {
      if (stageKind === 'telegraph') {
        return [lerp(0, -110, eTele), lerp(0, -40, eTele), lerp(0, -45, eTele)];
      }
      if (stageKind === 'active') {
        return [lerp(-110, -35, eAct), lerp(-40, 72, eAct), lerp(-45, 25, eAct)];
      }
      return [-35 * eRec, 72 * eRec, 25 * eRec];
    }
    if (isLeftArm) {
      if (stageKind === 'telegraph') return [lerp(0, -25, eTele), 0, lerp(0, 25, eTele)];
      if (stageKind === 'active') return [lerp(-25, 35, eAct), 0, lerp(25, 18, eAct)];
      return [35 * eRec, 0, 18 * eRec];
    }
    return [0, 0, 0];
  }

  if ((verb === 'melee' && style === 'slam') || verb === 'aoe') {
    if (isArm) {
      if (stageKind === 'telegraph') {
        return [lerp(0, -142, eTele), 0, lerp(0, s * 22, eTele)];
      }
      if (stageKind === 'active') {
        return [lerp(-142, -18, eAct), 0, lerp(s * 22, s * -10, eAct)];
      }
      return [-18 * eRec, 0, s * -10 * eRec];
    }
    if (role === 'head') {
      if (stageKind === 'telegraph') return [lerp(0, -18, eTele), 0, 0];
      if (stageKind === 'active') return [lerp(-18, 22, eAct), 0, 0];
      return [22 * eRec, 0, 0];
    }
    return [0, 0, 0];
  }

  if (verb === 'ranged') {
    if (isRightArm || (role === 'arm' && style === 'volley')) {
      if (stageKind === 'telegraph') return [lerp(0, -90, eTele), 0, lerp(0, s * 14, eTele)];
      if (stageKind === 'active') return [lerp(-90, -112, Math.sin(t * Math.PI)), 0, s * 14];
      return [-90 * eRec, 0, s * 14 * eRec];
    }
    if (role === 'grate' || role === 'jaw') {
      const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
      return [22 * k, 0, 0];
    }
    return [0, 0, 0];
  }

  if (verb === 'dash') {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    if (isArm) return [52 * k, 0, s * 22 * k];
    return [0, 0, 0];
  }

  if (verb === 'block') {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    if (isArm) return [-78 * k, -s * 36 * k, s * -12 * k];
    return [0, 0, 0];
  }

  if (verb === 'use' || verb === 'tinker') {
    if (isRightArm) {
      const tap = stageKind === 'active' ? Math.sin(t * Math.PI * 6) * 24 : 0;
      const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
      return [(-82 + tap) * k, 0, 0];
    }
    return [0, 0, 0];
  }

  if (verb === 'emote' && (style === 'roar' || style === 'taunt')) {
    const k = stageKind === 'active' ? 1 : stageKind === 'telegraph' ? eTele : eRec;
    if (isArm) return [-112 * k, 0, s * 46 * k];
    if (role === 'head') return [-28 * k, 0, 0];
    return [0, 0, 0];
  }

  return [0, 0, 0];
}

function wrapAngleDelta(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Advances the 4-layer procedural animation engine by `dt` seconds:
 * 1. Idle breathing + look-at head tracking
 * 2. Procedural locomotion gait (biped / waddle / quadruped / spider / hover / tread)
 * 3. Phased action choreography + custom `.scl` `:poses` overrides
 * 4. Secondary spring-damper follow-through (:ear, :antenna, :tail) + squash-and-stretch
 */
export function stepAnimation(anim: AnimState, input: AnimStepInput): AnimPose {
  const { dt, being, velX, velY, velZ, yaw, grounded, alive, deathTime, staggered, lookYawOffset, activeAction, manualPose } = input;
  anim.idleTime += dt;

  if (anim.hitFlash > 0) anim.hitFlash = Math.max(0, anim.hitFlash - dt);
  if (anim.flinchTime > 0) anim.flinchTime = Math.max(0, anim.flinchTime - dt);

  const horizSpeed = Math.hypot(velX, velZ);
  const speedRatio = clamp(horizSpeed / Math.max(0.5, being.stats.speed), 0, 1.6);

  // Advance gait phase smoothly proportional to ground speed
  if (grounded && horizSpeed > 0.12 && alive) {
    const stride = Math.max(0.4, being.locomotion.stride);
    anim.gaitPhase += (horizSpeed / stride) * Math.PI * 2 * dt;
  }

  // Local-space linear acceleration + yaw angular velocity (for secondary spring motion!)
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const axWorld = (velX - anim.prevVelX) / Math.max(1e-4, dt);
  const ayWorld = (velY - anim.prevVelY) / Math.max(1e-4, dt);
  const azWorld = (velZ - anim.prevVelZ) / Math.max(1e-4, dt);
  const axLocal = axWorld * cosY - azWorld * sinY;
  const azLocal = axWorld * sinY + azWorld * cosY;
  const yawRate = wrapAngleDelta(yaw - anim.prevYaw) / Math.max(1e-4, dt);

  anim.prevVelX = velX;
  anim.prevVelY = velY;
  anim.prevVelZ = velZ;
  anim.prevYaw = yaw;

  // 2nd-order spring for volume-preserving cartoon squash & stretch
  const squashAccel = (1.0 - anim.squashY) * 190 - anim.squashVel * 16;
  anim.squashVel += squashAccel * dt;
  anim.squashY = clamp(anim.squashY + anim.squashVel * dt, 0.6, 1.45);

  const breath = Math.sin(anim.idleTime * 2.8) * 0.022;
  let scaleY = anim.squashY + breath * (1 - speedRatio * 0.5);
  if (!grounded && alive) {
    // Airborne velocity stretch!
    scaleY = clamp(scaleY + clamp(velY * 0.02, -0.1, 0.14), 0.72, 1.32);
  }
  const invSqrt = 1 / Math.sqrt(Math.max(0.4, scaleY));
  anim.pose.rootScale[0] = invSqrt;
  anim.pose.rootScale[1] = scaleY;
  anim.pose.rootScale[2] = invSqrt;

  // ── Root Torso Offset & Rotation ───────────────────────────────────────
  const rootOff: [number, number, number] = [0, 0, 0];
  const rootRotDeg: [number, number, number] = [0, 0, 0];

  // Idle breathing bob & hover float
  if (being.locomotion.gait === 'hover') {
    rootOff[1] += being.locomotion.hoverHeight + Math.sin(anim.idleTime * 3.0) * 0.12;
  } else {
    rootOff[1] += Math.sin(anim.idleTime * 2.8) * 0.025 * (1 - clamp(speedRatio, 0, 1));
  }

  // Locomotion bob, waddle roll, and forward lean
  if (grounded && speedRatio > 0.05 && alive) {
    const gait = being.locomotion.gait;
    const stepH = being.locomotion.stepHeight;
    if (gait === 'biped' || gait === 'waddle') {
      rootOff[1] += Math.abs(Math.sin(anim.gaitPhase)) * stepH * 0.42 * Math.min(1.2, speedRatio);
      rootRotDeg[2] += Math.sin(anim.gaitPhase) * (gait === 'waddle' ? 9.5 : 4.0) * being.locomotion.waddle * Math.min(1.2, speedRatio);
      rootRotDeg[0] += 8.0 * Math.min(1.4, speedRatio);
    } else if (gait === 'spider' || gait === 'quadruped') {
      rootOff[1] += Math.abs(Math.sin(anim.gaitPhase * 2)) * stepH * 0.25 * Math.min(1.2, speedRatio);
      rootRotDeg[0] += 6.0 * Math.min(1.3, speedRatio);
    }
    // Subtle banking into turns
    rootRotDeg[2] += clamp(-yawRate * 2.8, -12, 12);
  }

  // Action recipe on root
  if (alive && activeAction) {
    computeActionRecipeRoot(activeAction, rootRotDeg, rootOff);
  }

  // Flinch / Stagger / Death overlays
  if (!alive) {
    const fall = easeOutBack(clamp(deathTime / 0.55, 0, 1));
    rootRotDeg[0] = lerp(rootRotDeg[0], 84, fall);
    rootOff[1] = lerp(rootOff[1], -0.25, fall);
  } else if (staggered) {
    rootRotDeg[0] += 24;
    rootRotDeg[2] += Math.sin(anim.idleTime * 6.5) * 10;
    rootOff[1] -= 0.1;
  } else if (anim.flinchTime > 0) {
    const fk = anim.flinchTime / 0.18;
    rootRotDeg[0] -= 18 * fk;
  }

  // Apply custom pose override on root (:torso / :pelvis) if active
  const poseName = activeAction?.poseName ?? manualPose;
  const customPose = poseName ? being.poses.get(poseName) ?? null : null;
  if (customPose) {
    const rootOverride = customPose.get(being.body.id) ?? customPose.get('torso') ?? customPose.get('pelvis');
    if (rootOverride) {
      rootRotDeg[0] = rootOverride[0];
      rootRotDeg[1] = rootOverride[1];
      rootRotDeg[2] = rootOverride[2];
    }
  }

  const rootBlend = 1 - Math.exp(-18 * dt);
  anim.pose.rootOffset[0] = lerp(anim.pose.rootOffset[0], rootOff[0], rootBlend);
  anim.pose.rootOffset[1] = lerp(anim.pose.rootOffset[1], rootOff[1], rootBlend);
  anim.pose.rootOffset[2] = lerp(anim.pose.rootOffset[2], rootOff[2], rootBlend);
  anim.pose.rootRot[0] = lerp(anim.pose.rootRot[0], rootRotDeg[0] * DEG2RAD, rootBlend);
  anim.pose.rootRot[1] = lerp(anim.pose.rootRot[1], rootRotDeg[1] * DEG2RAD, rootBlend);
  anim.pose.rootRot[2] = lerp(anim.pose.rootRot[2], rootRotDeg[2] * DEG2RAD, rootBlend);

  // ── Recursive Joint Update ─────────────────────────────────────────────
  const walkJoints = (part: CompiledRigPart) => {
    for (const joint of part.joints) {
      const targetDeg = computeJointTargetDeg(joint);
      const blendRate = activeAction?.stageKind === 'active' ? 28 : 16;
      const alpha = 1 - Math.exp(-blendRate * dt);

      let cur = anim.jointAngles.get(joint.id);
      if (!cur) {
        cur = [targetDeg[0] * DEG2RAD, targetDeg[1] * DEG2RAD, targetDeg[2] * DEG2RAD];
        anim.jointAngles.set(joint.id, cur);
      } else {
        cur[0] = lerp(cur[0], targetDeg[0] * DEG2RAD, alpha);
        cur[1] = lerp(cur[1], targetDeg[1] * DEG2RAD, alpha);
        cur[2] = lerp(cur[2], targetDeg[2] * DEG2RAD, alpha);
      }

      // Layer 4: Secondary spring-damper motion on ears, antennae, tails
      let sx = 0, sy = 0, sz = 0;
      if (joint.spring) {
        let sp = anim.springs.get(joint.id);
        if (!sp) {
          sp = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
          anim.springs.set(joint.id, sp);
        }
        const { stiffness, damping, amp } = joint.spring;
        // Lag opposite to body linear acceleration + yaw turn!
        const forceX = clamp(-azLocal * 0.045 - ayWorld * 0.035, -0.7, 0.7) * amp;
        const forceZ = clamp(axLocal * 0.045 + yawRate * 0.14, -0.7, 0.7) * amp;
        const axS = (forceX - sp.x) * stiffness - sp.vx * damping;
        const azS = (forceZ - sp.z) * stiffness - sp.vz * damping;
        sp.vx += axS * dt;
        sp.vz += azS * dt;
        sp.x = clamp(sp.x + sp.vx * dt, -0.65, 0.65);
        sp.z = clamp(sp.z + sp.vz * dt, -0.65, 0.65);
        sx = sp.x;
        sz = sp.z;
      }

      anim.pose.joints.set(joint.id, [cur[0] + sx, cur[1] + sy, cur[2] + sz]);
      walkJoints(joint.child);
    }
  };

  const computeJointTargetDeg = (joint: CompiledRigJoint): [number, number, number] => {
    const out: [number, number, number] = [0, 0, 0];
    const role = joint.role;
    const phaseRad = anim.gaitPhase + joint.phase * Math.PI * 2;
    const moveAmt = grounded && alive ? Math.min(1.3, speedRatio) : 0;

    // Layer 1 & 2: Idle + Procedural Locomotion by Semantic Role
    if (role === 'leg') {
      const swingAmp = being.locomotion.gait === 'spider' ? 28 : being.locomotion.gait === 'waddle' ? 34 : 42;
      out[0] += Math.sin(phaseRad) * swingAmp * moveAmt;
      if (being.locomotion.gait === 'spider') {
        const s = joint.side === 'left' ? 1 : -1;
        out[2] += Math.max(0, Math.cos(phaseRad)) * 20 * s * moveAmt;
      }
      if (!grounded && alive) {
        // Jump tuck
        out[0] += joint.side === 'left' ? -22 : 16;
      }
    } else if (role === 'arm-left' || role === 'arm-right' || role === 'arm') {
      const s = joint.side === 'left' ? 1 : -1;
      // Gentle idle sway + walk counter-swing (opposite phase to same-side leg!)
      out[2] += s * (4 + Math.sin(anim.idleTime * 2.6 + (s > 0 ? 0 : 1.2)) * 3);
      out[0] += Math.sin(phaseRad + Math.PI) * 32 * moveAmt;
      if (!grounded && alive) {
        out[0] -= 30;
        out[2] += s * 22;
      }
    } else if (role === 'head') {
      // Smooth head look-at tracking toward target/movement
      out[1] += clamp(lookYawOffset / DEG2RAD, -42, 42);
      out[0] += Math.sin(anim.idleTime * 2.2) * 3;
    } else if (role === 'wing') {
      const s = joint.side === 'left' ? 1 : -1;
      const flapFreq = grounded ? 4 : 11;
      const flapAmp = grounded ? 8 : 38;
      out[2] += Math.sin(anim.idleTime * flapFreq) * flapAmp * s;
    } else if (role === 'wheel' || role === 'tread') {
      out[0] += (anim.gaitPhase / DEG2RAD);
    } else if (role === 'propeller') {
      out[2] += anim.idleTime * (alive ? 980 : 0);
    } else if (role === 'antenna' || role === 'ear') {
      const s = joint.side === 'left' ? 1 : -1;
      out[2] += Math.sin(anim.idleTime * 3.8 + joint.phase * 6) * 4 * s;
    }

    // Layer 3: Phased Action Recipe (or Custom Pose Override)
    if (alive && activeAction) {
      const actionRot = computeActionRecipeJoint(activeAction, role, joint.side);
      // When an arm is actively swinging/slamming/shooting, replace locomotion swing cleanly
      if (actionRot[0] !== 0 || actionRot[1] !== 0 || actionRot[2] !== 0) {
        out[0] = actionRot[0];
        out[1] = actionRot[1];
        out[2] = actionRot[2];
      }
    }

    if (staggered && alive) {
      if (role === 'head') out[0] += 24;
      if (role === 'arm-left' || role === 'arm-right' || role === 'arm') out[0] = 20;
    }

    // Custom `.scl` `:poses` map takes highest precedence on explicitly named joints
    if (customPose) {
      const ov = customPose.get(joint.id);
      if (ov) {
        out[0] = ov[0];
        out[1] = ov[1];
        out[2] = ov[2];
      }
    }

    return out;
  };

  walkJoints(being.body);
  return anim.pose;
}
