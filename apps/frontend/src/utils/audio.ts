export const playGunshotSound = () => {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(150, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch (e) {
    console.error("Audio playback failed", e);
  }
};

export const playCannonSound = () => {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const bufferSize = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 3);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + 1.5);
    
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 1.5);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  } catch (e) {
    console.error('Cannon audio failed', e);
  }
};

let rumbleCtx: AudioContext | null = null;
export const startEngineRumble = () => {
  try {
    if (!rumbleCtx) rumbleCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (rumbleCtx.state === 'suspended') rumbleCtx.resume();

    const rumbleOsc = rumbleCtx.createOscillator();
    rumbleOsc.type = 'sawtooth';
    rumbleOsc.frequency.value = 40;

    const rumbleFilter = rumbleCtx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 100;

    const rumbleGain = rumbleCtx.createGain();
    rumbleGain.gain.value = 0.5;

    const lfo = rumbleCtx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 8;
    const lfoGain = rumbleCtx.createGain();
    lfoGain.gain.value = 20;
    
    lfo.connect(lfoGain);
    lfoGain.connect(rumbleFilter.frequency);
    lfo.start();

    rumbleOsc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(rumbleCtx.destination);
    
    rumbleOsc.start();
    
    return () => {
      try {
        if (rumbleOsc) {
          rumbleOsc.stop();
          rumbleOsc.disconnect();
          lfo.stop();
          lfo.disconnect();
        }
      } catch (e) {}
    };
  } catch (e) {
    return () => {};
  }
};

let marchCtx: AudioContext | null = null;
export const startInfantryMarching = () => {
  try {
    if (!marchCtx) marchCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (marchCtx.state === 'suspended') marchCtx.resume();

    const playStep = () => {
      if (!marchCtx) return;
      const bufferSize = marchCtx.sampleRate * 0.1;
      const buffer = marchCtx.createBuffer(1, bufferSize, marchCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = marchCtx.createBufferSource();
      noise.buffer = buffer;
      const filter = marchCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1000;
      
      const gain = marchCtx.createGain();
      gain.gain.value = 0.2;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(marchCtx.destination);
      noise.start();
    };

    const marchInterval = setInterval(playStep, 600);
    playStep();

    return () => {
      if (marchInterval) clearInterval(marchInterval);
    };
  } catch (e) {
    return () => {};
  }
};

