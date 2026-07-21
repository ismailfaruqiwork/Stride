const wavFileInput = document.getElementById("wavFileInput");
const channelSelect = document.getElementById("channelSelect");
const fftSizeSelect = document.getElementById("fftSizeSelect");
const hopSelect = document.getElementById("hopSelect");
const maxFreqSelect = document.getElementById("maxFreqSelect");
const paletteSelect = document.getElementById("paletteSelect");
const renderBtn = document.getElementById("renderBtn");
const addAnnotationBtn = document.getElementById("addAnnotationBtn");
const clearAnnotationsBtn = document.getElementById("clearAnnotationsBtn");
const exportAnnotationsBtn = document.getElementById("exportAnnotationsBtn");
const applyToLastBtn = document.getElementById("applyToLastBtn");

const annoLabel = document.getElementById("annoLabel");
const annoConfidence = document.getElementById("annoConfidence");
const annoNotes = document.getElementById("annoNotes");
const annotationList = document.getElementById("annotationList");

const metaFile = document.getElementById("metaFile");
const metaSampleRate = document.getElementById("metaSampleRate");
const metaChannels = document.getElementById("metaChannels");
const metaDuration = document.getElementById("metaDuration");
const metaSamples = document.getElementById("metaSamples");
const metaChannel = document.getElementById("metaChannel");
const metaTime = document.getElementById("metaTime");
const metaFreq = document.getElementById("metaFreq");
const metaAnnoCount = document.getElementById("metaAnnoCount");
const metaPalette = document.getElementById("metaPalette");

const progressFill = document.getElementById("progressFill");
const progressText = document.getElementById("progressText");

const waveformChart = document.getElementById("waveformChart");
const spectrogramChart = document.getElementById("spectrogramChart");
const rmsChart = document.getElementById("rmsChart");
const dominantFreqChart = document.getElementById("dominantFreqChart");

const worker = new Worker("spectrogram-worker.js");

const state = {
  audioBuffer: null,
  fileName: "",
  channelData: null,
  sampleRate: 0,
  duration: 0,
  palette: "Inferno",
  shapes: [],
  annotations: [],
  lastSpec: null
};

function setProgress(percent, text) {
  progressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  progressText.textContent = text;
}

function downsampleForWaveform(samples, sampleRate, targetPoints = 6000) {
  const blockSize = Math.max(1, Math.floor(samples.length / targetPoints));
  const x = [];
  const y = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    let min = 1;
    let max = -1;
    const end = Math.min(samples.length, i + blockSize);

    for (let j = i; j < end; j++) {
      const s = samples[j];
      if (s < min) min = s;
      if (s > max) max = s;
    }

    const t = i / sampleRate;
    x.push(t, t);
    y.push(min, max);
  }

  return { x, y };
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

function updateMetadata() {
  metaFile.textContent = state.fileName || "--";
  metaSampleRate.textContent = state.sampleRate ? `${state.sampleRate} Hz` : "--";
  metaChannels.textContent = state.audioBuffer ? String(state.audioBuffer.numberOfChannels) : "--";
  metaDuration.textContent = state.duration ? `${state.duration.toFixed(2)} s` : "--";
  metaSamples.textContent = state.channelData ? state.channelData.length.toLocaleString() : "--";
  metaChannel.textContent = state.audioBuffer ? `Channel ${parseInt(channelSelect.value, 10) + 1}` : "--";
  metaPalette.textContent = state.palette;
  metaAnnoCount.textContent = String(state.annotations.length);
}

function renderWaveform(samples) {
  const ds = downsampleForWaveform(samples, state.sampleRate);

  Plotly.newPlot(
    waveformChart,
    [{
      x: ds.x,
      y: ds.y,
      type: "scattergl",
      mode: "lines",
      line: { color: "#2563eb", width: 1 },
      hovertemplate: "Time: %{x:.3f} s<br>Amp: %{y:.4f}<extra></extra>"
    }],
    {
      margin: { l: 50, r: 20, t: 10, b: 40 },
      xaxis: { title: "Time (s)", gridcolor: "#e7edf5" },
      yaxis: { title: "Amplitude", gridcolor: "#e7edf5" },
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff"
    },
    { responsive: true, displayModeBar: true }
  );
}

function validateSpectrogram(spec) {
  console.log("validateSpectrogram", {
    timesLen: spec.times.length,
    freqsLen: spec.freqs.length,
    zRows: spec.z.length,
    zCols: spec.z[0]?.length
  });

  if (!Array.isArray(spec.z) || spec.z.length === 0) {
    throw new Error("z is empty");
  }
  if (spec.z.length !== spec.freqs.length) {
    throw new Error(`z rows (${spec.z.length}) != freqs (${spec.freqs.length})`);
  }
  if (spec.z[0].length !== spec.times.length) {
    throw new Error(`z cols (${spec.z[0].length}) != times (${spec.times.length})`);
  }

  let finiteCount = 0;
  for (let r = 0; r < spec.z.length; r++) {
    for (let c = 0; c < spec.z[r].length; c++) {
      if (Number.isFinite(spec.z[r][c])) finiteCount++;
    }
  }
  console.log("finite z count:", finiteCount);
}

function renderSpectrogram(spec) {
  const testX = [0, 1, 2, 3, 4, 5];
  const testY = [0, 5, 10, 15, 20];
  const testZ = [
    [-90, -80, -70, -60, -50, -40],
    [-85, -75, -65, -55, -45, -35],
    [-95, -82, -68, -52, -38, -20],
    [-100, -88, -72, -58, -42, -28],
    [-105, -92, -78, -64, -50, -36]
  ];

  Plotly.newPlot(
    spectrogramChart,
    [{
      x: testX,
      y: testY,
      z: testZ,
      type: "heatmap",
      colorscale: "Inferno",
      zmin: -120,
      zmax: 0
    }],
    {
      margin: { l: 60, r: 60, t: 10, b: 50 },
      xaxis: { title: "Time (s)" },
      yaxis: { title: "Frequency (kHz)" },
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff"
    },
    { responsive: true, displayModeBar: true }
  );
}

function renderRms(spec) {
  Plotly.newPlot(
    rmsChart,
    [{
      x: spec.times,
      y: spec.rms,
      type: "scatter",
      mode: "lines",
      line: { color: "#333333", width: 2 }
    }],
    {
      margin: { l: 50, r: 20, t: 10, b: 40 },
      xaxis: { title: "Time (s)", gridcolor: "#e7edf5" },
      yaxis: { title: "RMS", gridcolor: "#e7edf5" },
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff"
    },
    { responsive: true, displayModeBar: false }
  );
}

function renderDominantFreq(spec) {
  Plotly.newPlot(
    dominantFreqChart,
    [{
      x: spec.times,
      y: spec.dominantFreq,
      type: "scatter",
      mode: "lines",
      line: { color: "#777777", width: 2 }
    }],
    {
      margin: { l: 50, r: 20, t: 10, b: 40 },
      xaxis: { title: "Time (s)", gridcolor: "#e7edf5" },
      yaxis: { title: "kHz", gridcolor: "#e7edf5" },
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff"
    },
    { responsive: true, displayModeBar: false }
  );
}

function syncAnnotationsFromShapes() {
  state.annotations = state.shapes.map((shape, idx) => ({
    id: idx + 1,
    label: annoLabel.value,
    confidence: parseFloat(annoConfidence.value || "0.81"),
    notes: annoNotes.value,
    x0: shape.x0,
    x1: shape.x1,
    y0: shape.y0,
    y1: shape.y1
  }));

  renderAnnotationList();
  updateMetadata();
}

function renderAnnotationList() {
  annotationList.innerHTML = "";

  if (state.annotations.length === 0) {
    annotationList.innerHTML = `
      <div class="annotation-item">
        <strong>No annotations</strong>
        <span>Add a box on the spectrogram.</span>
      </div>
    `;
    return;
  }

  state.annotations.forEach((a) => {
    const div = document.createElement("div");
    div.className = "annotation-item";
    div.innerHTML = `
      <strong>${a.id}. ${a.label}</strong>
      <span>Confidence: ${a.confidence.toFixed(2)}</span>
      <span>Time: ${a.x0.toFixed(3)} - ${a.x1.toFixed(3)} s</span>
      <span>Freq: ${a.y0.toFixed(3)} - ${a.y1.toFixed(3)} kHz</span>
    `;
    annotationList.appendChild(div);
  });
}

function addAnnotationShape() {
  if (!state.audioBuffer) return;

  const x0 = Math.max(0, state.duration * 0.25);
  const x1 = Math.max(0.5, state.duration * 0.35);

  const shape = {
    type: "rect",
    xref: "x",
    yref: "y",
    x0,
    x1,
    y0: 8,
    y1: 18,
    line: { color: "#3bc7e8", width: 2 },
    fillcolor: "rgba(59,199,232,0.22)"
  };

  state.shapes.push(shape);
  syncAnnotationsFromShapes();
  Plotly.relayout(spectrogramChart, { shapes: state.shapes });
}

function clearAnnotations() {
  state.shapes = [];
  state.annotations = [];
  renderAnnotationList();
  updateMetadata();

  if (state.audioBuffer && state.lastSpec) {
    Plotly.relayout(spectrogramChart, { shapes: [] });
  }
}

function applyToLast() {
  if (state.annotations.length === 0) return;
  const last = state.annotations[state.annotations.length - 1];
  last.label = annoLabel.value;
  last.confidence = parseFloat(annoConfidence.value || "0.81");
  last.notes = annoNotes.value;
  renderAnnotationList();
}

function exportAnnotations() {
  const blob = new Blob([JSON.stringify(state.annotations, null, 2)], {
    type: "application/json"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "spectrogram_annotations.json";
  a.click();
  URL.revokeObjectURL(url);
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
  state.shapes = [];
  state.annotations = [];
  state.lastSpec = null;

  populateChannelSelect(audioBuffer);
  loadSelectedChannel();
  updateMetadata();

  renderBtn.disabled = false;
  setProgress(0, "Ready");
}

function renderFromCurrentAudio() {
  if (!state.channelData) return;

  state.palette = paletteSelect.value;
  updateMetadata();
  setProgress(5, "Preparing waveform...");

  renderWaveform(state.channelData);

  const fftSize = parseInt(fftSizeSelect.value, 10);
  const hopSize = parseInt(hopSelect.value, 10);
  const maxFreqKHz = parseFloat(maxFreqSelect.value);

  setProgress(10, "Sending audio to worker...");

  worker.postMessage({
    type: "compute-stft",
    samples: state.channelData,
    sampleRate: state.sampleRate,
    fftSize,
    hopSize,
    maxFreqKHz
  });
}

worker.onmessage = (event) => {
  const msg = event.data;
  console.log("worker message:", msg);

  if (msg.type === "progress") {
    setProgress(msg.percent, msg.text);
    return;
  }

  if (msg.type === "result") {
    console.log("STFT result summary:", {
      times: msg.times?.length,
      freqs: msg.freqs?.length,
      zRows: msg.z?.length,
      zCols: msg.z?.[0]?.length,
      first: msg.z?.[0]?.[0],
      last: msg.z?.[msg.z.length - 1]?.[msg.z[0]?.length - 1]
    });

    const spec = {
      z: msg.z,
      times: msg.times,
      freqs: msg.freqs,
      rms: msg.rms,
      dominantFreq: msg.dominantFreq
    };

    renderSpectrogram(spec);
    renderRms(spec);
    renderDominantFreq(spec);

    setProgress(100, "Done");
    setTimeout(() => setProgress(0, "Ready"), 500);
    return;
  }

  if (msg.type === "error") {
    console.error("worker error:", msg.message);
    setProgress(0, `Error: ${msg.message}`);
  }
};

wavFileInput.addEventListener("change", async (evt) => {
  const file = evt.target.files?.[0];
  if (!file) return;
  await handleWavFile(file);
});

channelSelect.addEventListener("change", () => {
  loadSelectedChannel();
});

renderBtn.addEventListener("click", renderFromCurrentAudio);

paletteSelect.addEventListener("change", () => {
  state.palette = paletteSelect.value;
  metaPalette.textContent = state.palette;
  if (state.lastSpec) {
    renderSpectrogram(state.lastSpec);
  }
});

addAnnotationBtn.addEventListener("click", addAnnotationShape);
clearAnnotationsBtn.addEventListener("click", clearAnnotations);
applyToLastBtn.addEventListener("click", applyToLast);
exportAnnotationsBtn.addEventListener("click", exportAnnotations);