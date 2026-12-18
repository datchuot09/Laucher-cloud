/* ===== GachaManager — weighted random selection, pity, reload-safe atomic commit ===== */
(function (IP) {
  var CFG = IP.CFG.gacha;
  var RAR_KEYS = ['N', 'R', 'SR', 'SSR', 'UR'];

  function weightedPick(weights) {
    var total = 0;
    for (var i = 0; i < RAR_KEYS.length; i++) total += weights[RAR_KEYS[i]];
    var r = Math.random() * total;
    var acc = 0;
    for (var j = 0; j < RAR_KEYS.length; j++) {
      var k = RAR_KEYS[j];
      acc += weights[k];
      if (r < acc) return k;
    }
    return RAR_KEYS[RAR_KEYS.length - 1];
  }

  function effectiveWeights(pitySsr) {
    var base = CFG.rates;
    // Verify base totals 100
    var w = { N: base.N, R: base.R, SR: base.SR, SSR: base.SSR, UR: base.UR };
    if (pitySsr >= CFG.hardPity - 1) {
      // Hard pity: 100% SSR or UR (preserving 4:1 ratio -> 80% SSR, 20% UR)
      return { N: 0, R: 0, SR: 0, SSR: 80, UR: 20 };
    }
    if (pitySsr >= CFG.softPityStart) {
      var extra = (pitySsr - CFG.softPityStart + 1) * CFG.softPityBoost;
      var maxExtra = Math.min(extra, w.N + w.R - 5);
      var urAdd = maxExtra * 0.25;
      var ssrAdd = maxExtra * 0.75;
      var takeN = Math.min(w.N, maxExtra * 0.7);
      var takeR = Math.min(w.R, maxExtra - takeN);
      w.N -= takeN;
      w.R -= takeR;
      w.SSR += ssrAdd;
      w.UR += urAdd;
    }
    return w;
  }

  function poolByRarity(rar, kind) {
    if (kind === 'char') return IP.CHARS.filter(function (c) { return c.rar === rar; });
    return IP.ITEMS.filter(function (it) { return it.rar === rar; });
  }

  function pickOne(forcedMinRarity) {
    var pity = IP.state.pity;
    var weights = effectiveWeights(pity.ssr);
    if (forcedMinRarity) {
      var minIdx = IP.RIDX[forcedMinRarity];
      RAR_KEYS.forEach(function (k, idx) { if (idx < minIdx) weights[k] = 0; });
    }
    var rar = weightedPick(weights);
    pity.total++;
    if (rar === 'SSR' || rar === 'UR') pity.ssr = 0;
    else pity.ssr++;

    var isChar = Math.random() < CFG.charChance;
    var pool = poolByRarity(rar, isChar ? 'char' : 'item');
    if (!pool.length) {
      isChar = !isChar;
      pool = poolByRarity(rar, isChar ? 'char' : 'item');
    }
    var picked = pool[Math.floor(Math.random() * pool.length)];

    if (isChar) {
      var res = IP.CharMgr.addCharacter(picked.id);
      return { kind: 'char', id: picked.id, name: picked.name, rar: picked.rar, isNew: res.isNew, shards: res.shards };
    } else {
      var inst = IP.InvMgr.addItem(picked.id);
      return { kind: 'item', id: picked.id, uid: inst.uid, name: picked.name, rar: picked.rar, isNew: true, shards: 0 };
    }
  }

  IP.Gacha = {
    busy: false,
    canRoll: function (count) {
      if (this.busy) return false;
      var cost = count === 10 ? CFG.cost10 : CFG.cost1;
      return IP.state.gems >= cost;
    },
    getCost: function (count) { return count === 10 ? CFG.cost10 : CFG.cost1; },
    getEffectiveRates: function () {
      return effectiveWeights(IP.state.pity.ssr);
    },
    // Atomically deducts gems, generates results, commits to inventory/chars & history,
    // and saves immediately so reloading mid-animation NEVER loses resources or pulls!
    roll: function (count) {
      if (this.busy) return null;
      count = count === 10 ? 10 : 1;
      var cost = this.getCost(count);
      if (!IP.GM.spendGems(cost)) return null;

      this.busy = true;
      var results = [];
      var hasSRPlus = false;
      for (var i = 0; i < count; i++) {
        var force = (count === 10 && i === 9 && !hasSRPlus) ? CFG.tenGuarantee : null;
        var r = pickOne(force);
        if (IP.RIDX[r.rar] >= IP.RIDX[CFG.tenGuarantee]) hasSRPlus = true;
        results.push(r);
      }

      // Highest rarity in batch determines chest animation tier
      var highest = 'N';
      results.forEach(function (r) {
        if (IP.RIDX[r.rar] > IP.RIDX[highest]) highest = r.rar;
      });

      // Record history
      var ts = Date.now();
      for (var j = results.length - 1; j >= 0; j--) {
        IP.state.history.unshift({
          ts: ts, kind: results[j].kind, id: results[j].id, name: results[j].name, rar: results[j].rar
        });
      }
      if (IP.state.history.length > CFG.historyMax) IP.state.history.length = CFG.historyMax;
      IP.state.stats.pulls += count;

      // Save pending reveal so if user refreshes mid-animation, they can still view what they pulled
      IP.state.pendingReveal = { count: count, highest: highest, results: results };
      IP.Save.save(); // immediate flush!
      IP.Events.emit('gachaRolled', IP.state.pendingReveal);
      return IP.state.pendingReveal;
    },
    finishReveal: function () {
      this.busy = false;
      if (IP.state.pendingReveal) {
        IP.state.pendingReveal = null;
        IP.Save.save();
      }
      IP.Events.emit('gachaDone');
    },
    getPendingReveal: function () {
      return IP.state.pendingReveal;
    }
  };
})(window.IP);
