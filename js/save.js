/* ===== SaveManager + GameManager (state, events) ===== */
(function (IP) {
  var CFG = IP.CFG;
  IP.Events = {
    h: {},
    on: function (e, f) { (this.h[e] = this.h[e] || []).push(f); },
    emit: function (e, a) { (this.h[e] || []).forEach(function (f) { try { f(a); } catch (x) { console.error(x); } }); }
  };

  function defaults() {
    var st = {
      v: CFG.version, gems: CFG.start.gems, wave: 1, best: 1, level: 1, exp: 0,
      chars: { squire: { lvl: 1, star: 1 } }, main: 'squire',
      items: [], uid: 1, mats: { stone: 40, shard: 0 },
      history: [], pity: { ssr: 0, total: 0 }, pendingReveal: null,
      stats: { kills: 0, bosses: 0, pulls: 0, gemsEarned: 0 }, codex: {},
      settings: { music: 0.5, sfx: 0.8, mute: false, lowfx: false, fps: false },
      savedAt: 0
    };
    return st;
  }

  IP.Save = {
    dirty: false, timer: null,
    init: function () {
      this.load();
      var self = this;
      this.timer = setInterval(function () { if (self.dirty) self.save(); }, 3000);
      window.addEventListener('beforeunload', function () { self.save(); });
      window.addEventListener('pagehide', function () { self.save(); });
      document.addEventListener('visibilitychange', function () { if (document.hidden) self.save(); });
    },
    sanitize: function (raw) {
      var d = defaults(), s = Object.assign({}, d, raw || {});
      s.settings = Object.assign({}, d.settings, (raw && raw.settings) || {});
      s.mats = Object.assign({}, d.mats, (raw && raw.mats) || {});
      s.stats = Object.assign({}, d.stats, (raw && raw.stats) || {});
      s.pity = Object.assign({}, d.pity, (raw && raw.pity) || {});
      s.codex = (raw && raw.codex) || {};
      ['gems', 'wave', 'best', 'level', 'exp', 'uid'].forEach(function (k) { s[k] = Math.max(0, Math.floor(Number(s[k]) || d[k])); });
      s.wave = Math.max(1, s.wave); s.level = Math.max(1, s.level); s.uid = Math.max(1, s.uid);
      var chars = {};
      Object.keys(s.chars || {}).forEach(function (id) {
        if (!IP.CHAR[id]) return; var c = s.chars[id];
        chars[id] = { lvl: Math.min(CFG.maxCharLevel, Math.max(1, c.lvl | 0 || 1)), star: Math.min(CFG.starCap, Math.max(1, c.star | 0 || 1)) };
      });
      if (!Object.keys(chars).length) chars.squire = { lvl: 1, star: 1 };
      s.chars = chars;
      if (!chars[s.main]) s.main = Object.keys(chars)[0];
      s.items = (Array.isArray(s.items) ? s.items : []).filter(function (i) { return i && IP.ITEM[i.d]; })
        .map(function (i) { return { uid: i.uid, d: i.d, eq: (i.eq && chars[i.eq]) ? i.eq : null }; });
      var mx = 0; s.items.forEach(function (i) { mx = Math.max(mx, i.uid); }); s.uid = Math.max(s.uid, mx + 1);
      // one item per slot per character
      var seen = {}; s.items.forEach(function (i) { if (!i.eq) return; var k = i.eq + IP.ITEM[i.d].slot; if (seen[k]) i.eq = null; seen[k] = 1; });
      s.history = Array.isArray(s.history) ? s.history.slice(0, CFG.gacha.historyMax) : [];
      return s;
    },
    load: function () {
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem(CFG.saveKey)); } catch (e) { console.warn('save corrupt', e); }
      IP.state = this.sanitize(raw);
      this.save();
    },
    touch: function () { this.dirty = true; },
    save: function () {
      try { IP.state.savedAt = Date.now(); localStorage.setItem(CFG.saveKey, JSON.stringify(IP.state)); this.dirty = false; }
      catch (e) { console.warn('save failed', e); }
    },
    exportString: function () {
      this.save(); return 'IPSAVE1:' + btoa(unescape(encodeURIComponent(JSON.stringify(IP.state))));
    },
    importString: function (str) {
      try {
        str = (str || '').trim(); if (str.indexOf('IPSAVE1:') !== 0) throw new Error('bad header');
        var raw = JSON.parse(decodeURIComponent(escape(atob(str.slice(8)))));
        if (!raw || typeof raw !== 'object' || !raw.chars) throw new Error('bad data');
        IP.state = this.sanitize(raw); this.save(); return true;
      } catch (e) { console.warn(e); return false; }
    },
    reset: function () { IP.state = this.sanitize(null); this.save(); }
  };

  /* ===== GameManager ===== */
  IP.GM = {
    gems: function () { return IP.state.gems; },
    addGems: function (n) { n = Math.floor(n); if (n <= 0) return; IP.state.gems += n; IP.state.stats.gemsEarned += n; IP.Save.touch(); IP.Events.emit('gems'); },
    spendGems: function (n) {
      if (!(n > 0) || IP.state.gems < n) return false;
      IP.state.gems -= n; IP.Save.touch(); IP.Events.emit('gems'); return true;
    },
    addExp: function (n) {
      var s = IP.state; s.exp += Math.floor(n); var up = 0;
      while (s.exp >= IP.PLAYER.expNeed(s.level)) { s.exp -= IP.PLAYER.expNeed(s.level); s.level++; up++; s.gems += 100 * s.level; }
      IP.Save.touch(); IP.Events.emit('exp', up);
      if (up) { IP.Events.emit('gems'); IP.Events.emit('levelup', s.level); }
    },
    setting: function (k, v) { IP.state.settings[k] = v; IP.Save.touch(); IP.Events.emit('settings'); }
  };
})(window.IP);
