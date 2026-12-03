// App variables
const STORAGE_KEY = "drone_drop_dataset_v1";
let dataset = [];

let autoTimer = null;
let animTimer = null;
let saveTimer = null;
let windPhase = 0;

// HTML elements
const canvas = document.getElementById("sim-canvas");
const ctx = canvas.getContext("2d");

const rowCountEl = document.getElementById("row-count");
const tableMetaEl = document.getElementById("table-meta");
const tbodyEl = document.getElementById("dataset-tbody");
const btnExport = document.getElementById("btn-export");
const btnClear = document.getElementById("btn-clear");

const btnRunManual = document.getElementById("btn-run-manual");
const btnPredictPkl = document.getElementById("btn-predict-pkl");
const pklFileInput = document.getElementById("pkl-file");
const pklStatusBadge = document.getElementById("pkl-status-badge");
const pklInputsBox = document.getElementById("pkl-inputs-box");
const userPklMetricsBox = document.getElementById("user-pkl-metrics-box");
const userCmpBadge = document.getElementById("user-cmp-badge");
let pklLoaded = false;
let currentPklName = "None";

const telemetryGrid = document.getElementById("telemetry-grid");
const datasetTableCard = document.getElementById("dataset-table-card");
const pklResultCard = document.getElementById("pkl-result-card");
const pklResBadge = document.getElementById("pkl-res-badge");
const pklResEmpty = document.getElementById("pkl-res-empty");
const pklResVerdict = document.getElementById("pkl-res-verdict");
const pklResGrid = document.getElementById("pkl-res-grid");
const btnAutoStart = document.getElementById("btn-auto-start");
const btnAutoStop = document.getElementById("btn-auto-stop");
const autoModeTypeSel = document.getElementById("auto-mode-type");
const autoSpeedSel = document.getElementById("auto-speed");
const autoStatusBadge = document.getElementById("auto-status-badge");
const autoPhysicsDetails = document.getElementById("auto-physics-details");

const telDx = document.getElementById("tel-dx");
const telLand = document.getElementById("tel-land");
const telMiss = document.getElementById("tel-miss");
const telTime = document.getElementById("tel-time");
const telImpact = document.getElementById("tel-impact");

const modeManualBtn = document.getElementById("mode-manual");
const modeAutoBtn = document.getElementById("mode-auto");
const modeTestBtn = document.getElementById("mode-test");
const simFormEl = document.getElementById("sim-form");
const modePanelAuto = document.getElementById("mode-panel-auto");
const modePanelTest = document.getElementById("mode-panel-test");

// ==========================================
// 1. SAVE & LOAD DATASET (localStorage)
// ==========================================

function saveDatasetNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
  } catch (err) {
    // Ignore if browser storage is full
  }
}

function scheduleSave() {
  if (!autoTimer) {
    saveDatasetNow();
    return;
  }
  if (!saveTimer) {
    saveTimer = setTimeout(saveDatasetNow, 500);
  }
}

function loadSavedDataset() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const savedRows = JSON.parse(raw);
    if (Array.isArray(savedRows)) {
      dataset = savedRows;
    }
  } catch (err) {
    dataset = [];
  }
}

// ==========================================
// 2. SLIDERS & INPUTS
// ==========================================

function connectSliderAndBox(rangeId, numberId) {
  const rangeEl = document.getElementById(rangeId);
  const numEl = document.getElementById(numberId);

  rangeEl.addEventListener("input", function () {
    numEl.value = rangeEl.value;
    if (!autoTimer && !animTimer) drawIdlePreview();
  });

  numEl.addEventListener("input", function () {
    const val = parseFloat(numEl.value);
    if (!isNaN(val)) {
      rangeEl.value = val;
      if (!autoTimer && !animFrameIdIsRunning()) drawIdlePreview();
    }
  });
}

function animFrameIdIsRunning() {
  return animTimer !== null;
}

connectSliderAndBox("height-range", "height-num");
connectSliderAndBox("speed-range", "speed-num");
connectSliderAndBox("weight-range", "weight-num");
connectSliderAndBox("wind-range", "wind-num");
connectSliderAndBox("target-range", "target-num");
connectSliderAndBox("release-range", "release-num");

const windRadios = document.querySelectorAll('input[name="wind-dir"]');
for (let i = 0; i < windRadios.length; i++) {
  windRadios[i].addEventListener("change", function () {
    if (!autoTimer && !animTimer) drawIdlePreview();
  });
}

function readNumber(id, min, max) {
  const el = document.getElementById(id);
  let val = parseFloat(el.value);
  if (isNaN(val)) val = min;
  if (val < min) val = min;
  if (val > max) val = max;
  el.value = val;
  return val;
}

function getManualInputs() {
  const checkedWind = document.querySelector('input[name="wind-dir"]:checked');
  return {
    height: readNumber("height-num", 10, 100),
    droneSpeed: readNumber("speed-num", 5, 30),
    boxWeight: readNumber("weight-num", 0.5, 15),
    windDirection: checkedWind.value,
    windSpeed: readNumber("wind-num", 0, 15),
    targetX: readNumber("target-num", 50, 500),
    releaseX: readNumber("release-num", 0, 450),
  };
}

function randomBetween(min, max, decimals) {
  const num = min + Math.random() * (max - min);
  return Number(num.toFixed(decimals));
}

// Bell-curve random number (clusters near the middle, rarer at extremes)
function randomBell(min, max, decimals) {
  const avg = (Math.random() + Math.random() + Math.random()) / 3;
  const num = min + avg * (max - min);
  return Number(num.toFixed(decimals));
}

function getRandomInputs(isRealLife) {
  let windDir = "headwind";
  if (Math.random() >= 0.5) {
    windDir = "tailwind";
  }

  if (isRealLife) {
    return {
      height: randomBell(10, 100, 1),
      droneSpeed: randomBell(5, 30, 1),
      boxWeight: randomBell(0.5, 15, 2),
      windDirection: windDir,
      windSpeed: randomBell(0, 15, 1),
      targetX: readNumber("target-num", 50, 500),
      releaseX: randomBetween(20, 120, 0),
    };
  }

  return {
    height: randomBetween(10, 100, 1),
    droneSpeed: randomBetween(5, 30, 1),
    boxWeight: randomBetween(0.5, 15, 2),
    windDirection: windDir,
    windSpeed: randomBetween(0, 15, 1),
    targetX: readNumber("target-num", 50, 500),
    releaseX: randomBetween(20, 120, 0),
  };
}

// ==========================================
// 3. DATASET TABLE & TELEMETRY
// ==========================================

function addRowToDataset(simResult) {
  dataset.push({
    drone_height_m: simResult.drone_height_m,
    drone_speed_ms: simResult.drone_speed_ms,
    box_weight_kg: simResult.box_weight_kg,
    wind_speed_signed: simResult.wind_speed_signed,
    release_distance_m: simResult.release_distance_m,
    fall_time_s: simResult.fall_time_s,
    landing_speed_ms: simResult.landing_speed_ms,
  });
}

function refreshDatasetTable() {
  const total = dataset.length;
  rowCountEl.textContent = total.toLocaleString();
  tableMetaEl.textContent = total.toLocaleString() + " rows";
  btnExport.disabled = total === 0;
  btnClear.disabled = total === 0;

  if (total === 0) {
    tbodyEl.innerHTML = '<tr class="empty-row"><td colspan="8">No data yet. Drop a box or start Auto.</td></tr>';
    scheduleSave();
    return;
  }

  // Show only the newest 50 rows so the page stays fast
  const startIdx = Math.max(0, total - 50);
  let html = "";
  for (let i = total - 1; i >= startIdx; i--) {
    const r = dataset[i];
    html +=
      "<tr>" +
      "<td>" + (i + 1) + "</td>" +
      "<td>" + r.drone_height_m + "</td>" +
      "<td>" + r.drone_speed_ms + "</td>" +
      "<td>" + r.box_weight_kg + "</td>" +
      "<td>" + r.wind_speed_signed + "</td>" +
      "<td><strong>" + r.release_distance_m + "</strong></td>" +
      "<td>" + r.fall_time_s + "</td>" +
      "<td>" + r.landing_speed_ms + "</td>" +
      "</tr>";
  }
  tbodyEl.innerHTML = html;
  scheduleSave();
}

function showTelemetry(simResult, targetX) {
  telDx.textContent = simResult.release_distance_m.toFixed(2) + " m";
  telLand.textContent = simResult.landingX.toFixed(2) + " m";
  telTime.textContent = simResult.fall_time_s.toFixed(2) + " s";
  telImpact.textContent = simResult.landing_speed_ms.toFixed(2) + " m/s";

  if (typeof targetX === "number") {
    const miss = Math.abs(simResult.landingX - targetX);
    telMiss.textContent = miss.toFixed(2) + " m";
    telMiss.style.color = miss <= 2 ? "#16a34a" : "#dc2626";
  } else {
    telMiss.textContent = "—";
    telMiss.style.color = "#0f1a3d";
  }
}

// ==========================================
// 4. 2D CANVAS DRAWING & ANIMATION
// ==========================================

function drawDroneSprite(x, y) {
  ctx.save();
  ctx.translate(x, y);

  ctx.strokeStyle = "#0f1a3d";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-16, -2);
  ctx.lineTo(16, -2);
  ctx.stroke();

  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -6);
  ctx.lineTo(-10, -6);
  ctx.moveTo(10, -6);
  ctx.lineTo(22, -6);
  ctx.stroke();

  ctx.fillStyle = "#0f1a3d";
  ctx.fillRect(-8, -5, 16, 8);
  ctx.restore();
}

function drawScene(params, simResult, boxPos, trail, droneX) {
  // Find min/max X and Z so everything fits nicely on canvas
  let minWorldX = Math.min(0, params.releaseX) - 25;
  let maxWorldX = Math.max(150, params.releaseX + 60) + 35;

  if (typeof params.targetX === "number") {
    if (params.targetX - 25 < minWorldX) minWorldX = params.targetX - 25;
    if (params.targetX + 35 > maxWorldX) maxWorldX = params.targetX + 35;
  }
  if (simResult) {
    if (simResult.landingX - 25 < minWorldX) minWorldX = simResult.landingX - 25;
    if (simResult.landingX + 35 > maxWorldX) maxWorldX = simResult.landingX + 35;
  }

  const maxWorldZ = Math.max(115, params.height + 20);
  const padLeft = 52;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 44;
  const drawW = canvas.width - padLeft - padRight;
  const drawH = canvas.height - padTop - padBottom;

  function toPxX(wx) {
    return padLeft + ((wx - minWorldX) / (maxWorldX - minWorldX)) * drawW;
  }
  function toPxY(wz) {
    return padTop + (1 - wz / maxWorldZ) * drawH;
  }

  // Sky background
  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  skyGrad.addColorStop(0, "#e0f2fe");
  skyGrad.addColorStop(0.85, "#f8fafc");
  skyGrad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Gridlines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 1;
  ctx.font = "11px Segoe UI, sans-serif";
  ctx.fillStyle = "#475569";

  for (let z = 0; z <= maxWorldZ; z += 20) {
    const py = toPxY(z);
    ctx.beginPath();
    ctx.moveTo(padLeft, py);
    ctx.lineTo(canvas.width - padRight, py);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(z + "m", padLeft - 8, py + 4);
  }

  const xStep = maxWorldX - minWorldX > 350 ? 50 : 25;
  const firstX = Math.ceil(minWorldX / xStep) * xStep;
  for (let x = firstX; x <= maxWorldX; x += xStep) {
    const px = toPxX(x);
    ctx.beginPath();
    ctx.moveTo(px, padTop);
    ctx.lineTo(px, padTop + drawH);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillText(x + "m", px, padTop + drawH + 18);
  }

  // Wind lines
  if (params.windSpeed > 0.2) {
    const dir = params.windDirection === "tailwind" ? 1 : -1;
    ctx.strokeStyle = "rgba(59, 130, 246, 0.35)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      const y = padTop + 25 + i * (drawH / 9);
      const offset = ((windPhase * dir * (1 + params.windSpeed * 0.25) + i * 130) % drawW + drawW) % drawW;
      const xStart = padLeft + offset;
      const len = 18 + params.windSpeed * 1.4;
      ctx.beginPath();
      ctx.moveTo(xStart, y);
      ctx.lineTo(xStart + dir * len, y);
      ctx.stroke();
    }
  }

  // Ground
  const groundY = toPxY(0);
  ctx.fillStyle = "#cbd5e1";
  ctx.fillRect(padLeft, groundY, drawW, canvas.height - groundY);
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padLeft, groundY);
  ctx.lineTo(canvas.width - padRight, groundY);
  ctx.stroke();

  // Dashed release line
  const relPxX = toPxX(params.releaseX);
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = "rgba(15, 26, 61, 0.35)";
  ctx.beginPath();
  ctx.moveTo(relPxX, toPxY(params.height));
  ctx.lineTo(relPxX, groundY);
  ctx.stroke();
  ctx.restore();

  // Target flag
  if (typeof params.targetX === "number") {
    const tx = toPxX(params.targetX);
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(tx, groundY);
    ctx.lineTo(tx, groundY - 28);
    ctx.stroke();

    ctx.fillStyle = "#dc2626";
    ctx.beginPath();
    ctx.moveTo(tx, groundY - 28);
    ctx.lineTo(tx + 16, groundY - 22);
    ctx.lineTo(tx, groundY - 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#991b1b";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("TARGET", tx, groundY + 34);
  }

  // Box trail
  if (trail && trail.length > 1) {
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < trail.length; i++) {
      const px = toPxX(trail[i].x);
      const py = toPxY(trail[i].z);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Green landing dot
  if (simResult && !boxPos) {
    const lx = toPxX(simResult.landingX);
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.arc(lx, groundY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Falling box square
  if (boxPos) {
    const bx = toPxX(boxPos.x);
    const by = toPxY(boxPos.z);
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx - 6, by - 6, 12, 12);
    ctx.strokeRect(bx - 6, by - 6, 12, 12);
  }

  // Drone
  let dX = toPxX(params.releaseX);
  if (droneX !== null) dX = toPxX(droneX);
  const dY = toPxY(params.height);
  drawDroneSprite(dX, dY);

  // Wind label
  ctx.fillStyle = "#0f1a3d";
  ctx.font = "bold 12px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  const arrow = params.windDirection === "tailwind" ? "→" : "←";
  ctx.fillText("Wind: " + params.windSpeed.toFixed(1) + " m/s " + arrow + " (" + params.windDirection + ")", padLeft + 8, padTop + 16);
}

function drawIdlePreview() {
  windPhase += 1;
  drawScene(getManualInputs(), null, null, null, null);
}

function animateDrop(params, simResult, durationMs) {
  if (animTimer) clearInterval(animTimer);

  const startTime = Date.now();
  animTimer = setInterval(function () {
    const elapsed = Date.now() - startTime;
    let progress = elapsed / durationMs;
    if (progress > 1) progress = 1;

    const currentTime = progress * simResult.fall_time_s;
    const trail = [];
    let currentBox = simResult.path[0];

    for (let i = 0; i < simResult.path.length; i++) {
      const pt = simResult.path[i];
      if (pt.t <= currentTime) {
        trail.push(pt);
        currentBox = pt;
      } else {
        break;
      }
    }

    const droneX = params.releaseX + params.droneSpeed * currentTime;
    windPhase += 2;

    if (progress < 1) {
      drawScene(params, simResult, currentBox, trail, droneX);
    } else {
      clearInterval(animTimer);
      animTimer = null;
      drawScene(params, simResult, null, simResult.path, droneX);
    }
  }, 16); // ~60 FPS
}

// ==========================================
// 5. MANUAL & AUTO GENERATION
// ==========================================

btnRunManual.addEventListener("click", function () {
  if (autoTimer) stopAutoGenerator();

  const params = getManualInputs();
  const simResult = simulateDropRK4({
    height: params.height,
    droneSpeed: params.droneSpeed,
    boxWeight: params.boxWeight,
    windDirection: params.windDirection,
    windSpeed: params.windSpeed,
    releaseX: params.releaseX,
    recordPath: true,
  });

  addRowToDataset(simResult);
  refreshDatasetTable();
  showTelemetry(simResult, params.targetX);
  animateDrop(params, simResult, Math.max(500, simResult.fall_time_s * 350));
});

function startAutoGenerator() {
  if (autoTimer) return;
  if (animTimer) {
    clearInterval(animTimer);
    animTimer = null;
  }

  btnAutoStart.disabled = true;
  btnAutoStop.disabled = false;
  btnRunManual.disabled = true;
  autoStatusBadge.textContent = "Running";
  autoStatusBadge.className = "status-badge status-running";

  const isRealLife = autoModeTypeSel.value === "reallife";
  const rowsPerSec = parseInt(autoSpeedSel.value, 10) || 100;
  let tickMs = 50;
  if (rowsPerSec === 1) tickMs = 1000;
  else if (rowsPerSec === 10) tickMs = 100;

  const batchSize = Math.max(1, Math.round((rowsPerSec * tickMs) / 1000));

  function runTick() {
    let lastParams = null;
    let lastSim = null;

    for (let i = 0; i < batchSize; i++) {
      lastParams = getRandomInputs(isRealLife);
      lastSim = simulateDropRK4({
        height: lastParams.height,
        droneSpeed: lastParams.droneSpeed,
        boxWeight: lastParams.boxWeight,
        windDirection: lastParams.windDirection,
        windSpeed: lastParams.windSpeed,
        releaseX: lastParams.releaseX,
        recordPath: i === batchSize - 1,
        realLifeMode: isRealLife,
      });
      addRowToDataset(lastSim);
    }

    refreshDatasetTable();
    if (lastSim) {
      showTelemetry(lastSim, lastParams.targetX);
      if (rowsPerSec === 1) {
        animateDrop(lastParams, lastSim, 750);
      } else {
        windPhase += 3;
        const finalDroneX = lastParams.releaseX + lastParams.droneSpeed * lastSim.fall_time_s;
        drawScene(lastParams, lastSim, null, lastSim.path, finalDroneX);
      }
    }
  }

  runTick();
  autoTimer = setInterval(runTick, tickMs);
}

function stopAutoGenerator() {
  if (!autoTimer) return;
  clearInterval(autoTimer);
  autoTimer = null;

  btnAutoStart.disabled = false;
  btnAutoStop.disabled = true;
  btnRunManual.disabled = false;
  autoStatusBadge.textContent = "Stopped";
  autoStatusBadge.className = "status-badge status-idle";
  saveDatasetNow();
}

function updateAutoPhysicsDetails() {
  if (autoModeTypeSel.value === "reallife") {
    autoPhysicsDetails.innerHTML =
      "<strong>Real-Life Physics Details</strong>" +
      "<ul>" +
      "<li><b>Sampling:</b> Bell-curve (natural flight spread)</li>" +
      "<li><b>Wind Gusts:</b> &plusmn;1.8 m/s gust + &plusmn;0.6 m/s turbulence</li>" +
      "<li><b>Sensor Noise:</b> Height &plusmn;0.6m, Speed &plusmn;0.4m/s, Weight &plusmn;0.08kg, Wind &plusmn;0.7m/s</li>" +
      "<li><b>Solver:</b> RK4 (&Delta;t = 0.005s), Quadratic Drag (Cd=1.05, A=0.09m&sup2;)</li>" +
      "</ul>";
  } else {
    autoPhysicsDetails.innerHTML =
      "<strong>Clean Exact Physics Details</strong>" +
      "<ul>" +
      "<li><b>Sampling:</b> Uniform random across full ranges</li>" +
      "<li><b>Wind:</b> Steady constant wind (0 gusts, 0 turbulence)</li>" +
      "<li><b>Sensors:</b> Exact values (0 measurement noise)</li>" +
      "<li><b>Solver:</b> Deterministic RK4 (&Delta;t = 0.005s), Quadratic Drag (Cd=1.05, A=0.09m&sup2;)</li>" +
      "</ul>";
  }
}

autoModeTypeSel.addEventListener("change", updateAutoPhysicsDetails);

btnAutoStart.addEventListener("click", startAutoGenerator);
btnAutoStop.addEventListener("click", stopAutoGenerator);

// ==========================================
// 6. EXPORT CSV & CLEAR
// ==========================================

btnExport.addEventListener("click", function () {
  if (dataset.length === 0) return;

  const headers = [
    "drone_height_m",
    "drone_speed_ms",
    "box_weight_kg",
    "wind_speed_signed",
    "release_distance_m",
    "fall_time_s",
    "landing_speed_ms",
  ];
  const lines = [headers.join(",")];

  for (let i = 0; i < dataset.length; i++) {
    const r = dataset[i];
    const rowValues = [
      r.drone_height_m,
      r.drone_speed_ms,
      r.box_weight_kg,
      r.wind_speed_signed,
      r.release_distance_m,
      r.fall_time_s,
      r.landing_speed_ms,
    ];
    lines.push(rowValues.join(","));
  }

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "drone_drop_dataset_" + dataset.length + "_rows.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

btnClear.addEventListener("click", function () {
  if (autoTimer) stopAutoGenerator();
  dataset = [];
  saveDatasetNow();
  refreshDatasetTable();
  telDx.textContent = "—";
  telLand.textContent = "—";
  telMiss.textContent = "—";
  telTime.textContent = "—";
  telImpact.textContent = "—";
  drawIdlePreview();
});

// ==========================================
// 7. MODE TABS & .PKL TEST SIMULATION
// ==========================================

function switchMode(mode) {
  modeManualBtn.classList.toggle("active", mode === "manual");
  modeAutoBtn.classList.toggle("active", mode === "auto");
  modeTestBtn.classList.toggle("active", mode === "test");

  simFormEl.hidden = mode !== "manual";
  modePanelAuto.hidden = mode !== "auto";
  modePanelTest.hidden = mode !== "test";

  // Show telemetry + dataset table only in Manual & Auto; show unified ML result card in Test
  telemetryGrid.hidden = mode === "test";
  datasetTableCard.hidden = mode === "test";
  pklResultCard.hidden = mode !== "test";
}

modeManualBtn.addEventListener("click", function () { switchMode("manual"); });
modeAutoBtn.addEventListener("click", function () { switchMode("auto"); });
modeTestBtn.addEventListener("click", function () { switchMode("test"); });

function checkPklModelStatus() {
  fetch("/api/model-status")
    .then(function (res) { return res.json(); })
    .then(function () {
      // Wait until the user explicitly selects a .pkl file in the browser
      pklLoaded = false;
      currentPklName = "None";
      pklStatusBadge.textContent = "No .pkl";
      pklStatusBadge.className = "status-badge status-idle";
    })
    .catch(function () {
      pklLoaded = false;
      currentPklName = "None";
      pklStatusBadge.textContent = "Server Offline";
      pklStatusBadge.className = "status-badge status-idle";
    });
}

function setTestDefaultInputs() {
  document.getElementById("pkl-height").value = "50";
  document.getElementById("pkl-speed").value = "15";
  document.getElementById("pkl-weight").value = "2.0";
  document.getElementById("pkl-wind").value = "5";
  document.getElementById("pkl-wind-dir").value = "headwind";
  document.getElementById("pkl-target").value = "200";
}

pklFileInput.addEventListener("change", function (e) {
  const file = e.target.files[0];
  if (!file) return;

  pklStatusBadge.textContent = "Uploading...";
  fetch("/api/upload-model", {
    method: "POST",
    headers: { "X-Model-Name": file.name },
    body: file,
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (data.error) {
        alert("Model upload failed: " + data.error);
        checkPklModelStatus();
        return;
      }
      pklLoaded = true;
      currentPklName = data.model_name;
      pklStatusBadge.textContent = data.model_name;
      pklStatusBadge.className = "status-badge status-running";
      setTestDefaultInputs();
      pklInputsBox.hidden = false;

      if (data.metrics) {
        userPklMetricsBox.hidden = false;
        document.getElementById("user-m-name").textContent = data.model_name;
        document.getElementById("user-m-r2").textContent = data.metrics.r2.toFixed(4);
        document.getElementById("user-m-mae").textContent = data.metrics.mae.toFixed(2) + "m";
        document.getElementById("user-m-rmse").textContent = data.metrics.rmse.toFixed(2) + "m";
        document.getElementById("user-m-miss").textContent = data.metrics.mean_miss.toFixed(2) + "m";

        const diff = data.metrics.mean_miss - 0.41;
        if (diff < -0.005) {
          userCmpBadge.textContent = "Beats Shaurya's!";
          userCmpBadge.className = "status-badge status-running";
        } else if (diff <= 0.005) {
          userCmpBadge.textContent = "Matches Shaurya's";
          userCmpBadge.className = "status-badge status-running";
        } else {
          userCmpBadge.textContent = "+" + diff.toFixed(2) + "m vs Shaurya";
          userCmpBadge.className = "status-badge status-idle";
        }
      }
    })
    .catch(function (err) {
      alert("Upload error: " + err.message);
      checkPklModelStatus();
    });
});

function predictWithPkl(rowsList, callback) {
  fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rows: rowsList }),
  })
    .then(function (res) { return res.json(); })
    .then(function (data) {
      if (data.error) {
        alert("Prediction error: " + data.error);
        return;
      }
      callback(data.predictions);
    })
    .catch(function (err) {
      alert("Could not reach Python server: " + err.message);
    });
}

btnPredictPkl.addEventListener("click", function () {
  if (!pklLoaded) return;
  if (autoTimer) stopAutoGenerator();

  const height = readNumber("pkl-height", 10, 100);
  const droneSpeed = readNumber("pkl-speed", 5, 30);
  const boxWeight = readNumber("pkl-weight", 0.5, 15);
  const windDirection = document.getElementById("pkl-wind-dir").value;
  const windSpeed = readNumber("pkl-wind", 0, 15);
  const targetX = readNumber("pkl-target", 50, 500);

  let windSigned = -windSpeed;
  if (windDirection === "tailwind") windSigned = windSpeed;

  const oneRow = [{
    drone_height_m: height,
    drone_speed_ms: droneSpeed,
    box_weight_kg: boxWeight,
    wind_speed_signed: windSigned,
  }];

  predictWithPkl(oneRow, function (preds) {
    const predictedDx = preds[0];
    const releaseX = targetX - predictedDx;

    // Also run exact physics from 0 to compare true lead distance vs predicted
    const trueSim = simulateDropRK4({
      height: height,
      droneSpeed: droneSpeed,
      boxWeight: boxWeight,
      windDirection: windDirection,
      windSpeed: windSpeed,
      releaseX: 0,
      recordPath: false,
    });

    const simResult = simulateDropRK4({
      height: height,
      droneSpeed: droneSpeed,
      boxWeight: boxWeight,
      windDirection: windDirection,
      windSpeed: windSpeed,
      releaseX: releaseX,
      recordPath: true,
    });

    const simParams = {
      height: height,
      droneSpeed: droneSpeed,
      boxWeight: boxWeight,
      windDirection: windDirection,
      windSpeed: windSpeed,
      targetX: targetX,
      releaseX: releaseX,
    };

    const missDistance = Math.abs(simResult.landingX - targetX);
    const predError = Math.abs(predictedDx - trueSim.release_distance_m);
    const passed = missDistance <= 2.0;

    let timeToRelease = "—";
    if (droneSpeed !== 0) {
      timeToRelease = (releaseX / droneSpeed).toFixed(2) + " s";
    }

    // Fill unified ML Result Card + 1-line delivery verdict
    pklResEmpty.hidden = true;
    pklResVerdict.hidden = false;
    pklResGrid.hidden = false;

    if (missDistance <= 1.0) {
      pklResVerdict.textContent = "Accurate drop! Box landed " + missDistance.toFixed(2) + " m from the target — delivery succeeded.";
      pklResVerdict.className = "pkl-res-verdict verdict-pass";
    } else if (passed) {
      pklResVerdict.textContent = "Acceptable drop! Box landed within the 2 m target zone (" + missDistance.toFixed(2) + " m off) — delivery succeeded.";
      pklResVerdict.className = "pkl-res-verdict verdict-pass";
    } else {
      pklResVerdict.textContent = "Delivery failed! Miss distance (" + missDistance.toFixed(2) + " m) is too high, so the box missed the target.";
      pklResVerdict.className = "pkl-res-verdict verdict-fail";
    }

    pklResBadge.textContent = passed ? "PASS (<= 2m)" : "MISS (> 2m)";
    pklResBadge.className = passed ? "status-badge status-running" : "status-badge";
    if (!passed) {
      pklResBadge.style.background = "#fee2e2";
      pklResBadge.style.color = "#991b1b";
    } else {
      pklResBadge.style.background = "";
      pklResBadge.style.color = "";
    }

    document.getElementById("res-model").textContent = currentPklName;
    document.getElementById("res-pred-dx").textContent = predictedDx.toFixed(2) + " m";
    document.getElementById("res-true-dx").textContent = trueSim.release_distance_m.toFixed(2) + " m";
    document.getElementById("res-error").textContent = predError.toFixed(2) + " m";
    document.getElementById("res-release-x").textContent = releaseX.toFixed(2) + " m";
    document.getElementById("res-target-x").textContent = targetX.toFixed(2) + " m";
    document.getElementById("res-land-x").textContent = simResult.landingX.toFixed(2) + " m";
    document.getElementById("res-miss").textContent = missDistance.toFixed(2) + " m";
    document.getElementById("res-miss").style.color = passed ? "#16a34a" : "#dc2626";
    document.getElementById("res-t-release").textContent = timeToRelease;
    document.getElementById("res-fall-time").textContent = simResult.fall_time_s.toFixed(2) + " s";
    document.getElementById("res-impact").textContent = simResult.landing_speed_ms.toFixed(2) + " m/s";
    document.getElementById("res-inputs").textContent =
      height + "m, " + droneSpeed + "m/s, " + boxWeight + "kg, " + windSigned + "m/s";

    showTelemetry(simResult, targetX);
    animateDrop(simParams, simResult, Math.max(500, simResult.fall_time_s * 350));
  });
});

// ==========================================
// 8. STARTUP
// ==========================================

window.addEventListener("beforeunload", saveDatasetNow);
loadSavedDataset();
refreshDatasetTable();
drawIdlePreview();
checkPklModelStatus();
updateAutoPhysicsDetails();
