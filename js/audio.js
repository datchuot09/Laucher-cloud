/* ===== AudioManager — fully synthesized (WebAudio), no external files ===== */
(function (IP) {
  var ctx = null, master, musicG, sfxG, noiseBuf, timer = null, track = null, nextT = 0, step = 0;
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
      musicG = ctx.createGain(); musicG.connect(master); sfxG = ctx.createGain(); sfxG.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      A.applyVolumes();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }
  function tone(f, dur, type, vol, slide, when, dest) {
    if (!ctx) return; var t = when || ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || sfxG); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, freq, when, sweep) {
    if (!ctx) return; var t = when || ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.setValueAtTime(freq || 1500, t); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    g.gain.setValueAtTime(vol || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxG); s.start(t); s.stop(t + dur + 0.05);
  }
  function arp(notes, gap, type, vol, dur, base) { var t = ctx.currentTime + (base || 0); notes.forEach(function (n, i) { tone(mtof(n), dur || 0.25, type || 'triangle', vol || 0.18, 0, t + i * gap); }); }

  var SFX = {
    click: function () { tone(660, 0.06, 'square', 0.12, 1.4); },
    error: function () { tone(150, 0.2, 'sawtooth', 0.15, 0.7); },
    atk: function () { noise(0.09, 0.18, 2500, 0, 800); tone(300, 0.07, 'square', 0.08, 0.5); },
    hit: function () { noise(0.07, 0.14, 900, 0, 300); },
    mAtk: function () { noise(0.1, 0.14, 700, 0, 250); tone(120, 0.1, 'sawtooth', 0.1, 0.5); },
    mDie: function () { tone(260, 0.3, 'square', 0.12, 0.25); noise(0.25, 0.12, 600, 0, 150); },
    skill: function () { tone(440, 0.35, 'sawtooth', 0.12, 3); tone(660, 0.35, 'triangle', 0.15, 2.5); noise(0.25, 0.1, 3000, 0, 6000); },
    coin: function () { tone(988, 0.07, 'square', 0.09); tone(1319, 0.14, 'square', 0.09, 0, ctx.currentTime + 0.06); },
    chest: function () { noise(0.5, 0.2, 400, 0, 120); tone(90, 0.5, 'sawtooth', 0.15, 0.6); tone(300, 0.4, 'triangle', 0.12, 2.5, ctx.currentTime + 0.35); },
    boss: function () { tone(70, 1.2, 'sawtooth', 0.28, 0.5); tone(75, 1.2, 'square', 0.15, 0.5); noise(1.0, 0.2, 200, 0, 80); },
    warn: function () { for (var i = 0; i < 4; i++) tone(i % 2 ? 440 : 330, 0.2, 'square', 0.16, 0, ctx.currentTime + i * 0.25); },
    wave: function () { arp([60, 64, 67, 72], 0.1, 'square', 0.12, 0.2); },
    levelup: function () { arp([60, 64, 67, 72, 76], 0.08, 'square', 0.14, 0.2); },
    heal: function () { arp([72, 76, 79], 0.07, 'triangle', 0.14, 0.2); },
    flip: function () { noise(0.12, 0.12, 3000, 0, 800); },
    g_N: function () { tone(520, 0.2, 'triangle', 0.18); },
    g_R: function () { arp([67, 72, 76], 0.1, 'triangle', 0.2, 0.3); },
    g_SR: function () { arp([60, 64, 67, 72, 76, 79], 0.08, 'triangle', 0.2, 0.4); noise(0.6, 0.08, 4000, 0, 9000); },
    g_SSR: function () { arp([55, 59, 62, 67, 71, 74, 79], 0.09, 'square', 0.14, 0.5); arp([43, 50, 55], 0.0, 'sawtooth', 0.12, 1.2); noise(1.0, 0.14, 800, 0, 8000); },
    g_UR: function () {
      tone(55, 2.5, 'sawtooth', 0.3, 0.4); tone(110, 2.5, 'square', 0.14, 0.5); noise(1.6, 0.25, 300, 0, 9000);
      arp([48, 55, 60, 64, 67, 72, 76, 79, 84, 88], 0.11, 'square', 0.14, 0.7, 0.6);
      arp([60, 64, 67, 72], 0, 'triangle', 0.2, 2.4, 1.7); arp([84, 91, 96, 100, 103], 0.07, 'triangle', 0.14, 0.4, 1.9);
    }
  };

  var TRACKS = {
    battle: { bpm: 112, root: 45, prog: [0, 0, -4, -2], scale: [0, 3, 5, 7, 10, 12, 15], lead: 'square' },
    boss: { bpm: 150, root: 43, prog: [0, 1, 0, -2], scale: [0, 3, 5, 6, 7, 10, 12], lead: 'sawtooth' },
    summon: { bpm: 80, root: 48, prog: [0, -4, -7, -2], scale: [0, 2, 4, 7, 9, 12, 14], lead: 'triangle' }
  };
  function schedule() {
    if (!ctx || !track) return;
    var T = track, sixteenth = 60 / T.bpm / 4;
    while (nextT < ctx.currentTime + 0.4) {
      var bar = Math.floor(step / 16) % T.prog.length, s16 = step % 16, r = T.root + T.prog[bar];
      if (s16 % 2 === 0) tone(mtof(r - 12 + (s16 % 8 === 6 ? 7 : 0)), sixteenth * 1.8, 'triangle', 0.28, 0, nextT, musicG);
      if (s16 % 4 === 0 || (s16 % 4 === 3 && T === TRACKS.battle)) { var an = r + 12 + T.scale[(s16 / 2 + bar) % 5 | 0]; tone(mtof(an), sixteenth * 1.5, T.lead === 'triangle' ? 'sine' : 'square', 0.07, 0, nextT, musicG); }
      if (s16 === 0 || s16 === 8) noise(0.08, T === TRACKS.summon ? 0.02 : 0.08, 120, nextT);
      if (T !== TRACKS.summon && s16 % 4 === 2) noise(0.04, 0.05, 6000, nextT);
      if (s16 % 8 === 0 && step % 64 < 48) tone(mtof(r + 24 + T.scale[(step / 8 + bar * 2) % 7 | 0]), sixteenth * 6, T.lead, 0.06, 0, nextT, musicG);
      nextT += sixteenth; step++;
    }
  }
  var A = IP.Audio = {
    unlock: function () { ensure(); },
    applyVolumes: function () {
      if (!ctx) return; var s = IP.state.settings;
      musicG.gain.value = s.mute ? 0 : s.music * 0.5; sfxG.gain.value = s.mute ? 0 : s.sfx;
    },
    sfx: function (n) { if (!ensure() || IP.state.settings.mute) return; var f = SFX[n]; if (f) f(); },
    gachaSfx: function (rar) { A.sfx('g_' + rar); },
    music: function (name) {
      if (!ensure()) return; if (track === TRACKS[name]) return;
      track = TRACKS[name]; step = 0; nextT = ctx.currentTime + 0.1;
      if (!timer) timer = setInterval(schedule, 100);
    },
    stopMusic: function () { track = null; }
  };
  IP.Events.on('settings', function () { A.applyVolumes(); });
})(window.IP);
