/* ===== UIManager — Stacked Layout (Top Battle, Middle Characters + Equipment/Inventory, Bottom Summon + Collection) ===== */
(function (IP) {
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function rarColor(r) { return (IP.RAR[IP.RIDX[r]] || IP.RAR[0]).color; }
  function elColor(el) { return (IP.ELEMENTS[el] && IP.ELEMENTS[el].color) || '#d8d2e8'; }
  function elPillHtml(el) {
    return '<span class="el-pill" style="--el-c:' + elColor(el) + '"><i class="el-dot"></i>' + esc(el) + '</span>';
  }
  function starsStr(n) { return '\u2605'.repeat(n) + '\u2606'.repeat(Math.max(0, IP.CFG.starCap - n)); }

  var UI = IP.UI = {
    charFilters: { rar: 'ALL', el: 'ALL', role: 'ALL' },
    gearMode: 'equipment', // equipment | inventory
    invSub: 'equipment',   // characters | equipment | materials | artifacts
    invFilters: { rar: 'ALL', sort: 'rarity' },
    collTab: 'chars',      // chars | monsters
    collFilters: { rar: 'ALL', el: 'ALL', role: 'ALL' },
    eqHeroId: null,
    eqSlot: 'weapon',
    eqPreviewUid: null,
    toastTimer: null,
    gachaRaf: null,
    previewRaf: null,

    init: function () {
      this.bindStatic();
      this.bindEvents();
      this.updateIcons();
      this.renderAll();
      this.startSummonPreviewLoop();

      // Reload-safe pending gacha reveal
      var pending = IP.Gacha.getPendingReveal();
      if (pending) this.showRevealModal(pending);
    },

    renderAll: function () {
      this.renderTopBar();
      this.renderBattleHeroHud();
      this.renderCharactersSection();
      this.renderGearSection();
      this.renderSummonHud();
      this.renderCollectionSection();
    },

    toast: function (msg) {
      var el = $('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
    },

    updateIcons: function () {
      var map = {
        'ico-gem': 'ico_gem', 'ico-gear': 'ico_gear',
        'cost-gem-1': 'ico_gem', 'cost-gem-10': 'ico_gem'
      };
      Object.keys(map).forEach(function (id) {
        var el = $(id);
        if (el) el.src = IP.Art.url(map[id]);
      });
    },

    bindStatic: function () {
      var self = this;
      document.addEventListener('pointerdown', function () { IP.Audio.unlock(); }, { once: true });

      $('btn-settings').addEventListener('click', function () { IP.Audio.sfx('click'); self.openSettings(); });
      $('avatar-btn').addEventListener('click', function () { IP.Audio.sfx('click'); self.openCharDetail(IP.CharMgr.getMainId()); });

      $('btn-roll-1').addEventListener('click', function () { self.doRoll(1); });
      $('btn-roll-10').addEventListener('click', function () { self.doRoll(10); });
      $('btn-gacha-rates').addEventListener('click', function () { IP.Audio.sfx('click'); self.openRatesModal(); });
      $('btn-gacha-hist').addEventListener('click', function () { IP.Audio.sfx('click'); self.openHistoryModal(); });
      $('btn-skip-gacha').addEventListener('click', function () {
        var p = IP.Gacha.getPendingReveal();
        if (p) {
          self.stopGachaAnim();
          self.showRevealModal(p);
        }
      });

      ['modal-detail', 'modal-settings', 'modal-info'].forEach(function (mid) {
        $(mid).addEventListener('click', function (e) {
          if (e.target === $(mid)) self.closeModal(mid);
        });
      });
    },

    bindEvents: function () {
      var self = this;
      IP.Events.on('gems', function () { self.renderTopBar(); self.renderSummonHud(); });
      IP.Events.on('exp', function () { self.renderTopBar(); });
      IP.Events.on('matsChanged', function () { self.renderTopBar(); if (self.gearMode === 'inventory') self.renderGearSection(); });
      IP.Events.on('heroChanged', function () { self.renderTopBar(); self.renderBattleHeroHud(); self.renderCharactersSection(); self.renderGearSection(); });
      IP.Events.on('heroStatsChanged', function () { self.renderBattleHeroHud(); self.renderCharactersSection(); self.renderGearSection(); });
      IP.Events.on('charsChanged', function () { self.renderCharactersSection(); self.renderCollectionSection(); });
      IP.Events.on('invChanged', function () { self.renderGearSection(); });
      IP.Events.on('equipChanged', function () { self.renderGearSection(); });

      IP.Events.on('waveChanged', function (d) {
        $('hud-wave').textContent = 'WAVE ' + d.wave + (d.isBoss ? ' [BOSS]' : '');
        $('hud-remain').textContent = 'Enemies: ' + (d.total - d.killed) + '/' + d.total;
      });
      IP.Events.on('waveProgress', function (d) {
        $('hud-remain').textContent = 'Enemies: ' + Math.max(0, d.total - d.killed) + '/' + d.total;
        if (self.collTab === 'monsters') self.renderCollectionSection();
      });
      IP.Events.on('zoneChanged', function (z) { $('hud-zone').textContent = z.name; });
      IP.Events.on('heroHpChanged', function (d) { self.renderBattleHeroHud(d); });
      IP.Events.on('bossUpdate', function (b) {
        var bar = $('boss-bar');
        if (!b) { bar.classList.remove('show'); return; }
        bar.classList.add('show');
        $('boss-name').textContent = b.name + ' (W' + b.wave + ')';
        $('boss-el').textContent = b.el;
        var pct = Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100));
        $('boss-fill').style.width = pct + '%';
        $('boss-hp-txt').textContent = fmt(b.hp) + ' / ' + fmt(b.maxHp);
      });
      IP.Events.on('bossWarning', function (d) {
        var wb = $('wave-banner');
        wb.innerHTML = '<div class="banner-box boss-warn"><div class="banner-title">WARNING! BOSS APPROACHING</div>' +
          '<div class="banner-sub">WAVE ' + d.wave + ' — ' + esc(d.name) + '</div></div>';
        wb.classList.add('show');
      });
      IP.Events.on('bossWarningEnd', function () { $('wave-banner').classList.remove('show'); });
      IP.Events.on('waveCompleted', function (s) {
        var wb = $('wave-banner');
        var itemLine = s.items.length ? '<div style="margin-top:4px;color:#ffc93c;font-size:17px">Drops: ' + s.items.map(function (i) { return esc(i.name); }).join(', ') + '</div>' : '';
        wb.innerHTML = '<div class="banner-box"><div class="banner-title">' + (s.isBoss ? 'BOSS DEFEATED!' : 'WAVE COMPLETED') + '</div>' +
          '<div class="banner-sub">Wave ' + s.wave + ' Cleared — ' + s.kills + ' monsters</div>' +
          '<div class="banner-rewards"><span>+' + fmt(s.gems) + ' GEMS</span><span>+' + fmt(s.stones) + ' STONES</span></div>' +
          itemLine + '</div>';
        wb.classList.add('show');
      });
      IP.Events.on('heroDefeated', function (d) {
        var wb = $('wave-banner');
        wb.innerHTML = '<div class="banner-box boss-warn"><div class="banner-title">HERO DEFEATED</div>' +
          '<div class="banner-sub">Recovering to retry Wave ' + d.wave + '...</div></div>';
        wb.classList.add('show');
      });
      IP.Events.on('waveTransitionEnd', function () { $('wave-banner').classList.remove('show'); });
      IP.Events.on('fps', function (fps) { $('fps-pill').textContent = fps + ' FPS'; });
      IP.Events.on('settings', function () {
        $('fps-pill').classList.toggle('show', !!IP.state.settings.fps);
      });
    },

    renderTopBar: function () {
      var s = IP.state;
      var mainId = IP.CharMgr.getMainId();
      $('player-avatar').src = IP.Art.url('hero_' + mainId + '_0');
      $('player-lv').textContent = 'LV.' + s.level + '  BEST W' + s.best;
      var need = IP.PLAYER.expNeed(s.level);
      var pct = Math.min(100, Math.round((s.exp / need) * 100));
      $('exp-fill').style.width = pct + '%';
      $('exp-text').textContent = s.exp + '/' + need + ' EXP';
      $('top-gems').textContent = fmt(s.gems);
      $('top-stones').textContent = fmt(s.mats.stone || 0);
      $('top-shards').textContent = fmt(s.mats.shard || 0);
      $('fps-pill').classList.toggle('show', !!s.settings.fps);
    },

    renderBattleHeroHud: function (hpData) {
      var def = IP.CharMgr.getMainDef();
      var own = IP.CharMgr.getOwned(def.id);
      var st = IP.CharMgr.computeStats(def.id);
      var hp = hpData ? hpData.hp : (IP.Battle ? IP.Battle.heroHp : st.hp);
      var maxHp = hpData ? hpData.maxHp : st.hp;
      $('hud-hero-name').textContent = def.name;
      $('hud-hero-lv').textContent = 'Lv.' + own.lvl + ' [' + def.rar + ']';
      $('hud-hero-hp-fill').style.width = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100)) + '%';
      $('hud-hero-hp-txt').textContent = fmt(hp) + ' / ' + fmt(maxHp) + ' HP | ATK ' + fmt(st.atk);
    },

    /* ---------- MIDDLE LEFT: CHARACTERS ---------- */
    renderCharactersSection: function () {
      var self = this;
      var f = this.charFilters;
      var owned = IP.CHARS.filter(function (c) {
        if (!IP.CharMgr.isOwned(c.id)) return false;
        if (f.rar !== 'ALL' && c.rar !== f.rar) return false;
        if (f.el !== 'ALL' && c.el !== f.el) return false;
        if (f.role !== 'ALL' && c.role !== f.role) return false;
        return true;
      });
      owned.sort(function (a, b) { return IP.RIDX[b.rar] - IP.RIDX[a.rar]; });

      $('chars-header').innerHTML =
        '<div class="panel-heading">CHARACTERS (' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ')</div>' +
        '<div class="filter-row">' +
          this.selectHtml('cf-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rar') +
          this.selectHtml('cf-el', ['ALL'].concat(Object.keys(IP.ELEMENTS)), f.el, 'El') +
          this.selectHtml('cf-role', ['ALL'].concat(Object.keys(IP.ROLES)), f.role, 'Role') +
        '</div>';

      $('cf-rar').onchange = function (e) { f.rar = e.target.value; self.renderCharactersSection(); };
      $('cf-el').onchange = function (e) { f.el = e.target.value; self.renderCharactersSection(); };
      $('cf-role').onchange = function (e) { f.role = e.target.value; self.renderCharactersSection(); };

      var mainId = IP.CharMgr.getMainId();
      var html = '<div class="card-grid">';
      owned.forEach(function (c) {
        var st = IP.CharMgr.getOwned(c.id);
        var stats = IP.CharMgr.computeStats(c.id);
        var isMain = c.id === mainId;
        html += '<div class="rpg-card rar-' + c.rar + (isMain ? ' active-hero' : '') + '" data-cid="' + c.id + '">' +
          '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
          (isMain ? '<span class="card-tag">ACTIVE</span>' : '') +
          '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt=""></div>' +
          '<div class="card-name">' + esc(c.name) + '</div>' +
          '<div class="stars-row">' + starsStr(st.star) + '</div>' +
          '<div class="card-meta"><span>Lv.' + st.lvl + '</span>' + elPillHtml(c.el) + '</div>' +
          '<div class="card-meta" style="color:#ffd452">PWR ' + fmt(stats.power) + '</div>' +
          '</div>';
      });
      html += '</div>';
      $('chars-body').innerHTML = html;

      $('chars-body').querySelectorAll('[data-cid]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
      });
    },

    /* ---------- MIDDLE RIGHT: EQUIPMENT & INVENTORY ---------- */
    renderGearSection: function () {
      var self = this;
      if (this.gearMode === 'equipment') this.renderEquipmentView();
      else this.renderInventoryView();
    },

    renderEquipmentView: function () {
      var self = this;
      if (!this.eqHeroId || !IP.CharMgr.isOwned(this.eqHeroId)) this.eqHeroId = IP.CharMgr.getMainId();
      var heroId = this.eqHeroId;
      var ownedIds = Object.keys(IP.state.chars);

      $('gear-header').innerHTML =
        '<div class="subtabs">' +
          '<button class="subtab active" data-gmode="equipment">EQUIPMENT</button>' +
          '<button class="subtab" data-gmode="inventory">INVENTORY</button>' +
        '</div>' +
        '<div class="filter-row">' +
          '<select id="eq-hero-sel" class="px-select">' +
            ownedIds.map(function (id) {
              return '<option value="' + id + '"' + (id === heroId ? ' selected' : '') + '>' + esc(IP.CHAR[id].name) + ' [' + IP.CHAR[id].rar + ']</option>';
            }).join('') +
          '</select>' +
          '<button id="btn-auto-eq" class="px-btn gold sm">AUTO-EQUIP</button>' +
        '</div>';

      $('gear-header').querySelectorAll('[data-gmode]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.gearMode = b.dataset.gmode; self.renderGearSection(); };
      });
      $('eq-hero-sel').onchange = function (e) { self.eqHeroId = e.target.value; self.eqPreviewUid = null; self.renderEquipmentView(); };
      $('btn-auto-eq').onclick = function () {
        IP.Audio.sfx('click');
        if (IP.EquipMgr.autoEquipBest(heroId)) self.toast('Best gear equipped!');
        else self.toast('Already wearing best gear.');
        self.eqPreviewUid = null;
        self.renderEquipmentView();
      };

      var eqMap = IP.EquipMgr.getEquippedMap(heroId);
      var before = IP.CharMgr.computeStats(heroId);
      var after = this.eqPreviewUid !== null
        ? IP.CharMgr.computeStats(heroId, { slot: this.eqSlot, itemUid: this.eqPreviewUid === 'UNEQUIP' ? null : this.eqPreviewUid })
        : before;

      function diffRow(label, a, b, suffix) {
        var d = Math.round((b - a) * 10) / 10;
        var dHtml = d > 0 ? ' <span class="delta-up">(+' + d + (suffix || '') + ')</span>' : (d < 0 ? ' <span class="delta-dn">(' + d + (suffix || '') + ')</span>' : '');
        return '<div class="stat-line"><span>' + label + '</span><span>' + fmt(a) + (suffix || '') + ' &rarr; ' + fmt(b) + (suffix || '') + dHtml + '</span></div>';
      }

      var slotsHtml = IP.SLOTS.map(function (sp) {
        var sl = sp[0], lb = sp[1], inst = eqMap[sl];
        var d = inst ? IP.ITEM[inst.d] : null;
        var rarStyle = (d && self.eqSlot !== sl) ? ' style="border-color:' + rarColor(d.rar) + '"' : '';
        var icoHtml = d
          ? '<div class="slot-ico-wrap rar-' + d.rar + '"><img src="' + IP.Art.url('item_' + d.id) + '" alt=""><span class="slot-rar-pip" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span></div>'
          : '<div class="slot-empty-ico"></div>';
        return '<div class="slot-box' + (self.eqSlot === sl ? ' selected' : '') + '" data-slot="' + sl + '"' + rarStyle + '>' +
          icoHtml +
          '<div class="slot-info"><div class="slot-label">' + lb + '</div>' +
          '<div class="slot-item" style="color:' + (d ? rarColor(d.rar) : 'var(--text-dim)') + '">' + (d ? esc(d.name) : 'Empty') + '</div></div></div>';
      }).join('');

      var candidates = IP.InvMgr.filterItems({ slot: this.eqSlot, sort: 'rarity' });
      var candHtml = candidates.length ? candidates.map(function (inst) {
        var d = IP.ITEM[inst.d];
        var isCur = inst.eq === heroId;
        var isSel = self.eqPreviewUid === inst.uid;
        var statTxt = Object.keys(d.stats).map(function (k) { return IP.STAT_LABEL[k] + '+' + d.stats[k]; }).join(' ');
        return '<div class="rpg-card rar-' + d.rar + (isSel ? ' active-hero' : '') + '" data-puid="' + inst.uid + '">' +
          '<span class="card-badge" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span>' +
          (isCur ? '<span class="card-tag">ON</span>' : (inst.eq ? '<span class="card-tag" style="background:#523b12;color:#ffd23c;border-color:#ffc93c">OTHER</span>' : '')) +
          '<div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '"></div>' +
          '<div class="card-name">' + esc(d.name) + '</div>' +
          '<div class="card-meta" style="color:#9ef5c0">' + esc(statTxt) + '</div></div>';
      }).join('') : '<p style="color:var(--text-dim);margin:4px 0">No items for ' + this.eqSlot + ' yet. Summon below!</p>';

      var curEq = eqMap[this.eqSlot];
      var actionBtns = '';
      if (this.eqPreviewUid && this.eqPreviewUid !== 'UNEQUIP') {
        var pInst = IP.InvMgr.getItemByUid(this.eqPreviewUid);
        if (pInst && pInst.eq !== heroId) actionBtns += '<button id="btn-do-equip" class="px-btn jade sm">EQUIP</button>';
      }
      if (curEq) actionBtns += '<button id="btn-do-unequip" class="px-btn danger sm">UNEQUIP</button>';

      $('gear-body').innerHTML =
        '<div class="equip-layout">' +
          '<div class="equip-top-grid">' +
            '<div class="equip-slots">' + slotsHtml + '</div>' +
            '<div class="compare-box">' +
              '<div class="px-title" style="font-size:8px;color:var(--gold-bright);margin-bottom:4px">BEFORE &rarr; AFTER</div>' +
              diffRow('PWR', before.power, after.power) +
              diffRow('ATK', before.atk, after.atk) +
              diffRow('DEF', before.def, after.def) +
              diffRow('HP', before.hp, after.hp) +
              diffRow('CRIT', before.crit, after.crit, '%') +
              '<div style="display:flex;gap:5px;margin-top:6px;flex-wrap:wrap">' + actionBtns + '</div>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<div class="px-title" style="font-size:8px;color:var(--text-dim);margin-bottom:6px">SLOT: ' + this.eqSlot.toUpperCase() + ' (Click item to compare)</div>' +
            '<div class="card-grid">' + candHtml + '</div>' +
          '</div>' +
        '</div>';

      $('gear-body').querySelectorAll('[data-slot]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqSlot = el.dataset.slot; self.eqPreviewUid = null; self.renderEquipmentView(); };
      });
      $('gear-body').querySelectorAll('[data-puid]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqPreviewUid = Number(el.dataset.puid); self.renderEquipmentView(); };
      });
      if ($('btn-do-equip')) $('btn-do-equip').onclick = function () {
        IP.Audio.sfx('click'); IP.EquipMgr.equip(heroId, self.eqPreviewUid); self.eqPreviewUid = null; self.toast('Item equipped!'); self.renderEquipmentView();
      };
      if ($('btn-do-unequip')) $('btn-do-unequip').onclick = function () {
        IP.Audio.sfx('click'); IP.EquipMgr.unequip(heroId, self.eqSlot); self.eqPreviewUid = null; self.toast('Item unequipped.'); self.renderEquipmentView();
      };
    },

    renderInventoryView: function () {
      var self = this;
      var sub = this.invSub;
      var f = this.invFilters;

      $('gear-header').innerHTML =
        '<div class="subtabs">' +
          '<button class="subtab" data-gmode="equipment">EQUIPMENT</button>' +
          '<button class="subtab active" data-gmode="inventory">INVENTORY</button>' +
        '</div>' +
        '<div class="subtabs">' +
          '<button class="subtab' + (sub === 'equipment' ? ' active' : '') + '" data-sub="equipment">Gear</button>' +
          '<button class="subtab' + (sub === 'artifacts' ? ' active' : '') + '" data-sub="artifacts">Artifacts</button>' +
          '<button class="subtab' + (sub === 'materials' ? ' active' : '') + '" data-sub="materials">Mats</button>' +
          '<button class="subtab' + (sub === 'characters' ? ' active' : '') + '" data-sub="characters">Heroes</button>' +
        '</div>' +
        ((sub === 'equipment' || sub === 'artifacts') ? (
          '<div class="filter-row">' +
            this.selectHtml('if-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rar') +
            this.selectHtml('if-sort', ['rarity', 'type', 'name'], f.sort, 'Sort') +
          '</div>'
        ) : '');

      $('gear-header').querySelectorAll('[data-gmode]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.gearMode = b.dataset.gmode; self.renderGearSection(); };
      });
      $('gear-header').querySelectorAll('[data-sub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.invSub = b.dataset.sub; self.renderInventoryView(); };
      });
      if ($('if-rar')) $('if-rar').onchange = function (e) { f.rar = e.target.value; self.renderInventoryView(); };
      if ($('if-sort')) $('if-sort').onchange = function (e) { f.sort = e.target.value; self.renderInventoryView(); };

      var body = $('gear-body');
      if (sub === 'characters') {
        var list = IP.CHARS.filter(function (c) { return IP.CharMgr.isOwned(c.id); });
        body.innerHTML = '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.getOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '"></div>' +
            '<div class="card-name">' + esc(c.name) + '</div>' +
            '<div class="card-meta"><span>Lv.' + own.lvl + '</span>' + elPillHtml(c.el) + '</div>' +
            '<div class="stars-row">' + starsStr(own.star) + '</div></div>';
        }).join('') + '</div>';
        body.querySelectorAll('[data-cid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
        });
      } else if (sub === 'materials') {
        var m = IP.state.mats;
        body.innerHTML = '<div class="card-grid">' +
          '<div class="rpg-card rar-R"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('ico_gem') + '"></div><div class="card-name">Summon Gems</div><div class="card-meta" style="color:var(--jade-bright)">' + fmt(IP.state.gems) + '</div></div>' +
          '<div class="rpg-card rar-SR"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_orb_SR') + '"></div><div class="card-name">Upgrade Stones</div><div class="card-meta" style="color:#ffd452">' + fmt(m.stone || 0) + '</div></div>' +
          '<div class="rpg-card rar-SSR"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('ico_star') + '"></div><div class="card-name">Star Shards</div><div class="card-meta" style="color:#c894ff">' + fmt(m.shard || 0) + '</div></div>' +
          '</div>';
      } else {
        var items = IP.InvMgr.filterItems({
          rarity: f.rar, sort: f.sort,
          onlyArtifacts: sub === 'artifacts',
          excludeArtifacts: sub === 'equipment'
        });
        if (!items.length) {
          body.innerHTML = '<p style="color:var(--text-dim)">No items yet. Summon from the Gacha Chest below!</p>';
          return;
        }
        body.innerHTML = '<div class="card-grid">' + items.map(function (inst) {
          var d = IP.ITEM[inst.d];
          var statTxt = Object.keys(d.stats).map(function (k) { return IP.STAT_LABEL[k] + '+' + d.stats[k]; }).join(' ');
          return '<div class="rpg-card rar-' + d.rar + '" data-uid="' + inst.uid + '">' +
            '<span class="card-badge" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span>' +
            (inst.eq ? '<span class="card-tag">EQ</span>' : '') +
            '<div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '"></div>' +
            '<div class="card-name">' + esc(d.name) + '</div>' +
            '<div class="card-meta">' + IP.ITEM_TYPES[d.type].name + '</div>' +
            '<div class="card-meta" style="color:#9ef5c0">' + esc(statTxt) + '</div></div>';
        }).join('') + '</div>';
        body.querySelectorAll('[data-uid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openItemModal(Number(el.dataset.uid)); };
        });
      }
    },

    /* ---------- BOTTOM LEFT: SUMMON PREVIEW & CHEST ANIMATION ---------- */
    renderSummonHud: function () {
      var p = IP.state.pity;
      var hard = IP.CFG.gacha.hardPity;
      $('pity-count').textContent = p.ssr + ' / ' + hard;
      $('pity-fill').style.width = Math.min(100, (p.ssr / hard) * 100) + '%';
      var soft = p.ssr >= IP.CFG.gacha.softPityStart;
      $('pity-note').textContent = soft ? 'SOFT PITY ACTIVE! SSR/UR boosted!' : 'x10 guarantees SR+ | Hard Pity at ' + hard;
      $('btn-roll-1').disabled = !IP.Gacha.canRoll(1);
      $('btn-roll-10').disabled = !IP.Gacha.canRoll(10);
    },

    startSummonPreviewLoop: function () {
      var canvas = $('summon-preview-canvas');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      var W = canvas.width || 320;
      var H = canvas.height || 180;
      var cx = Math.round(W * 0.5);       // 160 on 320x180
      var cy = Math.round(H * (104 / 180)); // 104 on 320x180 (stone pedestal center)
      var motes = [];
      for (var i = 0; i < 22; i++) {
        motes.push({
          x: 18 + Math.random() * (W - 36),
          y: Math.random() * H,
          vy: 9 + Math.random() * 16,
          ph: Math.random() * Math.PI * 2,
          col: i % 3 === 0 ? '#ffd452' : (i % 3 === 1 ? '#d4a6ff' : '#fff6d0'),
          sz: i % 4 === 0 ? 2 : 1
        });
      }

      function drawPixelStar(x, y, sz, col, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        var rx = Math.round(x), ry = Math.round(y);
        ctx.fillRect(rx - sz, ry, sz * 2 + 1, 1);
        ctx.fillRect(rx, ry - sz, 1, sz * 2 + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(rx, ry, 1, 1);
        ctx.restore();
      }

      function tick(ts) {
        var t = ts / 1000;
        ctx.imageSmoothingEnabled = false;
        var bg = IP.Art.canvases.gbg_fantasy;
        var chest = IP.Art.canvases.chest_0;

        ctx.clearRect(0, 0, W, H);
        // Draw gothic cathedral summon background crisp edge-to-edge
        if (bg) ctx.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H);

        // Subtle warm flickering torchlight shimmer on left & right wall torches
        var flicker = 0.16 + Math.sin(t * 7.2) * 0.035 + Math.cos(t * 13.4) * 0.02;
        var lg = ctx.createRadialGradient(42, H * 0.42, 3, 42, H * 0.42, 68);
        lg.addColorStop(0, 'rgba(255, 176, 68, ' + flicker.toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(255, 120, 24, 0)');
        ctx.fillStyle = lg;
        ctx.fillRect(0, 0, 120, H);

        var rg = ctx.createRadialGradient(W - 42, H * 0.42, 3, W - 42, H * 0.42, 68);
        rg.addColorStop(0, 'rgba(255, 176, 68, ' + (flicker * 0.96).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(255, 120, 24, 0)');
        ctx.fillStyle = rg;
        ctx.fillRect(W - 120, 0, 120, H);

        // Gentle pulsing golden glow behind chest resting on the stone pedestal
        var glowPulse = 0.34 + Math.sin(t * 2.5) * 0.08;
        var glowRad = 54 + Math.sin(t * 2.5) * 6;
        var cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, glowRad);
        cg.addColorStop(0, 'rgba(255, 224, 118, ' + glowPulse.toFixed(3) + ')');
        cg.addColorStop(0.55, 'rgba(255, 184, 56, ' + (glowPulse * 0.42).toFixed(3) + ')');
        cg.addColorStop(1, 'rgba(255, 160, 40, 0)');
        ctx.fillStyle = cg;
        ctx.fillRect(cx - 70, cy - 70, 140, 140);

        // Place chest_0 resting right on the stone pedestal (cx=160, cy=104, ~82x74)
        if (chest) {
          var maxW = 82, maxH = 74;
          var scale = Math.min(maxW / Math.max(1, chest.width), maxH / Math.max(1, chest.height));
          var drawW = Math.round(chest.width * scale);
          var drawH = Math.round(chest.height * scale);
          var bob = Math.round(Math.sin(t * 2.2) * 1.5);
          var chX = Math.round(cx - drawW / 2);
          var chY = Math.round(cy - drawH / 2 + bob);

          // Soft contact shadow directly under chest on pedestal
          ctx.save();
          ctx.fillStyle = 'rgba(6, 4, 14, 0.48)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + Math.round(drawH * 0.42), Math.round(drawW * 0.42), 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.drawImage(chest, 0, 0, chest.width, chest.height, chX, chY, drawW, drawH);

          // Twinkling gold glint on chest clasp
          var glint = Math.sin(t * 3.8);
          if (glint > 0.35) {
            drawPixelStar(chX + drawW * 0.5, chY + drawH * 0.48, 3, '#fff6c0', (glint - 0.35) * 1.45);
          }
          var glint2 = Math.sin(t * 2.9 + 2.1);
          if (glint2 > 0.45) {
            drawPixelStar(chX + drawW * 0.28, chY + drawH * 0.3, 2, '#ffd452', (glint2 - 0.45) * 1.6);
          }
        }

        // Rising floating pixel stars & sparkling motes
        motes.forEach(function (m, idx) {
          m.y -= m.vy * 0.016;
          if (m.y < 14) {
            m.y = H - 10;
            m.x = 18 + Math.random() * (W - 36);
          }
          var mx = Math.round(m.x + Math.sin(t * 1.6 + m.ph) * 4);
          var my = Math.round(m.y);
          var alpha = Math.min(1, Math.min(m.y / 30, (H - m.y) / 26));
          if (idx % 2 === 0) {
            drawPixelStar(mx, my, m.sz + 1, m.col, alpha * 0.85);
          } else {
            ctx.save();
            ctx.globalAlpha = alpha * 0.72;
            ctx.fillStyle = m.col;
            ctx.fillRect(mx, my, m.sz + 1, m.sz + 1);
            ctx.restore();
          }
        });

        UI.previewRaf = requestAnimationFrame(tick);
      }
      UI.previewRaf = requestAnimationFrame(tick);
    },

    doRoll: function (count) {
      if (!IP.Gacha.canRoll(count)) {
        IP.Audio.sfx('error');
        this.toast('Not enough gems! Need ' + fmt(IP.Gacha.getCost(count)) + ' gems.');
        return;
      }
      IP.Audio.sfx('click');
      var res = IP.Gacha.roll(count);
      if (!res) return;
      this.renderTopBar();
      this.renderSummonHud();
      this.playChestAnimModal(res);
    },

    stopGachaAnim: function () {
      if (this.gachaRaf) { cancelAnimationFrame(this.gachaRaf); this.gachaRaf = null; }
      $('modal-gacha-anim').classList.remove('show');
    },

    playChestAnimModal: function (revealData) {
      var self = this;
      var rar = revealData.highest;
      var modal = $('modal-gacha-anim');
      var canvas = $('gacha-anim-canvas');
      var ctx = canvas.getContext('2d');
      var W = canvas.width || 480;
      var H = canvas.height || 270;
      var cx = Math.round(W * 0.5);       // 240 on 480x270
      var cy = Math.round(H * (104 / 180)); // 156 on 480x270 (matches pedestal center)
      ctx.imageSmoothingEnabled = false;
      $('gacha-anim-title').textContent = rar === 'UR' ? 'ULTRA RARE SUMMON!' : (rar === 'SSR' ? 'LEGENDARY SUMMON!' : 'OPENING TREASURE CHEST...');
      $('gacha-anim-title').style.color = rarColor(rar);
      modal.classList.add('show');

      IP.Audio.sfx('chest');
      var dur = { N: 1150, R: 1400, SR: 1650, SSR: 2000, UR: 2650 }[rar] || 1350;
      var openAt = dur * 0.44;
      var sfxPlayed = false;
      var start = performance.now();
      var particles = [];
      var rings = [];
      var rainbow = ['#ff3b5c', '#ff9a2b', '#ffd452', '#5cff8a', '#49ecff', '#ba72ff'];
      var rarAura = { N: '#cdd4e0', R: '#4ca3ff', SR: '#ba72ff', SSR: '#ffd452', UR: '#ff3b5c' }[rar] || '#ffffff';

      // Cosmic starfield for UR swirl
      var swirlStars = [];
      for (var s = 0; s < 42; s++) {
        swirlStars.push({
          a: Math.random() * Math.PI * 2,
          r: 28 + Math.random() * 220,
          sp: 0.7 + Math.random() * 1.4,
          c: rainbow[s % rainbow.length],
          sz: s % 3 === 0 ? 3 : 2
        });
      }

      function spawnBurst(n, speed, colors) {
        for (var i = 0; i < n; i++) {
          var a = Math.random() * Math.PI * 2;
          var sp = speed * (0.35 + Math.random() * 0.95);
          particles.push({
            x: cx, y: cy - 8,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp - 48,
            c: colors[i % colors.length],
            life: 1,
            sz: (i % 4 === 0) ? 7 : 5,
            star: i % 3 === 0
          });
        }
        rings.push({ r: 16, maxR: rar === 'UR' ? 250 : (rar === 'SSR' ? 210 : 165), life: 1, col: rarAura, w: 6 });
        if (rar === 'SSR' || rar === 'UR') {
          rings.push({ r: 6, maxR: 185, life: 1, col: '#ffffff', w: 4 });
        }
      }

      function drawCrossStar(x, y, sz, col, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        var rx = Math.round(x), ry = Math.round(y);
        ctx.fillRect(rx - sz, ry - 1, sz * 2 + 1, 2);
        ctx.fillRect(rx - 1, ry - sz, 2, sz * 2 + 1);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(rx - 1, ry - 1, 2, 2);
        ctx.restore();
      }

      function frame(now) {
        var el = now - start;
        var p = Math.min(1, el / dur);
        var preP = Math.min(1, el / openAt);
        var postP = el >= openAt ? Math.min(1, (el - openAt) / Math.max(1, dur - openAt)) : 0;

        var shakeAmp = el < openAt
          ? ({ N: 3, R: 5, SR: 8, SSR: 12, UR: 16 }[rar] * preP * preP)
          : (el < openAt + 220 ? 10 * (1 - (el - openAt) / 220) : 0);
        var sx = Math.round((Math.random() - 0.5) * shakeAmp);
        var sy = Math.round((Math.random() - 0.5) * shakeAmp);

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, W, H);
        ctx.translate(sx, sy);

        // Background edge-to-edge: gbg_fantasy, switching to gbg_cosmic for UR!
        var bg = (rar === 'UR' && el > dur * 0.24)
          ? (IP.Art.canvases.gbg_cosmic || IP.Art.canvases.gbg_fantasy)
          : IP.Art.canvases.gbg_fantasy;
        if (bg) ctx.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H);
        if (rar === 'SSR') {
          ctx.fillStyle = 'rgba(255, 204, 60, ' + (0.12 + p * 0.14).toFixed(3) + ')';
          ctx.fillRect(0, 0, W, H);
        }
        if (rar === 'UR' && el <= dur * 0.24) {
          ctx.fillStyle = 'rgba(5, 2, 14, 0.72)';
          ctx.fillRect(0, 0, W, H);
        }

        // Cosmic starfield swirl for UR
        if (rar === 'UR' && el > dur * 0.22) {
          var swirlAlpha = Math.min(1, (el - dur * 0.22) / 360);
          swirlStars.forEach(function (st) {
            var a = st.a + (el / 520) * st.sp;
            var rr = st.r * (0.75 + 0.35 * Math.sin(el / 400 + st.a));
            var px = cx + Math.cos(a) * rr;
            var py = cy + Math.sin(a) * rr * 0.62;
            drawCrossStar(px, py, st.sz, st.c, swirlAlpha * 0.85);
          });
        }

        // Dual-layer rotating sunburst rays for R / SR / SSR / UR
        if ((rar !== 'N' && el > dur * 0.18) || el >= openAt) {
          var rayAlpha = el >= openAt ? 0.34 : (0.12 + preP * 0.16);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(el / (rar === 'UR' ? 420 : 620));
          var rays = rar === 'UR' ? 14 : (rar === 'SSR' ? 10 : 8);
          for (var r = 0; r < rays; r++) {
            ctx.rotate((Math.PI * 2) / rays);
            ctx.fillStyle = rar === 'UR' ? rainbow[r % rainbow.length] : rarAura;
            ctx.globalAlpha = rayAlpha;
            ctx.fillRect(-7, 0, 14, 290);
          }
          ctx.restore();

          if (rar === 'SSR' || rar === 'UR') {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(-el / 780);
            for (var r2 = 0; r2 < 8; r2++) {
              ctx.rotate((Math.PI * 2) / 8);
              ctx.fillStyle = '#fff5b8';
              ctx.globalAlpha = rayAlpha * 0.55;
              ctx.fillRect(-3, 0, 6, 260);
            }
            ctx.restore();
          }
        }

        // Expanding shockwave / aura rings
        for (var ri = rings.length - 1; ri >= 0; ri--) {
          var rg = rings[ri];
          rg.r += (rg.maxR - rg.r) * 0.14;
          rg.life -= 0.032;
          if (rg.life <= 0) { rings.splice(ri, 1); continue; }
          ctx.save();
          ctx.globalAlpha = rg.life * 0.85;
          ctx.strokeStyle = rg.col;
          ctx.lineWidth = Math.max(2, rg.w * rg.life);
          ctx.beginPath();
          ctx.arc(cx, cy, rg.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Golden / rarity aura glow behind chest on pedestal
        var auraRad = 86 + p * 74;
        var ag = ctx.createRadialGradient(cx, cy, 8, cx, cy, auraRad);
        ag.addColorStop(0, el >= openAt ? rarAura : 'rgba(255, 224, 118, 0.72)');
        ag.addColorStop(0.55, el >= openAt ? 'rgba(255, 212, 82, 0.32)' : 'rgba(255, 184, 56, 0.24)');
        ag.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.save();
        ctx.globalAlpha = 0.58 + postP * 0.28;
        ctx.fillStyle = ag;
        ctx.fillRect(cx - auraRad, cy - auraRad, auraRad * 2, auraRad * 2);
        ctx.restore();

        // Gilded chest sprite (chest_0 -> chest_1 when opening) with squash-and-stretch
        var ch = el >= openAt
          ? (IP.Art.canvases.chest_1 || IP.Art.canvases.chest_0)
          : IP.Art.canvases.chest_0;
        if (ch) {
          var scaleX = 1, scaleY = 1, yLift = 0;
          if (el < openAt) {
            // Squash anticipation right before bursting open
            var sq = Math.pow(preP, 2.2) * 0.16;
            scaleX = 1 + sq;
            scaleY = 1 - sq;
          } else {
            // Springy stretch on burst, settling back to 1
            var b = Math.exp(-postP * 6.5) * Math.cos(postP * Math.PI * 3);
            scaleX = 1 - b * 0.14;
            scaleY = 1 + b * 0.18;
            yLift = -Math.max(0, b) * 18;
          }
          var maxW = 124, maxH = 112;
          var fit = Math.min(maxW / Math.max(1, ch.width), maxH / Math.max(1, ch.height));
          var baseW = Math.round(ch.width * fit);
          var baseH = Math.round(ch.height * fit);
          var dw = Math.round(baseW * scaleX);
          var dh = Math.round(baseH * scaleY);
          var dx = Math.round(cx - dw / 2);
          var dy = Math.round(cy + Math.round(baseH * 0.5) - dh + yLift);
          ctx.drawImage(ch, 0, 0, ch.width, ch.height, dx, dy, dw, dh);
        }

        // Trigger burst & rarity SFX on open
        if (!sfxPlayed && el >= openAt) {
          sfxPlayed = true;
          IP.Audio.gachaSfx(rar);
          if (rar === 'N') spawnBurst(20, 140, ['#e6ecf5', '#ffffff']);
          else if (rar === 'R') spawnBurst(32, 185, ['#4ca3ff', '#a8d8ff', '#ffffff']);
          else if (rar === 'SR') spawnBurst(44, 225, ['#ba72ff', '#ff7ae0', '#ffffff']);
          else if (rar === 'SSR') spawnBurst(68, 275, ['#ffd452', '#fff0a0', '#ffaa28', '#ffffff']);
          else spawnBurst(105, 330, rainbow);
        }

        // Sparkling star trails & pixel confetti
        for (var i = particles.length - 1; i >= 0; i--) {
          var pt = particles[i];
          pt.x += pt.vx * 0.016;
          pt.y += pt.vy * 0.016;
          pt.vx *= 0.985;
          pt.vy = pt.vy * 0.985 + 3.2;
          pt.life -= 0.018;
          if (pt.life <= 0) { particles.splice(i, 1); continue; }
          if (pt.star) {
            drawCrossStar(pt.x, pt.y, pt.sz, pt.c, pt.life);
          } else {
            ctx.fillStyle = pt.c;
            ctx.globalAlpha = pt.life;
            ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.sz, pt.sz);
          }
        }
        ctx.globalAlpha = 1;

        // Flash on open
        if (el >= openAt && el < openAt + 340) {
          var fa = 1 - (el - openAt) / 340;
          ctx.fillStyle = rar === 'R' ? 'rgba(76,163,255,' + (fa * 0.52) + ')' :
            rar === 'SR' ? 'rgba(186,114,255,' + (fa * 0.62) + ')' :
            rar === 'SSR' ? 'rgba(255,235,140,' + (fa * 0.85) + ')' :
            'rgba(255,255,255,' + (fa * 0.92) + ')';
          ctx.fillRect(0, 0, W, H);
        }

        // Bold ULTRA RARE + hero name banner for UR
        if (rar === 'UR' && el >= openAt) {
          var urItem = revealData.results.find(function (x) { return x.rar === 'UR'; });
          ctx.font = '20px "Press Start 2P", monospace';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#5a0018'; ctx.lineWidth = 6;
          ctx.strokeText('ULTRA RARE', cx, 46);
          ctx.fillStyle = '#ffd452'; ctx.fillText('ULTRA RARE', cx, 46);
          if (urItem) {
            ctx.font = '12px "Press Start 2P", monospace';
            ctx.strokeStyle = '#140a1e'; ctx.lineWidth = 4;
            ctx.strokeText(urItem.name.toUpperCase(), cx, 72);
            ctx.fillStyle = '#ffffff'; ctx.fillText(urItem.name.toUpperCase(), cx, 72);
          }
        }

        ctx.restore();

        if (el < dur) {
          self.gachaRaf = requestAnimationFrame(frame);
        } else {
          self.stopGachaAnim();
          self.showRevealModal(revealData);
        }
      }
      this.gachaRaf = requestAnimationFrame(frame);
    },

    showRevealModal: function (revealData) {
      var modal = $('modal-reveal');
      $('reveal-title').textContent = revealData.highest === 'UR'
        ? 'ULTRA RARE SUMMON!'
        : (revealData.count === 10 ? '10x SUMMON RESULTS' : 'SUMMON RESULT');
      $('reveal-title').style.color = rarColor(revealData.highest);

      var html = '<div class="reveal-grid">';
      revealData.results.forEach(function (r, idx) {
        var artUrl = r.kind === 'char' ? IP.Art.url('hero_' + r.id + '_0') : IP.Art.url('item_' + r.id);
        var subHtml = r.kind === 'char'
          ? (elPillHtml(IP.CHAR[r.id].el) + '<span>' + esc(IP.CHAR[r.id].role) + '</span>')
          : esc(IP.ITEM_TYPES[IP.ITEM[r.id].type].name);
        var tag = r.isNew ? '<span class="card-tag">NEW</span>' : ('<span class="card-tag" style="background:#3e1f6e;color:#e4c8ff;border-color:#b46cff">+' + r.shards + ' SHD</span>');
        html += '<div class="rpg-card reveal-card rar-' + r.rar + '" style="animation-delay:' + (idx * 65) + 'ms">' +
          '<span class="card-badge" style="color:' + rarColor(r.rar) + '">' + r.rar + '</span>' +
          tag +
          '<div class="card-stage"><img class="card-art ' + (r.kind === 'item' ? 'item-art' : '') + '" src="' + artUrl + '" alt=""></div>' +
          '<div class="card-name">' + esc(r.name) + '</div>' +
          '<div class="card-meta">' + subHtml + '</div>' +
          '</div>';
      });
      html += '</div>';
      $('reveal-body').innerHTML = html;
      modal.classList.add('show');

      var self = this;
      $('btn-claim-reveal').onclick = function () {
        IP.Audio.sfx('click');
        modal.classList.remove('show');
        IP.Gacha.finishReveal();
        self.renderAll();
      };
    },

    /* ---------- BOTTOM RIGHT: COLLECTION ---------- */
    renderCollectionSection: function () {
      var self = this;
      var sub = this.collTab;
      var f = this.collFilters;

      $('coll-header').innerHTML =
        '<div class="panel-heading">COLLECTION (' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ')</div>' +
        '<div class="subtabs">' +
          '<button class="subtab' + (sub === 'chars' ? ' active' : '') + '" data-csub="chars">Heroes</button>' +
          '<button class="subtab' + (sub === 'monsters' ? ' active' : '') + '" data-csub="monsters">Bestiary</button>' +
        '</div>' +
        (sub === 'chars' ? (
          '<div class="filter-row">' +
            this.selectHtml('clf-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rar') +
            this.selectHtml('clf-el', ['ALL'].concat(Object.keys(IP.ELEMENTS)), f.el, 'El') +
            this.selectHtml('clf-role', ['ALL'].concat(Object.keys(IP.ROLES)), f.role, 'Role') +
          '</div>'
        ) : '');

      $('coll-header').querySelectorAll('[data-csub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.collTab = b.dataset.csub; self.renderCollectionSection(); };
      });
      if ($('clf-rar')) $('clf-rar').onchange = function (e) { f.rar = e.target.value; self.renderCollectionSection(); };
      if ($('clf-el')) $('clf-el').onchange = function (e) { f.el = e.target.value; self.renderCollectionSection(); };
      if ($('clf-role')) $('clf-role').onchange = function (e) { f.role = e.target.value; self.renderCollectionSection(); };

      if (sub === 'chars') {
        var list = IP.CHARS.filter(function (c) {
          if (f.rar !== 'ALL' && c.rar !== f.rar) return false;
          if (f.el !== 'ALL' && c.el !== f.el) return false;
          if (f.role !== 'ALL' && c.role !== f.role) return false;
          return true;
        });
        $('coll-body').innerHTML = '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.isOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + (own ? '' : ' locked') + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            (own ? '<span class="card-tag">OWNED</span>' : '<span class="card-tag" style="background:#2a2230;color:#aaa;border-color:#666">LOCK</span>') +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '"></div>' +
            '<div class="card-name">' + (own ? esc(c.name) : '???') + '</div>' +
            '<div class="card-meta">' + elPillHtml(c.el) + '<span>' + esc(c.role) + '</span></div></div>';
        }).join('') + '</div>';
        $('coll-body').querySelectorAll('[data-cid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
        });
      } else {
        var mKeys = Object.keys(IP.MONSTERS);
        $('coll-body').innerHTML = '<div class="card-grid">' + mKeys.map(function (k) {
          var m = IP.MONSTERS[k];
          var kills = IP.state.codex[k] || 0;
          var seen = kills > 0;
          return '<div class="rpg-card rar-' + (m.boss ? 'UR' : m.elite ? 'SSR' : 'R') + (seen ? '' : ' locked') + '">' +
            '<span class="card-badge" style="color:' + (m.boss ? '#ff3b5c' : '#7affff') + '">' + (m.boss ? 'BOSS' : m.el) + '</span>' +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('mon_' + k + '_0') + '"></div>' +
            '<div class="card-name">' + (seen ? esc(m.name) : '???') + '</div>' +
            '<div class="card-meta">Slain: ' + fmt(kills) + '</div></div>';
        }).join('') + '</div>';
      }
    },

    /* ---------- MODALS (Char Detail, Item, Rates, History, Settings) ---------- */
    openCharDetail: function (id) {
      var c = IP.CHAR[id]; if (!c) return;
      var own = IP.CharMgr.getOwned(id);
      var stats = IP.CharMgr.computeStats(id);
      var isMain = IP.CharMgr.getMainId() === id;
      var lvCost = own ? IP.CharMgr.levelUpCost(id) : null;
      var stCost = own ? IP.CharMgr.starUpCost(id) : null;
      var self = this;

      $('detail-title').innerHTML = '<span style="color:' + rarColor(c.rar) + '">[' + c.rar + ']</span> ' + esc(c.name);
      $('detail-body').innerHTML =
        '<div class="detail-grid">' +
          '<div class="rpg-card detail-art-box rar-' + c.rar + (own ? '' : ' locked') + '">' +
            '<img src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt="">' +
            '<div class="stars-row">' + (own ? starsStr(own.star) : 'LOCKED') + '</div>' +
            '<div style="color:' + IP.ELEMENTS[c.el].color + '">' + c.el + ' — ' + c.role + '</div>' +
            '<div style="font-size:16px;color:var(--text-dim);text-align:center">' + esc(c.lore) + '</div>' +
          '</div>' +
          '<div>' +
            '<div class="compare-box">' +
              '<div class="stat-line"><span>Level</span><span>' + (own ? own.lvl + ' / ' + IP.CFG.maxCharLevel : 'Unowned') + '</span></div>' +
              '<div class="stat-line"><span>Combat Power</span><span style="color:var(--gold-bright)">' + fmt(stats.power) + '</span></div>' +
              '<div class="stat-line"><span>ATK</span><span>' + fmt(stats.atk) + '</span></div>' +
              '<div class="stat-line"><span>DEF</span><span>' + fmt(stats.def) + '</span></div>' +
              '<div class="stat-line"><span>HP</span><span>' + fmt(stats.hp) + '</span></div>' +
              '<div class="stat-line"><span>Crit Rate / DMG</span><span>' + stats.crit + '% / ' + Math.round(stats.critDmg * 100) + '%</span></div>' +
            '</div>' +
            '<div class="skill-card"><h4>ACTIVE: ' + esc(c.skill.name) + ' (CD ' + c.skill.cd + 's)</h4><div>' + esc(c.skill.desc) + '</div></div>' +
            '<div class="skill-card"><h4>PASSIVE: ' + esc(c.passive.name) + '</h4><div>' + esc(c.passive.desc) + '</div></div>' +
            (own ? (
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
                '<button id="btn-deploy-hero" class="px-btn jade"' + (isMain ? ' disabled' : '') + '>' + (isMain ? 'DEPLOYED' : 'DEPLOY TO BATTLE') + '</button>' +
                (lvCost ? '<button id="btn-lvl-hero" class="px-btn gold">LEVEL UP (' + lvCost.stone + ' Stone, ' + lvCost.gems + ' Gem)</button>' : '<button class="px-btn" disabled>MAX LEVEL</button>') +
                (stCost ? '<button id="btn-star-hero" class="px-btn purple">STAR UP (' + stCost.shard + ' Shards)</button>' : '<button class="px-btn" disabled>MAX STARS</button>') +
              '</div>'
            ) : '<p style="color:#ff9aa4;margin-top:12px">Summon this hero from the Gacha Chest to unlock!</p>') +
          '</div>' +
        '</div>';

      $('modal-detail').classList.add('show');

      if (own) {
        var dep = $('btn-deploy-hero');
        if (dep) dep.onclick = function () { IP.Audio.sfx('click'); IP.CharMgr.setMain(id); self.toast(c.name + ' deployed!'); self.openCharDetail(id); };
        var lvb = $('btn-lvl-hero');
        if (lvb) lvb.onclick = function () {
          if (IP.CharMgr.levelUp(id)) { IP.Audio.sfx('levelup'); self.openCharDetail(id); }
          else { IP.Audio.sfx('error'); self.toast('Not enough Stones or Gems!'); }
        };
        var stb = $('btn-star-hero');
        if (stb) stb.onclick = function () {
          if (IP.CharMgr.starUp(id)) { IP.Audio.sfx('levelup'); self.toast('Star Up!'); self.openCharDetail(id); }
          else { IP.Audio.sfx('error'); self.toast('Not enough Star Shards!'); }
        };
      }
    },

    openItemModal: function (uid) {
      var inst = IP.InvMgr.getItemByUid(uid); if (!inst) return;
      var d = IP.ITEM[inst.d];
      var effKey = Object.keys(d.effect)[0];
      var effVal = d.effect[effKey];
      var effStr = IP.STAT_LABEL[effKey] + ' +' + (effKey === 'crit' ? effVal + '%' : Math.round(effVal * 1000) / 10 + '%');
      var mainId = IP.CharMgr.getMainId();
      var self = this;

      $('info-title').innerHTML = '<span style="color:' + rarColor(d.rar) + '">[' + d.rar + ']</span> ' + esc(d.name);
      $('info-body').innerHTML =
        '<div style="display:flex;gap:14px;align-items:center;margin-bottom:10px">' +
          '<img style="width:60px;height:60px" src="' + IP.Art.url('item_' + d.id) + '">' +
          '<div><div>Type: ' + IP.ITEM_TYPES[d.type].name + ' (' + d.slot.toUpperCase() + ')</div>' +
          '<div style="color:var(--text-dim)">' + esc(d.desc) + '</div>' +
          (inst.eq ? '<div style="color:#5cff8a">Equipped on: ' + esc(IP.CHAR[inst.eq].name) + '</div>' : '') +
          '</div></div>' +
        '<div class="compare-box">' +
          Object.keys(d.stats).map(function (k) { return '<div class="stat-line"><span>' + IP.STAT_LABEL[k] + '</span><span class="delta-up">+' + d.stats[k] + '</span></div>'; }).join('') +
          '<div class="stat-line"><span>Special Effect</span><span style="color:#ffc93c">' + effStr + '</span></div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">' +
          '<button id="btn-im-eq" class="px-btn jade">' + (inst.eq === mainId ? 'UNEQUIP' : 'EQUIP ON ' + IP.CHAR[mainId].name.toUpperCase()) + '</button>' +
          (!inst.eq ? '<button id="btn-im-sal" class="px-btn danger">SALVAGE</button>' : '') +
        '</div>';
      $('modal-info').classList.add('show');

      $('btn-im-eq').onclick = function () {
        IP.Audio.sfx('click');
        if (inst.eq === mainId) IP.EquipMgr.unequip(mainId, d.slot);
        else IP.EquipMgr.equip(mainId, inst.uid);
        self.closeModal('modal-info');
        self.renderGearSection();
      };
      var sal = $('btn-im-sal');
      if (sal) sal.onclick = function () {
        var r = IP.InvMgr.salvageItem(inst.uid);
        if (r) { IP.Audio.sfx('coin'); self.toast('Salvaged: +' + r.stones + ' Stones, +' + r.gems + ' Gems'); self.closeModal('modal-info'); self.renderGearSection(); }
      };
    },

    openRatesModal: function () {
      var eff = IP.Gacha.getEffectiveRates();
      var base = IP.CFG.gacha.rates;
      var rows = IP.RAR.map(function (r) {
        return '<div class="stat-line"><span style="color:' + r.color + '">' + r.id + ' — ' + r.name + '</span>' +
          '<span>Base ' + base[r.id] + '%  |  Current ' + eff[r.id].toFixed(1) + '%</span></div>';
      }).join('');
      $('info-title').textContent = 'SUMMON RATES & PITY';
      $('info-body').innerHTML =
        '<p>Random Weighted Selection (Total = 100%). Each pull grants a Hero (42%) or Equipment/Artifact (58%).</p>' +
        rows +
        '<div class="skill-card"><h4>PITY SYSTEM</h4>' +
        '<div>Soft Pity starts at pull ' + IP.CFG.gacha.softPityStart + ' (+' + IP.CFG.gacha.softPityBoost + '% SSR/UR per pull).</div>' +
        '<div>Hard Pity guarantees SSR or UR at pull ' + IP.CFG.gacha.hardPity + '.</div>' +
        '<div>Roll x10 guarantees at least one SR or higher!</div></div>';
      $('modal-info').classList.add('show');
    },

    openHistoryModal: function () {
      $('info-title').textContent = 'SUMMON HISTORY (' + IP.state.history.length + ')';
      if (!IP.state.history.length) {
        $('info-body').innerHTML = '<p style="color:var(--text-dim)">No summons recorded yet.</p>';
      } else {
        $('info-body').innerHTML = IP.state.history.map(function (h) {
          var t = new Date(h.ts).toTimeString().slice(0, 8);
          return '<div class="stat-line"><span><strong style="color:' + rarColor(h.rar) + '">[' + h.rar + ']</strong> ' +
            esc(h.name) + ' <small style="color:var(--text-dim)">(' + h.kind + ')</small></span><span style="color:var(--text-dim)">' + t + '</span></div>';
        }).join('');
      }
      $('modal-info').classList.add('show');
    },

    openSettings: function () {
      var s = IP.state.settings;
      var self = this;
      $('settings-body').innerHTML =
        '<div class="set-row"><span>Music Volume</span><input id="set-music" type="range" min="0" max="1" step="0.05" value="' + s.music + '"></div>' +
        '<div class="set-row"><span>SFX Volume</span><input id="set-sfx" type="range" min="0" max="1" step="0.05" value="' + s.sfx + '"></div>' +
        '<div class="set-row"><span>Mute All Audio</span><input id="set-mute" type="checkbox"' + (s.mute ? ' checked' : '') + '></div>' +
        '<div class="set-row"><span>Low FX Mode (Performance)</span><input id="set-lowfx" type="checkbox"' + (s.lowfx ? ' checked' : '') + '></div>' +
        '<div class="set-row"><span>Show FPS Counter</span><input id="set-fps" type="checkbox"' + (s.fps ? ' checked' : '') + '></div>' +
        '<div class="skill-card"><h4>SAVE DATA (AUTO-SAVED)</h4>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">' +
            '<button id="btn-export-save" class="px-btn primary sm">EXPORT SAVE</button>' +
            '<button id="btn-import-save" class="px-btn gold sm">IMPORT SAVE</button>' +
            '<button id="btn-reset-save" class="px-btn danger sm">RESET DATA</button>' +
          '</div>' +
          '<textarea id="save-io" class="save-io" placeholder="Click Export to generate backup string, or paste IPSAVE1:... here and click Import"></textarea>' +
        '</div>';

      $('modal-settings').classList.add('show');
      $('set-music').oninput = function (e) { IP.GM.setting('music', parseFloat(e.target.value)); };
      $('set-sfx').oninput = function (e) { IP.GM.setting('sfx', parseFloat(e.target.value)); };
      $('set-mute').onchange = function (e) { IP.GM.setting('mute', e.target.checked); };
      $('set-lowfx').onchange = function (e) { IP.GM.setting('lowfx', e.target.checked); };
      $('set-fps').onchange = function (e) { IP.GM.setting('fps', e.target.checked); };

      $('btn-export-save').onclick = function () {
        var str = IP.Save.exportString();
        $('save-io').value = str;
        $('save-io').select();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(str).catch(function () {});
        }
        self.toast('Save exported!');
      };
      $('btn-import-save').onclick = function () {
        if (IP.Save.importString($('save-io').value)) {
          self.toast('Save imported! Reloading...');
          setTimeout(function () { location.reload(); }, 450);
        } else { IP.Audio.sfx('error'); self.toast('Invalid save string!'); }
      };
      $('btn-reset-save').onclick = function () {
        if (confirm('Reset all progress? This cannot be undone.')) { IP.Save.reset(); location.reload(); }
      };
    },

    closeModal: function (id) { $(id).classList.remove('show'); },

    selectHtml: function (id, opts, val, prefix) {
      return '<select id="' + id + '" class="px-select">' + opts.map(function (o) {
        return '<option value="' + o + '"' + (o === val ? ' selected' : '') + '>' + (o === 'ALL' ? prefix + ': All' : o) + '</option>';
      }).join('') + '</select>';
    }
  };
})(window.IP);
