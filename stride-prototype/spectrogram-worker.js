importScripts("./vendor/fft.js");

if (typeof FFT === "undefined") {
  throw new Error("FFT is undefined in worker.");
}

function hannWindow(size) {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

function computeSTFT(samples, sampleRate, fftSize, hopSize, maxFreqKHz) {
  const frameCount = Math.max(0, Math.floor((samples.length - fftSize) / hopSize) + 1);
  if (frameCount <= 0) {
    throw new Error("Audio too short for FFT settings.");
  }

  const fft = new FFT(fftSize);
  const window = hannWindow(fftSize);
  const out = fft.createComplexArray();

  const binHz = sampleRate / fftSize;
  const maxBin = Math.min(Math.floor((maxFreqKHz * 1000) / binHz), fftSize / 2);

  const freqs = [];
  for (let k = 0; k <= maxBin; k++) {
    freqs.push((k * binHz) / 1000);
  }

  const times = new Array(frameCount);
  const rms = new Array(frameCount);
  const dominantFreq = new Array(frameCount);

  const z = Array.from({ length: freqs.length }, () => new Array(frameCount).fill(-120));

  for (let frameIdx = 0; frameIdx < frameCount; frameIdx++) {
    const start = frameIdx * hopSize;

    const frame = new Array(fftSize).fill(0);
    let sumSq = 0;

    for (let i = 0; i < fftSize; i++) {
      const v = samples[start + i] * window[i];
      frame[i] = v;
      sumSq += v * v;
    }

    fft.realTransform(out, frame);

    let maxDb = -120;
    let maxIdx = 0;

    for (let k = 0; k <= maxBin; k++) {
      const re = out[2 * k] || 0;
      const im = out[2 * k + 1] || 0;
      const mag = Math.sqrt(re * re + im * im);
      let db = 20 * Math.log10(mag + 1e-12);

      if (!Number.isFinite(db)) db = -120;
      if (db < -120) db = -120;
      if (db > 20) db = 20;

      z[k][frameIdx] = db;

      if (db > maxDb) {
        maxDb = db;
        maxIdx = k;
      }
    }

    rms[frameIdx] = Math.sqrt(sumSq / fftSize);
    dominantFreq[frameIdx] = freqs[maxIdx];
    times[frameIdx] = (start + fftSize / 2) / sampleRate;

    if (frameIdx % 40 === 0) {
      const percent = 10 + Math.round((frameIdx / frameCount) * 75);
      postMessage({
        type: "progress",
        percent,
        text: `Computing STFT... ${frameIdx}/${frameCount}`
      });
    }
  }

  return { z, times, freqs, rms, dominantFreq };
}

self.onmessage = (event) => {
  const msg = event.data;
  if (msg.type !== "compute-stft") return;

  try {
    const samples = Array.from(msg.samples);
    const result = computeSTFT(
      samples,
      msg.sampleRate,
      msg.fftSize,
      msg.hopSize,
      msg.maxFreqKHz
    );

    postMessage({
      type: "result",
      z: result.z,
      times: result.times,
      freqs: result.freqs,
      rms: result.rms,
      dominantFreq: result.dominantFreq
    });
  } catch (err) {
    postMessage({
      type: "error",
      message: err instanceof Error ? err.message : String(err)
    });
  }
};