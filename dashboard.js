import { createVoiceBirdFirebase } from "./firebase.js";

const ui = {
  connectionDot: document.querySelector("#connectionDot"),
  connectionText: document.querySelector("#connectionText"),
  authStatus: document.querySelector("#authStatus"),
  databaseStatus: document.querySelector("#databaseStatus"),
  sensorState: document.querySelector("#sensorState"),
  statusMessage: document.querySelector("#statusMessage"),
  soundValue: document.querySelector("#soundValue"),
  detectedValue: document.querySelector("#detectedValue"),
  detectedBadge: document.querySelector("#detectedBadge"),
  intensityLabel: document.querySelector("#intensityLabel"),
  intensityGauge: document.querySelector("#intensityGauge"),
  soundMeterFill: document.querySelector("#soundMeterFill"),
  thresholdValue: document.querySelector("#thresholdValue"),
  lastUpdate: document.querySelector("#lastUpdateValue"),
  peak: document.querySelector("#peakValue"),
  average: document.querySelector("#averageValue"),
  latency: document.querySelector("#latencyValue"),
  sampleCount: document.querySelector("#sampleCountValue"),
  sampleBars: document.querySelector("#sampleBars"),
  chart: document.querySelector("#intensityChart")
};

const legacyGameConfig = window.VOICEBIRD_GAME_CONFIG ?? {};
const dashboardConfig = {
  threshold: legacyGameConfig.soundThreshold ?? 100,
  maxValue: 1024,
  historySize: 90,
  barCount: 32,
  staleMs: 5000,
  ...(window.SOUND_DASHBOARD_CONFIG ?? {})
};

const state = {
  firebase: {
    configured: false,
    firebase: false,
    auth: false,
    realtime: false,
    error: ""
  },
  samples: [],
  latest: {
    exists: false,
    value: 0,
    detected: false,
    timestamp: 0,
    clientReceivedAt: 0
  },
  peak: 0
};

const chartContext = ui.chart.getContext("2d");

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isDetected(sample = state.latest) {
  return sample.exists && sample.value > dashboardConfig.threshold;
}

function isStale(sample = state.latest) {
  return !sample.clientReceivedAt || Date.now() - sample.clientReceivedAt > dashboardConfig.staleMs;
}

function formatLatency(sample = state.latest) {
  if (!sample.timestamp) {
    return "--";
  }

  const latency = Date.now() - sample.timestamp;
  if (latency < 0 || latency > 60000) {
    return "--";
  }

  return `${latency} ms`;
}

function formatLastUpdate(sample = state.latest) {
  if (!sample.clientReceivedAt) {
    return "--";
  }

  const seconds = Math.max(0, Math.round((Date.now() - sample.clientReceivedAt) / 1000));
  return seconds <= 1 ? "now" : `${seconds}s ago`;
}

function intensityLabel(value) {
  if (!state.latest.exists) {
    return "No reading";
  }

  const ratio = value / dashboardConfig.maxValue;
  if (ratio >= 0.75) {
    return "Very loud";
  }
  if (ratio >= 0.45) {
    return "Loud";
  }
  if (ratio >= 0.18) {
    return "Moderate";
  }
  return "Quiet";
}

function addSample(data) {
  if (!data.exists) {
    state.latest = data;
    return;
  }

  const sample = {
    ...data,
    value: clamp(Math.round(data.value), 0, dashboardConfig.maxValue),
    detected: data.value > dashboardConfig.threshold
  };

  state.latest = sample;
  state.samples.push(sample);
  state.samples = state.samples.slice(-dashboardConfig.historySize);
  state.peak = Math.max(state.peak, sample.value);
}

function getAverage() {
  if (!state.samples.length) {
    return 0;
  }

  const total = state.samples.reduce((sum, sample) => sum + sample.value, 0);
  return Math.round(total / state.samples.length);
}

function updateConnectionUi() {
  ui.connectionDot.classList.remove("status-online", "status-warn");

  if (!firebaseClient.isConfigured()) {
    ui.connectionDot.classList.add("status-warn");
    ui.connectionText.textContent = "Config needed";
    ui.authStatus.textContent = "Not started";
    ui.databaseStatus.textContent = "Not connected";
    ui.statusMessage.textContent = "Create frontend/config.local.js with your Firebase web config.";
    return;
  }

  ui.authStatus.textContent = state.firebase.auth ? "Anonymous user active" : "Signing in";
  ui.databaseStatus.textContent = state.firebase.realtime ? "Listening" : "Connecting";

  if (state.firebase.auth && state.firebase.realtime) {
    ui.connectionDot.classList.add("status-online");
    ui.connectionText.textContent = isStale() ? "Waiting for sensor" : "Live";
    ui.statusMessage.textContent = isStale()
      ? "Firebase is connected. Waiting for the next ESP8266 sensor update."
      : "Firebase is connected and live sensor data is updating.";
    return;
  }

  if (state.firebase.firebase) {
    ui.connectionDot.classList.add("status-warn");
    ui.connectionText.textContent = "Connecting";
    ui.statusMessage.textContent = "Opening anonymous auth and the realtime database listener.";
    return;
  }

  ui.connectionText.textContent = state.firebase.error || "Offline";
  ui.statusMessage.textContent = state.firebase.error || "Firebase is offline.";
}

function updateReadingUi() {
  const value = state.latest.exists ? state.latest.value : 0;
  const level = clamp(value / dashboardConfig.maxValue, 0, 1);
  const detected = isDetected();
  const stale = isStale();

  ui.soundValue.textContent = String(value);
  ui.intensityLabel.textContent = stale ? "Waiting" : intensityLabel(value);
  ui.thresholdValue.textContent = String(dashboardConfig.threshold);
  ui.detectedValue.textContent = detected ? "YES" : "NO";
  ui.detectedBadge.textContent = stale ? "Waiting" : detected ? "Above threshold" : "Below threshold";
  ui.detectedBadge.classList.toggle("detected", detected && !stale);
  ui.detectedBadge.classList.toggle("quiet", !detected && !stale);
  ui.sensorState.textContent = stale ? "No recent update" : detected ? "Sound detected" : "Below threshold";
  ui.lastUpdate.textContent = formatLastUpdate();
  ui.peak.textContent = String(state.peak);
  ui.average.textContent = String(getAverage());
  ui.latency.textContent = formatLatency();
  ui.sampleCount.textContent = String(state.samples.length);
  ui.soundMeterFill.style.width = `${Math.round(level * 100)}%`;
  ui.intensityGauge.style.setProperty("--level", `${Math.round(level * 100)}%`);
  ui.intensityGauge.setAttribute("aria-valuenow", String(value));
}

function drawChart() {
  const rect = ui.chart.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));

  if (ui.chart.width !== width || ui.chart.height !== height) {
    ui.chart.width = width;
    ui.chart.height = height;
  }

  chartContext.setTransform(dpr, 0, 0, dpr, 0, 0);
  chartContext.clearRect(0, 0, rect.width, rect.height);

  const padding = 28;
  const plotWidth = Math.max(1, rect.width - padding * 2);
  const plotHeight = Math.max(1, rect.height - padding * 2);
  const samples = state.samples;

  chartContext.strokeStyle = "rgba(16, 32, 51, 0.1)";
  chartContext.lineWidth = 1;
  chartContext.font = "12px system-ui, sans-serif";
  chartContext.fillStyle = "#637487";

  for (let i = 0; i <= 4; i += 1) {
    const y = padding + (plotHeight / 4) * i;
    chartContext.beginPath();
    chartContext.moveTo(padding, y);
    chartContext.lineTo(padding + plotWidth, y);
    chartContext.stroke();
  }

  const thresholdY = padding + plotHeight - (dashboardConfig.threshold / dashboardConfig.maxValue) * plotHeight;
  chartContext.strokeStyle = "rgba(239, 83, 80, 0.6)";
  chartContext.setLineDash([6, 6]);
  chartContext.beginPath();
  chartContext.moveTo(padding, thresholdY);
  chartContext.lineTo(padding + plotWidth, thresholdY);
  chartContext.stroke();
  chartContext.setLineDash([]);
  chartContext.fillText(`Threshold ${dashboardConfig.threshold}`, padding + 6, thresholdY - 8);

  if (samples.length < 2) {
    chartContext.fillStyle = "#637487";
    chartContext.fillText("Waiting for sensor samples", padding, padding + 20);
    return;
  }

  const points = samples.map((sample, index) => {
    const x = padding + (plotWidth * index) / Math.max(samples.length - 1, 1);
    const y = padding + plotHeight - (sample.value / dashboardConfig.maxValue) * plotHeight;
    return { x, y };
  });

  const gradient = chartContext.createLinearGradient(0, padding, 0, padding + plotHeight);
  gradient.addColorStop(0, "rgba(8, 167, 201, 0.26)");
  gradient.addColorStop(1, "rgba(8, 167, 201, 0.02)");

  chartContext.beginPath();
  chartContext.moveTo(points[0].x, padding + plotHeight);
  points.forEach((point) => chartContext.lineTo(point.x, point.y));
  chartContext.lineTo(points[points.length - 1].x, padding + plotHeight);
  chartContext.closePath();
  chartContext.fillStyle = gradient;
  chartContext.fill();

  chartContext.beginPath();
  points.forEach((point, index) => {
    if (index === 0) {
      chartContext.moveTo(point.x, point.y);
    } else {
      chartContext.lineTo(point.x, point.y);
    }
  });
  chartContext.strokeStyle = "#08a7c9";
  chartContext.lineWidth = 3;
  chartContext.stroke();

  const latestPoint = points[points.length - 1];
  chartContext.beginPath();
  chartContext.arc(latestPoint.x, latestPoint.y, 5, 0, Math.PI * 2);
  chartContext.fillStyle = isDetected(samples[samples.length - 1]) ? "#ef5350" : "#16a34a";
  chartContext.fill();
}

function renderBars() {
  const samples = state.samples.slice(-dashboardConfig.barCount);
  const emptyCount = Math.max(0, dashboardConfig.barCount - samples.length);
  const bars = [
    ...Array.from({ length: emptyCount }, () => ({ value: 0, detected: false })),
    ...samples
  ];

  ui.sampleBars.innerHTML = bars
    .map((sample) => {
      const height = Math.max(4, Math.round((sample.value / dashboardConfig.maxValue) * 118));
      const detectedClass = isDetected(sample) ? " detected" : "";
      return `<span class="sample-bar${detectedClass}" style="height:${height}px"></span>`;
    })
    .join("");
}

function render() {
  updateConnectionUi();
  updateReadingUi();
  drawChart();
  renderBars();
}

const firebaseClient = createVoiceBirdFirebase({
  onSoundData(data) {
    addSample(data);
    render();
  },
  onStatus(status) {
    state.firebase = status;
    render();
  },
  onError(error) {
    console.warn("Sound dashboard Firebase error:", error.message);
  }
});

window.addEventListener("resize", drawChart);

render();
firebaseClient.connect();
setInterval(render, 1000);
