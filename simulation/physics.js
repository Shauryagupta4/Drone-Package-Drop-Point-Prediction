// Physics constants for a fixed 0.30m x 0.30m box
const AIR_DENSITY = 1.225;
const DRAG_COEFF = 1.05;
const BOX_AREA = 0.09;
const GRAVITY = 9.81;
const TIME_STEP = 0.005;

// Calculate how fast x, z, vx, and vz are changing right now
function getSlope(vx, vz, dragFactor, windSpeedSigned) {
  const relVx = vx - windSpeedSigned;
  const relVz = vz;
  const relSpeed = Math.sqrt(relVx * relVx + relVz * relVz);

  const ax = -dragFactor * relSpeed * relVx;
  const az = -GRAVITY - dragFactor * relSpeed * relVz;

  return [vx, vz, ax, az];
}

// Run one full drop simulation from release height down to ground (z = 0)
function simulateDropRK4(options) {
  const height = options.height;
  const droneSpeed = options.droneSpeed;
  const boxWeight = options.boxWeight;
  const windDirection = options.windDirection;
  const windSpeed = options.windSpeed;
  const releaseX = options.releaseX || 0;
  const recordPath = options.recordPath || false;
  const realLifeMode = options.realLifeMode || false;

  const dt = TIME_STEP;
  const dragFactor = (0.5 * AIR_DENSITY * DRAG_COEFF * BOX_AREA) / boxWeight;

  let windSigned = -windSpeed;
  if (windDirection === "tailwind") {
    windSigned = windSpeed;
  }

  // In Real-Life mode, add a random mid-air wind gust during the fall
  let activeWind = windSigned;
  if (realLifeMode) {
    const gust = (Math.random() * 2 - 1) * 1.8; // up to +/- 1.8 m/s gust
    activeWind = windSigned + gust;
  }

  let t = 0;
  let x = releaseX;
  let z = height;
  let vx = droneSpeed;
  let vz = 0;

  const path = [];
  if (recordPath) {
    path.push({ t: t, x: x, z: z });
  }

  let step = 0;
  while (z > 0 && step < 20000) {
    const prevT = t;
    const prevX = x;
    const prevZ = z;
    const prevVx = vx;
    const prevVz = vz;

    // In Real-Life mode, add small air turbulence at each step
    let stepWind = activeWind;
    if (realLifeMode) {
      stepWind = activeWind + (Math.random() * 2 - 1) * 0.6;
    }

    // 4 RK4 steps (k1, k2, k3, k4)
    const k1 = getSlope(vx, vz, dragFactor, stepWind);
    const k2 = getSlope(vx + 0.5 * dt * k1[2], vz + 0.5 * dt * k1[3], dragFactor, stepWind);
    const k3 = getSlope(vx + 0.5 * dt * k2[2], vz + 0.5 * dt * k2[3], dragFactor, stepWind);
    const k4 = getSlope(vx + dt * k3[2], vz + dt * k3[3], dragFactor, stepWind);

    x = x + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
    z = z + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
    vx = vx + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
    vz = vz + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
    t = t + dt;
    step = step + 1;

    // If the box went below ground, find the exact point where z = 0
    if (z <= 0) {
      const fraction = prevZ / (prevZ - z);
      x = prevX + fraction * (x - prevX);
      t = prevT + fraction * dt;
      vx = prevVx + fraction * (vx - prevVx);
      vz = prevVz + fraction * (vz - prevVz);
      z = 0;
    }

    if (recordPath && (step % 3 === 0 || z === 0)) {
      path.push({ t: t, x: x, z: z });
    }
  }

  const landingSpeed = Math.sqrt(vx * vx + vz * vz);
  const releaseDistance = x - releaseX;

  // In Real-Life mode, drone sensors have small measurement noise
  let measuredHeight = height;
  let measuredSpeed = droneSpeed;
  let measuredWeight = boxWeight;
  let measuredWind = windSigned;

  if (realLifeMode) {
    measuredHeight = Math.max(5, height + (Math.random() * 2 - 1) * 0.6);
    measuredSpeed = Math.max(1, droneSpeed + (Math.random() * 2 - 1) * 0.4);
    measuredWeight = Math.max(0.2, boxWeight + (Math.random() * 2 - 1) * 0.08);
    measuredWind = windSigned + (Math.random() * 2 - 1) * 0.7;
  }

  return {
    drone_height_m: Number(measuredHeight.toFixed(2)),
    drone_speed_ms: Number(measuredSpeed.toFixed(2)),
    box_weight_kg: Number(measuredWeight.toFixed(2)),
    wind_speed_signed: Number(measuredWind.toFixed(2)),
    release_distance_m: Number(releaseDistance.toFixed(4)),
    fall_time_s: Number(t.toFixed(4)),
    landing_speed_ms: Number(landingSpeed.toFixed(4)),
    releaseX: releaseX,
    landingX: x,
    path: recordPath ? path : null,
  };
}
