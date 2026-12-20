/* ===== UIManager v5 — Clean RPG UX: Hero Command Card, Speed/Pause, Pill Filters, 1-Click Deploy & Equip ===== */
(function (IP) {
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function rarColor(r) { return (IP.RAR[IP.RIDX[r]] || IP.RAR[0]).color; }
  function elColor(el) { return (IP.ELEMENTS[el] && IP.ELEMENTS[el].color) || '#94a3b8'; }
  function elPill(el) { return '<span class="el-pill"><i class="el-dot" style="background:' + elColor(el) + '"></i>' + esc(el) + '</span>'; }
  function starsStr(n) { return '\u2605'.repeat(n) + '\u2606'.repeat(Math.max(0, IP.CFG.starCap - n)); }

  var UI = IP.UI = {
    charFilters: { rar: 'ALL', el: 'ALL', role: 'ALL' },
    gearMode: 'equipment', // equipment | inventory
    invSub: 'equipment',   // equipment | artifacts | materials | characters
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
      this.renderFeaturedUR();
      this.renderAll();
      this.startSummonPreviewLoop();

      var pending = IP.Gacha.getPendingReveal();
      if (pending) this.showRevealModal(pending);
    },

    renderAll: function () {
      this.renderTopBar();
      this.renderBattleHeroHud();
      this.renderHeroCommand();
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
      var map = { 'ico-gem': 'ico_gem', 'ico-gear': 'ico_gear', 'cost-gem-1': 'ico_gem', 'cost-gem-10': 'ico_gem' };
      Object.keys(map).forEach(function (id) { var el = $(id); if (el) el.src = IP.Art.url(map[id]); });
    },

    renderFeaturedUR: function () {
      var self = this;
      var urs = IP.CHARS.filter(function (c) { return c.rar === 'UR'; });
      var el = $('ur-featured-strip');
      if (!el) return;
      el.innerHTML = urs.map(function (c) {
        return '<div class="ur-chip" data-ur="' + c.id + '" title="Featured UR: ' + esc(c.name) + '"><img src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt=""></div>';
      }).join('');
      el.querySelectorAll('[data-ur]').forEach(function (n) {
        n.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(n.dataset.ur); };
      });
    },

    bindStatic: function () {
      var self = this;
      document.addEventListener('pointerdown', function () { IP.Audio.unlock(); }, { once: true });

      $('btn-settings').onclick = function () { IP.Audio.sfx('click'); self.openSettings(); };
      $('avatar-btn').onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(IP.CharMgr.getMainId()); };
      $('btn-cmd-detail').onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(IP.CharMgr.getMainId()); };

      // Quick Audio Mute
      $('btn-mute-quick').onclick = function () {
        var next = !IP.state.settings.mute;
        IP.GM.setting('mute', next);
        if (!next) IP.Audio.sfx('click');
        self.renderTopBar();
      };

      // Battle Speed (1x / 2x) & Pause
      $('btn-speed').onclick = function () {
        if (!IP.Battle) return;
        IP.Audio.sfx('click');
        IP.Battle.speed = IP.Battle.speed === 2 ? 1 : 2;
        $('btn-speed').textContent = IP.Battle.speed + 'x';
        $('btn-speed').classList.toggle('active', IP.Battle.speed === 2);
      };
      $('btn-pause').onclick = function () {
        if (!IP.Battle) return;
        IP.Audio.sfx('click');
        IP.Battle.paused = !IP.Battle.paused;
        $('btn-pause').textContent = IP.Battle.paused ? '\u25B6' : 'II';
        $('btn-pause').classList.toggle('active', IP.Battle.paused);
      };

      $('btn-roll-1').onclick = function () { self.doRoll(1); };
      $('btn-roll-10').onclick = function () { self.doRoll(10); };
      $('btn-gacha-rates').onclick = function () { IP.Audio.sfx('click'); self.openRatesModal(); };
      $('btn-gacha-hist').onclick = function () { IP.Audio.sfx('click'); self.openHistoryModal(); };
      $('btn-skip-gacha').onclick = function () {
        var p = IP.Gacha.getPendingReveal();
        if (p) { self.stopGachaAnim(); self.showRevealModal(p); }
      };

      ['modal-detail', 'modal-settings', 'modal-info'].forEach(function (mid) {
        $(mid).addEventListener('click', function (e) { if (e.target === $(mid)) self.closeModal(mid); });
      });
    },

    bindEvents: function () {
      var self = this;
      IP.Events.on('gems', function () { self.renderTopBar(); self.renderSummonHud(); self.renderHeroCommand(); });
      IP.Events.on('exp', function () { self.renderTopBar(); });
      IP.Events.on('matsChanged', function () { self.renderTopBar(); self.renderHeroCommand(); if (self.gearMode === 'inventory') self.renderGearSection(); });
      IP.Events.on('heroChanged', function () { self.renderTopBar(); self.renderBattleHeroHud(); self.renderHeroCommand(); self.renderCharactersSection(); self.renderGearSection(); });
      IP.Events.on('heroStatsChanged', function () { self.renderBattleHeroHud(); self.renderHeroCommand(); self.renderCharactersSection(); self.renderGearSection(); });
      IP.Events.on('charsChanged', function () { self.renderHeroCommand(); self.renderCharactersSection(); self.renderCollectionSection(); });
      IP.Events.on('invChanged', function () { self.renderGearSection(); });
      IP.Events.on('equipChanged', function () { self.renderHeroCommand(); self.renderGearSection(); });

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
        $('boss-fill').style.width = Math.max(0, Math.min(100, (b.hp / Math.max(1, b.maxHp)) * 100)) + '%';
        $('boss-hp-txt').textContent = fmt(b.hp) + ' / ' + fmt(b.maxHp);
      });
      IP.Events.on('bossWarning', function (d) {
        var wb = $('wave-banner');
        wb.innerHTML = '<div class="banner-box boss-warn"><div class="banner-title">WARNING! BOSS APPROACHING</div>' +
          '<div class="banner-sub">WAVE ' + d.wave + ' &mdash; ' + esc(d.name) + '</div></div>';
        wb.classList.add('show');
      });
      IP.Events.on('bossWarningEnd', function () { $('wave-banner').classList.remove('show'); });
      IP.Events.on('waveCompleted', function (s) {
        var wb = $('wave-banner');
        var itemLine = s.items.length ? '<div style="margin-top:4px;color:#fbbf24;font-size:17px">Drops: ' + s.items.map(function (i) { return esc(i.name); }).join(', ') + '</div>' : '';
        wb.innerHTML = '<div class="banner-box"><div class="banner-title">' + (s.isBoss ? 'BOSS DEFEATED!' : 'WAVE COMPLETED') + '</div>' +
          '<div class="banner-sub">Wave ' + s.wave + ' Cleared &bull; ' + s.kills + ' monsters</div>' +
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
        self.renderTopBar();
      });
    },

    renderTopBar: function () {
      var s = IP.state;
      var mainId = IP.CharMgr.getMainId();
      $('player-avatar').src = IP.Art.url('hero_' + mainId + '_0');
      $('player-lv').textContent = 'LV.' + s.level;
      $('player-best').textContent = 'BEST W' + s.best;
      var need = IP.PLAYER.expNeed(s.level);
      $('exp-fill').style.width = Math.min(100, Math.round((s.exp / need) * 100)) + '%';
      $('exp-text').textContent = s.exp + ' / ' + need + ' EXP';
      $('top-gems').textContent = fmt(s.gems);
      $('top-stones').textContent = fmt(s.mats.stone || 0);
      $('top-shards').textContent = fmt(s.mats.shard || 0);
      $('fps-pill').classList.toggle('show', !!s.settings.fps);
      var mb = $('btn-mute-quick');
      mb.textContent = s.settings.mute ? 'MUTE' : 'SFX';
      mb.classList.toggle('muted', !!s.settings.mute);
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
      $('hud-hero-hp-txt').textContent = fmt(hp) + ' / ' + fmt(maxHp) + ' HP';
    },

    /* ---------- TIER 1 RIGHT: LIVE ACTIVE HERO COMMAND CARD ---------- */
    renderHeroCommand: function () {
      var self = this;
      var id = IP.CharMgr.getMainId();
      var c = IP.CHAR[id];
      var own = IP.CharMgr.getOwned(id);
      var st = IP.CharMgr.computeStats(id);
      var lvCost = IP.CharMgr.levelUpCost(id);
      var stCost = IP.CharMgr.starUpCost(id);
      var canLv = lvCost && (IP.state.mats.stone || 0) >= lvCost.stone && IP.state.gems >= lvCost.gems;
      var canStar = stCost && (IP.state.mats.shard || 0) >= stCost.shard;

      $('cmd-body').innerHTML =
        '<div class="cmd-hero-top">' +
          '<div class="cmd-portrait" style="border-color:' + rarColor(c.rar) + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            '<img src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt="">' +
          '</div>' +
          '<div class="cmd-info">' +
            '<div class="cmd-name">' + esc(c.name) + '</div>' +
            '<div class="stars-row">' + starsStr(own.star) + '</div>' +
            '<div class="cmd-sub">Lv.' + own.lvl + ' ' + elPill(c.el) + ' <span>' + c.role + '</span></div>' +
            '<div class="cmd-pwr">POWER ' + fmt(st.power) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cmd-stats">' +
          '<div class="stat-chip"><span class="k">ATK</span><span class="v">' + fmt(st.atk) + '</span></div>' +
          '<div class="stat-chip"><span class="k">DEF</span><span class="v">' + fmt(st.def) + '</span></div>' +
          '<div class="stat-chip"><span class="k">HP</span><span class="v">' + fmt(st.hp) + '</span></div>' +
          '<div class="stat-chip"><span class="k">CRIT</span><span class="v">' + st.crit + '%</span></div>' +
        '</div>' +
        '<div class="cmd-skill"><strong>SKILL: ' + esc(c.skill.name) + ' (' + c.skill.cd + 's)</strong>' + esc(c.skill.desc) + '</div>' +
        '<div class="cmd-actions">' +
          (lvCost ? '<button id="cmd-btn-lv" class="px-btn gold sm"' + (canLv ? '' : ' disabled') + '>LVL UP (' + lvCost.stone + 'S/' + lvCost.gems + 'G)</button>' : '<button class="px-btn sm" disabled>MAX LVL</button>') +
          (stCost ? '<button id="cmd-btn-star" class="px-btn purple sm"' + (canStar ? '' : ' disabled') + '>STAR UP (' + stCost.shard + ' SHD)</button>' : '<button class="px-btn sm" disabled>MAX STAR</button>') +
        '</div>';

      if ($('cmd-btn-lv')) $('cmd-btn-lv').onclick = function () {
        if (IP.CharMgr.levelUp(id)) { IP.Audio.sfx('levelup'); self.toast(c.name + ' reached Lv.' + IP.CharMgr.getOwned(id).lvl + '!'); }
        else { IP.Audio.sfx('error'); self.toast('Not enough Stones or Gems!'); }
      };
      if ($('cmd-btn-star')) $('cmd-btn-star').onclick = function () {
        if (IP.CharMgr.starUp(id)) { IP.Audio.sfx('levelup'); self.toast(c.name + ' Star Up!'); }
        else { IP.Audio.sfx('error'); self.toast('Not enough Star Shards!'); }
      };
    },

    /* ---------- TIER 2 LEFT: CHARACTERS ---------- */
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
        '<div class="sec-title">CHARACTERS <span style="color:var(--muted);font-size:9px">(' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ')</span></div>' +
        '<div class="pill-bar">' +
          ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'].map(function (r) {
            return '<button class="pill' + (f.rar === r ? ' active' : '') + '" data-crar="' + r + '">' + r + '</button>';
          }).join('') +
        '</div>';

      $('chars-header').querySelectorAll('[data-crar]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); f.rar = b.dataset.crar; self.renderCharactersSection(); };
      });

      var mainId = IP.CharMgr.getMainId();
      var html = owned.length ? '<div class="card-grid">' + owned.map(function (c) {
        var st = IP.CharMgr.getOwned(c.id);
        var stats = IP.CharMgr.computeStats(c.id);
        var isMain = c.id === mainId;
        return '<div class="rpg-card rar-' + c.rar + (isMain ? ' active-hero' : '') + '" data-cid="' + c.id + '">' +
          '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
          (isMain ? '<span class="card-tag">ACTIVE</span>' : '') +
          '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt=""></div>' +
          '<div class="card-name">' + esc(c.name) + '</div>' +
          '<div class="stars-row">' + starsStr(st.star) + '</div>' +
          '<div class="card-meta">Lv.' + st.lvl + ' ' + elPill(c.el) + '</div>' +
          '<div class="card-meta" style="color:var(--gold-hi)">PWR ' + fmt(stats.power) + '</div>' +
          (!isMain ? '<button class="px-btn jade card-quick-btn" data-deploy="' + c.id + '">DEPLOY</button>' : '') +
          '</div>';
      }).join('') + '</div>' : '<p style="color:var(--muted)">No heroes in this rarity yet.</p>';

      $('chars-body').innerHTML = html;
      $('chars-body').querySelectorAll('[data-deploy]').forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation();
          IP.Audio.sfx('click');
          IP.CharMgr.setMain(b.dataset.deploy);
          self.toast(IP.CHAR[b.dataset.deploy].name + ' deployed!');
        };
      });
      $('chars-body').querySelectorAll('[data-cid]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
      });
    },

    /* ---------- TIER 2 RIGHT: EQUIPMENT & INVENTORY ---------- */
    renderGearSection: function () {
      if (this.gearMode === 'equipment') this.renderEquipmentView();
      else this.renderInventoryView();
    },

    renderEquipmentView: function () {
      var self = this;
      if (!this.eqHeroId || !IP.CharMgr.isOwned(this.eqHeroId)) this.eqHeroId = IP.CharMgr.getMainId();
      var heroId = this.eqHeroId;
      var ownedIds = Object.keys(IP.state.chars);

      $('gear-header').innerHTML =
        '<div class="pill-bar">' +
          '<button class="pill active" data-gmode="equipment">EQUIPMENT</button>' +
          '<button class="pill" data-gmode="inventory">INVENTORY</button>' +
        '</div>' +
        '<div class="head-actions">' +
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
        var dHtml = d > 0 ? ' <span class="delta-up">+' + d + (suffix || '') + '</span>' : (d < 0 ? ' <span class="delta-dn">' + d + (suffix || '') + '</span>' : '');
        return '<div class="stat-line"><span>' + label + '</span><span>' + fmt(b) + (suffix || '') + dHtml + '</span></div>';
      }

      var slotsHtml = IP.SLOTS.map(function (sp) {
        var sl = sp[0], lb = sp[1], inst = eqMap[sl];
        var d = inst ? IP.ITEM[inst.d] : null;
        return '<div class="slot-box' + (self.eqSlot === sl ? ' selected' : '') + '" data-slot="' + sl + '">' +
          '<div class="slot-ico" style="' + (d ? 'border-color:' + rarColor(d.rar) : '') + '">' +
            (d ? '<img src="' + IP.Art.url('item_' + d.id) + '">' : '<span style="opacity:.25;font-size:14px">+</span>') +
          '</div>' +
          '<div class="slot-info"><div class="slot-label">' + lb + '</div>' +
          '<div class="slot-item" style="color:' + (d ? rarColor(d.rar) : 'var(--muted)') + '">' + (d ? esc(d.name) : 'Empty') + '</div></div></div>';
      }).join('');

      var candidates = IP.InvMgr.filterItems({ slot: this.eqSlot, sort: 'rarity' });
      var candHtml = candidates.length ? candidates.map(function (inst) {
        var d = IP.ITEM[inst.d];
        var isCur = inst.eq === heroId;
        var isSel = self.eqPreviewUid === inst.uid;
        var statTxt = Object.keys(d.stats).map(function (k) { return IP.STAT_LABEL[k] + ' +' + d.stats[k]; }).join(' · ');
        return '<div class="rpg-card rar-' + d.rar + (isSel ? ' active-hero' : '') + '" data-puid="' + inst.uid + '">' +
          '<span class="card-badge" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span>' +
          (isCur ? '<span class="card-tag">ON</span>' : (inst.eq ? '<span class="card-tag" style="background:rgba(251,191,36,0.2);color:#fde68a;border-color:#fbbf24">OTHER</span>' : '')) +
          '<div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '"></div>' +
          '<div class="card-name">' + esc(d.name) + '</div>' +
          '<div class="card-stat">' + esc(statTxt) + '</div>' +
          (!isCur ? '<button class="px-btn jade card-quick-btn" data-qeq="' + inst.uid + '">EQUIP</button>' : '') +
          '</div>';
      }).join('') : '<p style="color:var(--muted);margin:4px 0">No items for ' + this.eqSlot + ' yet. Summon below!</p>';

      var curEq = eqMap[this.eqSlot];
      var actionBtns = '';
      if (this.eqPreviewUid && this.eqPreviewUid !== 'UNEQUIP') {
        var pInst = IP.InvMgr.getItemByUid(this.eqPreviewUid);
        if (pInst && pInst.eq !== heroId) actionBtns += '<button id="btn-do-equip" class="px-btn jade sm">EQUIP</button>';
      }
      if (curEq) actionBtns += '<button id="btn-do-unequip" class="px-btn danger sm">UNEQUIP</button>';

      $('gear-body').innerHTML =
        '<div class="equip-wrap">' +
          '<div class="equip-top">' +
            '<div class="equip-slots">' + slotsHtml + '</div>' +
            '<div class="compare-box">' +
              '<div class="sec-title" style="font-size:8px;margin-bottom:4px">STAT PREVIEW</div>' +
              diffRow('PWR', before.power, after.power) +
              diffRow('ATK', before.atk, after.atk) +
              diffRow('DEF', before.def, after.def) +
              diffRow('HP', before.hp, after.hp) +
              diffRow('CRIT', before.crit, after.crit, '%') +
              (actionBtns ? '<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">' + actionBtns + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="card-grid">' + candHtml + '</div>' +
        '</div>';

      $('gear-body').querySelectorAll('[data-slot]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqSlot = el.dataset.slot; self.eqPreviewUid = null; self.renderEquipmentView(); };
      });
      $('gear-body').querySelectorAll('[data-puid]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqPreviewUid = Number(el.dataset.puid); self.renderEquipmentView(); };
      });
      $('gear-body').querySelectorAll('[data-qeq]').forEach(function (b) {
        b.onclick = function (e) {
          e.stopPropagation(); IP.Audio.sfx('click');
          IP.EquipMgr.equip(heroId, Number(b.dataset.qeq));
          self.eqPreviewUid = null; self.toast('Item equipped!'); self.renderEquipmentView();
        };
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
        '<div class="pill-bar">' +
          '<button class="pill" data-gmode="equipment">EQUIPMENT</button>' +
          '<button class="pill active" data-gmode="inventory">INVENTORY</button>' +
        '</div>' +
        '<div class="pill-bar">' +
          '<button class="pill' + (sub === 'equipment' ? ' active' : '') + '" data-sub="equipment">Gear</button>' +
          '<button class="pill' + (sub === 'artifacts' ? ' active' : '') + '" data-sub="artifacts">Artifacts</button>' +
          '<button class="pill' + (sub === 'materials' ? ' active' : '') + '" data-sub="materials">Mats</button>' +
          '<button class="pill' + (sub === 'characters' ? ' active' : '') + '" data-sub="characters">Heroes</button>' +
        '</div>';

      $('gear-header').querySelectorAll('[data-gmode]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.gearMode = b.dataset.gmode; self.renderGearSection(); };
      });
      $('gear-header').querySelectorAll('[data-sub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.invSub = b.dataset.sub; self.renderInventoryView(); };
      });

      var body = $('gear-body');
      if (sub === 'characters') {
        var list = IP.CHARS.filter(function (c) { return IP.CharMgr.isOwned(c.id); });
        body.innerHTML = '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.getOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '"></div>' +
            '<div class="card-name">' + esc(c.name) + '</div>' +
            '<div class="card-meta">Lv.' + own.lvl + ' · ' + starsStr(own.star) + '</div></div>';
        }).join('') + '</div>';
        body.querySelectorAll('[data-cid]').forEach(function (el) { el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); }; });
      } else if (sub === 'materials') {
        var m = IP.state.mats;
        body.innerHTML = '<div class="card-grid">' +
          '<div class="rpg-card rar-R"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('ico_gem') + '"></div><div class="card-name">Summon Gems</div><div class="card-meta" style="color:var(--jade)">' + fmt(IP.state.gems) + '</div></div>' +
          '<div class="rpg-card rar-SR"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_orb_SR') + '"></div><div class="card-name">Upgrade Stones</div><div class="card-meta" style="color:var(--gold-hi)">' + fmt(m.stone || 0) + '</div></div>' +
          '<div class="rpg-card rar-SSR"><div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('ico_star') + '"></div><div class="card-name">Star Shards</div><div class="card-meta" style="color:var(--rar-SR)">' + fmt(m.shard || 0) + '</div></div>' +
          '</div>';
      } else {
        var items = IP.InvMgr.filterItems({
          rarity: f.rar, sort: f.sort,
          onlyArtifacts: sub === 'artifacts',
          excludeArtifacts: sub === 'equipment'
        });
        var controls = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">' +
          '<div class="pill-bar">' + ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'].map(function (r) {
            return '<button class="pill' + (f.rar === r ? ' active' : '') + '" data-irar="' + r + '">' + r + '</button>';
          }).join('') + '</div>' +
          '<button id="btn-salvage-n" class="px-btn danger sm">SALVAGE UNEQUIPPED N</button></div>';

        body.innerHTML = controls + (items.length ? '<div class="card-grid">' + items.map(function (inst) {
          var d = IP.ITEM[inst.d];
          var statTxt = Object.keys(d.stats).map(function (k) { return IP.STAT_LABEL[k] + ' +' + d.stats[k]; }).join(' · ');
          return '<div class="rpg-card rar-' + d.rar + '" data-uid="' + inst.uid + '">' +
            '<span class="card-badge" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span>' +
            (inst.eq ? '<span class="card-tag">EQ</span>' : '') +
            '<div class="card-stage"><img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '"></div>' +
            '<div class="card-name">' + esc(d.name) + '</div>' +
            '<div class="card-stat">' + esc(statTxt) + '</div></div>';
        }).join('') + '</div>' : '<p style="color:var(--muted)">No items match filter.</p>');

        body.querySelectorAll('[data-irar]').forEach(function (b) {
          b.onclick = function () { IP.Audio.sfx('click'); f.rar = b.dataset.irar; self.renderInventoryView(); };
        });
        body.querySelectorAll('[data-uid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openItemModal(Number(el.dataset.uid)); };
        });
        if ($('btn-salvage-n')) $('btn-salvage-n').onclick = function () {
          var targets = IP.state.items.filter(function (i) { return !i.eq && IP.ITEM[i.d].rar === 'N'; }).map(function (i) { return i.uid; });
          if (!targets.length) { self.toast('No unequipped N items to salvage.'); return; }
          var totS = 0, totG = 0;
          targets.forEach(function (uid) { var r = IP.InvMgr.salvageItem(uid); if (r) { totS += r.stones; totG += r.gems; } });
          IP.Audio.sfx('coin');
          self.toast('Salvaged ' + targets.length + ' items: +' + totS + ' STN, +' + totG + ' Gems!');
          self.renderInventoryView();
        };
      }
    },

    /* ---------- TIER 3 LEFT: SUMMON ALTAR ---------- */
    renderSummonHud: function () {
      var p = IP.state.pity;
      var hard = IP.CFG.gacha.hardPity;
      $('pity-count').textContent = p.ssr + ' / ' + hard;
      $('pity-fill').style.width = Math.min(100, (p.ssr / hard) * 100) + '%';
      var soft = p.ssr >= IP.CFG.gacha.softPityStart;
      $('pity-note').textContent = soft ? 'SOFT PITY ACTIVE! SSR/UR rate boosted!' : 'x10 guarantees SR+ · Soft Pity at 40 · Hard Pity at ' + hard;
      $('btn-roll-1').disabled = !IP.Gacha.canRoll(1);
      $('btn-roll-10').disabled = !IP.Gacha.canRoll(10);
    },

    startSummonPreviewLoop: function () {
      var canvas = $('summon-preview-canvas');
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      var W = canvas.width, H = canvas.height;
      var motes = [];
      for (var i = 0; i < 20; i++) {
        motes.push({ x: 30 + Math.random() * (W - 60), y: 20 + Math.random() * (H - 35), vy: 7 + Math.random() * 14, ph: Math.random() * 6, c: i % 2 ? '#fde68a' : '#d8b4fe' });
      }
      function tick(ts) {
        var t = ts / 1000;
        ctx.clearRect(0, 0, W, H);
        var bg = IP.Art.canvases.gbg_fantasy;
        var chest = IP.Art.canvases.chest_0;
        var glow = IP.Art.canvases.glow;
        if (bg) ctx.drawImage(bg, 0, 0, W, H);
        if (glow) {
          var s = 110 + Math.sin(t * 2.6) * 10;
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.28 + Math.sin(t * 2.6) * 0.06;
          ctx.drawImage(glow, W / 2 - s / 2, 114 - s / 2, s, s);
          ctx.restore();
        }
        if (chest) {
          var natW = chest.naturalWidth || chest.width || 140;
          var natH = chest.naturalHeight || chest.height || 128;
          var fit = Math.min(82 / natW, 74 / natH);
          var dw = Math.round(natW * fit), dh = Math.round(natH * fit);
          var bob = Math.round(Math.sin(t * 2.1) * 2);
          ctx.drawImage(chest, Math.round(W / 2 - dw / 2), Math.round(112 - dh / 2) + bob, dw, dh);
        }
        for (var k = 0; k < motes.length; k++) {
          var m = motes[k];
          m.y -= m.vy * 0.016;
          if (m.y < 14) { m.y = H - 16; m.x = 30 + Math.random() * (W - 60); }
          ctx.fillStyle = m.c; ctx.globalAlpha = 0.4 + 0.45 * Math.sin(t * 3 + m.ph);
          ctx.fillRect(Math.round(m.x + Math.sin(t + m.ph) * 4), Math.round(m.y), 2, 2);
        }
        ctx.globalAlpha = 1;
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
      ctx.imageSmoothingEnabled = false;
      var CW = canvas.width, CH = canvas.height;
      $('gacha-anim-title').textContent = rar === 'UR' ? 'ULTRA RARE SUMMON!' : 'OPENING TREASURE CHEST...';
      $('gacha-anim-title').style.color = rarColor(rar);
      modal.classList.add('show');

      IP.Audio.sfx('chest');
      var dur = { N: 1100, R: 1350, SR: 1550, SSR: 1850, UR: 2450 }[rar] || 1300;
      var openAt = dur * 0.46;
      var sfxPlayed = false;
      var start = performance.now();
      var particles = [];
      var rainbow = ['#fb7185', '#fb923c', '#fbbf24', '#4ade80', '#38e0ff', '#c084fc'];

      function spawnBurst(n, speed, colors) {
        for (var i = 0; i < n; i++) {
          var a = Math.random() * Math.PI * 2;
          var sp = speed * (0.4 + Math.random() * 0.85);
          particles.push({ x: CW / 2, y: CH * 0.56, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c: colors[i % colors.length], life: 1, sz: 4 + (i % 3) * 2 });
        }
      }

      function frame(now) {
        var el = now - start;
        var p = Math.min(1, el / dur);
        var shakeAmp = el < openAt ? ({ N: 3, R: 5, SR: 8, SSR: 12, UR: 16 }[rar] * (el / openAt)) : 0;
        ctx.save();
        ctx.clearRect(0, 0, CW, CH);
        ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp);

        var bg = (rar === 'UR' && el > dur * 0.24) ? IP.Art.canvases.gbg_cosmic : IP.Art.canvases.gbg_fantasy;
        if (bg) ctx.drawImage(bg, 0, 0, CW, CH);
        if (rar === 'SSR') { ctx.fillStyle = 'rgba(251,191,36,0.22)'; ctx.fillRect(0, 0, CW, CH); }
        if (rar === 'UR' && el <= dur * 0.24) { ctx.fillStyle = 'rgba(5,2,12,0.82)'; ctx.fillRect(0, 0, CW, CH); }

        if ((rar === 'SR' || rar === 'SSR' || rar === 'UR') && el > dur * 0.18) {
          ctx.save(); ctx.translate(CW / 2, CH * 0.56); ctx.rotate(el / 520);
          var rays = rar === 'UR' ? 14 : 8;
          for (var r = 0; r < rays; r++) {
            ctx.rotate((Math.PI * 2) / rays);
            ctx.fillStyle = rar === 'UR' ? rainbow[r % rainbow.length] : (rar === 'SSR' ? '#fbbf24' : '#c084fc');
            ctx.globalAlpha = 0.26;
            ctx.fillRect(-7, 0, 14, 280);
          }
          ctx.restore();
        }

        var ch = IP.Art.canvases[el >= openAt ? 'chest_1' : 'chest_0'];
        if (ch) {
          var natW = ch.naturalWidth || ch.width || 140;
          var natH = ch.naturalHeight || ch.height || 128;
          var fit = Math.min(156 / natW, 140 / natH);
          var sq = el < openAt ? 1 - Math.sin((el / openAt) * Math.PI) * 0.08 : 1 + Math.max(0, 1 - (el - openAt) / 220) * 0.12;
          var dw = Math.round(natW * fit * (2 - sq)), dh = Math.round(natH * fit * sq);
          ctx.drawImage(ch, Math.round(CW / 2 - dw / 2), Math.round(CH * 0.58 - dh / 2), dw, dh);
        }

        if (!sfxPlayed && el >= openAt) {
          sfxPlayed = true;
          IP.Audio.gachaSfx(rar);
          if (rar === 'N') spawnBurst(18, 130, ['#e2e8f0', '#ffffff']);
          else if (rar === 'R') spawnBurst(28, 175, ['#38bdf8', '#bae6fd']);
          else if (rar === 'SR') spawnBurst(40, 220, ['#c084fc', '#f0abfc', '#ffffff']);
          else if (rar === 'SSR') spawnBurst(60, 270, ['#fbbf24', '#fef08a', '#ffffff']);
          else spawnBurst(88, 320, rainbow);
        }

        for (var i = particles.length - 1; i >= 0; i--) {
          var pt = particles[i];
          pt.x += pt.vx * 0.016; pt.y += pt.vy * 0.016; pt.life -= 0.022;
          if (pt.life <= 0) { particles.splice(i, 1); continue; }
          ctx.fillStyle = pt.c; ctx.globalAlpha = pt.life;
          ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.sz, pt.sz);
        }
        ctx.globalAlpha = 1;

        if (el >= openAt && el < openAt + 300) {
          var fa = 1 - (el - openAt) / 300;
          ctx.fillStyle = 'rgba(255,255,255,' + (fa * 0.85) + ')';
          ctx.fillRect(0, 0, CW, CH);
        }

        if (rar === 'UR' && el >= openAt) {
          var urItem = revealData.results.find(function (x) { return x.rar === 'UR'; });
          ctx.font = '20px "Press Start 2P", monospace'; ctx.textAlign = 'center';
          ctx.strokeStyle = '#500724'; ctx.lineWidth = 6;
          ctx.strokeText('ULTRA RARE', CW / 2, 46);
          ctx.fillStyle = '#fde047'; ctx.fillText('ULTRA RARE', CW / 2, 46);
          if (urItem) {
            ctx.font = '12px "Press Start 2P", monospace';
            ctx.strokeStyle = '#07080f'; ctx.lineWidth = 4;
            ctx.strokeText(urItem.name.toUpperCase(), CW / 2, 72);
            ctx.fillStyle = '#ffffff'; ctx.fillText(urItem.name.toUpperCase(), CW / 2, 72);
          }
        }

        ctx.restore();
        if (el < dur) self.gachaRaf = requestAnimationFrame(frame);
        else { self.stopGachaAnim(); self.showRevealModal(revealData); }
      }
      this.gachaRaf = requestAnimationFrame(frame);
    },

    showRevealModal: function (revealData) {
      var modal = $('modal-reveal');
      $('reveal-title').textContent = revealData.highest === 'UR'
        ? 'ULTRA RARE SUMMON!'
        : (revealData.count === 10 ? '10x SUMMON RESULTS' : 'SUMMON RESULT');
      $('reveal-title').style.color = rarColor(revealData.highest);

      $('reveal-body').innerHTML = '<div class="reveal-grid">' + revealData.results.map(function (r, idx) {
        var artUrl = r.kind === 'char' ? IP.Art.url('hero_' + r.id + '_0') : IP.Art.url('item_' + r.id);
        var sub = r.kind === 'char' ? elPill(IP.CHAR[r.id].el) + ' ' + IP.CHAR[r.id].role : IP.ITEM_TYPES[IP.ITEM[r.id].type].name;
        var tag = r.isNew ? '<span class="card-tag">NEW</span>' : ('<span class="card-tag" style="background:rgba(168,85,247,0.25);color:#e9d5ff;border-color:#c084fc">+' + r.shards + ' SHD</span>');
        return '<div class="rpg-card reveal-card rar-' + r.rar + '" style="animation-delay:' + (idx * 65) + 'ms">' +
          '<span class="card-badge" style="color:' + rarColor(r.rar) + '">' + r.rar + '</span>' + tag +
          '<div class="card-stage"><img class="card-art ' + (r.kind === 'item' ? 'item-art' : '') + '" src="' + artUrl + '" alt=""></div>' +
          '<div class="card-name">' + esc(r.name) + '</div>' +
          '<div class="card-meta">' + sub + '</div></div>';
      }).join('') + '</div>';
      modal.classList.add('show');

      var self = this;
      $('btn-claim-reveal').onclick = function () {
        IP.Audio.sfx('click');
        modal.classList.remove('show');
        IP.Gacha.finishReveal();
        self.renderAll();
      };
    },

    /* ---------- TIER 3 RIGHT: COLLECTION ---------- */
    renderCollectionSection: function () {
      var self = this;
      var sub = this.collTab;
      var f = this.collFilters;

      $('coll-header').innerHTML =
        '<div class="sec-title">COLLECTION <span style="color:var(--muted);font-size:9px">(' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ')</span></div>' +
        '<div class="pill-bar">' +
          '<button class="pill' + (sub === 'chars' ? ' active' : '') + '" data-csub="chars">Heroes</button>' +
          '<button class="pill' + (sub === 'monsters' ? ' active' : '') + '" data-csub="monsters">Bestiary</button>' +
        '</div>';

      $('coll-header').querySelectorAll('[data-csub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.collTab = b.dataset.csub; self.renderCollectionSection(); };
      });

      if (sub === 'chars') {
        var filterBar = '<div class="pill-bar" style="margin-bottom:10px">' +
          ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'].map(function (r) {
            return '<button class="pill' + (f.rar === r ? ' active' : '') + '" data-clrar="' + r + '">' + r + '</button>';
          }).join('') + '</div>';
        var list = IP.CHARS.filter(function (c) { return f.rar === 'ALL' || c.rar === f.rar; });
        $('coll-body').innerHTML = filterBar + '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.isOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + (own ? '' : ' locked') + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            (own ? '<span class="card-tag">OWNED</span>' : '<span class="card-tag" style="background:rgba(148,163,184,0.12);color:#94a3b8;border-color:#475569">LOCK</span>') +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '"></div>' +
            '<div class="card-name">' + (own ? esc(c.name) : '???') + '</div>' +
            '<div class="card-meta">' + elPill(c.el) + '</div></div>';
        }).join('') + '</div>';
        $('coll-body').querySelectorAll('[data-clrar]').forEach(function (b) {
          b.onclick = function () { IP.Audio.sfx('click'); f.rar = b.dataset.clrar; self.renderCollectionSection(); };
        });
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
            '<span class="card-badge" style="color:' + (m.boss ? '#fb7185' : '#38bdf8') + '">' + (m.boss ? 'BOSS' : m.el) + '</span>' +
            '<div class="card-stage"><img class="card-art" src="' + IP.Art.url('mon_' + k + '_0') + '"></div>' +
            '<div class="card-name">' + (seen ? esc(m.name) : '???') + '</div>' +
            '<div class="card-meta">Slain: ' + fmt(kills) + '</div></div>';
        }).join('') + '</div>';
      }
    },

    /* ---------- MODALS ---------- */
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
            '<div>' + elPill(c.el) + ' ' + c.role + '</div>' +
            '<div style="font-size:17px;color:var(--muted);text-align:center">' + esc(c.lore) + '</div>' +
          '</div>' +
          '<div>' +
            '<div class="compare-box">' +
              '<div class="stat-line"><span>Level</span><span>' + (own ? own.lvl + ' / ' + IP.CFG.maxCharLevel : 'Unowned') + '</span></div>' +
              '<div class="stat-line"><span>Combat Power</span><span style="color:var(--gold-hi)">' + fmt(stats.power) + '</span></div>' +
              '<div class="stat-line"><span>ATK / DEF</span><span>' + fmt(stats.atk) + ' / ' + fmt(stats.def) + '</span></div>' +
              '<div class="stat-line"><span>Max HP</span><span>' + fmt(stats.hp) + '</span></div>' +
              '<div class="stat-line"><span>Crit Rate / DMG</span><span>' + stats.crit + '% / ' + Math.round(stats.critDmg * 100) + '%</span></div>' +
            '</div>' +
            '<div class="skill-card"><h4>ACTIVE: ' + esc(c.skill.name) + ' (' + c.skill.cd + 's)</h4><div>' + esc(c.skill.desc) + '</div></div>' +
            '<div class="skill-card"><h4>PASSIVE: ' + esc(c.passive.name) + '</h4><div>' + esc(c.passive.desc) + '</div></div>' +
            (own ? (
              '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' +
                '<button id="btn-deploy-hero" class="px-btn jade"' + (isMain ? ' disabled' : '') + '>' + (isMain ? 'DEPLOYED' : 'DEPLOY') + '</button>' +
                (lvCost ? '<button id="btn-lvl-hero" class="px-btn gold">LVL UP (' + lvCost.stone + 'S/' + lvCost.gems + 'G)</button>' : '<button class="px-btn" disabled>MAX LVL</button>') +
                (stCost ? '<button id="btn-star-hero" class="px-btn purple">STAR UP (' + stCost.shard + ' SHD)</button>' : '<button class="px-btn" disabled>MAX STAR</button>') +
              '</div>'
            ) : '<p style="color:#fda4af;margin-top:12px">Summon this hero from the Summon Altar to unlock!</p>') +
          '</div>' +
        '</div>';

      $('modal-detail').classList.add('show');
      if (own) {
        if ($('btn-deploy-hero')) $('btn-deploy-hero').onclick = function () { IP.Audio.sfx('click'); IP.CharMgr.setMain(id); self.toast(c.name + ' deployed!'); self.openCharDetail(id); };
        if ($('btn-lvl-hero')) $('btn-lvl-hero').onclick = function () {
          if (IP.CharMgr.levelUp(id)) { IP.Audio.sfx('levelup'); self.openCharDetail(id); }
          else { IP.Audio.sfx('error'); self.toast('Not enough Stones or Gems!'); }
        };
        if ($('btn-star-hero')) $('btn-star-hero').onclick = function () {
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
          '<img style="width:62px;height:62px" src="' + IP.Art.url('item_' + d.id) + '">' +
          '<div><div>' + IP.ITEM_TYPES[d.type].name + ' (' + d.slot.toUpperCase() + ')</div>' +
          '<div style="color:var(--muted)">' + esc(d.desc) + '</div>' +
          (inst.eq ? '<div style="color:var(--emerald)">Equipped on: ' + esc(IP.CHAR[inst.eq].name) + '</div>' : '') +
          '</div></div>' +
        '<div class="compare-box">' +
          Object.keys(d.stats).map(function (k) { return '<div class="stat-line"><span>' + IP.STAT_LABEL[k] + '</span><span class="delta-up">+' + d.stats[k] + '</span></div>'; }).join('') +
          '<div class="stat-line"><span>Special Effect</span><span style="color:var(--gold-hi)">' + effStr + '</span></div>' +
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
      if ($('btn-im-sal')) $('btn-im-sal').onclick = function () {
        var r = IP.InvMgr.salvageItem(inst.uid);
        if (r) { IP.Audio.sfx('coin'); self.toast('Salvaged: +' + r.stones + ' STN, +' + r.gems + ' Gems'); self.closeModal('modal-info'); self.renderGearSection(); }
      };
    },

    openRatesModal: function () {
      var eff = IP.Gacha.getEffectiveRates();
      var base = IP.CFG.gacha.rates;
      $('info-title').textContent = 'SUMMON RATES & PITY';
      $('info-body').innerHTML =
        '<p style="margin-top:0">Random Weighted Selection (Total = 100%). Each pull grants a Hero (42%) or Equipment/Artifact (58%).</p>' +
        IP.RAR.map(function (r) {
          return '<div class="stat-line"><span style="color:' + r.color + '">' + r.id + ' — ' + r.name + '</span>' +
            '<span>Base ' + base[r.id] + '% · Current ' + eff[r.id].toFixed(1) + '%</span></div>';
        }).join('') +
        '<div class="skill-card"><h4>PITY SYSTEM</h4>' +
        '<div>Soft Pity starts at pull ' + IP.CFG.gacha.softPityStart + ' (+' + IP.CFG.gacha.softPityBoost + '% SSR/UR per pull).</div>' +
        '<div>Hard Pity guarantees SSR or UR at pull ' + IP.CFG.gacha.hardPity + '.</div>' +
        '<div>Summon x10 guarantees at least one SR or higher.</div></div>';
      $('modal-info').classList.add('show');
    },

    openHistoryModal: function () {
      $('info-title').textContent = 'SUMMON HISTORY (' + IP.state.history.length + ')';
      $('info-body').innerHTML = !IP.state.history.length
        ? '<p style="color:var(--muted)">No summons recorded yet.</p>'
        : IP.state.history.map(function (h) {
            return '<div class="stat-line"><span><strong style="color:' + rarColor(h.rar) + '">[' + h.rar + ']</strong> ' +
              esc(h.name) + ' <small style="color:var(--muted)">(' + h.kind + ')</small></span><span style="color:var(--muted)">' + new Date(h.ts).toTimeString().slice(0, 8) + '</span></div>';
          }).join('');
      $('modal-info').classList.add('show');
    },

    openSettings: function () {
      var s = IP.state.settings;
      var self = this;
      $('settings-body').innerHTML =
        '<div class="set-row"><span>Music Volume</span><input id="set-music" type="range" min="0" max="1" step="0.05" value="' + s.music + '"></div>' +
        '<div class="set-row"><span>SFX Volume</span><input id="set-sfx" type="range" min="0" max="1" step="0.05" value="' + s.sfx + '"></div>' +
        '<div class="set-row"><span>Mute All Audio</span><input id="set-mute" type="checkbox"' + (s.mute ? ' checked' : '') + '></div>' +
        '<div class="set-row"><span>Low FX Mode</span><input id="set-lowfx" type="checkbox"' + (s.lowfx ? ' checked' : '') + '></div>' +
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
        $('save-io').value = str; $('save-io').select();
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(str).catch(function () {});
        self.toast('Save exported!');
      };
      $('btn-import-save').onclick = function () {
        if (IP.Save.importString($('save-io').value)) { self.toast('Save imported! Reloading...'); setTimeout(function () { location.reload(); }, 450); }
        else { IP.Audio.sfx('error'); self.toast('Invalid save string!'); }
      };
      $('btn-reset-save').onclick = function () {
        if (confirm('Reset all progress? This cannot be undone.')) { IP.Save.reset(); location.reload(); }
      };
    },

    closeModal: function (id) { $(id).classList.remove('show'); }
  };
})(window.IP);
