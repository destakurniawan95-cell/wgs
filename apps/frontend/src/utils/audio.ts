export const playGunshotSound = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    
    const audioCtx = new AudioContextClass();
    
    // Create a buffer for white noise
    const bufferSize = audioCtx.sampleRate * 0.3; // 0.3 seconds duration
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    
    // Fill the buffer with white noise (random values between -1 and 1)
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    
    // Use a lowpass filter to make it sound muffled and punchy like a distant rifle
    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 1000; // 1000Hz cutoff
    
    const noiseGain = audioCtx.createGain();
    
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    
    const now = audioCtx.currentTime;
    
    // Envelope for gunshot: quick attack, fast decay
    noiseGain.gain.setValueAtTime(1, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
    
    noise.start(now);
    noise.stop(now + 0.2);
  } catch (e) {
    console.error("Audio playback failed", e);
  }
};

export const playCannonSound = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    
    const audioCtx = new AudioContextClass();
    const now = audioCtx.currentTime;
    
    // Low frequency sine wave for the boom
    const osc = audioCtx.createOscillator();
    osc.type = 'sine';
    
    // Frequency drop for the boom effect
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(0.01, now + 0.5);
    
    const oscGain = audioCtx.createGain();
    oscGain.gain.setValueAtTime(1, now);
    oscGain.gain.exponentialRampToValueAtTime(0.01, now + 1);
    
    osc.connect(oscGain);
    oscGain.connect(audioCtx.destination);
    
    // Noise for the crunch/explosion part
    const bufferSize = audioCtx.sampleRate * 1.5;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    
    const noiseFilter = audioCtx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(800, now);
    noiseFilter.frequency.linearRampToValueAtTime(100, now + 1);
    
    const noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(1, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 1.5);
    
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    
    osc.start(now);
    osc.stop(now + 1);
    noise.start(now);
    noise.stop(now + 1.5);
  } catch (e) {
    console.error('Cannon audio failed', e);
  }
};

export const startEngineRumble = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return () => {};
    
    const audioCtx = new AudioContextClass();
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 50; // Low frequency for engine rumble
    
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 150; // Muffled engine
    
    // Create an LFO to modulate the filter for a 'chugging' sound
    const lfo = audioCtx.createOscillator();
    lfo.type = 'square'; // harsher chug
    lfo.frequency.value = 10; // 10 Hz chug for fast movement
    
    const lfoGain = audioCtx.createGain();
    lfoGain.gain.value = 100; // Modulation depth (more pronounced)
    
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    
    const gain = audioCtx.createGain();
    gain.gain.value = 0.5; // Louder rumble
    
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    lfo.start();
    
    return () => {
      try {
        osc.stop();
        lfo.stop();
        audioCtx.close();
      } catch (e) {}
    };
  } catch (e) {
    return () => {};
  }
};

export const startInfantryMarching = () => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return () => {};
    
    const audioCtx = new AudioContextClass();
    let isPlaying = true;
    let nextStepTime = audioCtx.currentTime;
    
    const scheduleStep = () => {
      if (!isPlaying) return;
      while (nextStepTime < audioCtx.currentTime + 0.5) {
        // Play one footstep
        const bufferSize = audioCtx.sampleRate * 0.15;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        
        const noise = audioCtx.createBufferSource();
        noise.buffer = buffer;
        
        const noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = 800; // Crunch sound
        
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0, nextStepTime);
        noiseGain.gain.linearRampToValueAtTime(0.4, nextStepTime + 0.05); // Louder steps
        noiseGain.gain.exponentialRampToValueAtTime(0.01, nextStepTime + 0.15);
        
        noise.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(audioCtx.destination);
        
        noise.start(nextStepTime);
        noise.stop(nextStepTime + 0.15);
        
        nextStepTime += 0.5; // step every 0.5 seconds
      }
      setTimeout(scheduleStep, 100);
    };
    
    scheduleStep();
    
    return () => {
      isPlaying = false;
      try {
        audioCtx.close();
      } catch (e) {}
    };
  } catch (e) {
    return () => {};
  }
};

