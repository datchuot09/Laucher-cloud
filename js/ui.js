/* ===== UIManager — HUD, Tabs, Gacha Reveal, Character Detail, Inventory, Equipment, Collection, Settings ===== */
(function (IP) {
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function rarColor(r) { return (IP.RAR[IP.RIDX[r]] || IP.RAR[0]).color; }
  function starsStr(n) { return '\u2605'.repeat(n) + '\u2606'.repeat(Math.max(0, IP.CFG.starCap - n)); }

  var UI = IP.UI = {
    tab: 'battle',
    charFilters: { rar: 'ALL', el: 'ALL', role: 'ALL' },
    collTab: 'chars',
    collFilters: { rar: 'ALL', el: 'ALL', role: 'ALL' },
    invSub: 'equipment', // characters | equipment | materials | artifacts
    invFilters: { rar: 'ALL', sort: 'rarity' },
    eqHeroId: null,
    eqSlot: 'weapon',
    eqPreviewUid: null,
    toastTimer: null,

    init: function () {
      this.bindStatic();
      this.bindEvents();
      this.renderTopBar();
      this.updateIcons();
      this.switchTab('battle');

      // Check reload-safe pending gacha reveal!
      var pending = IP.Gacha.getPendingReveal();
      if (pending) {
        this.showRevealModal(pending);
      }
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
        'nav-ico-battle': 'ico_battle', 'nav-ico-summon': 'ico_summon',
        'nav-ico-characters': 'ico_characters', 'nav-ico-inventory': 'ico_inventory',
        'nav-ico-equipment': 'ico_equipment', 'nav-ico-collection': 'ico_collection',
        'cost-gem-1': 'ico_gem', 'cost-gem-10': 'ico_gem'
      };
      Object.keys(map).forEach(function (id) {
        var el = $(id);
        if (el) el.src = IP.Art.url(map[id]);
      });
    },

    bindStatic: function () {
      var self = this;
      // Unlock WebAudio on first user gesture
      document.addEventListener('pointerdown', function () { IP.Audio.unlock(); }, { once: true });

      document.querySelectorAll('.nav-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          IP.Audio.sfx('click');
          self.switchTab(btn.dataset.tab);
        });
      });

      $('btn-settings').addEventListener('click', function () { IP.Audio.sfx('click'); self.openSettings(); });
      $('avatar-btn').addEventListener('click', function () { IP.Audio.sfx('click'); self.openCharDetail(IP.CharMgr.getMainId()); });

      // Summon buttons
      $('btn-roll-1').addEventListener('click', function () { self.doRoll(1); });
      $('btn-roll-10').addEventListener('click', function () { self.doRoll(10); });
      $('btn-gacha-rates').addEventListener('click', function () { IP.Audio.sfx('click'); self.openRatesModal(); });
      $('btn-gacha-hist').addEventListener('click', function () { IP.Audio.sfx('click'); self.openHistoryModal(); });
      $('btn-skip-gacha').addEventListener('click', function () {
        var p = IP.Gacha.getPendingReveal();
        if (p && IP.GachaScene && IP.GachaScene.animating) {
          IP.GachaScene.resetChest();
          self.showRevealModal(p);
        }
      });

      // Modal close on backdrop click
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
      IP.Events.on('matsChanged', function () { self.renderTopBar(); if (self.tab === 'inventory') self.renderPanel(); });
      IP.Events.on('heroChanged', function () { self.renderTopBar(); self.renderBattleHeroHud(); if (self.tab === 'characters') self.renderPanel(); });
      IP.Events.on('heroStatsChanged', function () { self.renderBattleHeroHud(); if (self.tab === 'equipment') self.renderPanel(); });
      IP.Events.on('charsChanged', function () { if (self.tab === 'characters' || self.tab === 'collection') self.renderPanel(); });
      IP.Events.on('invChanged', function () { if (self.tab === 'inventory' || self.tab === 'equipment') self.renderPanel(); });
      IP.Events.on('equipChanged', function () { if (self.tab === 'equipment' || self.tab === 'inventory') self.renderPanel(); });

      IP.Events.on('waveChanged', function (d) {
        $('hud-wave').textContent = 'WAVE ' + d.wave + (d.isBoss ? ' [BOSS]' : '');
        $('hud-remain').textContent = 'Enemies: ' + (d.total - d.killed) + '/' + d.total;
      });
      IP.Events.on('waveProgress', function (d) {
        $('hud-remain').textContent = 'Enemies: ' + Math.max(0, d.total - d.killed) + '/' + d.total;
      });
      IP.Events.on('zoneChanged', function (z) {
        $('hud-zone').textContent = z.name;
      });
      IP.Events.on('heroHpChanged', function (d) {
        self.renderBattleHeroHud(d);
      });
      IP.Events.on('bossUpdate', function (b) {
        var bar = $('boss-bar');
        if (!b) { bar.classList.remove('show'); return; }
        bar.classList.add('show');
        $('boss-name').textContent = b.name + ' (Wave ' + b.wave + ')';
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
        var itemLine = s.items.length ? '<div style="margin-top:6px;color:#ffc93c;font-size:18px">Drops: ' + s.items.map(function (i) { return esc(i.name); }).join(', ') + '</div>' : '';
        wb.innerHTML = '<div class="banner-box"><div class="banner-title">' + (s.isBoss ? 'BOSS DEFEATED!' : 'WAVE COMPLETED') + '</div>' +
          '<div class="banner-sub">Wave ' + s.wave + ' Cleared — Defeated ' + s.kills + ' monsters</div>' +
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
      $('hud-hero-hp-txt').textContent = fmt(hp) + ' / ' + fmt(maxHp) + ' HP  |  ATK ' + fmt(st.atk);
    },

    switchTab: function (tab) {
      // Prevent switching away during active gacha chest animation
      if (IP.Gacha.busy && tab !== 'summon') {
        this.toast('Wait for summon animation to finish!');
        return;
      }
      this.tab = tab;
      document.querySelectorAll('.nav-btn').forEach(function (b) {
        b.classList.toggle('active', b.dataset.tab === tab);
      });

      var isSummon = (tab === 'summon');
      var isBattle = (tab === 'battle');
      var game = IP.game;

      if (game && game.scene) {
        if (isSummon) {
          if (game.scene.isActive('BattleScene')) { IP.Battle.paused = true; game.scene.sleep('BattleScene'); }
          if (game.scene.isSleeping('GachaScene')) game.scene.wake('GachaScene');
          else if (!game.scene.isActive('GachaScene')) game.scene.start('GachaScene');
          IP.Audio.music('summon');
        } else {
          if (game.scene.isActive('GachaScene')) game.scene.sleep('GachaScene');
          if (game.scene.isSleeping('BattleScene')) game.scene.wake('BattleScene');
          if (IP.Battle) IP.Battle.paused = false;
          IP.Audio.music(IP.WaveMgr.isBossWave ? 'boss' : 'battle');
        }
      }

      $('battle-hud').style.display = isBattle ? 'block' : 'none';
      $('summon-hud').classList.toggle('show', isSummon);
      $('panel-overlay').classList.toggle('show', !isBattle && !isSummon);

      if (isBattle) this.renderBattleHeroHud();
      if (isSummon) this.renderSummonHud();
      if (!isBattle && !isSummon) this.renderPanel();
    },

    /* ---------- SUMMON HUD & GACHA REVEAL ---------- */
    renderSummonHud: function () {
      var p = IP.state.pity;
      var hard = IP.CFG.gacha.hardPity;
      $('pity-count').textContent = p.ssr + ' / ' + hard;
      $('pity-fill').style.width = Math.min(100, (p.ssr / hard) * 100) + '%';
      var soft = p.ssr >= IP.CFG.gacha.softPityStart;
      $('pity-note').textContent = soft ? 'SOFT PITY ACTIVE! SSR/UR rate boosted!' : 'x10 guarantees SR+ | Hard Pity at ' + hard;
      $('btn-roll-1').disabled = !IP.Gacha.canRoll(1);
      $('btn-roll-10').disabled = !IP.Gacha.canRoll(10);
      $('btn-skip-gacha').style.display = IP.Gacha.busy ? 'inline-flex' : 'none';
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

      var self = this;
      if (IP.GachaScene) {
        IP.GachaScene.playOpen(res, function () {
          self.showRevealModal(res);
        });
      } else {
        this.showRevealModal(res);
      }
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
        var sub = r.kind === 'char'
          ? (IP.CHAR[r.id].el + ' ' + IP.CHAR[r.id].role)
          : IP.ITEM_TYPES[IP.ITEM[r.id].type].name;
        var tag = r.isNew ? '<span class="card-tag">NEW</span>' : ('<span class="card-tag" style="background:#3e1f6e;color:#e4c8ff;border-color:#b46cff">+' + r.shards + ' SHARD</span>');
        html += '<div class="rpg-card reveal-card rar-' + r.rar + '" style="animation-delay:' + (idx * 75) + 'ms">' +
          '<span class="card-badge" style="color:' + rarColor(r.rar) + '">' + r.rar + '</span>' +
          tag +
          '<img class="card-art ' + (r.kind === 'item' ? 'item-art' : '') + '" src="' + artUrl + '" alt="">' +
          '<div class="card-name">' + esc(r.name) + '</div>' +
          '<div class="card-meta">' + esc(sub) + '</div>' +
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
        if (IP.GachaScene) IP.GachaScene.resetChest();
        self.renderSummonHud();
        self.renderTopBar();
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
          var d = new Date(h.ts);
          var t = d.toTimeString().slice(0, 8);
          return '<div class="stat-line"><span><strong style="color:' + rarColor(h.rar) + '">[' + h.rar + ']</strong> ' +
            esc(h.name) + ' <small style="color:var(--text-dim)">(' + h.kind + ')</small></span><span style="color:var(--text-dim)">' + t + '</span></div>';
        }).join('');
      }
      $('modal-info').classList.add('show');
    },

    /* ---------- PANEL DISPATCH ---------- */
    renderPanel: function () {
      if (this.tab === 'characters') this.renderCharactersPanel();
      else if (this.tab === 'inventory') this.renderInventoryPanel();
      else if (this.tab === 'equipment') this.renderEquipmentPanel();
      else if (this.tab === 'collection') this.renderCollectionPanel();
    },

    /* ---------- CHARACTERS TAB ---------- */
    renderCharactersPanel: function () {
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

      $('panel-header').innerHTML =
        '<div class="panel-heading">HEROES (' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ')</div>' +
        '<div class="filter-row">' +
          this.selectHtml('cf-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rarity') +
          this.selectHtml('cf-el', ['ALL'].concat(Object.keys(IP.ELEMENTS)), f.el, 'Element') +
          this.selectHtml('cf-role', ['ALL'].concat(Object.keys(IP.ROLES)), f.role, 'Role') +
        '</div>';

      $('cf-rar').onchange = function (e) { f.rar = e.target.value; self.renderCharactersPanel(); };
      $('cf-el').onchange = function (e) { f.el = e.target.value; self.renderCharactersPanel(); };
      $('cf-role').onchange = function (e) { f.role = e.target.value; self.renderCharactersPanel(); };

      var mainId = IP.CharMgr.getMainId();
      var html = '<div class="card-grid">';
      owned.forEach(function (c) {
        var st = IP.CharMgr.getOwned(c.id);
        var stats = IP.CharMgr.computeStats(c.id);
        var isMain = c.id === mainId;
        html += '<div class="rpg-card rar-' + c.rar + (isMain ? ' active-hero' : '') + '" data-cid="' + c.id + '">' +
          '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
          (isMain ? '<span class="card-tag">ACTIVE</span>' : '') +
          '<img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '" alt="">' +
          '<div class="card-name">' + esc(c.name) + '</div>' +
          '<div class="stars-row">' + starsStr(st.star) + '</div>' +
          '<div class="card-meta">Lv.' + st.lvl + ' | ' + c.el + ' ' + c.role + '</div>' +
          '<div class="card-meta" style="color:#ffd23c">PWR ' + fmt(stats.power) + '</div>' +
          '</div>';
      });
      html += '</div>';
      $('panel-body').innerHTML = html || '<p>No heroes match filter.</p>';

      $('panel-body').querySelectorAll('[data-cid]').forEach(function (el) {
        el.addEventListener('click', function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); });
      });
    },

    /* ---------- CHARACTER DETAIL MODAL ---------- */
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
            '<div style="font-size:17px;color:var(--text-dim);text-align:center">' + esc(c.lore) + '</div>' +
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
        if (dep) dep.onclick = function () {
          IP.Audio.sfx('click'); IP.CharMgr.setMain(id); self.toast(c.name + ' deployed!'); self.openCharDetail(id);
        };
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

    /* ---------- INVENTORY TAB ---------- */
    renderInventoryPanel: function () {
      var self = this;
      var sub = this.invSub;
      var f = this.invFilters;

      $('panel-header').innerHTML =
        '<div class="panel-heading">INVENTORY</div>' +
        '<div class="subtabs">' +
          '<button class="subtab' + (sub === 'characters' ? ' active' : '') + '" data-sub="characters">Characters</button>' +
          '<button class="subtab' + (sub === 'equipment' ? ' active' : '') + '" data-sub="equipment">Equipment</button>' +
          '<button class="subtab' + (sub === 'materials' ? ' active' : '') + '" data-sub="materials">Materials</button>' +
          '<button class="subtab' + (sub === 'artifacts' ? ' active' : '') + '" data-sub="artifacts">Artifacts</button>' +
        '</div>' +
        ((sub === 'equipment' || sub === 'artifacts') ? (
          '<div class="filter-row">' +
            this.selectHtml('if-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rarity') +
            this.selectHtml('if-sort', ['rarity', 'type', 'name'], f.sort, 'Sort') +
          '</div>'
        ) : '');

      $('panel-header').querySelectorAll('[data-sub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.invSub = b.dataset.sub; self.renderInventoryPanel(); };
      });
      if ($('if-rar')) $('if-rar').onchange = function (e) { f.rar = e.target.value; self.renderInventoryPanel(); };
      if ($('if-sort')) $('if-sort').onchange = function (e) { f.sort = e.target.value; self.renderInventoryPanel(); };

      var body = $('panel-body');
      if (sub === 'characters') {
        var list = IP.CHARS.filter(function (c) { return IP.CharMgr.isOwned(c.id); });
        body.innerHTML = '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.getOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            '<img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '">' +
            '<div class="card-name">' + esc(c.name) + '</div>' +
            '<div class="card-meta">Lv.' + own.lvl + ' | ' + starsStr(own.star) + '</div></div>';
        }).join('') + '</div>';
        body.querySelectorAll('[data-cid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
        });
      } else if (sub === 'materials') {
        var m = IP.state.mats;
        body.innerHTML = '<div class="card-grid">' +
          '<div class="rpg-card rar-R"><img class="card-art item-art" src="' + IP.Art.url('ico_gem') + '"><div class="card-name">Summon Gems</div><div class="card-meta" style="color:var(--jade-bright)">' + fmt(IP.state.gems) + '</div><div class="card-meta">Used for Gacha & Hero Lv</div></div>' +
          '<div class="rpg-card rar-SR"><img class="card-art item-art" src="' + IP.Art.url('item_orb_SR') + '"><div class="card-name">Upgrade Stones</div><div class="card-meta" style="color:#ffd23c">' + fmt(m.stone || 0) + '</div><div class="card-meta">Used to Level Up Heroes</div></div>' +
          '<div class="rpg-card rar-SSR"><img class="card-art item-art" src="' + IP.Art.url('ico_star') + '"><div class="card-name">Star Shards</div><div class="card-meta" style="color:#c084ff">' + fmt(m.shard || 0) + '</div><div class="card-meta">From duplicate heroes</div></div>' +
          '</div>';
      } else {
        var items = IP.InvMgr.filterItems({
          rarity: f.rar, sort: f.sort,
          onlyArtifacts: sub === 'artifacts',
          excludeArtifacts: sub === 'equipment'
        });
        if (!items.length) {
          body.innerHTML = '<p style="color:var(--text-dim)">No items here yet. Summon from the Gacha Chest or defeat Bosses!</p>';
          return;
        }
        body.innerHTML = '<div class="card-grid">' + items.map(function (inst) {
          var d = IP.ITEM[inst.d];
          var statTxt = Object.keys(d.stats).map(function (k) { return IP.STAT_LABEL[k] + ' +' + d.stats[k]; }).join(', ');
          return '<div class="rpg-card rar-' + d.rar + '" data-uid="' + inst.uid + '">' +
            '<span class="card-badge" style="color:' + rarColor(d.rar) + '">' + d.rar + '</span>' +
            (inst.eq ? '<span class="card-tag">EQ</span>' : '') +
            '<img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '">' +
            '<div class="card-name">' + esc(d.name) + '</div>' +
            '<div class="card-meta">' + IP.ITEM_TYPES[d.type].name + '</div>' +
            '<div class="card-meta" style="color:#9ef5c0">' + esc(statTxt) + '</div></div>';
        }).join('') + '</div>';
        body.querySelectorAll('[data-uid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openItemModal(Number(el.dataset.uid)); };
        });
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
          '<img style="width:64px;height:64px" src="' + IP.Art.url('item_' + d.id) + '">' +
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
        self.renderPanel();
      };
      var sal = $('btn-im-sal');
      if (sal) sal.onclick = function () {
        var r = IP.InvMgr.salvageItem(inst.uid);
        if (r) { IP.Audio.sfx('coin'); self.toast('Salvaged: +' + r.stones + ' Stones, +' + r.gems + ' Gems'); self.closeModal('modal-info'); self.renderPanel(); }
      };
    },

    /* ---------- EQUIPMENT TAB (with Before/After Stat Comparison) ---------- */
    renderEquipmentPanel: function () {
      var self = this;
      if (!this.eqHeroId || !IP.CharMgr.isOwned(this.eqHeroId)) this.eqHeroId = IP.CharMgr.getMainId();
      var heroId = this.eqHeroId;
      var ownedIds = Object.keys(IP.state.chars);

      $('panel-header').innerHTML =
        '<div class="panel-heading">EQUIPMENT</div>' +
        '<div class="filter-row">' +
          '<select id="eq-hero-sel" class="px-select">' +
            ownedIds.map(function (id) {
              return '<option value="' + id + '"' + (id === heroId ? ' selected' : '') + '>' + esc(IP.CHAR[id].name) + ' [' + IP.CHAR[id].rar + ']</option>';
            }).join('') +
          '</select>' +
          '<button id="btn-auto-eq" class="px-btn gold sm">AUTO-EQUIP BEST</button>' +
        '</div>';

      $('eq-hero-sel').onchange = function (e) { self.eqHeroId = e.target.value; self.eqPreviewUid = null; self.renderEquipmentPanel(); };
      $('btn-auto-eq').onclick = function () {
        IP.Audio.sfx('click');
        if (IP.EquipMgr.autoEquipBest(heroId)) self.toast('Best gear equipped!');
        else self.toast('Already wearing best gear.');
        self.eqPreviewUid = null;
        self.renderEquipmentPanel();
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
        return '<div class="slot-box' + (self.eqSlot === sl ? ' selected' : '') + '" data-slot="' + sl + '">' +
          (d ? '<img src="' + IP.Art.url('item_' + d.id) + '">' : '<div style="width:32px;height:32px;border:2px dashed #3e456b"></div>') +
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
          '<img class="card-art item-art" src="' + IP.Art.url('item_' + d.id) + '">' +
          '<div class="card-name">' + esc(d.name) + '</div>' +
          '<div class="card-meta" style="color:#9ef5c0">' + esc(statTxt) + '</div></div>';
      }).join('') : '<p style="color:var(--text-dim)">No items for this slot yet.</p>';

      var curEq = eqMap[this.eqSlot];
      var actionBtns = '';
      if (this.eqPreviewUid && this.eqPreviewUid !== 'UNEQUIP') {
        var pInst = IP.InvMgr.getItemByUid(this.eqPreviewUid);
        if (pInst && pInst.eq !== heroId) actionBtns += '<button id="btn-do-equip" class="px-btn jade sm">EQUIP SELECTED</button>';
      }
      if (curEq) actionBtns += '<button id="btn-do-unequip" class="px-btn danger sm">UNEQUIP SLOT</button>';

      $('panel-body').innerHTML =
        '<div class="equip-layout">' +
          '<div class="equip-left">' +
            '<div class="equip-slots">' + slotsHtml + '</div>' +
            '<div class="compare-box">' +
              '<div class="px-title" style="font-size:10px;color:var(--gold-bright);margin-bottom:4px">STATS (BEFORE &rarr; AFTER)</div>' +
              diffRow('Power', before.power, after.power) +
              diffRow('ATK', before.atk, after.atk) +
              diffRow('DEF', before.def, after.def) +
              diffRow('HP', before.hp, after.hp) +
              diffRow('Crit', before.crit, after.crit, '%') +
              '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">' + actionBtns + '</div>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<div class="px-title" style="font-size:10px;color:var(--text-dim);margin-bottom:8px">SLOT: ' + this.eqSlot.toUpperCase() + ' (Click item to compare)</div>' +
            '<div class="card-grid">' + candHtml + '</div>' +
          '</div>' +
        '</div>';

      $('panel-body').querySelectorAll('[data-slot]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqSlot = el.dataset.slot; self.eqPreviewUid = null; self.renderEquipmentPanel(); };
      });
      $('panel-body').querySelectorAll('[data-puid]').forEach(function (el) {
        el.onclick = function () { IP.Audio.sfx('click'); self.eqPreviewUid = Number(el.dataset.puid); self.renderEquipmentPanel(); };
      });
      if ($('btn-do-equip')) $('btn-do-equip').onclick = function () {
        IP.Audio.sfx('click'); IP.EquipMgr.equip(heroId, self.eqPreviewUid); self.eqPreviewUid = null; self.toast('Item equipped!'); self.renderEquipmentPanel();
      };
      if ($('btn-do-unequip')) $('btn-do-unequip').onclick = function () {
        IP.Audio.sfx('click'); IP.EquipMgr.unequip(heroId, self.eqSlot); self.eqPreviewUid = null; self.toast('Item unequipped.'); self.renderEquipmentPanel();
      };
    },

    /* ---------- COLLECTION TAB (Heroes Codex + Monster Bestiary) ---------- */
    renderCollectionPanel: function () {
      var self = this;
      var sub = this.collTab;
      var f = this.collFilters;

      $('panel-header').innerHTML =
        '<div class="panel-heading">COLLECTION (' + IP.CharMgr.ownedCount() + '/' + IP.CHARS.length + ' HEROES)</div>' +
        '<div class="subtabs">' +
          '<button class="subtab' + (sub === 'chars' ? ' active' : '') + '" data-csub="chars">Heroes</button>' +
          '<button class="subtab' + (sub === 'monsters' ? ' active' : '') + '" data-csub="monsters">Bestiary</button>' +
        '</div>' +
        (sub === 'chars' ? (
          '<div class="filter-row">' +
            this.selectHtml('clf-rar', ['ALL', 'UR', 'SSR', 'SR', 'R', 'N'], f.rar, 'Rarity') +
            this.selectHtml('clf-el', ['ALL'].concat(Object.keys(IP.ELEMENTS)), f.el, 'Element') +
            this.selectHtml('clf-role', ['ALL'].concat(Object.keys(IP.ROLES)), f.role, 'Role') +
          '</div>'
        ) : '');

      $('panel-header').querySelectorAll('[data-csub]').forEach(function (b) {
        b.onclick = function () { IP.Audio.sfx('click'); self.collTab = b.dataset.csub; self.renderCollectionPanel(); };
      });
      if ($('clf-rar')) $('clf-rar').onchange = function (e) { f.rar = e.target.value; self.renderCollectionPanel(); };
      if ($('clf-el')) $('clf-el').onchange = function (e) { f.el = e.target.value; self.renderCollectionPanel(); };
      if ($('clf-role')) $('clf-role').onchange = function (e) { f.role = e.target.value; self.renderCollectionPanel(); };

      if (sub === 'chars') {
        var list = IP.CHARS.filter(function (c) {
          if (f.rar !== 'ALL' && c.rar !== f.rar) return false;
          if (f.el !== 'ALL' && c.el !== f.el) return false;
          if (f.role !== 'ALL' && c.role !== f.role) return false;
          return true;
        });
        $('panel-body').innerHTML = '<div class="card-grid">' + list.map(function (c) {
          var own = IP.CharMgr.isOwned(c.id);
          return '<div class="rpg-card rar-' + c.rar + (own ? '' : ' locked') + '" data-cid="' + c.id + '">' +
            '<span class="card-badge" style="color:' + rarColor(c.rar) + '">' + c.rar + '</span>' +
            (own ? '<span class="card-tag">OWNED</span>' : '<span class="card-tag" style="background:#2a2230;color:#aaa;border-color:#666">LOCKED</span>') +
            '<img class="card-art" src="' + IP.Art.url('hero_' + c.id + '_0') + '">' +
            '<div class="card-name">' + (own ? esc(c.name) : '???') + '</div>' +
            '<div class="card-meta">' + c.el + ' | ' + c.role + '</div></div>';
        }).join('') + '</div>';
        $('panel-body').querySelectorAll('[data-cid]').forEach(function (el) {
          el.onclick = function () { IP.Audio.sfx('click'); self.openCharDetail(el.dataset.cid); };
        });
      } else {
        var mKeys = Object.keys(IP.MONSTERS);
        $('panel-body').innerHTML = '<div class="card-grid">' + mKeys.map(function (k) {
          var m = IP.MONSTERS[k];
          var kills = IP.state.codex[k] || 0;
          var seen = kills > 0;
          return '<div class="rpg-card rar-' + (m.boss ? 'UR' : m.elite ? 'SSR' : 'R') + (seen ? '' : ' locked') + '">' +
            '<span class="card-badge" style="color:' + (m.boss ? '#ff3b4e' : '#7affff') + '">' + (m.boss ? 'BOSS' : m.el) + '</span>' +
            '<img class="card-art" src="' + IP.Art.url('mon_' + k + '_0') + '">' +
            '<div class="card-name">' + (seen ? esc(m.name) : '???') + '</div>' +
            '<div class="card-meta">Slain: ' + fmt(kills) + '</div></div>';
        }).join('') + '</div>';
      }
    },

    /* ---------- SETTINGS & SAVE EXPORT/IMPORT ---------- */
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
        var val = $('save-io').value;
        if (IP.Save.importString(val)) {
          self.toast('Save imported! Reloading...');
          setTimeout(function () { location.reload(); }, 450);
        } else {
          IP.Audio.sfx('error');
          self.toast('Invalid save string!');
        }
      };
      $('btn-reset-save').onclick = function () {
        if (confirm('Reset all progress? This cannot be undone.')) {
          IP.Save.reset();
          location.reload();
        }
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
