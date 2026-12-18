/* ===== Phaser 3 Scenes: BootScene, BattleScene (BattleManager), GachaScene ===== */
(function (IP) {
  var W = IP.CFG.W, H = IP.CFG.H;
  var HERO_X = IP.CFG.battle.heroX;
  var GROUND_Y = IP.CFG.battle.groundY;

  /* ---------- BootScene ---------- */
  var BootScene = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function BootScene() { Phaser.Scene.call(this, { key: 'BootScene' }); },
    create: function () {
      IP.Art.build(this);
      this.scene.start('BattleScene');
      IP.Events.emit('assetsReady');
    }
  });

  /* ---------- BattleScene (BattleManager) ---------- */
  var BattleScene = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function BattleScene() { Phaser.Scene.call(this, { key: 'BattleScene' }); },

    create: function () {
      IP.Battle = this;
      this.paused = false;
      this.marching = false;
      this.zoneIdx = -1;
      this.monsters = [];
      this.projectiles = [];
      this.heroAnimState = 'idle'; // idle | attack | skill | hit | dead | victory
      this.heroAnimTimer = 0;
      this.heroIdleFrame = 0;
      this.heroIdleClock = 0;
      this.heroAtkCd = 0;
      this.heroSkillCd = 0;
      this.heroSkillMaxCd = 6;
      this.heroHp = 100;
      this.heroMaxHp = 100;
      this.heroStats = null;
      this.activeBoss = null;
      this.burnTick = 0;
      this.fpsClock = 0;

      // Parallax background layers (240x135 logical scaled x4 -> 960x540)
      this.bgSky = this.add.image(W / 2, H / 2, 'bg0_sky').setScale(4).setDepth(0);
      this.bgMount = this.add.tileSprite(0, 140, 240, 70, 'bg0_mount').setOrigin(0, 0).setScale(4).setDepth(1);
      this.bgMid = this.add.tileSprite(0, 152, 240, 64, 'bg0_mid').setOrigin(0, 0).setScale(4).setDepth(2);
      this.bgNear = this.add.tileSprite(0, 312, 240, 24, 'bg0_near').setOrigin(0, 0).setScale(4).setDepth(3);
      this.bgGround = this.add.tileSprite(0, 380, 240, 40, 'bg0_ground').setOrigin(0, 0).setScale(4).setDepth(4);

      // Ambient floating dust/fireflies
      this.ambientDots = [];
      for (var i = 0; i < 14; i++) {
        var dot = this.add.image(Math.random() * W, 90 + Math.random() * 290, 'px4')
          .setTint(0xfff0a0).setAlpha(0.25 + Math.random() * 0.45).setDepth(5);
        dot._vx = -8 - Math.random() * 14;
        dot._baseY = dot.y;
        dot._ph = Math.random() * Math.PI * 2;
        this.ambientDots.push(dot);
      }

      // Hero shadow + sprite + bars
      this.heroShadow = this.add.ellipse(HERO_X, GROUND_Y + 2, 64, 15, 0x000000, 0.45).setDepth(9);
      this.heroAura = this.add.image(HERO_X, GROUND_Y - 46, 'glow').setScale(2.1).setAlpha(0).setDepth(10);
      this.hero = this.add.image(HERO_X, GROUND_Y + 28, 'hero_' + IP.state.main + '_0')
        .setOrigin(0.5, 1).setScale(4).setDepth(15);

      this.heroHpBg = this.add.rectangle(HERO_X, GROUND_Y + 18, 86, 9, 0x140a1e).setDepth(30);
      this.heroHpBar = this.add.rectangle(HERO_X - 41, GROUND_Y + 18, 82, 5, 0x3bd66b).setOrigin(0, 0.5).setDepth(31);
      this.heroCdBg = this.add.rectangle(HERO_X, GROUND_Y + 28, 86, 6, 0x140a1e).setDepth(30);
      this.heroCdBar = this.add.rectangle(HERO_X - 41, GROUND_Y + 28, 82, 3, 0x4c9dff).setOrigin(0, 0.5).setDepth(31);

      // Listen for hero swaps & stat upgrades
      var self = this;
      IP.Events.on('heroChanged', function () { self.syncHero(true); });
      IP.Events.on('heroStatsChanged', function () { self.syncHero(false); });
      IP.Events.on('levelup', function () {
        self.syncHero(false);
        IP.Audio.sfx('levelup');
        IP.AnimMgr.ringWave(self, self.hero.x, self.hero.y - 60, '#ffc93c', 4.5);
        IP.AnimMgr.damageText(self, self.hero.x, self.hero.y - 125, 'LEVEL UP!', '#ffc93c', true);
      });

      this.syncHero(true);
      this.beginWave(IP.state.wave || 1);
    },

    applyZone: function (zi) {
      if (this.zoneIdx === zi) return;
      this.zoneIdx = zi;
      this.bgSky.setTexture('bg' + zi + '_sky');
      this.bgMount.setTexture('bg' + zi + '_mount');
      this.bgMid.setTexture('bg' + zi + '_mid');
      this.bgNear.setTexture('bg' + zi + '_near');
      this.bgGround.setTexture('bg' + zi + '_ground');
      IP.Events.emit('zoneChanged', IP.ZONES[zi]);
    },

    syncHero: function (resetHp) {
      var id = IP.CharMgr.getMainId();
      var def = IP.CHAR[id];
      this.heroDef = def;
      var oldMax = this.heroMaxHp || 1;
      this.heroStats = IP.CharMgr.computeStats(id);
      this.heroMaxHp = this.heroStats.hp;
      if (resetHp) {
        this.heroHp = this.heroMaxHp;
      } else {
        var ratio = Math.min(1, Math.max(0.05, this.heroHp / oldMax));
        this.heroHp = Math.min(this.heroMaxHp, Math.round(this.heroMaxHp * ratio));
      }
      this.heroSkillMaxCd = Math.max(2.5, def.skill.cd * (1 - this.heroStats.cdr));
      this.heroSkillCd = Math.min(this.heroSkillCd, this.heroSkillMaxCd);
      this.hero.setTexture('hero_' + id + '_0');
      var elCol = parseInt((IP.ELEMENTS[def.el].color || '#ffffff').replace('#', ''), 16);
      this.heroAura.setTint(elCol);
      this.updateHeroBars();
      IP.Events.emit('heroHpChanged', { hp: this.heroHp, maxHp: this.heroMaxHp, cd: this.heroSkillCd, maxCd: this.heroSkillMaxCd });
    },

    updateHeroBars: function () {
      var hpPct = Math.max(0, Math.min(1, this.heroHp / Math.max(1, this.heroMaxHp)));
      this.heroHpBar.width = Math.round(82 * hpPct);
      this.heroHpBar.fillColor = hpPct > 0.5 ? 0x3bd66b : hpPct > 0.25 ? 0xffc93c : 0xff3b4e;
      var cdPct = 1 - Math.max(0, Math.min(1, this.heroSkillCd / Math.max(0.1, this.heroSkillMaxCd)));
      this.heroCdBar.width = Math.round(82 * cdPct);
      this.heroCdBar.fillColor = cdPct >= 0.99 ? 0xffc93c : 0x4c9dff;
    },

    clearEntities: function () {
      this.monsters.forEach(function (m) {
        if (m.sprite) m.sprite.destroy();
        if (m.shadow) m.shadow.destroy();
        if (m.hpBg) m.hpBg.destroy();
        if (m.hpBar) m.hpBar.destroy();
        if (m.tag) m.tag.destroy();
      });
      this.monsters = [];
      this.projectiles.forEach(function (p) { if (p.sprite) p.sprite.destroy(); });
      this.projectiles = [];
      this.activeBoss = null;
      IP.Events.emit('bossUpdate', null);
    },

    beginWave: function (waveNum) {
      this.clearEntities();
      this.marching = false;
      this.heroAnimState = 'idle';
      this.hero.setAlpha(1).setAngle(0).setPosition(HERO_X, GROUND_Y + 28);

      IP.WaveMgr.startWave(waveNum);
      this.applyZone(IP.WaveMgr.zoneIndex());

      if (IP.WaveMgr.state === 'boss_warning') {
        IP.Audio.sfx('warn');
        IP.Audio.music('boss');
        var bossIdx = Math.floor((waveNum / 10 - 1)) % IP.BOSS_CYCLE.length;
        var bossDef = IP.MONSTERS[IP.BOSS_CYCLE[bossIdx]];
        IP.Events.emit('bossWarning', { wave: waveNum, name: bossDef.name });
        var self = this;
        this.time.delayedCall(2100, function () {
          if (IP.WaveMgr.state === 'boss_warning') {
            IP.WaveMgr.state = 'fighting';
            IP.Audio.sfx('boss');
            IP.AnimMgr.shake(self, 360, 0.014);
            IP.Events.emit('bossWarningEnd');
          }
        });
      } else {
        IP.Audio.music('battle');
      }
    },

    spawnMonster: function (type) {
      var data = IP.MonsterMgr.createData(type, IP.WaveMgr.wave);
      var isFly = data.ai === 'flyer';
      var startX = W + 60 + Math.random() * 40;
      var baseY = isFly ? GROUND_Y - 95 : GROUND_Y + (Math.random() * 14 - 7);
      var shadow = this.add.ellipse(startX, GROUND_Y + 2, data.boss ? 150 : 62, data.boss ? 26 : 15, 0x000000, 0.42).setDepth(8);
      var sprite = this.add.image(startX, baseY, 'mon_' + type + '_0')
        .setOrigin(0.5, 1).setScale(data.scale).setFlipX(true).setDepth(data.boss ? 18 : 14);
      var bw = data.boss ? 120 : 56;
      var hpBg = this.add.rectangle(startX, baseY - sprite.displayHeight - 10, bw + 4, 8, 0x140a1e).setDepth(28);
      var hpBar = this.add.rectangle(startX - bw / 2, baseY - sprite.displayHeight - 10, bw, 4, data.boss ? 0xff3b4e : 0xff6a2b)
        .setOrigin(0, 0.5).setDepth(29);
      var tag = null;
      if (data.elite || data.boss) {
        tag = this.add.text(startX, baseY - sprite.displayHeight - 24, data.boss ? 'BOSS' : 'ELITE', {
          fontFamily: '"Press Start 2P", monospace', fontSize: '9px',
          color: data.boss ? '#ff3b4e' : '#ffc93c', stroke: '#140a1e', strokeThickness: 3
        }).setOrigin(0.5).setDepth(30);
      }

      var ent = Object.assign(data, {
        sprite: sprite, shadow: shadow, hpBg: hpBg, hpBar: hpBar, bw: bw, tag: tag,
        baseY: baseY, animClock: 0, frame: 0, atkAnim: 0, atkCount: 0, hoverPh: Math.random() * 6
      });
      this.monsters.push(ent);

      if (ent.boss) {
        this.activeBoss = ent;
        IP.Events.emit('bossUpdate', { name: ent.name, hp: ent.hp, maxHp: ent.maxHp, el: ent.el, wave: IP.WaveMgr.wave });
        // Boss dramatic entrance tween
        sprite.setAlpha(0);
        this.tweens.add({ targets: sprite, alpha: 1, duration: 400 });
      }
    },

    findNearestMonster: function () {
      var best = null, bestX = Infinity;
      for (var i = 0; i < this.monsters.length; i++) {
        var m = this.monsters[i];
        if (!m.dead && m.sprite.x < bestX) { bestX = m.sprite.x; best = m; }
      }
      return best;
    },

    heroBasicAttack: function (target) {
      if (!target || target.dead) return;
      var def = this.heroDef;
      var role = IP.ROLES[def.role];
      this.heroAnimState = 'attack';
      this.heroAnimTimer = 0.24;
      this.hero.setTexture('hero_' + def.id + '_2');
      IP.Audio.sfx('atk');

      var self = this;
      if (role.range === 'ranged') {
        var tex = def.look.weapon === 'bow' ? 'fx_arrow' : (def.el === 'Fire' ? 'fx_fire' : 'fx_orb');
        var tint = tex === 'fx_orb' ? parseInt(IP.ELEMENTS[def.el].color.replace('#', ''), 16) : 0xffffff;
        this.spawnProjectile({
          fromHero: true, x: this.hero.x + 36, y: this.hero.y - 62, target: target,
          speed: 640, tex: tex, tint: tint, scale: tex === 'fx_arrow' ? 2.8 : 2.6, mult: 1.0, isSkill: false
        });
      } else {
        // Melee lunge
        this.tweens.add({
          targets: this.hero, x: HERO_X + 26, duration: 90, yoyo: true, ease: 'Quad.easeOut'
        });
        this.applyHeroDamage(target, 1.0, false);
        IP.AnimMgr.slash(this, target.sprite.x - 18, target.sprite.y - target.sprite.displayHeight * 0.5, IP.ELEMENTS[def.el].color, 2.5);
      }
    },

    heroUseSkill: function (target) {
      if (!target || target.dead) return;
      var def = this.heroDef;
      var sk = def.skill;
      this.heroSkillCd = this.heroSkillMaxCd;
      this.heroAnimState = 'skill';
      this.heroAnimTimer = 0.48;
      this.hero.setTexture('hero_' + def.id + '_3');
      IP.Audio.sfx('skill');

      var elCol = IP.ELEMENTS[def.el].color;
      this.heroAura.setAlpha(0.85);
      this.tweens.add({ targets: this.heroAura, alpha: 0, scale: 3.1, duration: 420, onComplete: function (tw, tg) { tg[0].setScale(2.1); } });
      IP.AnimMgr.ringWave(this, this.hero.x, this.hero.y - 56, elCol, 4.0);
      IP.AnimMgr.damageText(this, this.hero.x + 12, this.hero.y - 120, sk.name.toUpperCase() + '!', elCol, true);
      IP.AnimMgr.shake(this, 180, 0.008);

      if (sk.heal) {
        var healAmt = Math.round(this.heroMaxHp * sk.heal);
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + healAmt);
        IP.Audio.sfx('heal');
        IP.AnimMgr.damageText(this, this.hero.x, this.hero.y - 95, '+' + healAmt, '#5cff8a', false);
        IP.AnimMgr.pixelBurst(this, this.hero.x, this.hero.y - 50, '#5cff8a', 10);
      }

      var self = this;
      if (sk.type === 'aoe') {
        var targets = this.monsters.filter(function (m) { return !m.dead; });
        targets.forEach(function (m) {
          IP.AnimMgr.ringWave(self, m.sprite.x, m.sprite.y - m.sprite.displayHeight * 0.5, elCol, 3.2);
          self.applyHeroDamage(m, sk.mult, true, sk.status);
        });
      } else if (sk.type === 'multi') {
        var hits = sk.hits || 3;
        for (var i = 0; i < hits; i++) {
          (function (idx) {
            self.time.delayedCall(idx * 90, function () {
              var t = target && !target.dead ? target : self.findNearestMonster();
              if (!t || t.dead) return;
              IP.AnimMgr.slash(self, t.sprite.x - 10 + (idx % 2 ? 12 : -12), t.sprite.y - t.sprite.displayHeight * 0.5, elCol, 2.3);
              self.applyHeroDamage(t, sk.mult, true, sk.status);
            });
          })(i);
        }
      } else {
        // burst
        IP.AnimMgr.ringWave(this, target.sprite.x, target.sprite.y - target.sprite.displayHeight * 0.5, elCol, 3.6);
        IP.AnimMgr.slash(this, target.sprite.x - 14, target.sprite.y - target.sprite.displayHeight * 0.5, elCol, 3.4);
        this.applyHeroDamage(target, sk.mult, true, sk.status);
      }
      this.updateHeroBars();
    },

    applyHeroDamage: function (mon, mult, isSkill, forcedStatus) {
      if (!mon || mon.dead) return;
      var res = IP.DamageMgr.calcHeroHit(this.heroStats, this.heroDef.el, mon, mult, isSkill);
      if (mon.status.curse > 0) res.dmg = Math.round(res.dmg * 1.2);
      mon.hp = Math.max(0, mon.hp - res.dmg);

      IP.AnimMgr.hitFlash(this, mon.sprite);
      var tx = mon.sprite.x, ty = mon.sprite.y - mon.sprite.displayHeight * 0.85;
      var col = res.crit ? '#ffc93c' : (res.elAdvantage ? '#7affff' : '#ffffff');
      IP.AnimMgr.damageText(this, tx, ty, (res.crit ? 'CRIT ' : '') + res.dmg, col, res.crit || isSkill);
      IP.AnimMgr.pixelBurst(this, tx, ty + 20, IP.ELEMENTS[this.heroDef.el].color, res.crit ? 12 : 6);
      if (res.crit) IP.AnimMgr.shake(this, 100, 0.005);
      IP.Audio.sfx('hit');

      // Elemental proc / skill status
      var st = forcedStatus || (res.proc ? res.proc.toLowerCase() : null);
      if (st === 'burn') { mon.status.burn = 4; IP.AnimMgr.damageText(this, tx, ty - 18, 'BURN', '#ff6a2b', false); }
      else if (st === 'chill' || st === 'slow') { mon.status.slow = 3.5; IP.AnimMgr.damageText(this, tx, ty - 18, 'CHILL', '#38b6ff', false); }
      else if (st === 'stun' && !mon.boss) { mon.status.stun = 1.6; IP.AnimMgr.damageText(this, tx, ty - 18, 'STUN', '#ffe27a', false); }
      else if (st === 'curse') { mon.status.curse = 4; }
      else if (st === 'bless') {
        var bh = Math.max(1, Math.round(this.heroMaxHp * 0.03));
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + bh);
      }

      if (res.heal > 0) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + res.heal);
      }

      // Update bars
      var pct = Math.max(0, mon.hp / Math.max(1, mon.maxHp));
      mon.hpBar.width = Math.round(mon.bw * pct);
      if (mon.boss) IP.Events.emit('bossUpdate', { name: mon.name, hp: mon.hp, maxHp: mon.maxHp, el: mon.el, wave: IP.WaveMgr.wave });

      if (mon.hp <= 0) this.killMonster(mon);
    },

    killMonster: function (mon) {
      if (mon.dead) return;
      // Undead revive mechanic once!
      if (mon.canRevive && !mon.revived) {
        mon.revived = true;
        mon.hp = Math.round(mon.maxHp * 0.35);
        mon.hpBar.width = Math.round(mon.bw * 0.35);
        IP.AnimMgr.damageText(this, mon.sprite.x, mon.sprite.y - 60, 'REVIVE!', '#a05cff', true);
        IP.AnimMgr.pixelBurst(this, mon.sprite.x, mon.sprite.y - 30, '#a05cff', 14);
        return;
      }

      mon.dead = true;
      IP.Audio.sfx('mDie');
      var mx = mon.sprite.x, my = mon.sprite.y - mon.sprite.displayHeight * 0.5;
      IP.AnimMgr.pixelBurst(this, mx, my, mon.boss ? '#ffc93c' : '#d8dde6', mon.boss ? 28 : 12);
      if (mon.boss) {
        IP.AnimMgr.shake(this, 420, 0.015);
        IP.Events.emit('bossUpdate', null);
      }

      // Death animation
      var s = mon.sprite, sh = mon.shadow, hb = mon.hpBg, hbr = mon.hpBar, tg = mon.tag;
      if (hb) hb.destroy(); if (hbr) hbr.destroy(); if (tg) tg.destroy();
      this.tweens.add({
        targets: [s, sh], alpha: 0, y: '+=16', angle: 28, duration: 360, ease: 'Quad.easeIn',
        onComplete: function () { s.destroy(); sh.destroy(); }
      });

      // Loot & Gem drop flight to HUD
      var loot = IP.LootMgr.rollMonsterLoot(mon, IP.WaveMgr.wave, this.heroStats);
      IP.AnimMgr.spawnGemDrop(this, mx, my, loot.gems);
      if (loot.item) {
        var rCol = IP.RAR[IP.RIDX[loot.item.rar]].color;
        IP.AnimMgr.damageText(this, mx, my - 36, '+' + loot.item.name, rCol, true);
      }

      // Remove from active list
      this.monsters = this.monsters.filter(function (m) { return m.id !== mon.id; });
      IP.WaveMgr.onMonsterKilled();

      // Check wave clear
      if (IP.WaveMgr.isWaveCleared(this.monsters.length)) {
        this.onWaveCleared();
      }
    },

    onWaveCleared: function () {
      IP.WaveMgr.state = 'transition';
      IP.Audio.sfx('wave');
      this.heroAnimState = 'victory';
      this.heroAnimTimer = 1.6;
      this.hero.setTexture('hero_' + this.heroDef.id + '_3');

      // Heal hero between waves
      var heal = Math.round(this.heroMaxHp * IP.CFG.battle.healOnClear);
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + heal);
      this.updateHeroBars();

      // Victory hop
      this.tweens.add({ targets: this.hero, y: GROUND_Y + 2, duration: 200, yoyo: true, repeat: 2, ease: 'Quad.easeOut' });

      var summary = Object.assign({ wave: IP.WaveMgr.wave, isBoss: IP.WaveMgr.isBossWave }, IP.LootMgr.waveSummary);
      IP.Events.emit('waveCompleted', summary);

      // Smooth march transition before next wave
      var self = this;
      this.time.delayedCall(900, function () { self.marching = true; });
      this.time.delayedCall(2350, function () {
        self.marching = false;
        IP.Events.emit('waveTransitionEnd');
        self.beginWave(IP.WaveMgr.wave + 1);
      });
    },

    monsterAttack: function (mon) {
      if (mon.dead || this.heroAnimState === 'dead') return;
      mon.atkAnim = 0.28;
      mon.atkCount++;
      mon.sprite.setTexture('mon_' + mon.type + '_2');
      IP.Audio.sfx('mAtk');

      var isBossSpecial = mon.boss && (mon.atkCount % 3 === 0);
      if (mon.ai === 'ranged' || mon.ai === 'flyer' || isBossSpecial) {
        if (isBossSpecial) {
          IP.AnimMgr.damageText(this, mon.sprite.x, mon.sprite.y - mon.sprite.displayHeight - 16, 'BOSS SKILL!', '#ff3b4e', true);
          IP.AnimMgr.shake(this, 200, 0.01);
        }
        this.spawnProjectile({
          fromHero: false, x: mon.sprite.x - 28, y: mon.sprite.y - mon.sprite.displayHeight * 0.55,
          target: null, speed: isBossSpecial ? 420 : 360,
          tex: mon.type === 'worldboss' || mon.type === 'demon' ? 'fx_fire' : 'fx_orb',
          tint: mon.boss ? 0xff3b4e : 0xb46cff, scale: isBossSpecial ? 3.8 : 2.4,
          mon: mon, mult: isBossSpecial ? 1.5 : 1.0
        });
      } else {
        this.tweens.add({ targets: mon.sprite, x: mon.sprite.x - 18, duration: 90, yoyo: true });
        this.damageHero(mon, 1.0);
      }
    },

    damageHero: function (mon, mult) {
      if (this.heroAnimState === 'dead' || IP.WaveMgr.state !== 'fighting') return;
      var res = IP.DamageMgr.calcMonsterHit(mon, this.heroStats, this.heroDef.el);
      var dmg = Math.max(1, Math.round(res.dmg * (mult || 1)));
      this.heroHp = Math.max(0, this.heroHp - dmg);
      IP.AnimMgr.hitFlash(this, this.hero);
      IP.AnimMgr.damageText(this, this.hero.x, this.hero.y - 100, '-' + dmg, '#ff5a6e', mult > 1);
      if (mult > 1) IP.AnimMgr.shake(this, 150, 0.008);
      if (res.thorns > 0 && mon && !mon.dead) {
        mon.hp = Math.max(0, mon.hp - res.thorns);
        IP.AnimMgr.damageText(this, mon.sprite.x, mon.sprite.y - 50, res.thorns, '#a8e0ff', false);
        if (mon.hp <= 0) this.killMonster(mon);
      }
      this.updateHeroBars();
      IP.Events.emit('heroHpChanged', { hp: this.heroHp, maxHp: this.heroMaxHp, cd: this.heroSkillCd, maxCd: this.heroSkillMaxCd });

      if (this.heroHp <= 0) this.onHeroDefeated();
    },

    onHeroDefeated: function () {
      IP.WaveMgr.state = 'defeated';
      this.heroAnimState = 'dead';
      IP.Audio.sfx('error');
      this.tweens.add({ targets: this.hero, angle: -85, alpha: 0.4, duration: 500 });
      IP.Events.emit('heroDefeated', { wave: IP.WaveMgr.wave });

      // Retry same wave (or step back 1 if stuck on boss? Keep same wave so player can upgrade & retry)
      var self = this;
      this.time.delayedCall(2100, function () {
        self.syncHero(true);
        IP.Events.emit('waveTransitionEnd');
        self.beginWave(IP.WaveMgr.wave);
      });
    },

    spawnProjectile: function (opts) {
      var sp = this.add.image(opts.x, opts.y, opts.tex).setScale(opts.scale || 2.5).setDepth(35);
      if (opts.tint && opts.tint !== 0xffffff) sp.setTint(opts.tint);
      if (!opts.fromHero) sp.setFlipX(true);
      this.projectiles.push(Object.assign(opts, { sprite: sp, alive: true }));
    },

    update: function (time, delta) {
      var dt = Math.min(0.05, delta / 1000);

      // Optional FPS display
      this.fpsClock += dt;
      if (this.fpsClock >= 0.4) {
        this.fpsClock = 0;
        if (IP.state && IP.state.settings && IP.state.settings.fps) {
          IP.Events.emit('fps', Math.round(this.game.loop.actualFps));
        }
      }

      if (this.paused) return;

      // Parallax & ambient particles
      var scrollSpd = this.marching ? 1.0 : 0.08;
      this.bgMount.tilePositionX += 6 * dt * scrollSpd;
      this.bgMid.tilePositionX += 16 * dt * scrollSpd;
      this.bgNear.tilePositionX += 34 * dt * scrollSpd;
      this.bgGround.tilePositionX += 64 * dt * scrollSpd;

      for (var d = 0; d < this.ambientDots.length; d++) {
        var dot = this.ambientDots[d];
        dot.x += dot._vx * dt * (this.marching ? 3 : 1);
        dot.y = dot._baseY + Math.sin(time / 700 + dot._ph) * 8;
        if (dot.x < -10) dot.x = W + 10;
      }

      // Wave spawning
      if (IP.WaveMgr.state === 'fighting') {
        IP.WaveMgr.spawnTimer -= dt;
        if (IP.WaveMgr.spawnTimer <= 0 && IP.WaveMgr.canSpawn(this.monsters.length)) {
          var nextType = IP.WaveMgr.nextSpawnType();
          if (nextType) this.spawnMonster(nextType);
          IP.WaveMgr.spawnTimer = IP.CFG.battle.spawnGap;
        }
      }

      // Hero idle & combat timers
      if (this.heroAnimState !== 'dead') {
        if (this.heroAnimTimer > 0) {
          this.heroAnimTimer -= dt;
          if (this.heroAnimTimer <= 0) this.heroAnimState = 'idle';
        }
        if (this.heroAnimState === 'idle') {
          this.heroIdleClock += dt * (this.marching ? 2.6 : 1);
          if (this.heroIdleClock >= 0.34) {
            this.heroIdleClock = 0;
            this.heroIdleFrame = 1 - this.heroIdleFrame;
            this.hero.setTexture('hero_' + this.heroDef.id + '_' + this.heroIdleFrame);
          }
        }

        if (IP.WaveMgr.state === 'fighting') {
          this.heroAtkCd = Math.max(0, this.heroAtkCd - dt);
          this.heroSkillCd = Math.max(0, this.heroSkillCd - dt);
          var target = this.findNearestMonster();
          if (target && target.sprite.x < W - 15) {
            if (this.heroSkillCd <= 0) {
              this.heroUseSkill(target);
              this.heroAtkCd = 0.55;
            } else if (this.heroAtkCd <= 0) {
              this.heroBasicAttack(target);
              this.heroAtkCd = this.heroDef.role === 'Assassin' ? 0.65 : this.heroDef.role === 'Archer' ? 0.78 : 0.92;
            }
          }
          this.updateHeroBars();
        }
      }

      // Burn DoT tick
      this.burnTick += dt;
      var doBurn = false;
      if (this.burnTick >= 1.0) { this.burnTick = 0; doBurn = true; }

      // Update monsters
      for (var i = this.monsters.length - 1; i >= 0; i--) {
        var m = this.monsters[i];
        if (m.dead) continue;

        if (m.status.burn > 0) {
          m.status.burn -= dt;
          if (doBurn) {
            var bd = Math.max(1, Math.round(this.heroStats.atk * 0.25));
            m.hp = Math.max(0, m.hp - bd);
            IP.AnimMgr.damageText(this, m.sprite.x, m.sprite.y - 40, bd, '#ff6a2b', false);
            m.hpBar.width = Math.round(m.bw * (m.hp / Math.max(1, m.maxHp)));
            if (m.hp <= 0) { this.killMonster(m); continue; }
          }
        }
        if (m.status.slow > 0) m.status.slow -= dt;
        if (m.status.curse > 0) m.status.curse -= dt;
        if (m.status.stun > 0) { m.status.stun -= dt; continue; }

        var slowMult = m.status.slow > 0 ? 0.55 : 1;
        var stopX = HERO_X + m.stop;
        if (m.sprite.x > stopX) {
          m.sprite.x -= m.spd * slowMult * dt;
        } else {
          m.atkTimer -= dt * slowMult;
          if (m.atkTimer <= 0) {
            m.atkTimer = m.cd;
            this.monsterAttack(m);
          }
        }

        // Hover / walk frames
        var yy = m.ai === 'flyer' ? m.baseY + Math.sin(time / 240 + m.hoverPh) * 12 : m.baseY;
        m.sprite.y = yy;
        m.shadow.x = m.sprite.x;
        m.hpBg.setPosition(m.sprite.x, yy - m.sprite.displayHeight - 10);
        m.hpBar.setPosition(m.sprite.x - m.bw / 2, yy - m.sprite.displayHeight - 10);
        if (m.tag) m.tag.setPosition(m.sprite.x, yy - m.sprite.displayHeight - 24);

        if (m.atkAnim > 0) {
          m.atkAnim -= dt;
        } else {
          m.animClock += dt;
          if (m.animClock >= 0.3) {
            m.animClock = 0;
            m.frame = 1 - m.frame;
            m.sprite.setTexture('mon_' + m.type + '_' + m.frame);
          }
        }
      }

      // Update projectiles
      for (var p = this.projectiles.length - 1; p >= 0; p--) {
        var pr = this.projectiles[p];
        if (!pr.alive) { this.projectiles.splice(p, 1); continue; }
        var tx = pr.fromHero ? (pr.target && !pr.target.dead ? pr.target.sprite.x : W + 40) : HERO_X + 10;
        var ty = pr.fromHero ? (pr.target && !pr.target.dead ? pr.target.sprite.y - pr.target.sprite.displayHeight * 0.5 : GROUND_Y - 50) : GROUND_Y - 58;
        var dx = tx - pr.sprite.x, dy = ty - pr.sprite.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        var step = pr.speed * dt;
        if (dist <= step + 14) {
          pr.alive = false;
          pr.sprite.destroy();
          this.projectiles.splice(p, 1);
          if (pr.fromHero) {
            if (pr.target && !pr.target.dead) this.applyHeroDamage(pr.target, pr.mult, pr.isSkill);
          } else {
            this.damageHero(pr.mon, pr.mult);
          }
        } else {
          pr.sprite.x += (dx / dist) * step;
          pr.sprite.y += (dy / dist) * step;
        }
      }
    }
  });

  /* ---------- GachaScene ---------- */
  var GachaScene = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function GachaScene() { Phaser.Scene.call(this, { key: 'GachaScene' }); },

    create: function () {
      IP.GachaScene = this;
      this.animating = false;
      this.timers = [];
      this.tempObjs = [];

      this.bg = this.add.image(W / 2, H / 2, 'gbg_fantasy').setScale(4).setDepth(0);
      this.darkOverlay = this.add.rectangle(W / 2, H / 2, W, H, 0x05020c, 0).setDepth(4);
      this.flashOverlay = this.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0).setDepth(30);

      // Ambient magic particles
      this.motes = [];
      for (var i = 0; i < 24; i++) {
        var m = this.add.image(80 + Math.random() * (W - 160), 60 + Math.random() * (H - 140), 'fx_spark')
          .setTint(i % 2 ? 0x7affff : 0xc084ff).setScale(1.2 + Math.random() * 1.4).setAlpha(0.55).setDepth(3);
        m._vy = -12 - Math.random() * 22;
        m._ph = Math.random() * 6;
        this.motes.push(m);
      }

      // Chest pedestal & glow
      this.aura = this.add.image(W / 2, H / 2 + 12, 'glow').setScale(5.2).setTint(0x7a4aff).setAlpha(0.55).setDepth(5);
      this.chest = this.add.image(W / 2, H / 2 + 26, 'chest_0').setScale(4.6).setDepth(10);

      this.urBanner = this.add.text(W / 2, 118, 'ULTRA RARE', {
        fontFamily: '"Press Start 2P", monospace', fontSize: '32px', color: '#ffd23c',
        stroke: '#5a0018', strokeThickness: 8
      }).setOrigin(0.5).setAlpha(0).setDepth(35);
      this.urName = this.add.text(W / 2, 166, '', {
        fontFamily: '"Press Start 2P", monospace', fontSize: '18px', color: '#ffffff',
        stroke: '#140a1e', strokeThickness: 6
      }).setOrigin(0.5).setAlpha(0).setDepth(35);
    },

    resetChest: function () {
      this.timers.forEach(function (t) { if (t) t.remove(false); });
      this.timers = [];
      this.tempObjs.forEach(function (o) { if (o && o.active) o.destroy(); });
      this.tempObjs = [];
      this.tweens.killAll();
      this.animating = false;
      this.bg.setTexture('gbg_fantasy').clearTint();
      this.darkOverlay.setAlpha(0);
      this.flashOverlay.setAlpha(0);
      this.chest.setTexture('chest_0').setPosition(W / 2, H / 2 + 26).setScale(4.6).setAngle(0).clearTint();
      this.aura.setTint(0x7a4aff).setScale(5.2).setAlpha(0.55);
      this.urBanner.setAlpha(0);
      this.urName.setAlpha(0);
    },

    playOpen: function (revealData, onComplete) {
      this.resetChest();
      this.animating = true;
      var rar = revealData.highest;
      var self = this;

      function after(ms, fn) {
        var t = self.time.delayedCall(ms, fn);
        self.timers.push(t);
        return t;
      }
      function burst(colorHex, count, speed) {
        var tint = parseInt(colorHex.replace('#', ''), 16);
        for (var i = 0; i < count; i++) {
          var p = self.add.image(W / 2, H / 2 + 12, i % 2 ? 'fx_spark' : 'px4').setTint(tint).setScale(2 + Math.random() * 2).setDepth(20);
          self.tempObjs.push(p);
          var a = Math.random() * Math.PI * 2;
          var dist = (speed || 180) * (0.4 + Math.random() * 0.9);
          self.tweens.add({
            targets: p, x: W / 2 + Math.cos(a) * dist, y: H / 2 + 12 + Math.sin(a) * dist,
            alpha: 0, scale: 0.2, duration: 700 + Math.random() * 350, ease: 'Cubic.easeOut'
          });
        }
      }

      IP.Audio.sfx('chest');

      if (rar === 'N') {
        // Light shake + white glow + simple open
        this.aura.setTint(0xffffff).setAlpha(0.7);
        this.tweens.add({ targets: this.chest, x: W / 2 + 5, duration: 60, yoyo: true, repeat: 4 });
        after(420, function () {
          self.chest.setTexture('chest_1');
          burst('#e6ecf5', 14, 150);
          IP.Audio.gachaSfx('N');
        });
        after(760, function () { self.chest.setTexture('chest_2'); });
        after(1150, function () { self.animating = false; onComplete(); });
      } else if (rar === 'R') {
        // Blue glow + rising blue energy particles
        this.aura.setTint(0x4c9dff).setAlpha(0.85);
        this.tweens.add({ targets: this.chest, x: W / 2 + 7, duration: 55, yoyo: true, repeat: 6 });
        this.tweens.add({ targets: this.aura, scale: 6.8, duration: 600, ease: 'Quad.easeOut' });
        for (var r = 0; r < 18; r++) {
          var ep = this.add.image(W / 2 + (Math.random() - 0.5) * 180, H / 2 + 90, 'fx_spark').setTint(0x4c9dff).setScale(2.2).setDepth(18);
          this.tempObjs.push(ep);
          this.tweens.add({ targets: ep, y: H / 2 - 140, alpha: 0, duration: 800, delay: r * 25 });
        }
        after(560, function () {
          self.chest.setTexture('chest_1');
          self.flashOverlay.setFillStyle(0x4c9dff, 0.35);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 380 });
          burst('#4c9dff', 24, 210);
          IP.Audio.gachaSfx('R');
        });
        after(900, function () { self.chest.setTexture('chest_2'); });
        after(1350, function () { self.animating = false; onComplete(); });
      } else if (rar === 'SR') {
        // Purple glow + orbiting magic rings + light screen flash
        this.aura.setTint(0xb46cff).setAlpha(0.95);
        this.tweens.add({ targets: this.chest, x: W / 2 + 9, angle: 3, duration: 50, yoyo: true, repeat: 8 });
        var ring = this.add.image(W / 2, H / 2 + 12, 'fx_ring').setTint(0xb46cff).setScale(1.8).setDepth(14);
        this.tempObjs.push(ring);
        this.tweens.add({ targets: ring, scale: 7.5, alpha: 0, duration: 850, ease: 'Cubic.easeOut' });
        after(650, function () {
          self.chest.setTexture('chest_1');
          self.flashOverlay.setFillStyle(0xd8a8ff, 0.55);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 420 });
          burst('#b46cff', 34, 260);
          IP.Audio.gachaSfx('SR');
        });
        after(1000, function () { self.chest.setTexture('chest_2'); });
        after(1550, function () { self.animating = false; onComplete(); });
      } else if (rar === 'SSR') {
        // Background turns golden + strong shake + light explosion + camera shake
        this.bg.setTint(0xffd26a);
        this.aura.setTint(0xffc93c).setAlpha(1);
        this.tweens.add({ targets: this.aura, scale: 9.5, duration: 850, ease: 'Quad.easeOut' });
        this.tweens.add({ targets: this.chest, x: W / 2 + 13, angle: 5, duration: 42, yoyo: true, repeat: 12 });
        IP.AnimMgr.shake(this, 650, 0.01);
        after(760, function () {
          self.chest.setTexture('chest_1');
          self.flashOverlay.setFillStyle(0xfff0a0, 0.85);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 550 });
          burst('#ffc93c', 48, 340);
          burst('#ffffff', 22, 260);
          IP.Audio.gachaSfx('SSR');
        });
        after(1120, function () { self.chest.setTexture('chest_2'); });
        after(1850, function () { self.animating = false; onComplete(); });
      } else {
        // UR: cosmic background, brief blackout, red + rainbow glow, massive beams, ULTRA RARE + name
        this.darkOverlay.setAlpha(0.88);
        this.tweens.add({ targets: this.chest, x: W / 2 + 16, angle: 7, duration: 38, yoyo: true, repeat: 18 });
        IP.AnimMgr.shake(this, 1200, 0.016);
        var rainbow = [0xff3b4e, 0xff9a2b, 0xffd23c, 0x5cff8a, 0x38e0ff, 0xb46cff];
        var ci = 0;
        var colEvt = this.time.addEvent({
          delay: 90, repeat: 20, callback: function () {
            self.aura.setTint(rainbow[ci++ % rainbow.length]).setAlpha(1);
          }
        });
        this.timers.push(colEvt);

        after(620, function () {
          self.bg.setTexture('gbg_cosmic');
          self.tweens.add({ targets: self.darkOverlay, alpha: 0.15, duration: 400 });
          self.tweens.add({ targets: self.aura, scale: 12, duration: 600 });
          // Radiating light beams
          for (var b = 0; b < 12; b++) {
            var beam = self.add.rectangle(W / 2, H / 2 + 12, 16, 700, rainbow[b % rainbow.length], 0.55)
              .setAngle(b * 30).setDepth(16);
            self.tempObjs.push(beam);
            self.tweens.add({ targets: beam, angle: '+=45', alpha: 0, duration: 1300 });
          }
          IP.Audio.gachaSfx('UR');
        });
        after(1050, function () {
          self.chest.setTexture('chest_1');
          self.flashOverlay.setFillStyle(0xffffff, 0.95);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 650 });
          burst('#ff3b4e', 35, 380);
          burst('#38e0ff', 28, 340);
          burst('#ffc93c', 28, 320);

          var urItem = revealData.results.find(function (r) { return r.rar === 'UR'; });
          self.urName.setText(urItem ? urItem.name.toUpperCase() : '');
          self.urBanner.setAlpha(1).setScale(0.4);
          self.urName.setAlpha(1);
          self.tweens.add({ targets: self.urBanner, scale: 1.05, duration: 420, ease: 'Back.easeOut' });
        });
        after(1450, function () { self.chest.setTexture('chest_2'); });
        after(2550, function () { self.animating = false; onComplete(); });
      }
    },

    update: function (time, delta) {
      var dt = Math.min(0.05, delta / 1000);
      for (var i = 0; i < this.motes.length; i++) {
        var m = this.motes[i];
        m.y += m._vy * dt;
        m.x += Math.sin(time / 600 + m._ph) * 14 * dt;
        if (m.y < 30) { m.y = H - 60; m.x = 80 + Math.random() * (W - 160); }
      }
      if (!this.animating) {
        this.aura.setScale(5.0 + Math.sin(time / 400) * 0.45);
        this.chest.y = H / 2 + 26 + Math.sin(time / 500) * 3;
      }
    }
  });

  IP.Scenes = { BootScene: BootScene, BattleScene: BattleScene, GachaScene: GachaScene };
})(window.IP);
