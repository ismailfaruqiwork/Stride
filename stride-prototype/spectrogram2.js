const {
  SciChartSurface,
  NumericAxis,
  EAutoRange,
  XyDataSeries,
  UniformHeatmapDataSeries,
  UniformHeatmapRenderableSeries,
  FastLineRenderableSeries,
  ZoomPanModifier,
  MouseWheelZoomModifier,
  ZoomExtentsModifier,
  RubberBandXyZoomModifier,
  CursorModifier,
  HeatmapColorMap,
  BoxAnnotation,
  ECoordinateMode,
  NumberRange,
  SciChartJsNavyTheme
} = SciChart;

// SciChart from CDN auto-loads wasm/data from CDN in this mode.
SciChartSurface.useWasmFromCDN();

const wavFileInput = document.getElementById("wavFileInput");
const channelSelect = document.getElementById("channelSelect");
const fftSizeSelect = document.getElementById("fftSizeSelect");
const hopSelect = document.getElementById("hopSelect");
const maxFreqSelect = document.getElementById("maxFreqSelect");
const colorMapSelect = document.getElementById("colorMapSelect");
const renderBtn = document.getElementById("renderBtn");
const addBoxBtn = document.getElementById("addBoxBtn");
const clearBoxesBtn = document.getElementById("clearBoxesBtn");

const annoLabel = document.getElementById("annoLabel");
const annoConfidence = document.getElementById("annoConfidence");
const annoNotes = document.getElementById("annoNotes");

const metaFile = document.getElementById("metaFile");
const metaSampleRate = document.getElementById("metaSampleRate");
const metaChannels = document.getElementById("metaChannels");
const metaDuration = document.getElementById("metaDuration");
const metaSamples = document.getElementById("metaSamples");
const metaChannel = document.getElementById("metaChannel");
const metaTime = document.getElementById("metaTime");
const metaFreq = document.getElementById("metaFreq");
const metaBoxes = document.getElementById("metaBoxes");
const metaColorMap = document.getElementById("metaColorMap");
const annotationList = document.getElementById("annotationList");

const progressFill = document.getElementById("progressFill");
const progressText = document.getElementById("progressText");

const state = {
  audioBuffer: null,
  fileName: "",
  channelData: null,
  sampleRate: 0,
  duration: 0,
  boxes: [],
  surfaces: {},
  heatmapSeries: null,
  waveformLine: null,
  rmsLine: null,
  dominantLine: null
};

function setProgress(percent, text) {
  progressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  progressText.textContent = text;
}

function updateMetadata() {
  metaFile.textContent = state.fileName || "--";
  metaSampleRate.textContent = state.sampleRate ? `${state.sampleRate} Hz` : "--";
  metaChannels.textContent = state.audioBuffer ? String(state.audioBuffer.numberOfChannels) : "--";
  metaDuration.textContent = state.duration ? `${state.duration.toFixed(2)} s` : "--";
  metaSamples.textContent = state.channelData ? state.channelData.length.toLocaleString() : "--";
  metaChannel.textContent = state.audioBuffer ? `Channel ${parseInt(channelSelect.value, 10) + 1}` : "--";
  metaBoxes.textContent = String(state.boxes.length);
  metaColorMap.textContent = colorMapSelect.value;
}

function renderAnnotationList() {
  annotationList.innerHTML = "";

  if (state.boxes.length === 0) {
    annotationList.innerHTML = `
      <div class="annotation-item">
        <strong>No annotations</strong>
        <span>Add a box to begin.</span>
      </div>
    `;
    return;
  }

  state.boxes.forEach((box, idx) => {
    const div = document.createElement("div");
    div.className = "annotation-item";
    div.innerHTML = `
      <strong>${idx + 1}. ${box.label}</strong>
      <span>Confidence: ${box.confidence.toFixed(2)}</span>
      <span>Time: ${box.x1.toFixed(2)} - ${box.x2.toFixed(2)} s</span>
      <span>Freq: ${box.y1.toFixed(2)} - ${box.y2.toFixed(2)} kHz</span>
    `;
    annotationList.appendChild(div);
  });
}

async function initSurface(divId, xTitle, yTitle) {
  const { sciChartSurface, wasmContext } = await SciChartSurface.create(divId, {
    theme: new SciChartJsNavyTheme()
  });

  sciChartSurface.background = "#ffffff";

  const xAxis = new NumericAxis(wasmContext, {
    axisTitle: xTitle,
    autoRange: EAutoRange.Once
  });

  const yAxis = new NumericAxis(wasmContext, {
    axisTitle: yTitle,
    autoRange: EAutoRange.Once
  });

  sciChartSurface.xAxes.add(xAxis);
  sciChartSurface.yAxes.add(yAxis);

  sciChartSurface.chartModifiers.add(
    new ZoomPanModifier(),
    new MouseWheelZoomModifier(),
    new ZoomExtentsModifier(),
    new RubberBandXyZoomModifier(),
    new CursorModifier({ showTooltip: true, showAxisLabels: true })
  );

  return { sciChartSurface, wasmContext, xAxis, yAxis };
}

async function initCharts() {
  state.surfaces.waveform = await initSurface("waveformRoot", "Time (s)", "Amplitude");
  state.surfaces.spectrogram = await initSurface("spectrogramRoot", "Time (s)", "Frequency (kHz)");
  state.surfaces.rms = await initSurface("rmsRoot", "Time (s)", "RMS");
  state.surfaces.dominant = await initSurface("dominantRoot", "Time (s)", "kHz");
}

function populateChannelSelect(audioBuffer) {
  channelSelect.innerHTML = "";
  for (let i = 0; i < audioBuffer.numberOfChannels; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = `Channel ${i + 1}`;
    channelSelect.appendChild(opt);
  }
  channelSelect.disabled = false;
}

function loadSelectedChannel() {
  if (!state.audioBuffer) return;
  const ch = parseInt(channelSelect.value, 10);
  state.channelData = state.audioBuffer.getChannelData(ch).slice(0);
  updateMetadata();
}

function hannWindow(size) {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

function dftMag(frame) {
  const N = frame.length;
  const half = Math.floor(N / 2);
  const mags = new Float32Array(half);

  for (let k = 0; k < half; k++) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < N; n++) {
      const angle = (2 * Math.PI * k * n) / N;
      re += frame[n] * Math.cos(angle);
      im -= frame[n] * Math.sin(angle);
    }
    mags[k] = Math.sqrt(re * re + im * im);
  }
  return mags;
}

function computeSpectrogram(samples, sampleRate, fftSize, hopSize, maxFreqKHz) {
  const window = hannWindow(fftSize);
  const frameCount = Math.max(0, Math.floor((samples.length - fftSize) / hopSize) + 1);
  const fullBins = Math.floor(fftSize / 2);
  const maxBin = Math.min(fullBins - 1, Math.floor((maxFreqKHz * 1000) / (sampleRate / fftSize)));

  const zValues = [];
  const times = [];
  const rms = [];
  const dominantFreq = [];

  for (let row = 0; row <= maxBin; row++) {
    zValues.push(new Array(frameCount).fill(-120));
  }

  for (let frameIdx = 0; frameIdx < frameCount; frameIdx++) {
    if (frameIdx % 20 === 0) {
      const p = 10 + Math.round((frameIdx / Math.max(1, frameCount - 1)) * 70);
      setProgress(p, `Computing STFT... ${frameIdx + 1}/${frameCount}`);
    }

    const start = frameIdx * hopSize;
    const frame = new Float32Array(fftSize);

    let sumSq = 0;
    for (let i = 0; i < fftSize; i++) {
      const v = samples[start + i] * window[i];
      frame[i] = v;
      sumSq += v * v;
    }

    const mags = dftMag(frame);

    let maxDb = -120;
    let maxIdx = 0;

    for (let k = 0; k <= maxBin; k++) {
      let db = 20 * Math.log10(mags[k] + 1e-12);
      if (!Number.isFinite(db)) db = -120;
      if (db < -120) db = -120;
      if (db > 20) db = 20;

      zValues[k][frameIdx] = db;

      if (db > maxDb) {
        maxDb = db;
        maxIdx = k;
      }
    }

    times.push((start + fftSize / 2) / sampleRate);
    rms.push(Math.sqrt(sumSq / fftSize));
    dominantFreq.push((maxIdx * sampleRate) / fftSize / 1000);
  }

  const freqStep = sampleRate / fftSize / 1000;
  return {
    zValues,
    xStart: 0,
    xStep: frameCount > 1 ? times[1] - times[0] : hopSize / sampleRate,
    yStart: 0,
    yStep: freqStep,
    times,
    rms,
    dominantFreq,
    yMax: maxBin * freqStep
  };
}

function getColorMapOptions() {
  const selected = colorMapSelect.value;

  if (selected === "greys") {
    return {
      minimum: -120,
      maximum: 20,
      gradientStops: [
        { offset: 0, color: "#000000" },
        { offset: 0.5, color: "#888888" },
        { offset: 1, color: "#ffffff" }
      ]
    };
  }

  if (selected === "viridis") {
    return {
      minimum: -120,
      maximum: 20,
      gradientStops: [
        { offset: 0, color: "#440154" },
        { offset: 0.33, color: "#31688e" },
        { offset: 0.66, color: "#35b779" },
        { offset: 1, color: "#fde725" }
      ]
    };
  }

  return {
    minimum: -120,
    maximum: 20,
    gradientStops: [
      { offset: 0, color: "#120c32" },
      { offset: 0.33, color: "#5b21b6" },
      { offset: 0.66, color: "#f97316" },
      { offset: 1, color: "#fef08a" }
    ]
  };
}

function clearRenderableSeries(surfaceObj) {
  surfaceObj.sciChartSurface.renderableSeries.clear();
  surfaceObj.sciChartSurface.annotations.clear();
}

function renderWaveform(samples) {
  const { sciChartSurface, wasmContext } = state.surfaces.waveform;
  clearRenderableSeries(state.surfaces.waveform);

  const maxPoints = 5000;
  const step = Math.max(1, Math.floor(samples.length / maxPoints));
  const x = [];
  const y = [];

  for (let i = 0; i < samples.length; i += step) {
    x.push(i / state.sampleRate);
    y.push(samples[i]);
  }

  const dataSeries = new XyDataSeries(wasmContext, { xValues: x, yValues: y });
  const lineSeries = new FastLineRenderableSeries(wasmContext, {
    dataSeries,
    stroke: "#2563eb",
    strokeThickness: 1
  });

  sciChartSurface.renderableSeries.add(lineSeries);
  state.surfaces.waveform.xAxis.visibleRange = new NumberRange(0, state.duration);
}

function renderSpectrogram(spec) {
  const { sciChartSurface, wasmContext } = state.surfaces.spectrogram;
  clearRenderableSeries(state.surfaces.spectrogram);

  const heatmapData = new UniformHeatmapDataSeries(
    wasmContext,
    spec.xStart,
    spec.xStep,
    spec.yStart,
    spec.yStep,
    spec.zValues
  );

  const heatmapSeries = new UniformHeatmapRenderableSeries(wasmContext, {
    dataSeries: heatmapData,
    colorMap: new HeatmapColorMap(getColorMapOptions())
  });

  sciChartSurface.renderableSeries.add(heatmapSeries);
  state.heatmapSeries = heatmapSeries;

  state.surfaces.spectrogram.xAxis.visibleRange = new NumberRange(0, state.duration);
  state.surfaces.spectrogram.yAxis.visibleRange = new NumberRange(0, spec.yMax);

  syncBoxesToSurface();
}

function renderRms(spec) {
  const { sciChartSurface, wasmContext } = state.surfaces.rms;
  clearRenderableSeries(state.surfaces.rms);

  const dataSeries = new XyDataSeries(wasmContext, {
    xValues: spec.times,
    yValues: spec.rms
  });

  const lineSeries = new FastLineRenderableSeries(wasmContext, {
    dataSeries,
    stroke: "#333333",
    strokeThickness: 2
  });

  sciChartSurface.renderableSeries.add(lineSeries);
  state.surfaces.rms.xAxis.visibleRange = new NumberRange(0, state.duration);
}

function renderDominant(spec) {
  const { sciChartSurface, wasmContext } = state.surfaces.dominant;
  clearRenderableSeries(state.surfaces.dominant);

  const dataSeries = new XyDataSeries(wasmContext, {
    xValues: spec.times,
    yValues: spec.dominantFreq
  });

  const lineSeries = new FastLineRenderableSeries(wasmContext, {
    dataSeries,
    stroke: "#666666",
    strokeThickness: 2
  });

  sciChartSurface.renderableSeries.add(lineSeries);
  state.surfaces.dominant.xAxis.visibleRange = new NumberRange(0, state.duration);
}

function syncBoxesToSurface() {
  const { sciChartSurface } = state.surfaces.spectrogram;
  sciChartSurface.annotations.clear();

  state.boxes.forEach((box) => {
    const ann = new BoxAnnotation({
      x1: box.x1,
      x2: box.x2,
      y1: box.y1,
      y2: box.y2,
      xCoordinateMode: ECoordinateMode.DataValue,
      yCoordinateMode: ECoordinateMode.DataValue,
      fill: "rgba(59,199,232,0.20)",
      stroke: "#3bc7e8",
      strokeThickness: 2
    });
    sciChartSurface.annotations.add(ann);
  });

  updateMetadata();
  renderAnnotationList();
}

function addBox() {
  if (!state.audioBuffer) return;

  state.boxes.push({
    x1: state.duration * 0.25,
    x2: state.duration * 0.35,
    y1: 8,
    y2: 18,
    label: annoLabel.value,
    confidence: parseFloat(annoConfidence.value || "0.81"),
    notes: annoNotes.value
  });

  syncBoxesToSurface();
}

function clearBoxes() {
  state.boxes = [];
  syncBoxesToSurface();
}

async function handleWavFile(file) {
  setProgress(10, "Decoding WAV...");
  const arrayBuffer = await file.arrayBuffer();
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  state.audioBuffer = audioBuffer;
  state.fileName = file.name;
  state.sampleRate = audioBuffer.sampleRate;
  state.duration = audioBuffer.duration;
  state.boxes = [];

  populateChannelSelect(audioBuffer);
  loadSelectedChannel();
  updateMetadata();
  renderBtn.disabled = false;
  setProgress(0, "Ready");
}

function renderFromAudio() {
  if (!state.channelData) return;

  setProgress(5, "Rendering waveform...");
  renderWaveform(state.channelData);

  const fftSize = parseInt(fftSizeSelect.value, 10);
  const hopSize = parseInt(hopSelect.value, 10);
  const maxFreqKHz = parseFloat(maxFreqSelect.value);

  setTimeout(() => {
    try {
      const spec = computeSpectrogram(
        state.channelData,
        state.sampleRate,
        fftSize,
        hopSize,
        maxFreqKHz
      );

      console.log("SciChart spec debug:", {
        rows: spec.zValues.length,
        cols: spec.zValues[0]?.length,
        xStart: spec.xStart,
        xStep: spec.xStep,
        yStart: spec.yStart,
        yStep: spec.yStep,
        yMax: spec.yMax
      });

      setProgress(85, "Rendering SciChart surfaces...");

      try { renderSpectrogram(spec); } catch (e) { console.error("renderSpectrogram failed", e); }
      try { renderRms(spec); } catch (e) { console.error("renderRms failed", e); }
      try { renderDominant(spec); } catch (e) { console.error("renderDominant failed", e); }

      setProgress(100, "Done");
      setTimeout(() => setProgress(0, "Ready"), 500);
    } catch (e) {
      console.error("renderFromAudio failed", e);
      setProgress(0, `Error: ${e.message}`);
    }
  }, 50);
}

function hookCursorReadout() {
  const specSurface = state.surfaces.spectrogram?.sciChartSurface;
  if (!specSurface) return;

  specSurface.domCanvas2D.addEventListener("mousemove", (e) => {
    const rect = specSurface.domCanvas2D.getBoundingClientRect();
    const xPixel = e.clientX - rect.left;
    const yPixel = e.clientY - rect.top;

    const xCalc = specSurface.xAxes.get(0).getCurrentCoordinateCalculator();
    const yCalc = specSurface.yAxes.get(0).getCurrentCoordinateCalculator();

    const xVal = xCalc.getDataValue(xPixel);
    const yVal = yCalc.getDataValue(yPixel);

    if (Number.isFinite(xVal)) metaTime.textContent = `${xVal.toFixed(3)} s`;
    if (Number.isFinite(yVal)) metaFreq.textContent = `${yVal.toFixed(3)} kHz`;
  });
}

wavFileInput.addEventListener("change", async (evt) => {
  const file = evt.target.files?.[0];
  if (!file) return;
  await handleWavFile(file);
});

channelSelect.addEventListener("change", () => {
  loadSelectedChannel();
});

renderBtn.addEventListener("click", () => {
  renderFromAudio();
  setTimeout(() => hookCursorReadout(), 300);
});

addBoxBtn.addEventListener("click", addBox);
clearBoxesBtn.addEventListener("click", clearBoxes);

colorMapSelect.addEventListener("change", () => {
  updateMetadata();
  if (state.channelData) {
    renderFromAudio();
  }
});

window.addEventListener("load", async () => {
  setProgress(5, "Initializing SciChart...");
  await initCharts();
  setProgress(0, "Ready");
});