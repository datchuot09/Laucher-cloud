/* ===== CharacterManager, InventoryManager, EquipmentManager ===== */
(function (IP) {
  var CFG = IP.CFG;

  /* ---------- CharacterManager ---------- */
  IP.CharMgr = {
    getOwned: function (id) { return IP.state.chars[id] || null; },
    isOwned: function (id) { return !!IP.state.chars[id]; },
    ownedCount: function () { return Object.keys(IP.state.chars).length; },
    getMainId: function () { return IP.state.main; },
    getMainDef: function () { return IP.CHAR[IP.state.main]; },
    setMain: function (id) {
      if (!IP.state.chars[id]) return false;
      IP.state.main = id;
      IP.Save.touch();
      IP.Events.emit('heroChanged', id);
      return true;
    },
    addCharacter: function (id) {
      if (!IP.CHAR[id]) return { isNew: false, shards: 0 };
      if (!IP.state.chars[id]) {
        IP.state.chars[id] = { lvl: 1, star: 1 };
        IP.Save.touch();
        IP.Events.emit('charsChanged');
        return { isNew: true, shards: 0 };
      }
      // Duplicate grants Star Shards scaled by rarity
      var rIdx = IP.RIDX[IP.CHAR[id].rar];
      var shards = [2, 4, 8, 15, 30][rIdx] || 2;
      IP.state.mats.shard = (IP.state.mats.shard || 0) + shards;
      IP.Save.touch();
      IP.Events.emit('matsChanged');
      return { isNew: false, shards: shards };
    },
    levelUpCost: function (id) {
      var st = IP.state.chars[id]; if (!st) return null;
      if (st.lvl >= CFG.maxCharLevel) return null;
      return {
        stone: Math.floor(8 + st.lvl * 4 + Math.pow(st.lvl, 1.25)),
        gems: Math.floor(15 + st.lvl * 8)
      };
    },
    levelUp: function (id) {
      var st = IP.state.chars[id]; if (!st || st.lvl >= CFG.maxCharLevel) return false;
      var cost = this.levelUpCost(id);
      if ((IP.state.mats.stone || 0) < cost.stone || IP.state.gems < cost.gems) return false;
      IP.state.mats.stone -= cost.stone;
      IP.state.gems -= cost.gems;
      st.lvl++;
      IP.Save.touch();
      IP.Events.emit('gems');
      IP.Events.emit('matsChanged');
      IP.Events.emit('charsChanged', id);
      if (id === IP.state.main) IP.Events.emit('heroStatsChanged');
      return true;
    },
    starUpCost: function (id) {
      var st = IP.state.chars[id]; if (!st || st.star >= CFG.starCap) return null;
      return { shard: st.star * CFG.shardsPerStar };
    },
    starUp: function (id) {
      var st = IP.state.chars[id]; if (!st || st.star >= CFG.starCap) return false;
      var cost = this.starUpCost(id);
      if ((IP.state.mats.shard || 0) < cost.shard) return false;
      IP.state.mats.shard -= cost.shard;
      st.star++;
      IP.Save.touch();
      IP.Events.emit('matsChanged');
      IP.Events.emit('charsChanged', id);
      if (id === IP.state.main) IP.Events.emit('heroStatsChanged');
      return true;
    },
    // Compute final stats for a character (optionally with an item preview swap)
    computeStats: function (id, previewSwap) {
      var def = IP.CHAR[id];
      var own = IP.state.chars[id] || { lvl: 1, star: 1 };
      var rObj = IP.RAR[IP.RIDX[def.rar]];
      var role = IP.ROLES[def.role];
      var lvlMult = 1 + (own.lvl - 1) * 0.14;
      var starMult = 1 + (own.star - 1) * 0.25;
      var playerMult = 1 + (IP.state.level - 1) * IP.PLAYER.bonusPerLevel;

      var baseAtk = IP.RAR_BASE.atk * rObj.stat * role.atk * lvlMult * starMult * playerMult;
      var baseDef = IP.RAR_BASE.def * rObj.stat * role.def * lvlMult * starMult * playerMult;
      var baseHp  = IP.RAR_BASE.hp  * rObj.stat * role.hp  * lvlMult * starMult * playerMult;

      var flat = { atk: baseAtk, def: baseDef, hp: baseHp, crit: role.crit, critDmg: 1.5, lifesteal: 0, cdr: 0, gemP: 0, thorns: 0 };
      var pct = { atkP: 0, defP: 0, hpP: 0, allP: 0 };

      function applyBonus(obj) {
        if (!obj) return;
        Object.keys(obj).forEach(function (k) {
          if (k in pct) pct[k] += obj[k];
          else if (k in flat) flat[k] += obj[k];
        });
      }

      // Passive skill
      if (def.passive && def.passive.stat) applyBonus(def.passive.stat);

      // Equipped items (with optional preview swap: { slot, itemUid })
      var eqItems = IP.EquipMgr.getEquippedMap(id);
      if (previewSwap) {
        var copy = Object.assign({}, eqItems);
        if (previewSwap.itemUid === null) delete copy[previewSwap.slot];
        else {
          var cand = IP.InvMgr.getItemByUid(previewSwap.itemUid);
          if (cand) copy[IP.ITEM[cand.d].slot] = cand;
        }
        eqItems = copy;
      }

      Object.keys(eqItems).forEach(function (slot) {
        var inst = eqItems[slot]; if (!inst) return;
        var iDef = IP.ITEM[inst.d]; if (!iDef) return;
        applyBonus(iDef.stats);
        applyBonus(iDef.effect);
      });

      var allB = 1 + pct.allP;
      var atk = Math.round(flat.atk * (1 + pct.atkP) * allB);
      var defVal = Math.round(flat.def * (1 + pct.defP) * allB);
      var hp = Math.round(flat.hp * (1 + pct.hpP) * allB);
      var crit = Math.min(95, Math.round(flat.crit * 10) / 10);
      var critDmg = Math.round(flat.critDmg * 100) / 100;
      var cdr = Math.min(0.55, Math.round(flat.cdr * 1000) / 1000);
      var lifesteal = Math.min(0.45, Math.round(flat.lifesteal * 1000) / 1000);
      var gemP = Math.round(flat.gemP * 1000) / 1000;
      var thorns = Math.min(0.6, Math.round(flat.thorns * 1000) / 1000);
      var power = Math.round(atk * 3.2 + defVal * 4.5 + hp * 0.45 + crit * 12 + (critDmg - 1.5) * 200);

      return { atk: atk, def: defVal, hp: hp, crit: crit, critDmg: critDmg, cdr: cdr, lifesteal: lifesteal, gemP: gemP, thorns: thorns, power: power };
    }
  };

  /* ---------- InventoryManager ---------- */
  IP.InvMgr = {
    getAllItems: function () { return IP.state.items; },
    getItemByUid: function (uid) {
      for (var i = 0; i < IP.state.items.length; i++) if (IP.state.items[i].uid === uid) return IP.state.items[i];
      return null;
    },
    addItem: function (itemDefId) {
      if (!IP.ITEM[itemDefId]) return null;
      var inst = { uid: IP.state.uid++, d: itemDefId, eq: null };
      IP.state.items.push(inst);
      IP.Save.touch();
      IP.Events.emit('invChanged');
      return inst;
    },
    addMaterial: function (key, amount) {
      amount = Math.floor(amount); if (amount <= 0) return;
      IP.state.mats[key] = (IP.state.mats[key] || 0) + amount;
      IP.Save.touch();
      IP.Events.emit('matsChanged');
    },
    salvageItem: function (uid) {
      var idx = -1;
      for (var i = 0; i < IP.state.items.length; i++) if (IP.state.items[i].uid === uid) { idx = i; break; }
      if (idx === -1) return null;
      var inst = IP.state.items[idx];
      if (inst.eq) return null; // cannot salvage equipped item
      var def = IP.ITEM[inst.d];
      var rIdx = IP.RIDX[def.rar];
      var stones = [5, 12, 28, 65, 150][rIdx] || 5;
      var gems = [10, 25, 60, 150, 400][rIdx] || 10;
      IP.state.items.splice(idx, 1);
      IP.state.mats.stone = (IP.state.mats.stone || 0) + stones;
      IP.GM.addGems(gems);
      IP.Save.touch();
      IP.Events.emit('matsChanged');
      IP.Events.emit('invChanged');
      return { stones: stones, gems: gems };
    },
    filterItems: function (opts) {
      opts = opts || {};
      var list = IP.state.items.filter(function (inst) {
        var def = IP.ITEM[inst.d]; if (!def) return false;
        if (opts.onlyArtifacts && def.type !== 'artifact') return false;
        if (opts.excludeArtifacts && def.type === 'artifact') return false;
        if (opts.rarity && opts.rarity !== 'ALL' && def.rar !== opts.rarity) return false;
        if (opts.slot && opts.slot !== 'ALL' && def.slot !== opts.slot) return false;
        if (opts.type && opts.type !== 'ALL' && def.type !== opts.type) return false;
        return true;
      });
      var sort = opts.sort || 'rarity';
      list.sort(function (a, b) {
        var da = IP.ITEM[a.d], db = IP.ITEM[b.d];
        if (sort === 'type') {
          if (da.type !== db.type) return da.type.localeCompare(db.type);
          return IP.RIDX[db.rar] - IP.RIDX[da.rar];
        }
        if (sort === 'name') return da.name.localeCompare(db.name);
        // default rarity desc, then type
        if (IP.RIDX[db.rar] !== IP.RIDX[da.rar]) return IP.RIDX[db.rar] - IP.RIDX[da.rar];
        return da.type.localeCompare(db.type);
      });
      return list;
    }
  };

  /* ---------- EquipmentManager ---------- */
  IP.EquipMgr = {
    getEquippedMap: function (charId) {
      var map = {};
      IP.state.items.forEach(function (inst) {
        if (inst.eq === charId) {
          var def = IP.ITEM[inst.d];
          if (def) map[def.slot] = inst;
        }
      });
      return map;
    },
    equip: function (charId, itemUid) {
      if (!IP.state.chars[charId]) return false;
      var inst = IP.InvMgr.getItemByUid(itemUid); if (!inst) return false;
      var def = IP.ITEM[inst.d]; if (!def) return false;
      // Unequip any existing item in the same slot on this character
      IP.state.items.forEach(function (other) {
        if (other.eq === charId && IP.ITEM[other.d].slot === def.slot) other.eq = null;
      });
      var prevOwner = inst.eq;
      inst.eq = charId;
      IP.Save.touch();
      IP.Events.emit('equipChanged', { charId: charId, prevOwner: prevOwner });
      if (charId === IP.state.main || prevOwner === IP.state.main) IP.Events.emit('heroStatsChanged');
      return true;
    },
    unequip: function (charId, slot) {
      var changed = false;
      IP.state.items.forEach(function (inst) {
        if (inst.eq === charId && IP.ITEM[inst.d].slot === slot) { inst.eq = null; changed = true; }
      });
      if (!changed) return false;
      IP.Save.touch();
      IP.Events.emit('equipChanged', { charId: charId });
      if (charId === IP.state.main) IP.Events.emit('heroStatsChanged');
      return true;
    },
    autoEquipBest: function (charId) {
      if (!IP.state.chars[charId]) return false;
      var changed = false;
      IP.SLOTS.forEach(function (sPair) {
        var slot = sPair[0];
        var best = null, bestScore = -1;
        IP.state.items.forEach(function (inst) {
          if (inst.eq && inst.eq !== charId) return;
          var def = IP.ITEM[inst.d];
          if (def.slot !== slot) return;
          var score = IP.RIDX[def.rar] * 1000 + (def.stats.atk || 0) * 3 + (def.stats.def || 0) * 4 + (def.stats.hp || 0) * 0.5 + (def.stats.crit || 0) * 15;
          if (score > bestScore) { bestScore = score; best = inst; }
        });
        if (best && best.eq !== charId) {
          IP.EquipMgr.equip(charId, best.uid);
          changed = true;
        }
      });
      return changed;
    }
  };
})(window.IP);
