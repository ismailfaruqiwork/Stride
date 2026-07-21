/* analytics.js
   - Loads sound_file/example.wav (if present)
   - Draws distinct charts for each .detector-plot variant
*/
(function(){
  const PATHS = ['./sound_file/example.wav','./example.wav','../spectrogram/sound_file/example.wav'];

  function fetchWav(paths){
    return new Promise((res, rej)=>{
      let i=0; const tryNext=()=>{
        if(i>=paths.length) return rej(new Error('no wav'));
        fetch(paths[i]).then(r=>{ if(!r.ok) throw new Error('not ok'); return r.arrayBuffer(); }).then(buf=>res(buf)).catch(()=>{i++; tryNext();});
      }; tryNext();
    });
  }

  function hamming(N){ const w=new Float32Array(N); for(let i=0;i<N;i++) w[i]=0.54-0.46*Math.cos(2*Math.PI*i/(N-1)); return w; }

  function magSpectrum(frame){ // naive DFT magnitude
    const N=frame.length; const mags=new Float32Array(N/2);
    for(let k=0;k<N/2;k++){ let re=0, im=0; for(let n=0;n<N;n++){ const a=2*Math.PI*k*n/N; const v=frame[n]||0; re += v*Math.cos(a); im -= v*Math.sin(a);} mags[k]=Math.sqrt(re*re+im*im); }
    return mags;
  }

  function stft(samples, N=512, hop=256, maxCols=512){ const win=hamming(N); const cols=Math.min(maxCols, Math.max(0, Math.floor((samples.length-N)/hop)+1)); const out=[]; for(let c=0;c<cols;c++){ const s=c*hop; const frame=new Float32Array(N); for(let n=0;n<N;n++) frame[n]=(samples[s+n]||0)*win[n]; out.push(magSpectrum(frame)); } return out; }

  function normalize2d(a){ let mx=0; for(const col of a) for(let i=0;i<col.length;i++) mx=Math.max(mx, col[i]); if(mx===0) mx=1; return a.map(col=>{ const o=new Float32Array(col.length); for(let i=0;i<col.length;i++) o[i]=col[i]/mx; return o; }); }

  function drawSpectrogram(canvas, spec, palette='blue'){ const ctx=canvas.getContext('2d'); const cols=spec.length||1, bins=spec[0]?.length||1; const w=canvas.width=canvas.clientWidth||cols, h=canvas.height=canvas.clientHeight||bins; ctx.clearRect(0,0,w,h); const norm=normalize2d(spec); const img=ctx.createImageData(w,h); for(let x=0;x<w;x++){ const ci=Math.floor((x/w)*cols); const col=norm[ci]||new Float32Array(bins); for(let y=0;y<h;y++){ const bi=Math.floor(((h-1-y)/h)*bins); const v=col[bi]||0; let r,g,b; if(palette==='warm'){ r=200*v+55*(1-v); g=140*v+40*(1-v); b=40*v+20*(1-v);} else { r=30*(1-v)+10; g=150*v+50*(1-v); b=220*v+10; } const idx=(y*w+x)*4; img.data[idx]=Math.round(r); img.data[idx+1]=Math.round(g); img.data[idx+2]=Math.round(b); img.data[idx+3]=Math.round(200*Math.min(1,v+0.02)); } } ctx.putImageData(img,0,0); }

  function drawWaveform(canvas, samples){ const ctx=canvas.getContext('2d'); const w=canvas.width=canvas.clientWidth||600, h=canvas.height=canvas.clientHeight||100; ctx.clearRect(0,0,w,h); ctx.fillStyle='#061018'; ctx.fillRect(0,0,w,h); ctx.strokeStyle='#2ee1d6'; ctx.lineWidth=1; ctx.beginPath(); const step=Math.ceil(samples.length/w); const amp=h/2; for(let i=0;i<w;i++){ const s=i*step; let min=1,max=-1; for(let j=0;j<step && s+j<samples.length;j++){ const v=samples[s+j]; if(v<min) min=v; if(v>max) max=v; } const y1=(1+min)*amp; const y2=(1+max)*amp; ctx.moveTo(i,y1); ctx.lineTo(i,y2); } ctx.stroke(); }

  function envelope(canvas, samples, sr, smoothMs=30){ const ctx=canvas.getContext('2d'); const w=canvas.width=canvas.clientWidth||600, h=canvas.height=canvas.clientHeight||80; ctx.clearRect(0,0,w,h); ctx.fillStyle='#021018'; ctx.fillRect(0,0,w,h); const win=Math.max(1, Math.round((smoothMs/1000)*sr)); const env=new Float32Array(Math.ceil(samples.length/win)); for(let i=0,j=0;i<samples.length;i+=win,j++){ let s=0; for(let k=i;k<i+win && k<samples.length;k++) s+=Math.abs(samples[k]); env[j]=s/(Math.max(1,Math.min(win,samples.length-i))); } for(let x=0;x<w;x++){ const idx=Math.floor((x/w)*env.length); const v=env[idx]||0; const y=h - v*h*3; ctx.fillStyle='#6ee7b7'; ctx.fillRect(x, y, 1, h-y); } }

  function detectClicks(samples, sr){ const win=Math.max(1, Math.round(sr*0.001)); const energies=[]; for(let i=0;i<samples.length;i+=win){ let s=0; for(let j=i;j<i+win && j<samples.length;j++) s+=samples[j]*samples[j]; energies.push(s/win); } let mean=0; for(const e of energies) mean+=e; mean/=energies.length||1; let std=0; for(const e of energies) std+=(e-mean)*(e-mean); std=Math.sqrt(std/(energies.length||1)); const th=mean + Math.max(3*std, mean*6); const clicks=[]; for(let i=0;i<energies.length;i++) if(energies[i]>th) clicks.push(i*win); return clicks; }

  function drawClicks(canvas, samples, sr){ const ctx=canvas.getContext('2d'); const w=canvas.width=canvas.clientWidth||600, h=canvas.height=canvas.clientHeight||60; ctx.clearRect(0,0,w,h); ctx.fillStyle='#041017'; ctx.fillRect(0,0,w,h); const clicks=detectClicks(samples,sr); ctx.fillStyle='#ffb347'; const width=Math.max(2, Math.round(w*0.002)); for(const t of clicks) { const x=Math.floor((t/samples.length)*w); ctx.fillRect(x,0,width,h); } }

  function attach(buffer){ const sr=buffer.sampleRate||44100; const samplesAll=buffer.getChannelData(0); const max=sr*15; const samples=samplesAll.subarray(0, Math.min(samplesAll.length, max)); const plots=document.querySelectorAll('.detector-plot'); plots.forEach(el=>{ el.innerHTML=''; el.style.padding='6px'; if(el.classList.contains('plot-contours')){ const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='120px'; el.appendChild(c); drawWaveform(c,samples); } else if(el.classList.contains('plot-ltsa')){ const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='140px'; el.appendChild(c); const spec=stft(samples,512,256,800); drawSpectrogram(c,spec,'blue'); } else if(el.classList.contains('plot-noise')){ const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='100px'; el.appendChild(c); const spec=stft(samples,256,128,800); drawSpectrogram(c,spec,'warm'); } else if(el.classList.contains('plot-lowfreq')){ const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='120px'; el.appendChild(c); envelope(c,samples,sr,60); } else if(el.classList.contains('plot-clicks')){ const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='80px'; el.appendChild(c); drawClicks(c,samples,sr); } else { const c=document.createElement('canvas'); c.style.width='100%'; c.style.height='80px'; el.appendChild(c); drawWaveform(c,samples); } }); window.addEventListener('resize', ()=>attach(buffer)); }

  document.addEventListener('DOMContentLoaded', ()=>{ fetchWav(PATHS).then(ab=>{ const AudioCtx=window.AudioContext||window.webkitAudioContext; const ctx=new AudioCtx(); ctx.decodeAudioData(ab).then(decoded=>{ attach(decoded); }).catch(err=>{ console.error('decode error',err); }); }).catch(()=>{ console.warn('example.wav not found; charts remain empty'); }); });

})();
