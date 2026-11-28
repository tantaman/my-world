// The car as it drives: a big old American sedan with a soft ride, an
// automatic box and a V8 that loafs at 70. A kinematic bicycle (the front
// wheels steer, the car turns about its rear axle at speed times the
// steering's curvature), which is all a car on a dry road at a steady pace
// needs; the throttle and brake against drag and rolling resistance; a
// four-speed box for the engine's note; the body riding the road on soft
// springs, leaning in corners, squatting and diving.
//
// And cruise control with lane keeping, so the drive can be left to drive
// itself: it holds its speed and its lane, slows for curves and for what is
// ahead, and passes a slow truck when the left lane is clear. Turn off onto
// a motel's ramp and it lets go: the lot is yours to drive.
//
// World position is in doubles; car-local axes are +X ahead, +Y up, +Z right.
import { clamp, smoothstep } from './noise.js';

export const CAR = {
  wheelbase: 2.9,
  track: 1.55,
  ratio: 16,              // steering wheel turns per road wheel turn
  wheelLock: 540,         // degrees of steering wheel, either way
  // How far the wheel can be turned by keys at speed (degrees), and how fast.
  keyLockFast: 55,
  keyRate: 160,           // degrees a second, at low speed
  centre: 4,              // per second: the wheel's return to centre when let go
  power: 115000,          // W at the wheels
  accelMax: 3.2,          // m/s^2, the most the engine gives at low speed
  brake: 8,               // m/s^2
  drag: 0.00042,          // per metre: v^2 times this is drag's deceleration
  rolling: 0.11,          // m/s^2
  topGearAt: 29,          // m/s: the box is in top by here
  gears: [2.48, 1.48, 1.0, 0.75],
  finalDrive: 2.73,
  tyreRadius: 0.36,
  idle: 650,
  // The ride.
  spring: 9,              // per second: how fast the body follows the road (stiffness)
  damping: 0.55,          // of critical
  rollPerG: 4.2,          // degrees of lean per g of cornering
  pitchPerG: 2.2,         // degrees of dive per g of braking
  eye: { x: -0.16, y: 1.19, z: -0.37 },   // the driver's eye, car-local
  sideG: 2.6,             // m/s^2: the side force cruise slows for curves to keep under
};

const G = 9.81;
const D2R = Math.PI / 180;

export function createDrive({ route, start, speed }) {
  const f = route.frame(start);
  const S = route.section;
  const outer = S.lanes - 1;
  // In the right lane (the outer of our two, or our only one), facing down the road.
  const car = {
    x: f.x + f.rx * route.laneD(start, 1, outer, f),
    z: f.z + f.rz * route.laneD(start, 1, outer, f),
    yaw: f.theta,
    v: speed,
    s: start,
    d: route.laneD(start, 1, outer, f),
    wheel: 0,              // steering wheel angle, degrees (+ right)
    steer: 0,              // road wheel angle, radians
    yawRate: 0,
    accel: 0,
    gear: 3,
    rpm: 1800,
    // The body on its springs: height, pitch and roll, and their rates.
    y: f.y, vy: 0,
    pitch: 0, vPitch: 0,
    roll: 0, vRoll: 0,
    // What the tyres are on: 'lane' | 'shoulder' | 'rumble' | 'grass' | 'gravel'
    surface: 'lane',
    concrete: 0,
    cruise: speed > 1,
    setSpeed: speed,
    lane: outer,           // the lane cruise keeps: 0 left, 1 right
    passing: false,
    throttle: 0,
    brake: 0,
    odometer: 0,
  };

  const F = {};
  const P = {};
  const heights = new Float64Array(4);

  // The ground under a car-local point (ahead a, right b).
  function groundAt(a, b) {
    const ca = Math.cos(car.yaw);
    const sa = Math.sin(car.yaw);
    const x = car.x + ca * a - sa * b;
    const z = car.z + sa * a + ca * b;
    route.locate(x, z, car.s, P);
    route.frame(P.s, F);
    return route.height(P.s, P.d, F);
  }

  // Where the lane cruise holds is across the road at s.
  function laneTarget(s) {
    return route.laneD(s, 1, car.lane, route.frame(s, F));
  }

  // The fastest it is comfortable to take the road from here on: the
  // tightest curve in the next few seconds, at a side force a driver keeps under.
  function curveSpeed() {
    let k = 0;
    for (let a = 0; a <= Math.max(60, car.v * 4); a += 8) k = Math.max(k, Math.abs(route.frame(car.s + a, F).kappa));
    return k > 1e-5 ? Math.sqrt(CAR.sideG / k) : 99;
  }

  // Lane keeping: pure pursuit of a point down the lane, a second and a bit ahead.
  function keepLane() {
    const look = Math.max(14, car.v * 1.25);
    const sAhead = car.s + look;
    const d = laneTarget(sAhead);
    route.frame(sAhead, F);
    const tx = F.x + F.rx * d;
    const tz = F.z + F.rz * d;
    const dx = tx - car.x;
    const dz = tz - car.z;
    const ca = Math.cos(car.yaw);
    const sa = Math.sin(car.yaw);
    const ahead = dx * ca + dz * sa;
    const right = -dx * sa + dz * ca;
    const curv = (2 * right) / (ahead * ahead + right * right);
    return (Math.atan(curv * CAR.wheelbase) / D2R) * CAR.ratio;
  }

  // traffic: { gap(m to the vehicle ahead in our lane), speed, leftClear }
  function step(dt, input, traffic) {
    const v = car.v;
    // Steering: by hand, or by the lane keeper when cruising and let go.
    const fast = smoothstep(4, 25, v);
    const keyLock = CAR.wheelLock + (CAR.keyLockFast - CAR.wheelLock) * fast;
    const handsOn = Math.abs(input.steer) > 0.02;
    // (off the lanes, onto a ramp or a lot, cruise lets go)
    if (car.cruise && route.motelAt(car.s) && Math.abs(car.d) - route.frame(car.s, F).hm > route.lanesW + 1.2) car.cruise = false;
    if (handsOn) {
      if (input.analog) car.wheel = input.steer * keyLock;
      else {
        const rate = CAR.keyRate * (1 - 0.6 * fast) * (1 + Math.abs(car.wheel) / 90);
        car.wheel = clamp(car.wheel + input.steer * rate * dt, -keyLock, keyLock);
      }
    } else if (car.cruise) {
      const want = clamp(keepLane(), -keyLock, keyLock);
      car.wheel += (want - car.wheel) * Math.min(1, dt * 6);
    } else {
      car.wheel -= car.wheel * Math.min(1, dt * CAR.centre * (0.4 + fast));
    }
    car.steer = (car.wheel / CAR.ratio) * D2R;

    // Cruise: hold the set speed, slow for what is ahead, pass when we can.
    let throttle = input.throttle;
    let brake = input.brake;
    if (brake > 0.05 && car.cruise) car.cruise = false;
    if (car.cruise) {
      let want = Math.min(car.setSpeed, curveSpeed());
      if (traffic && traffic.gap < 140) {
        const slower = traffic.speed < car.setSpeed - 1.5;
        if (S.lanes > 1 && slower && car.lane === 1 && traffic.leftClear && traffic.gap < 120) { car.lane = 0; car.passing = true; }
        // Hold back two seconds behind it.
        const safe = Math.max(10, v * 2.0);
        want = Math.min(want, traffic.speed + (traffic.gap - safe) * 0.25);
      }
      if (car.passing && car.lane === 0 && traffic?.rightClear) { car.lane = 1; car.passing = false; }
      const err = want - v;
      throttle = Math.max(throttle, clamp(err * 0.35 + 0.28, 0, 1));
      if (err < -2) brake = Math.max(brake, clamp(-err * 0.08, 0, 0.5));
      if (input.throttle > 0.05) car.setSpeed = Math.max(car.setSpeed, v);
    } else if (input.cruiseSet) {
      car.cruise = true;
      car.setSpeed = Math.max(15, v);
      car.lane = Math.min(S.lanes - 1, Math.abs(car.d) - route.frame(car.s, F).hm > S.lane ? 1 : 0);
    }
    car.throttle = throttle;
    car.brake = brake;

    // Along: the engine's push (power-limited), the brakes, drag and rolling.
    const push = Math.min(CAR.accelMax, CAR.power / 1700 / Math.max(v, 3)) * throttle;
    const resist = CAR.drag * v * v + CAR.rolling * (v > 0.05 ? 1 : 0);
    const grade = route.frame(car.s, F).grade;
    let a = push - resist - G * grade - CAR.brake * brake * (v > 0.05 ? 1 : 0);
    if (input.reverse && v < 0.5) a = -1.5;
    car.v = Math.max(input.reverse ? -4 : 0, v + a * dt);
    car.accel = a;

    // Turning about the rear axle.
    car.yawRate = (car.v * Math.tan(car.steer)) / CAR.wheelbase;
    car.yaw += car.yawRate * dt;
    car.x += Math.cos(car.yaw) * car.v * dt;
    car.z += Math.sin(car.yaw) * car.v * dt;
    car.odometer += Math.abs(car.v) * dt;

    // Where we are on the road, and what the tyres are on.
    route.locate(car.x, car.z, car.s, P);
    car.s = P.s;
    car.d = P.d;
    route.frame(car.s, F);
    const u = Math.abs(car.d) - F.hm;
    const tyreU = [u - CAR.track / 2, u + CAR.track / 2];
    const lanesW = route.lanesW;
    const onRumble = S.rumble && tyreU.some((t) => (t > lanesW + 0.18 && t < lanesW + 0.6) || (t < -0.18 && t > -0.58));
    const inner = S.innerShoulder > 0 ? -S.innerShoulder - 0.3 : -99;
    car.surface = tyreU[1] > route.edge + 0.3 || tyreU[0] < inner ? 'grass' : onRumble ? 'rumble' : tyreU[1] > lanesW || (S.innerShoulder > 0 && tyreU[0] < 0) ? 'shoulder' : 'lane';

    // The box: the gear the speed wants (shifting late when pressed), and the rpm.
    const wheelRpm = (Math.abs(car.v) / (2 * Math.PI * CAR.tyreRadius)) * 60;
    const up = 2300 + 1800 * throttle;
    const down = 1150 + 900 * throttle;
    let rpm = wheelRpm * CAR.gears[car.gear] * CAR.finalDrive;
    if (rpm > up && car.gear < 3) car.gear++;
    else if (rpm < down && car.gear > 0) car.gear--;
    rpm = wheelRpm * CAR.gears[car.gear] * CAR.finalDrive;
    // (the converter slips at low speed, and the engine never drops below idle)
    car.rpm += (Math.max(CAR.idle + throttle * 900 * (1 - smoothstep(3, 12, car.v)), rpm) - car.rpm) * Math.min(1, dt * 8);

    // The body on its springs, following the road under the wheels.
    const L = CAR.wheelbase / 2;
    const W = CAR.track / 2;
    heights[0] = groundAt(L, -W);
    heights[1] = groundAt(L, W);
    heights[2] = groundAt(-L, -W);
    heights[3] = groundAt(-L, W);
    const yWant = (heights[0] + heights[1] + heights[2] + heights[3]) / 4;
    const pitchRoad = Math.atan2((heights[0] + heights[1]) - (heights[2] + heights[3]), 4 * L);
    const rollRoad = Math.atan2((heights[0] + heights[2]) - (heights[1] + heights[3]), 4 * W);
    const latG = (car.v * car.yawRate) / G;
    const pitchWant = pitchRoad + (a / G) * CAR.pitchPerG * D2R;
    const rollWant = rollRoad - latG * CAR.rollPerG * D2R;
    const k = CAR.spring * CAR.spring;
    const c = 2 * CAR.damping * CAR.spring;
    const spring = (val, vel, want) => vel + (k * (want - val) - c * vel) * dt;
    if (car.first !== false) { car.y = yWant; car.pitch = pitchWant; car.roll = rollWant; car.first = false; }
    car.vy = spring(car.y, car.vy, yWant);
    car.vPitch = spring(car.pitch, car.vPitch, pitchWant);
    car.vRoll = spring(car.roll, car.vRoll, rollWant);
    car.y += car.vy * dt;
    car.pitch += car.vPitch * dt;
    car.roll += car.vRoll * dt;
    car.concrete = 0;
  }

  return { car, step, laneTarget };
}
