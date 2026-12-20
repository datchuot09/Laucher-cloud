/* ===== Phaser 3 Scenes: BootScene, BattleScene (BattleManager), GachaScene ===== */
(function (IP) {
  var W = IP.CFG.W, H = IP.CFG.H;
  var HERO_X = IP.CFG.battle.heroX;
  var GROUND_Y = 468;
  var MON_HEIGHTS = {
    slime: 72, goblin: 98, skeleton: 108, undead: 108, orc: 126,
    flyer: 108, knight: 132, demon: 136, elite: 152, miniboss: 200, worldboss: 230
  };

  function getTexDim(scene, key, defW, defH) {
    if (scene && scene.textures && scene.textures.exists(key)) {
      var img = scene.textures.get(key).getSourceImage();
      if (img && img.width && img.height) return { width: img.width, height: img.height };
    }
    return { width: defW || 240, height: defH || 135 };
  }

  function hasRealTex(scene, key) {
    if (!scene || !scene.textures || !scene.textures.exists(key)) return false;
    var img = scene.textures.get(key).getSourceImage();
    return !!(img && img.width > 0 && img.height > 0);
  }

  /* ---------- BootScene ---------- */
  var BootScene = new Phaser.Class({
    Extends: Phaser.Scene,
    initialize: function BootScene() { Phaser.Scene.call(this, { key: 'BootScene' }); },
    preload: function () {
      this.load.image('real_bg_0', 'assets/bg/forest.jpg');
      this.load.image('real_bg_1', 'assets/bg/graveyard.jpg');
      this.load.image('real_bg_2', 'assets/bg/volcano.jpg');
      this.load.image('real_gbg_fantasy', 'assets/bg/summon.jpg');
      this.load.image('real_gbg_cosmic', 'assets/bg/cosmic.jpg');
      this.load.image('real_chest_0', 'assets/chest/closed.png');
      this.load.image('real_chest_1', 'assets/chest/open.png');

      IP.CHARS.forEach(function (c) {
        this.load.image('real_hero_' + c.id, 'assets/heroes/' + c.id + '.png');
      }, this);

      Object.keys(IP.MONSTERS).forEach(function (k) {
        this.load.image('real_mon_' + k, 'assets/monsters/' + k + '.png');
      }, this);

      Object.keys(IP.ITEM_TYPES).forEach(function (t) {
        this.load.image('real_item_' + t, 'assets/items/' + t + '.png');
      }, this);
    },
    create: function () {
      IP.Art.build(this);
      IP.Art.registerRealAssets(this);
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
      this.speed = 1;
      this.marching = false;
      this.usingRealBg = false;
      this.zoneIdx = -1;
      this.monsters = [];
      this.projectiles = [];
      this.ambientDots = [];
      this.heroAnimState = 'idle'; // idle | attack | skill | hit | dead | victory
      this.heroAnimTimer = 0;
      this.heroIdleFrame = 0;
      this.heroIdleClock = 0;
      this.heroIsReal = false;
      this.heroBaseScale = 1;
      this.heroAtkCd = 0;
      this.heroSkillCd = 0;
      this.heroSkillMaxCd = 6;
      this.heroHp = 100;
      this.heroMaxHp = 100;
      this.heroStats = null;
      this.heroRuneAlpha = 0.25;
      this.activeBoss = null;
      this.burnTick = 0;
      this.fpsClock = 0;
      this.marchDustClock = 0;
      this.scrollUnitScale = 1;
      this.dustColor = 0xc8c0a8;
      this.dangerTween = null;

      // Dynamic resolution-safe background layers (real 16-bit BG tileSprite + procedural fallback)
      var initBgKey = hasRealTex(this, 'real_bg_0') ? 'real_bg_0' : 'bg0_sky';
      this.bgSky = this.add.tileSprite(0, 0, W, H, initBgKey).setOrigin(0, 0).setDepth(0);
      this.bgMount = this.add.tileSprite(0, 0, 240, 70, 'bg0_mount').setOrigin(0, 0).setDepth(1);
      this.bgMid = this.add.tileSprite(0, 0, 240, 64, 'bg0_mid').setOrigin(0, 0).setDepth(2);
      this.bgNear = this.add.tileSprite(0, 0, 240, 24, 'bg0_near').setOrigin(0, 0).setDepth(3);
      this.bgGround = this.add.tileSprite(0, 0, 240, 40, 'bg0_ground').setOrigin(0, 0).setDepth(4);

      // Dramatic battle overlays (boss danger pulse & skill cast vignette)
      this.dangerVignette = this.add.rectangle(W / 2, H / 2, W, H, 0xd8142a, 0).setDepth(38);
      this.dangerTop = this.add.rectangle(W / 2, 10, W, 20, 0xff2238, 0).setDepth(39);
      this.dangerBot = this.add.rectangle(W / 2, H - 10, W, 20, 0xff2238, 0).setDepth(39);
      this.skillVignette = this.add.rectangle(W / 2, H / 2, W, H, 0x06020e, 0).setDepth(40);

      // Hero ground shadow + elemental ground rune aura + body aura + sprite + bars
      this.heroShadow = this.add.ellipse(HERO_X, GROUND_Y - 2, 68, 16, 0x000000, 0.45).setDepth(8);
      this.heroRuneGlow = this.add.image(HERO_X, GROUND_Y - 2, 'glow').setScale(1.75, 0.46).setAlpha(0.25).setDepth(9);
      this.heroRuneRing = this.add.image(HERO_X, GROUND_Y - 2, 'fx_ring').setScale(1.85, 0.5).setAlpha(0.3).setDepth(9);
      this.heroAura = this.add.image(HERO_X, GROUND_Y - 62, 'glow').setScale(2.1).setAlpha(0).setDepth(10);
      var initHeroId = IP.state.main;
      var initHeroKey = hasRealTex(this, 'real_hero_' + initHeroId) ? ('real_hero_' + initHeroId) : ('hero_' + initHeroId + '_0');
      this.hero = this.add.image(HERO_X, GROUND_Y, initHeroKey)
        .setOrigin(0.5, 1).setDepth(15);

      this.heroHpBg = this.add.rectangle(HERO_X, GROUND_Y + 16, 86, 9, 0x140a1e).setDepth(30);
      this.heroHpBar = this.add.rectangle(HERO_X - 41, GROUND_Y + 16, 82, 5, 0x3bd66b).setOrigin(0, 0.5).setDepth(31);
      this.heroCdBg = this.add.rectangle(HERO_X, GROUND_Y + 26, 86, 6, 0x140a1e).setDepth(30);
      this.heroCdBar = this.add.rectangle(HERO_X - 41, GROUND_Y + 26, 82, 3, 0x4c9dff).setOrigin(0, 0.5).setDepth(31);

      // Listen for hero swaps & stat upgrades
      var self = this;
      IP.Events.on('heroChanged', function () { self.syncHero(true); });
      IP.Events.on('heroStatsChanged', function () { self.syncHero(false); });
      IP.Events.on('levelup', function () {
        self.syncHero(false);
        IP.Audio.sfx('levelup');
        IP.AnimMgr.ringWave(self, self.hero.x, self.hero.y - 60, '#ffc93c', 4.5);
        IP.AnimMgr.groundShockwave(self, self.hero.x, GROUND_Y - 2, '#ffc93c', 4.2);
        IP.AnimMgr.damageText(self, self.hero.x, self.hero.y - 125, 'LEVEL UP!', '#ffc93c', true);
      });

      this.syncHero(true);
      this.beginWave(IP.state.wave || 1);
    },

    layoutBackground: function (zi) {
      var realKey = 'real_bg_' + zi;
      if (hasRealTex(this, realKey)) {
        this.usingRealBg = true;
        var rDim = getTexDim(this, realKey, 640, 360);
        this.bgSky
          .setTexture(realKey)
          .setSize(rDim.width, rDim.height)
          .setPosition(0, 0)
          .setScale(W / rDim.width, H / rDim.height)
          .setVisible(true);
        this.bgSky.tilePositionX = 0;
        this.bgMount.setVisible(false);
        this.bgMid.setVisible(false);
        this.bgNear.setVisible(false);
        this.bgGround.setVisible(false);
        return;
      }

      this.usingRealBg = false;
      var skyKey = 'bg' + zi + '_sky';
      var mountKey = 'bg' + zi + '_mount';
      var midKey = 'bg' + zi + '_mid';
      var nearKey = 'bg' + zi + '_near';
      var groundKey = 'bg' + zi + '_ground';

      var skyDim = getTexDim(this, skyKey, 240, 135);
      this.bgSky
        .setTexture(skyKey)
        .setSize(skyDim.width, skyDim.height)
        .setPosition(0, 0)
        .setScale(W / skyDim.width, H / skyDim.height)
        .setVisible(true);
      this.bgSky.tilePositionX = 0;

      var gDim = getTexDim(this, groundKey, 240, 40);
      var gScaleX = W / gDim.width;
      var groundTopY = Math.min(GROUND_Y - 16, H - gDim.height * gScaleX);
      var gScaleY = Math.max(gScaleX, (H - groundTopY) / gDim.height);
      this.bgGround.setVisible(true).setTexture(groundKey).setSize(gDim.width, gDim.height).setPosition(0, groundTopY).setScale(gScaleX, gScaleY);

      var nDim = getTexDim(this, nearKey, 240, 24);
      var nScale = W / nDim.width;
      this.bgNear.setVisible(true).setTexture(nearKey).setSize(nDim.width, nDim.height).setPosition(0, groundTopY + 18 - nDim.height * nScale).setScale(nScale);

      var midDim = getTexDim(this, midKey, 240, 64);
      var midScale = W / midDim.width;
      this.bgMid.setVisible(true).setTexture(midKey).setSize(midDim.width, midDim.height).setPosition(0, groundTopY + 24 - midDim.height * midScale).setScale(midScale);

      var mDim = getTexDim(this, mountKey, 240, 70);
      var mScale = W / mDim.width;
      this.bgMount.setVisible(true).setTexture(mountKey).setSize(mDim.width, mDim.height).setPosition(0, groundTopY + 28 - mDim.height * mScale).setScale(mScale);

      this.scrollUnitScale = gDim.width / 240;
    },

    setupAmbientParticles: function (zi) {
      for (var k = 0; k < this.ambientDots.length; k++) {
        if (this.ambientDots[k] && this.ambientDots[k].active) this.ambientDots[k].destroy();
      }
      this.ambientDots = [];

      var low = IP.AnimMgr.lowFx();
      var count = low ? 10 : 22;
      var dustPalette = [0xc8c0a8, 0x7d8a96, 0x9a523c];
      this.dustColor = dustPalette[zi % dustPalette.length];

      for (var i = 0; i < count; i++) {
        var dot;
        if (zi === 0) {
          // Twilight Forest: golden fireflies + falling leaves
          var isLeaf = (i % 5 >= 3);
          if (isLeaf) {
            var leafCols = [0x88d468, 0xd8a64a, 0xe07a44];
            dot = this.add.image(Math.random() * W, Math.random() * (GROUND_Y - 20), 'px4')
              .setTint(leafCols[i % leafCols.length])
              .setScale(1.45, 0.85)
              .setAlpha(0.5 + Math.random() * 0.35)
              .setDepth(6);
            dot._kind = 'leaf';
            dot._vx = -16 - Math.random() * 20;
            dot._vy = 14 + Math.random() * 18;
            dot._ph = Math.random() * Math.PI * 2;
            dot._baseA = dot.alpha;
          } else {
            dot = this.add.image(Math.random() * W, 70 + Math.random() * (GROUND_Y - 95), i % 3 === 0 ? 'fx_spark' : 'px4')
              .setTint(i % 2 === 0 ? 0xfff099 : 0xffd25a)
              .setScale(i % 3 === 0 ? 0.9 : 1.0)
              .setAlpha(0.35 + Math.random() * 0.45)
              .setDepth(6);
            dot._kind = 'firefly';
            dot._vx = -7 - Math.random() * 12;
            dot._baseY = dot.y;
            dot._ph = Math.random() * Math.PI * 2;
            dot._baseA = dot.alpha;
          }
        } else if (zi === 1) {
          // Cursed Graveyard: rising ghostly wisps
          var isOrb = (i % 3 === 0);
          dot = this.add.image(Math.random() * W, 80 + Math.random() * (GROUND_Y - 60), isOrb ? 'glow' : 'fx_spark')
            .setTint(i % 2 === 0 ? 0x8cf4ff : 0xb89cff)
            .setScale(isOrb ? (0.32 + Math.random() * 0.25) : (0.9 + Math.random() * 0.6))
            .setAlpha(0.25 + Math.random() * 0.4)
            .setDepth(6);
          dot._kind = 'wisp';
          dot._vx = -4 - Math.random() * 8;
          dot._vy = -12 - Math.random() * 16;
          dot._ph = Math.random() * Math.PI * 2;
          dot._baseA = dot.alpha;
        } else {
          // Volcanic Wastes: rising glowing embers
          var emberCols = [0xff5a1f, 0xff9a2b, 0xffd24a];
          dot = this.add.image(Math.random() * W, 90 + Math.random() * (H - 110), i % 4 === 0 ? 'fx_spark' : 'px4')
            .setTint(emberCols[i % emberCols.length])
            .setScale(i % 4 === 0 ? 1.0 : (0.8 + Math.random() * 0.7))
            .setAlpha(0.45 + Math.random() * 0.5)
            .setDepth(6);
          dot._kind = 'ember';
          dot._vx = -10 - Math.random() * 18;
          dot._vy = -26 - Math.random() * 34;
          dot._ph = Math.random() * Math.PI * 2;
          dot._baseA = dot.alpha;
        }
        this.ambientDots.push(dot);
      }
    },

    applyZone: function (zi) {
      if (this.zoneIdx === zi) return;
      this.zoneIdx = zi;
      this.layoutBackground(zi);
      this.setupAmbientParticles(zi);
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

      var realKey = 'real_hero_' + id;
      var texKey, heroTex, hScale;
      if (hasRealTex(this, realKey)) {
        this.heroIsReal = true;
        texKey = realKey;
        heroTex = getTexDim(this, texKey, 100, 120);
        hScale = 138 / heroTex.height;
      } else {
        this.heroIsReal = false;
        texKey = 'hero_' + id + '_0';
        heroTex = getTexDim(this, texKey, 30, 40);
        hScale = Math.max(2.5, Math.min(4.0, 132 / heroTex.height));
      }
      this.heroBaseScale = hScale;
      this.hero.setTexture(texKey).setScale(hScale).setFlipX(false).setAngle(0);
      this.heroShadow.setSize(Math.max(54, Math.round(this.hero.displayWidth * 0.62)), 15);

      var elCol = IP.AnimMgr.parseColor(IP.ELEMENTS[def.el].color, 0xffffff);
      this.heroAura.setTint(elCol);
      this.heroRuneGlow.setTint(elCol);
      this.heroRuneRing.setTint(elCol);
      var rarAlpha = { N: 0.22, R: 0.32, SR: 0.48, SSR: 0.66, UR: 0.84 };
      this.heroRuneAlpha = rarAlpha[def.rar] || 0.25;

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

    destroyMonsterStatusFx: function (m) {
      if (!m || !m.statusFx) return;
      if (m.statusFx.stunSparks) {
        m.statusFx.stunSparks.forEach(function (sp) { if (sp && sp.active) sp.destroy(); });
        m.statusFx.stunSparks = null;
      }
      if (m.statusFx.curseAura && m.statusFx.curseAura.active) {
        m.statusFx.curseAura.destroy();
      }
      m.statusFx.curseAura = null;
      if (m.statusFx.chargeAura && m.statusFx.chargeAura.active) {
        m.statusFx.chargeAura.destroy();
      }
      m.statusFx.chargeAura = null;
    },

    stopDangerPulse: function () {
      if (this.dangerTween) {
        this.dangerTween.stop();
        this.dangerTween = null;
      }
      if (this.dangerVignette) this.dangerVignette.setAlpha(0);
      if (this.dangerTop) this.dangerTop.setAlpha(0);
      if (this.dangerBot) this.dangerBot.setAlpha(0);
    },

    clearEntities: function () {
      var self = this;
      this.monsters.forEach(function (m) {
        self.destroyMonsterStatusFx(m);
        if (m.sprite && m.sprite.active) m.sprite.destroy();
        if (m.shadow && m.shadow.active) m.shadow.destroy();
        if (m.hpBg && m.hpBg.active) m.hpBg.destroy();
        if (m.hpBar && m.hpBar.active) m.hpBar.destroy();
        if (m.tag && m.tag.active) m.tag.destroy();
      });
      this.monsters = [];
      this.projectiles.forEach(function (p) { if (p.sprite && p.sprite.active) p.sprite.destroy(); });
      this.projectiles = [];
      this.activeBoss = null;
      IP.Events.emit('bossUpdate', null);
    },

    beginWave: function (waveNum) {
      this.clearEntities();
      this.stopDangerPulse();
      this.marching = false;
      this.heroAnimState = 'idle';
      this.hero.setAlpha(1).setAngle(0).setPosition(HERO_X, GROUND_Y).setScale(this.heroBaseScale || 1);
      this.heroShadow.setPosition(HERO_X, GROUND_Y - 2);
      this.heroRuneGlow.setPosition(HERO_X, GROUND_Y - 2);
      this.heroRuneRing.setPosition(HERO_X, GROUND_Y - 2);

      IP.WaveMgr.startWave(waveNum);
      this.applyZone(IP.WaveMgr.zoneIndex());

      if (IP.WaveMgr.state === 'boss_warning') {
        IP.Audio.sfx('warn');
        IP.Audio.music('boss');
        var bossIdx = Math.floor((waveNum / 10 - 1)) % IP.BOSS_CYCLE.length;
        var bossDef = IP.MONSTERS[IP.BOSS_CYCLE[bossIdx]];
        IP.Events.emit('bossWarning', { wave: waveNum, name: bossDef.name });

        // Red danger vignette pulse during Boss Warning
        this.dangerVignette.setAlpha(0);
        this.dangerTop.setAlpha(0);
        this.dangerBot.setAlpha(0);
        this.dangerTween = this.tweens.add({
          targets: [this.dangerVignette],
          alpha: 0.24,
          duration: 340,
          yoyo: true,
          repeat: 2,
          ease: 'Sine.easeInOut'
        });
        this.tweens.add({
          targets: [this.dangerTop, this.dangerBot],
          alpha: 0.65,
          duration: 340,
          yoyo: true,
          repeat: 2,
          ease: 'Sine.easeInOut'
        });

        var self = this;
        this.time.delayedCall(2100, function () {
          self.stopDangerPulse();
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
      var realKey = 'real_mon_' + type;
      var isReal = hasRealTex(this, realKey);
      var texKey = isReal ? realKey : ('mon_' + type + '_0');
      var monTex = getTexDim(this, texKey, isReal ? 120 : 28, isReal ? 120 : 28);

      // Normalize monster display height against actual texture height
      var targetH, mScale;
      if (isReal) {
        targetH = MON_HEIGHTS[type] || (data.boss ? 210 : (data.elite ? 152 : 110));
        mScale = targetH / monTex.height;
      } else {
        if (data.boss) {
          targetH = type === 'worldboss' ? 270 : 242;
        } else if (data.elite) {
          targetH = 148;
        } else if (type === 'slime') {
          targetH = 68;
        } else if (type === 'goblin' || type === 'flyer') {
          targetH = 92;
        } else if (type === 'skeleton' || type === 'undead') {
          targetH = 106;
        } else {
          targetH = Math.round(data.scale * 34);
        }
        mScale = Math.max(1.8, Math.min(data.boss ? 6.0 : 4.2, targetH / monTex.height));
      }

      var startX = data.boss ? W - 90 : (W + 60 + Math.random() * 40);
      var baseY = isFly ? GROUND_Y - 95 : GROUND_Y + (Math.random() * 10 - 5);
      // Real monster PNGs already face LEFT toward the hero; procedural sprites face right and need flipX
      var sprite = this.add.image(startX, baseY, texKey)
        .setOrigin(0.5, 1).setScale(mScale).setFlipX(!isReal).setDepth(data.boss ? 18 : 14);
      var shW = Math.max(46, Math.round(sprite.displayWidth * 0.62));
      var shadow = this.add.ellipse(startX, GROUND_Y - 2, shW, data.boss ? 26 : 15, 0x000000, 0.42).setDepth(8);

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
        baseY: baseY, baseScale: mScale, isReal: isReal,
        animClock: 0, frame: 0, atkAnim: 0, atkCount: 0, hoverPh: Math.random() * 6,
        _flashing: false, charging: false, entering: false,
        statusFx: { stunSparks: null, curseAura: null, chargeAura: null, fxClock: 0 }
      });
      this.monsters.push(ent);

      if (ent.boss) {
        this.activeBoss = ent;
        IP.Events.emit('bossUpdate', { name: ent.name, hp: ent.hp, maxHp: ent.maxHp, el: ent.el, wave: IP.WaveMgr.wave });
        // Boss dramatic stomp-in entrance
        ent.entering = true;
        sprite.setAlpha(0).setY(baseY - 120);
        shadow.setScale(0.35).setAlpha(0.15);
        var self = this;
        this.tweens.add({
          targets: sprite,
          alpha: 1,
          y: baseY,
          duration: 380,
          ease: 'Quad.easeIn',
          onComplete: function () {
            ent.entering = false;
            if (!sprite || !sprite.active || ent.dead) return;
            IP.AnimMgr.groundShockwave(self, sprite.x, GROUND_Y - 2, '#ff3b4e', 6.4);
            IP.AnimMgr.dustPuff(self, sprite.x, GROUND_Y - 2, 12, 0, self.dustColor);
            IP.AnimMgr.shake(self, 340, 0.015);
          }
        });
        this.tweens.add({
          targets: shadow,
          scaleX: 1,
          scaleY: 1,
          alpha: 0.45,
          duration: 380,
          ease: 'Quad.easeIn'
        });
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
      if (!this.heroIsReal) {
        this.hero.setTexture('hero_' + def.id + '_2');
      }
      IP.Audio.sfx('atk');

      var bs = this.heroBaseScale || 1;
      if (role.range === 'ranged') {
        if (this.heroIsReal) {
          this.tweens.add({
            targets: this.hero,
            x: HERO_X + 10,
            angle: 6,
            scaleX: bs * 1.09,
            scaleY: bs * 0.95,
            duration: 95,
            yoyo: true,
            ease: 'Quad.easeOut'
          });
        }
        var tex = def.look.weapon === 'bow' ? 'fx_arrow' : (def.el === 'Fire' ? 'fx_fire' : 'fx_orb');
        var tint = tex === 'fx_orb' ? IP.AnimMgr.parseColor(IP.ELEMENTS[def.el].color, 0xffffff) : 0xffffff;
        this.spawnProjectile({
          fromHero: true, x: this.hero.x + 36, y: this.hero.y - this.hero.displayHeight * 0.5, target: target,
          speed: 640, tex: tex, tint: tint, scale: tex === 'fx_arrow' ? 2.8 : 2.6, mult: 1.0, isSkill: false
        });
      } else {
        // Melee lunge with forward lean, scaleX stretch, and grounded dust puff
        IP.AnimMgr.dustPuff(this, this.hero.x - 6, GROUND_Y - 2, 5, -1, this.dustColor);
        if (this.heroIsReal) {
          this.tweens.add({
            targets: this.hero,
            x: HERO_X + 30,
            angle: 8,
            scaleX: bs * 1.12,
            scaleY: bs * 0.94,
            duration: 95,
            yoyo: true,
            ease: 'Quad.easeOut'
          });
        } else {
          this.tweens.add({
            targets: this.hero, x: HERO_X + 26, duration: 90, yoyo: true, ease: 'Quad.easeOut'
          });
        }
        this.applyHeroDamage(target, 1.0, false);
        IP.AnimMgr.slash(this, target.sprite.x - 18, target.sprite.y - target.sprite.displayHeight * 0.5, IP.ELEMENTS[def.el].color, 2.5);
      }
    },

    playSkillVisuals: function (def, sk, targets, elCol) {
      var self = this;
      var low = IP.AnimMgr.lowFx();
      var tint = IP.AnimMgr.parseColor(elCol, 0xffc93c);
      var weapon = def.look && def.look.weapon;

      if (weapon === 'bow' && sk.type === 'aoe') {
        // Arrow Rain volley streaking down from sky
        var volleys = low ? 7 : 14;
        for (var a = 0; a < volleys; a++) {
          (function (idx) {
            self.time.delayedCall(idx * 26, function () {
              var tgt = targets[idx % targets.length];
              var tx = tgt && tgt.sprite && tgt.sprite.active ? tgt.sprite.x + (Math.random() - 0.5) * 60 : (HERO_X + 220 + Math.random() * 440);
              var ty = GROUND_Y - 8;
              var arr = self.add.image(tx - 150, -30 - Math.random() * 60, 'fx_arrow')
                .setTint(tint).setScale(2.6).setAngle(64).setDepth(44);
              self.tweens.add({
                targets: arr, x: tx, y: ty, duration: 210, ease: 'Quad.easeIn',
                onComplete: function () {
                  if (arr && arr.active) arr.destroy();
                  IP.AnimMgr.pixelBurst(self, tx, ty, elCol, 4);
                }
              });
            });
          })(a);
        }
      } else if (def.el === 'Fire' && (sk.type === 'aoe' || sk.type === 'burst')) {
        // Falling flaming meteors
        targets.forEach(function (m, idx) {
          self.time.delayedCall(idx * 55, function () {
            if (!m || !m.sprite || !m.sprite.active) return;
            var tx = m.sprite.x, ty = m.sprite.y - m.sprite.displayHeight * 0.35;
            var met = self.add.image(tx - 160, -40, 'fx_fire').setScale(3.6).setAngle(45).setDepth(45);
            var mGlow = self.add.image(tx - 160, -40, 'glow').setTint(0xff6a2b).setScale(1.8).setAlpha(0.75).setDepth(44);
            self.tweens.add({
              targets: [met, mGlow], x: tx, y: ty, duration: 240, ease: 'Quad.easeIn',
              onComplete: function () {
                if (met && met.active) met.destroy();
                if (mGlow && mGlow.active) mGlow.destroy();
                IP.AnimMgr.groundShockwave(self, tx, GROUND_Y - 2, '#ff6a2b', 4.4);
                IP.AnimMgr.pixelBurst(self, tx, ty, '#ff9a2b', low ? 6 : 12);
              }
            });
          });
        });
      } else if ((def.el === 'Light' || def.el === 'Wind') && sk.type === 'aoe') {
        // Vertical glowing lightning / divine light pillars
        targets.forEach(function (m, idx) {
          self.time.delayedCall(idx * 45, function () {
            if (!m || !m.sprite || !m.sprite.active) return;
            var tx = m.sprite.x;
            var beam = self.add.rectangle(tx, GROUND_Y / 2, 26, GROUND_Y + 40, tint, 0.85).setDepth(44);
            var core = self.add.rectangle(tx, GROUND_Y / 2, 10, GROUND_Y + 40, 0xffffff, 0.95).setDepth(45);
            IP.AnimMgr.groundShockwave(self, tx, GROUND_Y - 2, elCol, 4.2);
            self.tweens.add({
              targets: [beam, core], scaleX: 0.1, alpha: 0, duration: 300, ease: 'Cubic.easeOut',
              onComplete: function () {
                if (beam && beam.active) beam.destroy();
                if (core && core.active) core.destroy();
              }
            });
          });
        });
      } else if (def.el === 'Water' && sk.type === 'aoe') {
        // Swirling blizzard ice shards across battlefield
        var shards = low ? 8 : 16;
        for (var s = 0; s < shards; s++) {
          (function (idx) {
            var sx = HERO_X + 120 + Math.random() * (W - HERO_X - 160);
            var sy = 40 + Math.random() * 140;
            var sh = self.add.image(sx + 100, sy - 60, idx % 2 === 0 ? 'fx_spark' : 'px4')
              .setTint(idx % 2 === 0 ? 0xd8f8ff : 0x38b6ff)
              .setScale(idx % 2 === 0 ? 2.0 : 1.6).setDepth(45);
            self.tweens.add({
              targets: sh, x: sx - 80, y: GROUND_Y - 12, angle: 180, alpha: 0,
              duration: 320 + Math.random() * 180, delay: idx * 18, ease: 'Quad.easeIn',
              onComplete: function () { if (sh && sh.active) sh.destroy(); }
            });
          })(s);
        }
      }
    },

    heroUseSkill: function (target) {
      if (!target || target.dead) return;
      var def = this.heroDef;
      var sk = def.skill;
      this.heroSkillCd = this.heroSkillMaxCd;
      this.heroAnimState = 'skill';
      this.heroAnimTimer = 0.48;
      if (!this.heroIsReal) {
        this.hero.setTexture('hero_' + def.id + '_3');
      }
      IP.Audio.sfx('skill');

      var elCol = IP.ELEMENTS[def.el].color;

      // Dramatic hop + radiant elemental aura + tilt for real hero sprite
      if (this.heroIsReal) {
        var bs = this.heroBaseScale || 1;
        this.tweens.add({
          targets: this.hero,
          y: GROUND_Y - 26,
          angle: -6,
          scaleX: bs * 0.93,
          scaleY: bs * 1.1,
          duration: 185,
          yoyo: true,
          ease: 'Quad.easeOut'
        });
      }

      // Dramatic skill cast vignette flash + radial burst + dual ring wave + banner
      this.skillVignette.setAlpha(0.35);
      this.tweens.add({ targets: this.skillVignette, alpha: 0, duration: 380, ease: 'Quad.easeOut' });

      this.heroAura.setPosition(this.hero.x, this.hero.y - 62).setAlpha(0.95).setScale(1.8);
      this.tweens.add({
        targets: this.heroAura, alpha: 0, scale: 3.6, duration: 420, ease: 'Cubic.easeOut',
        onComplete: function (tw, tg) { if (tg[0] && tg[0].active) tg[0].setScale(2.1); }
      });
      IP.AnimMgr.ringWave(this, this.hero.x, this.hero.y - 58, elCol, 4.4);
      IP.AnimMgr.ringWave(this, this.hero.x, this.hero.y - 58, '#ffd23c', 2.8);
      IP.AnimMgr.groundShockwave(this, this.hero.x, GROUND_Y - 2, elCol, 4.4);
      IP.AnimMgr.groundShockwave(this, this.hero.x, GROUND_Y - 2, '#ffd23c', 3.0);
      IP.AnimMgr.pixelBurst(this, this.hero.x, this.hero.y - 58, elCol, 14);
      IP.AnimMgr.skillBanner(this, Math.max(170, this.hero.x + 56), this.hero.y - this.hero.displayHeight - 24, sk.name, elCol);
      IP.AnimMgr.shake(this, 200, 0.009);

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
        this.playSkillVisuals(def, sk, targets, elCol);
        targets.forEach(function (m) {
          IP.AnimMgr.ringWave(self, m.sprite.x, m.sprite.y - m.sprite.displayHeight * 0.5, elCol, 3.2);
          self.applyHeroDamage(m, sk.mult, true, sk.status);
        });
      } else if (sk.type === 'multi') {
        var hits = sk.hits || 3;
        var isBow = def.look && def.look.weapon === 'bow';
        for (var i = 0; i < hits; i++) {
          (function (idx) {
            self.time.delayedCall(idx * 85, function () {
              var t = target && !target.dead ? target : self.findNearestMonster();
              if (!t || t.dead) return;
              if (isBow) {
                self.spawnProjectile({
                  fromHero: true, x: self.hero.x + 36, y: self.hero.y - self.hero.displayHeight * 0.5 + (idx % 2 ? -8 : 8),
                  target: t, speed: 780, tex: 'fx_arrow', tint: IP.AnimMgr.parseColor(elCol, 0xffffff),
                  scale: 3.0, mult: sk.mult, isSkill: true, forcedStatus: sk.status
                });
              } else {
                IP.AnimMgr.slash(self, t.sprite.x - 10 + (idx % 2 ? 14 : -14), t.sprite.y - t.sprite.displayHeight * 0.5, elCol, 2.4);
                self.applyHeroDamage(t, sk.mult, true, sk.status);
              }
            });
          })(i);
        }
      } else {
        // burst
        this.playSkillVisuals(def, sk, [target], elCol);
        IP.AnimMgr.ringWave(this, target.sprite.x, target.sprite.y - target.sprite.displayHeight * 0.5, elCol, 3.8);
        IP.AnimMgr.slash(this, target.sprite.x - 14, target.sprite.y - target.sprite.displayHeight * 0.5, elCol, 3.5);
        this.applyHeroDamage(target, sk.mult, true, sk.status);
      }
      this.updateHeroBars();
    },

    applyHeroDamage: function (mon, mult, isSkill, forcedStatus) {
      if (!mon || mon.dead) return;
      var res = IP.DamageMgr.calcHeroHit(this.heroStats, this.heroDef.el, mon, mult, isSkill);
      if (mon.status.curse > 0) res.dmg = Math.round(res.dmg * 1.2);
      mon.hp = Math.max(0, mon.hp - res.dmg);

      IP.AnimMgr.hitFlash(this, mon.sprite, mon);
      var tx = mon.sprite.x, ty = mon.sprite.y - mon.sprite.displayHeight * 0.85;
      var col = res.crit ? '#ffc93c' : (res.elAdvantage ? '#7affff' : '#ffffff');
      IP.AnimMgr.damageText(this, tx, ty, (res.crit ? 'CRIT ' : '') + res.dmg, col, res.crit || isSkill, res.crit);
      IP.AnimMgr.pixelBurst(this, tx, ty + 20, IP.ELEMENTS[this.heroDef.el].color, res.crit ? 12 : 6);
      if (res.crit) IP.AnimMgr.shake(this, 110, 0.006);
      IP.Audio.sfx('hit');

      // Elemental proc / skill status
      var st = forcedStatus || (res.proc ? res.proc.toLowerCase() : null);
      if (st === 'burn') { mon.status.burn = 4; IP.AnimMgr.damageText(this, tx, ty - 22, 'BURN', '#ff6a2b', false); }
      else if (st === 'chill' || st === 'slow') { mon.status.slow = 3.5; IP.AnimMgr.damageText(this, tx, ty - 22, 'CHILL', '#38b6ff', false); }
      else if (st === 'stun' && !mon.boss) { mon.status.stun = 1.6; IP.AnimMgr.damageText(this, tx, ty - 22, 'STUN', '#ffe27a', false); }
      else if (st === 'curse') { mon.status.curse = 4; IP.AnimMgr.damageText(this, tx, ty - 22, 'CURSE', '#c07aff', false); }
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
      mon.charging = false;
      this.destroyMonsterStatusFx(mon);
      IP.Audio.sfx('mDie');
      var mx = mon.sprite.x, my = mon.sprite.y - mon.sprite.displayHeight * 0.5;
      IP.AnimMgr.pixelBurst(this, mx, my, mon.boss ? '#ffc93c' : '#d8dde6', mon.boss ? 28 : 12);
      if (mon.boss) {
        IP.AnimMgr.groundShockwave(this, mx, GROUND_Y - 2, '#ffc93c', 6.5);
        IP.AnimMgr.shake(this, 420, 0.015);
        IP.Events.emit('bossUpdate', null);
      }

      // Death animation
      var s = mon.sprite, sh = mon.shadow, hb = mon.hpBg, hbr = mon.hpBar, tg = mon.tag;
      if (hb && hb.active) hb.destroy();
      if (hbr && hbr.active) hbr.destroy();
      if (tg && tg.active) tg.destroy();
      this.tweens.add({
        targets: [s, sh], alpha: 0, y: '+=16', angle: 28, duration: 360, ease: 'Quad.easeIn',
        onComplete: function () {
          if (s && s.active) s.destroy();
          if (sh && sh.active) sh.destroy();
        }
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
      if (!this.heroIsReal) {
        this.hero.setTexture('hero_' + this.heroDef.id + '_3');
      }

      // Heal hero between waves
      var heal = Math.round(this.heroMaxHp * IP.CFG.battle.healOnClear);
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + heal);
      this.updateHeroBars();

      // Joyful victory bounces (hops cleanly upward from GROUND_Y)
      IP.AnimMgr.dustPuff(this, this.hero.x, GROUND_Y - 2, 6, 0, this.dustColor);
      var bs = this.heroBaseScale || 1;
      if (this.heroIsReal) {
        this.tweens.add({
          targets: this.hero,
          y: GROUND_Y - 26,
          scaleY: bs * 1.08,
          scaleX: bs * 0.95,
          duration: 195,
          yoyo: true,
          repeat: 2,
          ease: 'Quad.easeOut'
        });
      } else {
        this.tweens.add({ targets: this.hero, y: GROUND_Y - 24, duration: 200, yoyo: true, repeat: 2, ease: 'Quad.easeOut' });
      }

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
      if (mon.dead || mon.charging || this.heroAnimState === 'dead') return;
      mon.atkCount++;
      var isBossSpecial = mon.boss && (mon.atkCount % 3 === 0);

      if (isBossSpecial) {
        // Dramatic glowing charge-up before Boss Special Attack
        mon.charging = true;
        mon.atkAnim = 0.65;
        var cx = mon.sprite.x - 28;
        var cy = mon.sprite.y - mon.sprite.displayHeight * 0.55;
        IP.AnimMgr.skillBanner(this, Math.min(W - 140, mon.sprite.x - 20), mon.sprite.y - mon.sprite.displayHeight - 30, 'BOSS SKILL!', '#ff3b4e');
        IP.AnimMgr.shake(this, 260, 0.007);

        var chargeAura = this.add.image(cx, cy, 'glow').setTint(0xff3b4e).setScale(0.6).setAlpha(0.85).setDepth(34);
        mon.statusFx.chargeAura = chargeAura;
        this.tweens.add({
          targets: chargeAura, scale: 3.4, alpha: 0.95, duration: 420, ease: 'Quad.easeIn'
        });
        if (!IP.AnimMgr.lowFx()) {
          for (var c = 0; c < 8; c++) {
            var ang = (Math.PI * 2 * c) / 8;
            var sp = this.add.image(cx + Math.cos(ang) * 70, cy + Math.sin(ang) * 70, 'fx_spark')
              .setTint(c % 2 === 0 ? 0xff3b4e : 0xffc93c).setScale(1.6).setDepth(35);
            this.tweens.add({
              targets: sp, x: cx, y: cy, scale: 0.4, alpha: 0, duration: 380, ease: 'Quad.easeIn',
              onComplete: function (tw, tg) { if (tg[0] && tg[0].active) tg[0].destroy(); }
            });
          }
        }

        var self = this;
        this.time.delayedCall(430, function () {
          if (mon.statusFx && mon.statusFx.chargeAura && mon.statusFx.chargeAura.active) {
            mon.statusFx.chargeAura.destroy();
            mon.statusFx.chargeAura = null;
          }
          mon.charging = false;
          if (mon.dead || self.heroAnimState === 'dead' || IP.WaveMgr.state !== 'fighting') return;
          if (!mon.isReal) {
            mon.sprite.setTexture('mon_' + mon.type + '_2');
          } else {
            var mbs = mon.baseScale || 1;
            self.tweens.add({
              targets: mon.sprite,
              x: mon.sprite.x - 16,
              angle: -10,
              scaleX: mbs * 1.12,
              scaleY: mbs * 0.92,
              duration: 120,
              yoyo: true,
              ease: 'Quad.easeOut'
            });
          }
          IP.Audio.sfx('boss');
          IP.AnimMgr.ringWave(self, cx, cy, '#ff3b4e', 4.6);
          IP.AnimMgr.groundShockwave(self, mon.sprite.x, GROUND_Y - 2, '#ff3b4e', 5.2);
          IP.AnimMgr.shake(self, 240, 0.012);
          self.spawnProjectile({
            fromHero: false, x: cx, y: cy, target: null, speed: 440,
            tex: mon.type === 'worldboss' ? 'fx_fire' : 'fx_orb',
            tint: 0xff3b4e, scale: 4.0, mon: mon, mult: 1.5
          });
        });
        return;
      }

      mon.atkAnim = 0.28;
      if (!mon.isReal) {
        mon.sprite.setTexture('mon_' + mon.type + '_2');
      }
      IP.Audio.sfx('mAtk');

      var bsMon = mon.baseScale || 1;
      if (mon.ai === 'ranged' || mon.ai === 'flyer') {
        if (mon.isReal) {
          this.tweens.add({
            targets: mon.sprite,
            angle: -10,
            scaleX: bsMon * 1.1,
            scaleY: bsMon * 0.95,
            duration: 100,
            yoyo: true,
            ease: 'Quad.easeOut'
          });
        }
        this.spawnProjectile({
          fromHero: false, x: mon.sprite.x - 28, y: mon.sprite.y - mon.sprite.displayHeight * 0.55,
          target: null, speed: 360,
          tex: mon.type === 'worldboss' || mon.type === 'demon' ? 'fx_fire' : 'fx_orb',
          tint: mon.boss ? 0xff3b4e : 0xb46cff, scale: 2.4,
          mon: mon, mult: 1.0
        });
      } else {
        if (mon.boss) {
          IP.AnimMgr.dustPuff(this, mon.sprite.x - 24, GROUND_Y - 2, 8, -1, this.dustColor);
          IP.AnimMgr.groundShockwave(this, mon.sprite.x - 24, GROUND_Y - 2, '#ff6a2b', 4.0);
        }
        if (mon.isReal) {
          this.tweens.add({
            targets: mon.sprite,
            x: mon.sprite.x - 22,
            angle: -10,
            scaleX: bsMon * 1.12,
            scaleY: bsMon * 0.93,
            duration: 95,
            yoyo: true,
            ease: 'Quad.easeOut'
          });
        } else {
          this.tweens.add({ targets: mon.sprite, x: mon.sprite.x - 18, duration: 90, yoyo: true });
        }
        this.damageHero(mon, 1.0);
      }
    },

    damageHero: function (mon, mult) {
      if (this.heroAnimState === 'dead' || IP.WaveMgr.state !== 'fighting') return;
      var res = IP.DamageMgr.calcMonsterHit(mon, this.heroStats, this.heroDef.el);
      var dmg = Math.max(1, Math.round(res.dmg * (mult || 1)));
      this.heroHp = Math.max(0, this.heroHp - dmg);
      IP.AnimMgr.hitFlash(this, this.hero);
      if (this.heroIsReal && this.heroHp > 0 && this.heroAnimState !== 'skill') {
        this.tweens.add({
          targets: this.hero,
          x: HERO_X - 10,
          angle: -6,
          duration: 75,
          yoyo: true,
          ease: 'Quad.easeOut'
        });
      }
      IP.AnimMgr.damageText(this, this.hero.x, this.hero.y - 100, '-' + dmg, '#ff5a6e', mult > 1);
      if (mult > 1) IP.AnimMgr.shake(this, 160, 0.009);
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

      // Retry same wave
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

    updateMonsterStatusVisuals: function (m, time, dt) {
      var low = IP.AnimMgr.lowFx();
      var sx = m.sprite.x;
      var sy = m.sprite.y;
      var sh = m.sprite.displayHeight;

      // Tint priority: hit flash -> burn flicker -> chill -> curse -> clear
      if (!m._flashing) {
        if (m.status.burn > 0) {
          m.sprite.setTint((Math.floor(time / 110) % 2 === 0) ? 0xff8a3b : 0xffc680);
        } else if (m.status.slow > 0) {
          m.sprite.setTint(0x76d8ff);
        } else if (m.status.curse > 0) {
          m.sprite.setTint(0xc890ff);
        } else {
          m.sprite.clearTint();
        }
      }

      // Orbiting golden stun sparks above head
      if (m.status.stun > 0) {
        if (!m.statusFx.stunSparks) {
          m.statusFx.stunSparks = [
            this.add.image(sx, sy - sh - 6, 'fx_spark').setTint(0xffe27a).setScale(1.4).setDepth(32),
            this.add.image(sx, sy - sh - 6, 'fx_spark').setTint(0xffffff).setScale(1.1).setDepth(32)
          ];
        }
        for (var k = 0; k < m.statusFx.stunSparks.length; k++) {
          var ang = time / 170 + k * Math.PI;
          m.statusFx.stunSparks[k].setPosition(sx + Math.cos(ang) * 18, sy - sh - 4 + Math.sin(ang) * 5);
        }
      } else if (m.statusFx.stunSparks) {
        m.statusFx.stunSparks.forEach(function (sp) { if (sp && sp.active) sp.destroy(); });
        m.statusFx.stunSparks = null;
      }

      // Pulsing purple curse aura
      if (m.status.curse > 0) {
        if (!m.statusFx.curseAura) {
          m.statusFx.curseAura = this.add.image(sx, sy - sh * 0.48, 'glow')
            .setTint(0x903cff).setScale(Math.max(1.2, sh / 52)).setAlpha(0.42).setDepth(m.sprite.depth - 1);
        }
        m.statusFx.curseAura.setPosition(sx, sy - sh * 0.48);
        m.statusFx.curseAura.setAlpha(0.32 + Math.sin(time / 180) * 0.18);
      } else if (m.statusFx.curseAura) {
        if (m.statusFx.curseAura.active) m.statusFx.curseAura.destroy();
        m.statusFx.curseAura = null;
      }

      // Periodic tiny burn embers / chill crystals (skipped in lowfx)
      if (!low && (m.status.burn > 0 || m.status.slow > 0)) {
        m.statusFx.fxClock += dt;
        if (m.statusFx.fxClock >= 0.25) {
          m.statusFx.fxClock = 0;
          if (m.status.burn > 0) {
            var em = this.add.image(sx + (Math.random() - 0.5) * 28, sy - sh * (0.2 + Math.random() * 0.5), 'px4')
              .setTint(Math.random() < 0.5 ? 0xff6a2b : 0xffd24a).setScale(0.9).setDepth(24);
            this.tweens.add({
              targets: em, y: em.y - 24, alpha: 0, scale: 0.2, duration: 360, ease: 'Quad.easeOut',
              onComplete: function () { if (em && em.active) em.destroy(); }
            });
          } else if (m.status.slow > 0) {
            var fr = this.add.image(sx + (Math.random() - 0.5) * 28, sy - sh * (0.35 + Math.random() * 0.45), 'px4')
              .setTint(0x9eeeff).setScale(0.85).setDepth(24);
            this.tweens.add({
              targets: fr, y: fr.y + 18, alpha: 0, duration: 380, ease: 'Quad.easeIn',
              onComplete: function () { if (fr && fr.active) fr.destroy(); }
            });
          }
        }
      }
    },

    update: function (time, delta) {
      var dt = Math.min(0.05, delta / 1000) * (this.speed || 1);

      // Optional FPS display
      this.fpsClock += dt;
      if (this.fpsClock >= 0.4) {
        this.fpsClock = 0;
        if (IP.state && IP.state.settings && IP.state.settings.fps) {
          IP.Events.emit('fps', Math.round(this.game.loop.actualFps));
        }
      }

      if (this.paused) return;

      // Background scrolling (real 16-bit BG drift on march vs procedural parallax)
      if (this.usingRealBg) {
        if (this.marching) {
          this.bgSky.tilePositionX += 42 * dt;
        }
      } else {
        var scrollSpd = (this.marching ? 1.0 : 0.08) * this.scrollUnitScale;
        this.bgMount.tilePositionX += 6 * dt * scrollSpd;
        this.bgMid.tilePositionX += 16 * dt * scrollSpd;
        this.bgNear.tilePositionX += 34 * dt * scrollSpd;
        this.bgGround.tilePositionX += 64 * dt * scrollSpd;
      }

      // Zone-specific ambient particles
      var marchBoost = this.marching ? 2.6 : 1;
      for (var d = 0; d < this.ambientDots.length; d++) {
        var dot = this.ambientDots[d];
        if (!dot || !dot.active) continue;
        if (dot._kind === 'firefly') {
          dot.x += dot._vx * dt * marchBoost;
          dot.y = dot._baseY + Math.sin(time / 650 + dot._ph) * 10;
          dot.setAlpha(Math.max(0.12, dot._baseA + Math.sin(time / 340 + dot._ph) * 0.25));
          if (dot.x < -12) dot.x = W + 12;
        } else if (dot._kind === 'leaf') {
          dot.x += (dot._vx * marchBoost + Math.sin(time / 480 + dot._ph) * 12) * dt;
          dot.y += dot._vy * dt;
          dot.angle = Math.sin(time / 320 + dot._ph) * 28;
          if (dot.y > GROUND_Y + 6 || dot.x < -12) {
            dot.x = Math.random() * (W + 120);
            dot.y = -10;
          }
        } else if (dot._kind === 'wisp') {
          dot.x += (dot._vx * marchBoost + Math.sin(time / 550 + dot._ph) * 16) * dt;
          dot.y += dot._vy * dt;
          dot.setAlpha(Math.max(0.08, dot._baseA + Math.sin(time / 420 + dot._ph) * 0.2));
          if (dot.y < 30 || dot.x < -20) {
            dot.x = Math.random() * W;
            dot.y = GROUND_Y + 10;
          }
        } else {
          // ember
          dot.x += (dot._vx * marchBoost + Math.sin(time / 240 + dot._ph) * 20) * dt;
          dot.y += dot._vy * dt;
          dot.setAlpha(Math.max(0.15, dot._baseA * (0.65 + 0.35 * Math.sin(time / 160 + dot._ph))));
          if (dot.y < 20 || dot.x < -12) {
            dot.x = Math.random() * (W + 80);
            dot.y = GROUND_Y + 30 + Math.random() * 60;
          }
        }
      }

      // Hero ground rune aura soft pulse & shadow sync
      var pulse = Math.sin(time / 420);
      this.heroShadow.x = this.hero.x;
      this.heroRuneGlow.setPosition(this.hero.x, GROUND_Y - 2)
        .setAlpha(this.heroRuneAlpha * (0.65 + 0.25 * pulse))
        .setScale(1.75 + 0.14 * pulse, 0.46 + 0.04 * pulse);
      this.heroRuneRing.setPosition(this.hero.x, GROUND_Y - 2)
        .setAlpha(this.heroRuneAlpha * (0.75 + 0.25 * pulse))
        .setScale(1.85 + 0.12 * pulse, 0.5 + 0.03 * pulse);

      // Marching footstep dust
      if (this.marching && !IP.AnimMgr.lowFx()) {
        this.marchDustClock += dt;
        if (this.marchDustClock >= 0.24) {
          this.marchDustClock = 0;
          IP.AnimMgr.dustPuff(this, this.hero.x - 10, GROUND_Y - 2, 2, -1, this.dustColor);
        }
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
          if (this.heroIsReal) {
            var bs = this.heroBaseScale || 1;
            var breath = Math.sin(time / 320);
            this.hero.setScale(bs * (1 - breath * 0.014), bs * (1 + breath * 0.03));
            if (this.marching) {
              this.hero.y = GROUND_Y - Math.abs(Math.sin(time / 120)) * 7;
              this.hero.angle = Math.sin(time / 120) * 2.5;
            } else {
              this.hero.y = GROUND_Y;
              this.hero.angle = 0;
            }
          } else {
            this.heroIdleClock += dt * (this.marching ? 2.6 : 1);
            if (this.heroIdleClock >= 0.34) {
              this.heroIdleClock = 0;
              this.heroIdleFrame = 1 - this.heroIdleFrame;
              this.hero.setTexture('hero_' + this.heroDef.id + '_' + this.heroIdleFrame);
            }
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
            if (m.boss) IP.Events.emit('bossUpdate', { name: m.name, hp: m.hp, maxHp: m.maxHp, el: m.el, wave: IP.WaveMgr.wave });
            if (m.hp <= 0) { this.killMonster(m); continue; }
          }
        }
        if (m.status.slow > 0) m.status.slow -= dt;
        if (m.status.curse > 0) m.status.curse -= dt;

        this.updateMonsterStatusVisuals(m, time, dt);

        if (m.status.stun > 0) { m.status.stun -= dt; continue; }
        if (m.entering) continue;

        var slowMult = m.status.slow > 0 ? 0.55 : 1;
        var stopX = HERO_X + m.stop;
        var walking = false;
        if (!m.charging) {
          if (m.sprite.x > stopX) {
            m.sprite.x -= m.spd * slowMult * dt;
            walking = true;
          } else {
            m.atkTimer -= dt * slowMult;
            if (m.atkTimer <= 0) {
              m.atkTimer = m.cd;
              this.monsterAttack(m);
            }
          }
        }

        // Hover / walk hop / slime squash-and-stretch
        var yy;
        if (m.ai === 'flyer') {
          yy = m.baseY + Math.sin(time / 220 + m.hoverPh) * 14;
        } else if (m.isReal && walking) {
          yy = m.baseY - Math.abs(Math.sin(time / 135 + m.hoverPh)) * (m.boss ? 4 : 6);
        } else {
          yy = m.baseY;
        }
        m.sprite.y = yy;
        m.shadow.x = m.sprite.x;
        m.hpBg.setPosition(m.sprite.x, yy - m.sprite.displayHeight - 10);
        m.hpBar.setPosition(m.sprite.x - m.bw / 2, yy - m.sprite.displayHeight - 10);
        if (m.tag) m.tag.setPosition(m.sprite.x, yy - m.sprite.displayHeight - 24);

        if (m.atkAnim > 0) {
          m.atkAnim -= dt;
        } else if (m.isReal) {
          var mbs = m.baseScale || 1;
          m.sprite.angle = 0;
          if (m.type === 'slime') {
            var sq = Math.sin(time / (walking ? 135 : 240) + m.hoverPh);
            m.sprite.setScale(mbs * (1 - sq * (walking ? 0.12 : 0.08)), mbs * (1 + sq * (walking ? 0.14 : 0.09)));
          } else if (m.ai === 'flyer') {
            var fl = Math.sin(time / 180 + m.hoverPh);
            m.sprite.setScale(mbs * (1 + fl * 0.04), mbs * (1 - fl * 0.04));
          } else {
            var br = Math.sin(time / (walking ? 200 : 340) + m.hoverPh);
            m.sprite.setScale(mbs * (1 - br * 0.015), mbs * (1 + br * 0.03));
          }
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
            if (pr.target && !pr.target.dead) this.applyHeroDamage(pr.target, pr.mult, pr.isSkill, pr.forcedStatus);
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

      this.bg = this.add.image(W / 2, H / 2, 'gbg_fantasy').setDepth(0);
      this.setBg('gbg_fantasy');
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
      this.chest = this.add.image(W / 2, H / 2 + 26, 'chest_0').setDepth(10);
      this.setChestFrame(0);

      this.urBanner = this.add.text(W / 2, 118, 'ULTRA RARE', {
        fontFamily: '"Press Start 2P", monospace', fontSize: '32px', color: '#ffd23c',
        stroke: '#5a0018', strokeThickness: 8
      }).setOrigin(0.5).setAlpha(0).setDepth(35);
      this.urName = this.add.text(W / 2, 166, '', {
        fontFamily: '"Press Start 2P", monospace', fontSize: '18px', color: '#ffffff',
        stroke: '#140a1e', strokeThickness: 6
      }).setOrigin(0.5).setAlpha(0).setDepth(35);
    },

    setBg: function (key) {
      var realKey = 'real_' + key;
      var useKey = hasRealTex(this, realKey) ? realKey : key;
      var dim = getTexDim(this, useKey, 240, 135);
      this.bg.setTexture(useKey).setScale(W / dim.width, H / dim.height).clearTint();
    },

    setChestFrame: function (state) {
      var realKey = state === 0 ? 'real_chest_0' : 'real_chest_1';
      var useKey = hasRealTex(this, realKey) ? realKey : ('chest_' + state);
      var dim = getTexDim(this, useKey, 56, 50);
      var scale = 220 / dim.height;
      this.chest.setTexture(useKey).setScale(scale);
    },

    resetChest: function () {
      this.timers.forEach(function (t) { if (t) t.remove(false); });
      this.timers = [];
      this.tempObjs.forEach(function (o) { if (o && o.active) o.destroy(); });
      this.tempObjs = [];
      this.tweens.killAll();
      this.animating = false;
      this.setBg('gbg_fantasy');
      this.darkOverlay.setAlpha(0);
      this.flashOverlay.setAlpha(0);
      this.setChestFrame(0);
      this.chest.setPosition(W / 2, H / 2 + 26).setAngle(0).clearTint();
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
          self.setChestFrame(1);
          burst('#e6ecf5', 14, 150);
          IP.Audio.gachaSfx('N');
        });
        after(760, function () { self.setChestFrame(2); });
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
          self.setChestFrame(1);
          self.flashOverlay.setFillStyle(0x4c9dff, 0.35);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 380 });
          burst('#4c9dff', 24, 210);
          IP.Audio.gachaSfx('R');
        });
        after(900, function () { self.setChestFrame(2); });
        after(1350, function () { self.animating = false; onComplete(); });
      } else if (rar === 'SR') {
        // Purple glow + orbiting magic rings + light screen flash
        this.aura.setTint(0xb46cff).setAlpha(0.95);
        this.tweens.add({ targets: this.chest, x: W / 2 + 9, angle: 3, duration: 50, yoyo: true, repeat: 8 });
        var ring = this.add.image(W / 2, H / 2 + 12, 'fx_ring').setTint(0xb46cff).setScale(1.8).setDepth(14);
        this.tempObjs.push(ring);
        this.tweens.add({ targets: ring, scale: 7.5, alpha: 0, duration: 850, ease: 'Cubic.easeOut' });
        after(650, function () {
          self.setChestFrame(1);
          self.flashOverlay.setFillStyle(0xd8a8ff, 0.55);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 420 });
          burst('#b46cff', 34, 260);
          IP.Audio.gachaSfx('SR');
        });
        after(1000, function () { self.setChestFrame(2); });
        after(1550, function () { self.animating = false; onComplete(); });
      } else if (rar === 'SSR') {
        // Background turns golden + strong shake + light explosion + camera shake
        this.bg.setTint(0xffd26a);
        this.aura.setTint(0xffc93c).setAlpha(1);
        this.tweens.add({ targets: this.aura, scale: 9.5, duration: 850, ease: 'Quad.easeOut' });
        this.tweens.add({ targets: this.chest, x: W / 2 + 13, angle: 5, duration: 42, yoyo: true, repeat: 12 });
        IP.AnimMgr.shake(this, 650, 0.01);
        after(760, function () {
          self.setChestFrame(1);
          self.flashOverlay.setFillStyle(0xfff0a0, 0.85);
          self.tweens.add({ targets: self.flashOverlay, alpha: 0, duration: 550 });
          burst('#ffc93c', 48, 340);
          burst('#ffffff', 22, 260);
          IP.Audio.gachaSfx('SSR');
        });
        after(1120, function () { self.setChestFrame(2); });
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
          self.setBg('gbg_cosmic');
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
          self.setChestFrame(1);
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
        after(1450, function () { self.setChestFrame(2); });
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
