/* ===== DamageManager, LootManager, WaveManager, MonsterManager, AnimationManager ===== */
(function (IP) {
  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

  /* ---------- DamageManager ---------- */
  IP.DamageMgr = {
    elementMult: function (atkEl, defEl) {
      var info = IP.ELEMENTS[atkEl];
      if (!info) return 1;
      if (info.beats === defEl) return 1.25;
      var defInfo = IP.ELEMENTS[defEl];
      if (defInfo && defInfo.beats === atkEl && atkEl !== 'Light' && atkEl !== 'Dark') return 0.85;
      return 1;
    },
    calcHeroHit: function (heroStats, heroEl, monster, mult, isSkill) {
      mult = mult || 1;
      var elM = this.elementMult(heroEl, monster.el);
      var raw = heroStats.atk * mult * elM;
      var mitigation = 100 / (100 + Math.max(0, monster.def) * 1.4);
      var variance = 0.92 + Math.random() * 0.16;
      var dmg = raw * mitigation * variance;
      var isCrit = Math.random() * 100 < heroStats.crit;
      if (isCrit) dmg *= heroStats.critDmg;
      dmg = Math.max(1, Math.round(dmg));
      // Elemental proc (22% normal, 55% skill)
      var proc = null;
      if (Math.random() < (isSkill ? 0.55 : 0.22)) {
        proc = IP.ELEMENTS[heroEl] ? IP.ELEMENTS[heroEl].proc : null;
      }
      var heal = heroStats.lifesteal > 0 ? Math.max(1, Math.round(dmg * heroStats.lifesteal)) : 0;
      return { dmg: dmg, crit: isCrit, elAdvantage: elM > 1, proc: proc, heal: heal };
    },
    calcMonsterHit: function (monster, heroStats, heroEl) {
      var elM = this.elementMult(monster.el, heroEl);
      var raw = monster.atk * elM;
      var mitigation = 100 / (100 + Math.max(0, heroStats.def) * 1.5);
      var variance = 0.9 + Math.random() * 0.2;
      var dmg = Math.max(1, Math.round(raw * mitigation * variance));
      var thorns = heroStats.thorns > 0 ? Math.max(1, Math.round(dmg * heroStats.thorns)) : 0;
      return { dmg: dmg, thorns: thorns };
    }
  };

  /* ---------- LootManager ---------- */
  IP.LootMgr = {
    waveSummary: { kills: 0, gems: 0, stones: 0, items: [] },
    resetWaveSummary: function () {
      this.waveSummary = { kills: 0, gems: 0, stones: 0, items: [] };
    },
    rollMonsterLoot: function (mon, wave, heroStats) {
      var def = IP.MONSTERS[mon.type];
      var waveBonus = 1 + (wave - 1) * 0.14;
      var gemBonus = 1 + ((heroStats && heroStats.gemP) || 0);
      var gems = Math.max(1, Math.round(randInt(def.gems[0], def.gems[1]) * waveBonus * gemBonus));
      var exp = Math.max(1, Math.round(def.exp * (1 + (wave - 1) * 0.12)));
      var stones = Math.random() < def.stoneP ? Math.max(1, Math.round((def.boss ? 18 : def.elite ? 5 : 1) * (1 + wave * 0.08))) : 0;

      var droppedItem = null;
      if (Math.random() < def.drop) {
        var rRoll = Math.random();
        var rar = 'N';
        if (def.boss) {
          rar = rRoll < 0.05 ? 'UR' : rRoll < 0.25 ? 'SSR' : rRoll < 0.65 ? 'SR' : 'R';
        } else if (def.elite) {
          rar = rRoll < 0.04 ? 'SSR' : rRoll < 0.28 ? 'SR' : rRoll < 0.7 ? 'R' : 'N';
        } else {
          rar = rRoll < 0.01 ? 'SR' : rRoll < 0.18 ? 'R' : 'N';
        }
        var pool = IP.ITEMS.filter(function (i) { return i.rar === rar; });
        if (pool.length) {
          var picked = pool[Math.floor(Math.random() * pool.length)];
          IP.InvMgr.addItem(picked.id);
          droppedItem = picked;
        }
      }

      if (stones > 0) IP.InvMgr.addMaterial('stone', stones);
      IP.GM.addExp(exp);
      IP.state.stats.kills++;
      if (def.boss) IP.state.stats.bosses++;
      IP.state.codex[mon.type] = (IP.state.codex[mon.type] || 0) + 1;
      IP.Save.touch();

      this.waveSummary.kills++;
      this.waveSummary.gems += gems;
      this.waveSummary.stones += stones;
      if (droppedItem) this.waveSummary.items.push(droppedItem);

      return { gems: gems, exp: exp, stones: stones, item: droppedItem };
    }
  };

  /* ---------- MonsterManager ---------- */
  IP.MonsterMgr = {
    nextId: 1,
    pickTypeForWave: function (wave) {
      var eligible = [];
      var totalW = 0;
      Object.keys(IP.MONSTERS).forEach(function (k) {
        var m = IP.MONSTERS[k];
        if (m.boss || m.w <= 0) return;
        if (wave >= m.from) {
          eligible.push({ k: k, w: m.w });
          totalW += m.w;
        }
      });
      if (!eligible.length) return 'slime';
      var r = Math.random() * totalW, acc = 0;
      for (var i = 0; i < eligible.length; i++) {
        acc += eligible[i].w;
        if (r < acc) return eligible[i].k;
      }
      return eligible[eligible.length - 1].k;
    },
    createData: function (type, wave) {
      var def = IP.MONSTERS[type] || IP.MONSTERS.slime;
      // Smooth exponential + linear scaling for infinite waves
      var tier = Math.floor((wave - 1) / 10);
      var hpScale = Math.pow(1.135, wave - 1) * (1 + tier * 0.25);
      var atkScale = Math.pow(1.095, wave - 1) * (1 + tier * 0.15);
      var defScale = Math.pow(1.08, wave - 1);
      var spdScale = Math.min(1.65, 1 + (wave - 1) * 0.012);

      var maxHp = Math.round(def.hp * hpScale);
      return {
        id: this.nextId++,
        type: type,
        name: def.name,
        el: def.el,
        ai: def.ai,
        boss: !!def.boss,
        elite: !!def.elite,
        maxHp: maxHp,
        hp: maxHp,
        atk: Math.round(def.atk * atkScale),
        def: Math.round(def.def * defScale),
        spd: Math.round(def.spd * spdScale),
        scale: def.scale,
        stop: def.stop,
        cd: def.cd,
        atkTimer: def.cd * 0.6,
        revived: false,
        canRevive: !!def.revive,
        status: { burn: 0, slow: 0, stun: 0, curse: 0 },
        dead: false
      };
    }
  };

  /* ---------- WaveManager ---------- */
  IP.WaveMgr = {
    state: 'idle', // idle | boss_warning | fighting | transition | defeated
    wave: 1,
    isBossWave: false,
    queue: [],
    totalInWave: 0,
    killedInWave: 0,
    spawnTimer: 0,
    startWave: function (waveNum) {
      this.wave = Math.max(1, waveNum | 0);
      IP.state.wave = this.wave;
      if (this.wave > IP.state.best) IP.state.best = this.wave;
      IP.Save.touch();

      this.isBossWave = (this.wave % 10 === 0);
      this.queue = [];
      this.killedInWave = 0;
      this.spawnTimer = 0.2;
      IP.LootMgr.resetWaveSummary();

      if (this.isBossWave) {
        var bossIdx = Math.floor((this.wave / 10 - 1)) % IP.BOSS_CYCLE.length;
        var bossType = IP.BOSS_CYCLE[bossIdx];
        this.queue.push(bossType);
        // Add 2 minions on higher boss waves
        if (this.wave >= 20) {
          this.queue.push(IP.MonsterMgr.pickTypeForWave(this.wave));
          this.queue.push(IP.MonsterMgr.pickTypeForWave(this.wave));
        }
        this.state = 'boss_warning';
      } else {
        var count = Math.min(22, 4 + Math.floor(this.wave * 0.7));
        for (var i = 0; i < count; i++) {
          this.queue.push(IP.MonsterMgr.pickTypeForWave(this.wave));
        }
        this.state = 'fighting';
      }
      this.totalInWave = this.queue.length;
      IP.Events.emit('waveChanged', {
        wave: this.wave, isBoss: this.isBossWave, total: this.totalInWave, killed: 0, state: this.state
      });
    },
    canSpawn: function (aliveCount) {
      if (this.state !== 'fighting') return false;
      if (!this.queue.length) return false;
      if (aliveCount >= IP.CFG.battle.maxAlive) return false;
      return true;
    },
    nextSpawnType: function () {
      return this.queue.shift() || null;
    },
    onMonsterKilled: function () {
      this.killedInWave++;
      IP.Events.emit('waveProgress', {
        wave: this.wave, killed: this.killedInWave, total: this.totalInWave
      });
    },
    isWaveCleared: function (aliveCount) {
      return this.state === 'fighting' && this.queue.length === 0 && aliveCount === 0;
    },
    zoneIndex: function () {
      return Math.floor((this.wave - 1) / 10) % IP.ZONES.length;
    }
  };

  /* ---------- AnimationManager (Phaser FX helpers) ---------- */
  IP.AnimMgr = {
    lowFx: function () { return !!(IP.state && IP.state.settings && IP.state.settings.lowfx); },
    parseColor: function (colorHex, fallback) {
      if (typeof colorHex === 'number') return colorHex;
      if (typeof colorHex === 'string' && colorHex.length) {
        var n = parseInt(colorHex.replace('#', ''), 16);
        if (!isNaN(n)) return n;
      }
      return fallback !== undefined ? fallback : 0xffffff;
    },
    shake: function (scene, dur, intensity) {
      if (!scene || !scene.cameras || !scene.cameras.main || this.lowFx()) return;
      scene.cameras.main.shake(dur || 140, intensity || 0.006);
    },
    hitFlash: function (scene, sprite, entity) {
      if (!sprite || !sprite.active) return;
      if (entity) entity._flashing = true;
      sprite.setTintFill(0xffffff);
      scene.time.delayedCall(75, function () {
        if (entity) entity._flashing = false;
        if (sprite && sprite.active) sprite.clearTint();
      });
    },
    critStarburst: function (scene, x, y) {
      if (!scene || !scene.add) return;
      var low = this.lowFx();
      var gl = scene.add.image(x, y, 'glow').setTint(0xffd23c).setScale(1.2).setAlpha(0.75).setDepth(46);
      scene.tweens.add({
        targets: gl, scale: 2.8, alpha: 0, duration: 260, ease: 'Quad.easeOut',
        onComplete: function () { if (gl && gl.active) gl.destroy(); }
      });
      var star = scene.add.image(x, y, 'fx_spark').setTint(0xfff4a8).setScale(1.6).setDepth(49);
      scene.tweens.add({
        targets: star, scale: 4.2, angle: 45, alpha: 0, duration: 300, ease: 'Back.easeOut',
        onComplete: function () { if (star && star.active) star.destroy(); }
      });
      var rays = low ? 4 : 8;
      for (var i = 0; i < rays; i++) {
        var ang = (Math.PI * 2 * i) / rays + (Math.random() - 0.5) * 0.25;
        var dist = 24 + Math.random() * 26;
        var p = scene.add.image(x, y, i % 2 === 0 ? 'fx_spark' : 'px4')
          .setTint(i % 2 === 0 ? 0xffd23c : 0xffffff).setScale(i % 2 === 0 ? 1.5 : 1.2).setDepth(48);
        scene.tweens.add({
          targets: p,
          x: x + Math.cos(ang) * dist,
          y: y + Math.sin(ang) * dist,
          alpha: 0,
          scale: 0.2,
          duration: 280 + Math.random() * 140,
          ease: 'Cubic.easeOut',
          onComplete: function (tw, targets) { if (targets[0] && targets[0].active) targets[0].destroy(); }
        });
      }
    },
    damageText: function (scene, x, y, text, color, big, isCrit) {
      if (!scene || !scene.add) return;
      var str = String(text);
      var crit = !!isCrit || str.indexOf('CRIT') === 0;
      var ox = x + randInt(-14, 14);
      var oy = y - 10;
      if (crit) this.critStarburst(scene, ox, oy + 4);
      var t = scene.add.text(ox, oy, str, {
        fontFamily: '"Press Start 2P", monospace',
        fontSize: crit ? '20px' : (big ? '16px' : '12px'),
        color: crit ? '#ffd84a' : (color || '#ffffff'),
        stroke: crit ? '#4a1200' : '#140a1e',
        strokeThickness: crit ? 6 : (big ? 5 : 4)
      }).setOrigin(0.5).setScale(crit ? 0.35 : 0.5).setDepth(crit ? 52 : 50);

      // Punchy pop-in bounce
      scene.tweens.add({
        targets: t,
        scale: crit ? 1.32 : (big ? 1.16 : 1.0),
        y: oy - (crit ? 22 : 14),
        duration: crit ? 190 : 150,
        ease: 'Back.easeOut',
        onComplete: function () {
          if (!t || !t.active) return;
          scene.tweens.add({
            targets: t,
            y: oy - (crit ? 68 : (big ? 56 : 42)),
            alpha: 0,
            scale: crit ? 1.05 : 0.9,
            duration: crit ? 720 : (big ? 660 : 540),
            ease: 'Cubic.easeIn',
            onComplete: function () { if (t && t.active) t.destroy(); }
          });
        }
      });
    },
    skillBanner: function (scene, x, y, title, colorHex) {
      if (!scene || !scene.add) return;
      var tint = this.parseColor(colorHex, 0xffc93c);
      var colStr = typeof colorHex === 'string' ? colorHex : '#ffc93c';
      var label = String(title || '').toUpperCase();
      var bw = Math.max(170, label.length * 13 + 36);
      var cont = scene.add.container(x, y).setDepth(55).setScale(0.5).setAlpha(0);
      var bg = scene.add.rectangle(0, 0, bw, 28, 0x0e0618, 0.85);
      var topLine = scene.add.rectangle(0, -14, bw, 2, tint, 0.95);
      var botLine = scene.add.rectangle(0, 14, bw, 2, tint, 0.95);
      var txt = scene.add.text(0, 0, label, {
        fontFamily: '"Press Start 2P", monospace',
        fontSize: '12px',
        color: colStr,
        stroke: '#140a1e',
        strokeThickness: 4
      }).setOrigin(0.5);
      cont.add([bg, topLine, botLine, txt]);

      scene.tweens.add({
        targets: cont,
        scale: 1.0,
        alpha: 1,
        y: y - 12,
        duration: 180,
        ease: 'Back.easeOut',
        onComplete: function () {
          if (!cont || !cont.active) return;
          scene.tweens.add({
            targets: cont,
            y: y - 34,
            alpha: 0,
            delay: 520,
            duration: 300,
            ease: 'Quad.easeIn',
            onComplete: function () { if (cont && cont.active) cont.destroy(); }
          });
        }
      });
    },
    dustPuff: function (scene, x, y, count, dirX, colorHex) {
      if (!scene || !scene.add) return;
      var n = this.lowFx() ? Math.max(2, Math.floor((count || 5) / 2)) : (count || 5);
      var tint = this.parseColor(colorHex, 0xd8ccb8);
      var dir = dirX || 0;
      for (var i = 0; i < n; i++) {
        var px = x + randInt(-10, 10);
        var py = y + randInt(-4, 2);
        var sc = 1.0 + Math.random() * 1.1;
        var p = scene.add.image(px, py, 'px4').setTint(tint).setScale(sc).setAlpha(0.75).setDepth(16);
        var vx = (dir !== 0 ? dir * (16 + Math.random() * 26) : (Math.random() - 0.5) * 44);
        var vy = -(10 + Math.random() * 20);
        scene.tweens.add({
          targets: p,
          x: px + vx,
          y: py + vy,
          scale: sc * 1.6,
          alpha: 0,
          duration: 280 + Math.random() * 180,
          ease: 'Quad.easeOut',
          onComplete: function (tw, targets) { if (targets[0] && targets[0].active) targets[0].destroy(); }
        });
      }
    },
    groundShockwave: function (scene, x, y, colorHex, maxScaleX) {
      if (!scene || !scene.add) return;
      var tint = this.parseColor(colorHex, 0xffc93c);
      var ms = maxScaleX || 4.8;
      var r = scene.add.image(x, y, 'fx_ring').setTint(tint).setScale(0.6, 0.2).setAlpha(0.95).setDepth(12);
      scene.tweens.add({
        targets: r,
        scaleX: ms,
        scaleY: ms * 0.28,
        alpha: 0,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: function () { if (r && r.active) r.destroy(); }
      });
    },
    pixelBurst: function (scene, x, y, colorHex, count) {
      if (!scene || !scene.add) return;
      var n = this.lowFx() ? Math.max(3, Math.floor((count || 8) / 2)) : (count || 8);
      var tint = this.parseColor(colorHex, 0xffffff);
      for (var i = 0; i < n; i++) {
        var p = scene.add.image(x, y, 'px4').setTint(tint).setDepth(45);
        var ang = Math.random() * Math.PI * 2;
        var dist = 18 + Math.random() * 44;
        scene.tweens.add({
          targets: p,
          x: x + Math.cos(ang) * dist,
          y: y + Math.sin(ang) * dist - 10,
          alpha: 0,
          scale: 0.2,
          duration: 320 + Math.random() * 220,
          ease: 'Quad.easeOut',
          onComplete: function (tw, targets) { if (targets[0] && targets[0].active) targets[0].destroy(); }
        });
      }
    },
    slash: function (scene, x, y, colorHex, scale) {
      if (!scene || !scene.add) return;
      var tint = this.parseColor(colorHex, 0xffffff);
      var s = scene.add.image(x, y, 'fx_slash').setTint(tint).setScale(scale || 2.6).setDepth(44);
      s.setAngle(-25);
      scene.tweens.add({
        targets: s,
        angle: 35,
        scale: (scale || 2.6) * 1.35,
        alpha: 0,
        duration: 210,
        ease: 'Quad.easeOut',
        onComplete: function () { if (s && s.active) s.destroy(); }
      });
    },
    ringWave: function (scene, x, y, colorHex, maxScale) {
      if (!scene || !scene.add) return;
      var tint = this.parseColor(colorHex, 0xffffff);
      var r = scene.add.image(x, y, 'fx_ring').setTint(tint).setScale(0.6).setDepth(43);
      scene.tweens.add({
        targets: r,
        scale: maxScale || 4.2,
        alpha: 0,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: function () { if (r && r.active) r.destroy(); }
      });
    },
    spawnGemDrop: function (scene, x, y, gemAmount, onArrive) {
      if (!scene || !scene.add) { if (onArrive) onArrive(); return; }
      var self = this;
      var low = this.lowFx();
      var count = Math.min(6, Math.max(1, Math.ceil(gemAmount / 45)));
      var per = Math.floor(gemAmount / count);
      var rem = gemAmount - per * count;
      var destX = IP.CFG.W - 150;
      var destY = 26;

      for (var i = 0; i < count; i++) {
        (function (idx, amt) {
          var gx = x + randInt(-18, 18), gy = y + randInt(-10, 10);
          var g = scene.add.image(gx, gy, 'gem').setScale(2.2).setDepth(48);
          var sp = scene.add.image(gx, gy, 'fx_spark').setTint(0x7affff).setScale(1.6).setDepth(47);
          var peakX = gx + randInt(-28, 28);
          var peakY = gy - 38 - randInt(0, 20);

          // Pop upward, then arc smoothly with sparkling pixel trails toward top-right gem counter
          scene.tweens.add({
            targets: [g, sp],
            y: peakY,
            x: peakX,
            duration: 260 + idx * 45,
            ease: 'Back.easeOut',
            onComplete: function () {
              if (!g || !g.active) return;
              var ctrlX = (peakX + destX) * 0.5 + randInt(-70, 50);
              var ctrlY = Math.min(peakY, destY) - randInt(20, 75);
              var prog = { t: 0 };
              var trailTick = 0;
              scene.tweens.add({
                targets: prog,
                t: 1,
                duration: 480 + idx * 55,
                ease: 'Cubic.easeIn',
                onUpdate: function () {
                  if (!g || !g.active) return;
                  var t = prog.t, inv = 1 - t;
                  var cx = inv * inv * peakX + 2 * inv * t * ctrlX + t * t * destX;
                  var cy = inv * inv * peakY + 2 * inv * t * ctrlY + t * t * destY;
                  var sc = 2.2 - 1.1 * t;
                  g.setPosition(cx, cy).setScale(sc);
                  if (sp && sp.active) sp.setPosition(cx, cy).setScale(1.6 - 0.7 * t).setAngle(t * 180);
                  if (!low) {
                    trailTick++;
                    if (trailTick % 3 === 0) {
                      var tr = scene.add.image(cx + randInt(-3, 3), cy + randInt(-3, 3), trailTick % 6 === 0 ? 'fx_spark' : 'px4')
                        .setTint(trailTick % 6 === 0 ? 0xffffff : 0x58f0ff)
                        .setScale(trailTick % 6 === 0 ? 1.1 : 0.9)
                        .setAlpha(0.85).setDepth(46);
                      scene.tweens.add({
                        targets: tr, alpha: 0, scale: 0.15, duration: 220, ease: 'Quad.easeOut',
                        onComplete: function () { if (tr && tr.active) tr.destroy(); }
                      });
                    }
                  }
                },
                onComplete: function () {
                  if (g && g.active) g.destroy();
                  if (sp && sp.active) sp.destroy();
                  if (!low && idx === 0 && scene && scene.add) {
                    var burstSp = scene.add.image(destX, destY, 'fx_spark').setTint(0x7affff).setScale(1.2).setDepth(52);
                    scene.tweens.add({
                      targets: burstSp, scale: 2.6, alpha: 0, duration: 220, ease: 'Quad.easeOut',
                      onComplete: function () { if (burstSp && burstSp.active) burstSp.destroy(); }
                    });
                  }
                  IP.GM.addGems(amt);
                  if (idx === 0) IP.Audio.sfx('coin');
                  if (idx === count - 1 && onArrive) onArrive();
                }
              });
            }
          });
        })(i, per + (i === 0 ? rem : 0));
      }
    }
  };
})(window.IP);
