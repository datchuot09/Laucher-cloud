/* ===== INFINITE PIXEL — procedural 16-bit/32-bit pixel-art generator =====
   All sprites are drawn pixel by pixel into low-res canvases (no anti-aliasing),
   then registered as Phaser textures / data URLs. Replace any texture key with a
   real sprite sheet later without touching game logic. */
(function (IP) {
  var OL = '#140a1e';
  var cc = {};
  var rgbCache = {};
  var u32Cache = {};

  function hexToRgb(c) {
    var r = rgbCache[c];
    if (r) return r;
    var s = c.charCodeAt(0) === 35 ? c.slice(1) : c;
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16);
    var a = s.length === 8 ? (n & 255) : 255;
    if (s.length === 8) n = n >>> 8;
    r = [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
    rgbCache[c] = r;
    u32Cache[c] = ((a << 24) | (r[2] << 16) | (r[1] << 8) | r[0]) >>> 0;
    return r;
  }

  function hexToU32(c) {
    var u = u32Cache[c];
    if (u !== undefined) return u;
    hexToRgb(c);
    return u32Cache[c];
  }

  function clamp255(v) { return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v)); }

  function shade(c, f) {
    var k = c + '|' + f;
    if (cc[k]) return cc[k];
    var rgb = hexToRgb(c), r = rgb[0], g = rgb[1], b = rgb[2];
    if (f >= 0) {
      r += (255 - r) * f;
      g += (255 - g) * f;
      b += (255 - b) * f;
    } else {
      r *= 1 + f;
      g *= 1 + f;
      b *= 1 + f;
    }
    return (cc[k] = '#' +
      ('0' + clamp255(r).toString(16)).slice(-2) +
      ('0' + clamp255(g).toString(16)).slice(-2) +
      ('0' + clamp255(b).toString(16)).slice(-2));
  }

  // Hue-shifted 16-bit SNES/GBA shading: warm highlights, cool purple-tinted shadows
  function hshade(c, f) {
    var k = 'h' + c + '|' + f;
    if (cc[k]) return cc[k];
    var rgb = hexToRgb(c), r = rgb[0], g = rgb[1], b = rgb[2];
    if (f >= 0) {
      r += (255 - r) * f * 1.06;
      g += (255 - g) * f * 0.98;
      b += (255 - b) * f * 0.82;
    } else {
      var d = 1 + f;
      r *= d * 0.94;
      g *= d * 0.92;
      b = b * d + (-f) * 26;
    }
    return (cc[k] = '#' +
      ('0' + clamp255(r).toString(16)).slice(-2) +
      ('0' + clamp255(g).toString(16)).slice(-2) +
      ('0' + clamp255(b).toString(16)).slice(-2));
  }

  var BAYER4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
  ];

  function PX(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Array(w * h);
    this.ox = 0;
    this.oy = 0;
    this.wrap = false;
  }

  PX.prototype = {
    set: function (x, y, c) {
      x = (x + this.ox) | 0;
      y = (y + this.oy) | 0;
      if (this.wrap) x = ((x % this.w) + this.w) % this.w;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      this.d[y * this.w + x] = c;
    },
    get: function (x, y) {
      x = x | 0;
      y = y | 0;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
      return this.d[y * this.w + x] || null;
    },
    rect: function (x, y, w, h, c) {
      for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, c);
    },
    ditherRect: function (x, y, w, h, c1, c2, ratio) {
      var t = (ratio === undefined ? 0.5 : ratio) * 16;
      for (var j = 0; j < h; j++) {
        for (var i = 0; i < w; i++) {
          var b = BAYER4[(y + j) & 3][(x + i) & 3];
          this.set(x + i, y + j, b < t ? c2 : c1);
        }
      }
    },
    ell: function (cx, cy, rx, ry, c) {
      for (var y = -ry; y <= ry; y++) {
        for (var x = -rx; x <= rx; x++) {
          var a = x / (rx + 0.45), b = y / (ry + 0.45);
          if (a * a + b * b <= 1) this.set(cx + x, cy + y, c);
        }
      }
    },
    shadeEll: function (cx, cy, rx, ry, base, hi, sh) {
      var hC = hi || hshade(base, 0.28), sC = sh || hshade(base, -0.3);
      for (var y = -ry; y <= ry; y++) {
        for (var x = -rx; x <= rx; x++) {
          var a = x / (rx + 0.45), b = y / (ry + 0.45);
          var d = a * a + b * b;
          if (d <= 1) {
            var lit = (-a * 0.65 - b * 0.75);
            var col = lit > 0.35 ? hC : (lit < -0.35 ? sC : base);
            this.set(cx + x, cy + y, col);
          }
        }
      }
    },
    ring: function (cx, cy, rx, ry, c) {
      for (var y = -ry - 1; y <= ry + 1; y++) {
        for (var x = -rx - 1; x <= rx + 1; x++) {
          var a = x / (rx + 0.5), b = y / (ry + 0.5), d = a * a + b * b;
          if (d <= 1.15 && d >= 0.6) this.set(cx + x, cy + y, c);
        }
      }
    },
    line: function (x0, y0, x1, y1, c) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
      for (;;) {
        this.set(x0, y0, c);
        if (x0 === x1 && y0 === y1) break;
        var e2 = 2 * e;
        if (e2 >= dy) { e += dy; x0 += sx; }
        if (e2 <= dx) { e += dx; y0 += sy; }
      }
    },
    tri: function (x0, y0, x1, y1, x2, y2, c) {
      var minX = Math.floor(Math.min(x0, x1, x2)), maxX = Math.ceil(Math.max(x0, x1, x2));
      var minY = Math.floor(Math.min(y0, y1, y2)), maxY = Math.ceil(Math.max(y0, y1, y2));
      var area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
      if (area === 0) { this.line(x0, y0, x1, y1, c); this.line(x1, y1, x2, y2, c); return; }
      var sgn = area > 0 ? 1 : -1;
      for (var y = minY; y <= maxY; y++) {
        for (var x = minX; x <= maxX; x++) {
          var w0 = ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) * sgn;
          var w1 = ((x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)) * sgn;
          var w2 = ((x0 - x2) * (y - y2) - (y0 - y2) * (x - x2)) * sgn;
          if (w0 >= 0 && w1 >= 0 && w2 >= 0) this.set(x, y, c);
        }
      }
    },
    bevel: function () {
      var n = this.d.slice(), w = this.w, h = this.h;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          var c = this.d[y * w + x];
          if (!c) continue;
          var top = !this.get(x, y - 1), left = !this.get(x - 1, y);
          var bot = !this.get(x, y + 1), right = !this.get(x + 1, y);
          if (top && left) n[y * w + x] = hshade(c, 0.24);
          else if (top || left) n[y * w + x] = hshade(c, 0.14);
          else if (bot && right) n[y * w + x] = hshade(c, -0.26);
          else if (bot || right) n[y * w + x] = hshade(c, -0.15);
        }
      }
      this.d = n;
      return this;
    },
    outline: function (c) {
      var n = this.d.slice(), w = this.w, h = this.h, o = c || OL;
      for (var y = 0; y < h; y++) {
        for (var x = 0; x < w; x++) {
          if (this.d[y * w + x]) continue;
          if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) n[y * w + x] = o;
        }
      }
      this.d = n;
      return this;
    },
    canvas: function () {
      var c = document.createElement('canvas');
      c.width = this.w;
      c.height = this.h;
      var g = c.getContext('2d');
      var img = g.createImageData(this.w, this.h);
      var buf32 = new Uint32Array(img.data.buffer);
      var d = this.d, len = d.length;
      for (var i = 0; i < len; i++) {
        var v = d[i];
        if (v) buf32[i] = u32Cache[v] !== undefined ? u32Cache[v] : hexToU32(v);
      }
      g.putImageData(img, 0, 0);
      return c;
    }
  };

  var Art = IP.Art = { canvases: {}, urls: {}, shade: shade, PX: PX };

  /* ------------------------ HEROES (36x44, feet at y=42) ------------------------ */
  function drawHeroWeapon(p, type, hx, hy, dx, dy, L, f, elCol, isHighRar) {
    var px = -dy, py = dx; // perpendicular
    function at(k, s) { return [hx + dx * k + px * (s || 0), hy + dy * k + py * (s || 0)]; }
    var steelHi = '#f4f8ff', steelMid = '#c6d2e4', steelDk = '#7d8ba4';
    var wood = '#7a4822', woodDk = '#4d2b12';
    var gold = L.trim || '#ffd23c', goldHi = hshade(gold, 0.35), goldDk = hshade(gold, -0.35);
    var glowC = elCol || goldHi;
    var i, a;

    if (type === 'sword' || type === 'greatsword' || type === 'dagger') {
      var len = type === 'dagger' ? 7 : (type === 'sword' ? 12 : 15);
      var wide = type === 'greatsword';
      // Pommel + grip
      a = at(-3); p.set(a[0], a[1], goldDk);
      a = at(-2); p.set(a[0], a[1], isHighRar ? glowC : gold);
      for (i = -1; i <= 0; i++) { a = at(i); p.set(a[0], a[1], i === 0 ? wood : woodDk); }
      // Ornate crossguard
      var gw = wide ? 2 : 1;
      for (i = -gw; i <= gw; i++) {
        a = at(1, i);
        p.set(a[0], a[1], i === 0 ? glowC : (Math.abs(i) === gw ? goldHi : gold));
      }
      // Beveled blade
      for (i = 2; i <= len; i++) {
        a = at(i, 0);
        var tip = i >= len - 1;
        p.set(a[0], a[1], tip ? '#ffffff' : steelHi);
        if (type === 'sword' && i < len) {
          a = at(i, 1); p.set(a[0], a[1], i % 3 === 0 && isHighRar ? glowC : steelDk);
        } else if (wide) {
          if (i < len) {
            a = at(i, -1); p.set(a[0], a[1], i === len - 1 ? steelHi : steelMid);
            a = at(i, 1); p.set(a[0], a[1], i % 2 === 0 && isHighRar ? glowC : steelDk);
          }
          if (i === 4 || i === 7 || i === 10) {
            a = at(i, 0); p.set(a[0], a[1], isHighRar ? glowC : steelMid);
          }
        } else if (type === 'dagger' && i < len - 1) {
          a = at(i, 1); p.set(a[0], a[1], isHighRar ? glowC : steelMid);
        }
      }
      // Frame 2 dynamic slash streak
      if (f === 2) {
        for (i = 3; i <= len + 2; i++) {
          a = at(i, -2); p.set(a[0], a[1], i % 2 ? '#ffffff' : glowC);
          if (i > 5) { a = at(i - 1, -3); p.set(a[0], a[1], glowC); }
        }
      }
    } else if (type === 'staff') {
      for (i = -4; i <= 11; i++) {
        a = at(i);
        p.set(a[0], a[1], (i === 2 || i === 8) ? gold : (i % 2 ? wood : woodDk));
      }
      // Ornate staff head prongs
      a = at(11, -1); p.set(a[0], a[1], gold);
      a = at(11, 1); p.set(a[0], a[1], gold);
      a = at(12, -2); p.set(a[0], a[1], goldHi);
      a = at(12, 2); p.set(a[0], a[1], goldHi);
      // Floating crystal orb
      a = at(13, 0);
      p.ell(a[0], a[1], 2, 2, glowC);
      p.set(a[0] - 1, a[1] - 1, '#ffffff');
      p.set(a[0] + 1, a[1] + 1, hshade(glowC, -0.35));
      if (f === 2 || f === 3) {
        a = at(16, 0); p.set(a[0], a[1], '#ffffff');
        a = at(13, -3); p.set(a[0], a[1], glowC);
        a = at(13, 3); p.set(a[0], a[1], glowC);
      }
    } else if (type === 'bow') {
      var bx = hx, by = hy;
      var curve = [
        [0, -8], [1, -7], [2, -6], [3, -5], [4, -4], [4, -3], [5, -2],
        [5, -1], [5, 0], [5, 1], [5, 2], [4, 3], [4, 4], [3, 5], [2, 6], [1, 7], [0, 8]
      ];
      for (i = 0; i < curve.length; i++) {
        var q = curve[i];
        p.set(bx + q[0], by + q[1], (i === 0 || i === curve.length - 1) ? goldHi : (i === 8 ? gold : wood));
        if (i > 1 && i < curve.length - 2) p.set(bx + q[0] - 1, by + q[1], woodDk);
      }
      // Bowstring (drawn back on frame 2!)
      var pull = f === 2 ? -3 : 0;
      p.line(bx, by - 8, bx + pull, by, '#e8eef8');
      p.line(bx + pull, by, bx, by + 8, '#e8eef8');
      // Fletched arrow when aiming/casting
      if (f === 2 || f === 3) {
        p.line(bx + pull, by, bx + 9, by, '#e8d098');
        p.set(bx + 10, by, '#ffffff');
        p.set(bx + 9, by - 1, glowC);
        p.set(bx + 9, by + 1, glowC);
        p.set(bx + pull - 1, by - 1, '#ffffff');
        p.set(bx + pull - 1, by + 1, '#ffffff');
      }
    }
  }

  function drawHero(p, L, f, meta) {
    // Canvas 36x44; feet bottom at y=41 so outline touches y=42 cleanly
    var b = f === 1 ? 1 : 0;
    var lunge = f === 2 ? 2 : 0;
    var castLift = f === 3 ? -1 : 0;
    var ex = L.extra;
    var rar = meta ? meta.rar : 'N';
    var isHighRar = (rar === 'SSR' || rar === 'UR');
    var isRobe = meta && (meta.role === 'Mage' || meta.role === 'Healer');
    var isTank = meta && meta.role === 'Tank';
    var elCol = (meta && IP.ELEMENTS[meta.el]) ? IP.ELEMENTS[meta.el].color : (L.trim || '#fff3a0');

    var armHi = hshade(L.armor, 0.25), armDk = hshade(L.armor, -0.32);
    var trHi = hshade(L.trim, 0.3), trDk = hshade(L.trim, -0.32);
    var skHi = hshade(L.skin, 0.16), skDk = hshade(L.skin, -0.24);
    var hrHi = hshade(L.hair, 0.28), hrDk = hshade(L.hair, -0.32);
    var legC = hshade(L.armor, -0.42), legDk = hshade(L.armor, -0.56);
    var btHi = hshade(L.boots, 0.22), btDk = hshade(L.boots, -0.35);
    var i;

    var ox = 1 + lunge; // horizontal body anchor

    // 1. WINGS (SSR/UR majestic feathered or dragon wings)
    if (ex === 'wings' || ex === 'both') {
      var wy = 19 + b + castLift;
      var flap = f === 3 ? -4 : (f === 1 ? -1 : 0);
      if (ex === 'both' || (meta && meta.el === 'Light')) {
        // Layered Celestial Feathered Wings
        var wHi = '#ffffff', wMid = '#d8eeff', wDk = '#94c0eb';
        p.tri(ox + 10, wy, ox + 1, wy - 10 + flap, ox + 3, wy + 2 + flap, wMid);
        p.tri(ox + 10, wy + 2, ox + 2, wy + 1 + flap, ox + 5, wy + 9 + flap, wDk);
        // Feather tips & highlights
        for (i = 0; i < 5; i++) {
          p.line(ox + 9, wy - 1 + i, ox + 1 + i, wy - 9 + flap + i * 3, i < 2 ? wHi : wMid);
          p.set(ox + 1 + i, wy - 9 + flap + i * 3, wHi);
        }
        // Subtle second wing peeking right
        p.tri(ox + 19, wy, ox + 27, wy - 8 + flap, ox + 25, wy + 2 + flap, wMid);
        p.line(ox + 20, wy - 1, ox + 27, wy - 8 + flap, wHi);
      } else {
        // Imperial Dragon Wings (crimson/obsidian ribbed)
        var dwMem = L.cape || '#a0182e', dwDk = hshade(dwMem, -0.35), dwBone = '#2a121e';
        p.tri(ox + 10, wy + 1, ox + 1, wy - 10 + flap, ox + 4, wy + 6 + flap, dwMem);
        p.tri(ox + 10, wy + 2, ox + 4, wy + 5 + flap, ox + 8, wy + 10 + flap, dwDk);
        p.line(ox + 10, wy, ox + 1, wy - 10 + flap, dwBone);
        p.line(ox + 1, wy - 10 + flap, ox + 3, wy + 5 + flap, dwBone);
        p.line(ox + 6, wy - 4 + flap, ox + 6, wy + 8 + flap, dwBone);
        p.set(ox + 1, wy - 11 + flap, L.trim); // gold wing claw
        // Right wing peek
        p.tri(ox + 19, wy + 1, ox + 27, wy - 8 + flap, ox + 24, wy + 4 + flap, dwDk);
        p.line(ox + 19, wy, ox + 27, wy - 8 + flap, dwBone);
        p.set(ox + 27, wy - 9 + flap, L.trim);
      }
    }

    // 2. FLOWING CAPE (billows between frames)
    if (L.cape) {
      var cpHi = hshade(L.cape, 0.2), cpDk = hshade(L.cape, -0.32);
      var sway = f === 0 ? 0 : (f === 1 ? -2 : (f === 2 ? -3 : -4));
      p.tri(ox + 11, 22 + b + castLift, ox + 6 + sway, 38 + b, ox + 13, 38 + b, L.cape);
      p.tri(ox + 11, 22 + b + castLift, ox + 4 + sway, 39 + b, ox + 8 + sway, 39 + b, cpDk);
      p.line(ox + 10, 23 + b + castLift, ox + 6 + sway, 37 + b, cpHi);
      if (isHighRar) {
        p.line(ox + 5 + sway, 39 + b, ox + 11, 39 + b, L.trim); // gold cape hem
      }
    }

    // 3. LONG BACK HAIR (hs 1, 3, 4)
    if (L.hs === 1 || L.hs === 4) {
      var hSway = f === 2 || f === 3 ? -1 : 0;
      p.rect(ox + 8 + hSway, 14 + b + castLift, 4, 15, hrDk);
      p.rect(ox + 9 + hSway, 13 + b + castLift, 3, 13, L.hair);
      p.line(ox + 9 + hSway, 15 + b + castLift, ox + 8 + hSway, 26 + b + castLift, hrHi);
    } else if (L.hs === 3) {
      // Ponytail flowing behind
      var pSway = f === 1 ? 1 : (f === 2 ? -1 : 0);
      p.rect(ox + 7 + pSway, 14 + b + castLift, 4, 9, L.hair);
      p.rect(ox + 6 + pSway, 18 + b + castLift, 3, 6, hrDk);
      p.set(ox + 8 + pSway, 15 + b + castLift, hrHi);
    }

    // 4. BACK ARM (+ Tank heater shield if Tank)
    p.rect(ox + 9, 23 + b + castLift, 3, 8, armDk);
    p.rect(ox + 9, 29 + b + castLift, 2, 2, skDk);
    if (isTank) {
      // Detailed off-hand heater shield
      var shX = ox + 5, shY = 23 + b + castLift;
      p.rect(shX, shY, 6, 9, L.armor);
      p.rect(shX + 1, shY + 9, 4, 2, armDk);
      p.rect(shX + 2, shY + 11, 2, 1, armDk);
      p.rect(shX, shY, 6, 1, trHi);
      p.rect(shX + 2, shY + 1, 2, 9, L.trim);
      p.rect(shX + 1, shY + 4, 4, 2, L.trim);
      p.set(shX + 2, shY + 4, '#ffffff');
    }

    // 5. LEGS & BOOTS (feet cleanly at y=41, outline at y=42!)
    var stride = f === 2 ? 1 : 0;
    if (isRobe) {
      // Flowing robe skirt with folds
      p.rect(ox + 10, 32 + b, 11, 7 - b, L.armor);
      p.rect(ox + 9, 35 + b, 2, 4 - b, armDk);
      p.rect(ox + 20, 35 + b, 2, 4 - b, armHi);
      p.rect(ox + 14, 33 + b, 2, 6 - b, armDk); // fold shadow
      p.rect(ox + 16, 33 + b, 2, 6 - b, armHi); // fold highlight
      p.rect(ox + 9, 38, 13, 1, L.trim); // robe gold trim
      // Peeking boots
      p.rect(ox + 10, 39, 4, 3, L.boots);
      p.rect(ox + 16 + stride, 39, 4, 3, L.boots);
      p.rect(ox + 10, 41, 5, 1, btDk);
      p.rect(ox + 16 + stride, 41, 5, 1, btDk);
      p.set(ox + 11, 39, btHi);
      p.set(ox + 17 + stride, 39, btHi);
    } else {
      // Armored/cloth legs
      p.rect(ox + 11, 32, 3, 6, legDk);
      p.rect(ox + 12, 32, 2, 6, legC);
      p.rect(ox + 16 + stride, 32, 3, 6, legC);
      p.rect(ox + 18 + stride, 32, 1, 6, legDk);
      // Detailed boots with cuff & sole touching y=41 (outline y=42)
      p.rect(ox + 10, 37, 5, 1, trDk); // boot cuff
      p.rect(ox + 10, 38, 5, 3, L.boots);
      p.rect(ox + 11, 38, 2, 1, btHi);
      p.rect(ox + 10, 41, 6, 1, btDk); // sole
      p.rect(ox + 16 + stride, 37, 5, 1, trDk);
      p.rect(ox + 16 + stride, 38, 5, 3, L.boots);
      p.rect(ox + 17 + stride, 38, 2, 1, btHi);
      p.rect(ox + 16 + stride, 41, 6, 1, btDk);
    }

    // 6. TORSO (chestplate/tunic, waist, belt buckle, pauldrons)
    var ty = 22 + b + castLift;
    p.rect(ox + 10, ty, 11, 11, L.armor);
    p.rect(ox + 10, ty, 2, 11, armDk);
    p.rect(ox + 18, ty + 1, 3, 9, armHi);
    // Chest emblem / placket
    p.rect(ox + 14, ty + 1, 3, 7, armHi);
    p.rect(ox + 15, ty + 2, 1, 5, L.trim);
    if (isHighRar) {
      p.set(ox + 15, ty + 3, elCol);
      p.set(ox + 15, ty + 5, '#ffffff');
    }
    // Collar / scarf
    p.rect(ox + 11, ty, 9, 2, trDk);
    p.rect(ox + 13, ty, 5, 1, trHi);
    // Belt & ornate buckle
    p.rect(ox + 10, ty + 8, 11, 2, trDk);
    p.rect(ox + 14, ty + 8, 3, 2, trHi);
    p.set(ox + 15, ty + 8, '#ffffff');

    // Shoulder Pauldrons
    var heavyPauldron = (L.helm === 'knight' || L.helm === 'horns' || isHighRar || isTank);
    if (heavyPauldron) {
      p.ell(ox + 10, ty + 1, 3, 2, L.trim);
      p.set(ox + 9, ty, trHi);
      p.ell(ox + 20, ty + 1, 3, 2, L.trim);
      p.set(ox + 20, ty, trHi);
    } else {
      p.rect(ox + 9, ty, 3, 3, armHi);
      p.rect(ox + 19, ty, 3, 3, armHi);
      p.set(ox + 9, ty, L.trim);
      p.set(ox + 21, ty, L.trim);
    }

    // 7. HEAD & FACE (expressive RPG face)
    var hy = 15 + b + castLift;
    p.shadeEll(ox + 15, hy, 5, 5, L.skin, skHi, skDk);
    p.rect(ox + 14, hy + 5, 3, 2, skDk); // neck shadow

    // 8. HAIR / HELM / HEADGEAR
    if (L.helm === 'knight') {
      // Ornate visored knight helm
      p.ell(ox + 15, hy - 1, 5, 5, '#b8c4d8');
      p.rect(ox + 10, hy - 1, 11, 5, '#b8c4d8');
      p.rect(ox + 10, hy - 2, 2, 6, '#7c889e');
      p.rect(ox + 16, hy - 4, 3, 3, '#eef4ff'); // metallic highlight
      p.rect(ox + 10, hy + 3, 11, 2, L.trim); // chin trim
      // Crest plume
      p.rect(ox + 13, hy - 8, 4, 3, L.cape || L.trim);
      p.rect(ox + 11, hy - 7, 3, 3, hshade(L.cape || L.trim, -0.25));
      p.set(ox + 15, hy - 8, hshade(L.cape || L.trim, 0.3));
      // Visor slit
      p.rect(ox + 14, hy, 7, 2, '#140a1e');
      p.set(ox + 17, hy, isHighRar ? '#fff3a0' : '#ff4a4a');
      p.set(ox + 19, hy, isHighRar ? '#fff3a0' : '#ff4a4a');
    } else if (L.helm === 'hood') {
      // Deep mysterious assassin/mage hood
      var hdC = L.cape || L.armor, hdHi = hshade(hdC, 0.25), hdDk = hshade(hdC, -0.35);
      p.ell(ox + 15, hy - 1, 6, 6, hdC);
      p.tri(ox + 9, hy - 3, ox + 6, hy - 6, ox + 12, hy - 6, hdDk); // hood point
      p.rect(ox + 13, hy - 6, 5, 2, hdHi);
      p.rect(ox + 15, hy - 2, 5, 6, skDk); // shadowed face
      p.rect(ox + 16, hy - 1, 4, 5, L.skin);
      p.rect(ox + 10, hy + 3, 4, 3, hdDk); // hood drape
      p.rect(ox + 14, hy - 3, 6, 1, L.trim); // hood trim
      // Glowing or sharp eye under hood
      p.rect(ox + 17, hy, 2, 2, '#1a1024');
      p.set(ox + 18, hy, isHighRar ? elCol : '#ffffff');
    } else {
      // Styled hair with specular highlight band
      p.rect(ox + 10, hy - 5, 11, 4, L.hair);
      p.rect(ox + 11, hy - 6, 8, 2, L.hair);
      p.rect(ox + 12, hy - 5, 6, 1, hrHi); // hair specular shine!
      p.rect(ox + 10, hy - 2, 3, 5, hrDk); // sideburn/back
      if (L.hs === 0) {
        p.rect(ox + 13, hy - 3, 7, 2, L.hair);
        p.set(ox + 19, hy - 2, hrDk);
      } else if (L.hs === 2) {
        // Spiky anime hair
        p.tri(ox + 11, hy - 5, ox + 9, hy - 9, ox + 14, hy - 6, L.hair);
        p.tri(ox + 14, hy - 6, ox + 15, hy - 10, ox + 18, hy - 5, hrHi);
        p.tri(ox + 17, hy - 5, ox + 21, hy - 8, ox + 21, hy - 3, L.hair);
      } else if (L.hs === 1 || L.hs === 3 || L.hs === 4) {
        p.rect(ox + 10, hy - 2, 4, 6, L.hair);
        p.rect(ox + 16, hy - 3, 5, 2, L.hair);
        p.set(ox + 11, hy, hrHi);
      }
      if (L.hs === 4) {
        p.rect(ox + 15, hy - 2, 6, 3, hrDk); // bangs over forehead
      }
      // Expressive GBA eyes (2x3 with white glint + subtle cheek)
      p.rect(ox + 17, hy, 2, 3, '#1a1026');
      p.set(ox + 18, hy, '#ffffff'); // eye glint
      p.set(ox + 17, hy + 2, isHighRar ? elCol : hrHi); // iris tint
      p.set(ox + 15, hy + 2, hshade(L.skin, -0.14)); // subtle cheek/nose
      // Crown
      if (L.helm === 'crown') {
        p.rect(ox + 10, hy - 6, 11, 2, L.trim);
        p.set(ox + 10, hy - 8, trHi);
        p.set(ox + 13, hy - 8, trHi);
        p.set(ox + 15, hy - 9, '#ffffff');
        p.set(ox + 15, hy - 8, trHi);
        p.set(ox + 17, hy - 8, trHi);
        p.set(ox + 20, hy - 8, trHi);
        p.set(ox + 15, hy - 6, elCol); // crown center gem
      }
      // Dragon / Demon Horns
      if (L.helm === 'horns') {
        var hn = '#f4ebd4', hnDk = '#b8a27c';
        p.line(ox + 11, hy - 4, ox + 8, hy - 9, hn);
        p.line(ox + 10, hy - 4, ox + 7, hy - 8, hnDk);
        p.line(ox + 19, hy - 4, ox + 22, hy - 9, hn);
        p.line(ox + 20, hy - 4, ox + 23, hy - 8, hnDk);
        p.set(ox + 8, hy - 10, '#ffffff');
        p.set(ox + 22, hy - 10, '#ffffff');
      }
    }

    // 9. FRONT ARM & DETAILED WEAPON
    var hx, hyW, dx, dy;
    if (f === 2) {
      // Dynamic forward lunge/slash pose
      p.rect(ox + 18, ty + 2, 6, 3, L.armor);
      p.rect(ox + 18, ty + 2, 6, 1, armHi);
      p.rect(ox + 24, ty + 2, 2, 3, L.skin);
      hx = ox + 25; hyW = ty + 3; dx = 1; dy = 0;
    } else if (f === 3) {
      // Dramatic skill cast pose — weapon raised high!
      p.rect(ox + 18, ty - 7, 3, 9, L.armor);
      p.rect(ox + 19, ty - 7, 1, 9, armHi);
      p.rect(ox + 18, ty - 9, 3, 2, L.skin);
      hx = ox + 19; hyW = ty - 9; dx = 0; dy = -1;
    } else {
      // Heroic idle breathing stance
      p.rect(ox + 18, ty + 2, 3, 6, L.armor);
      p.rect(ox + 19, ty + 2, 1, 5, armHi);
      p.rect(ox + 18, ty + 8, 3, 2, L.skin);
      hx = ox + 19; hyW = ty + 8; dx = 0; dy = -1;
    }

    if (L.weapon === 'bow') {
      drawHeroWeapon(p, 'bow', hx + 1, hyW - (f === 3 ? 0 : 3), 1, 0, L, f, elCol, isHighRar);
    } else {
      drawHeroWeapon(p, L.weapon, hx, hyW, dx, dy, L, f, elCol, isHighRar);
    }

    // 10. HALO (SSR/UR radiant crown halo)
    if (ex === 'halo' || ex === 'both') {
      var haloY = hy - 9;
      p.rect(ox + 11, haloY, 9, 1, '#fff8c8');
      p.set(ox + 10, haloY + 1, '#ffd23c');
      p.set(ox + 20, haloY + 1, '#ffd23c');
      p.rect(ox + 11, haloY + 2, 9, 1, '#e8a828');
      if (f === 1 || f === 3) {
        p.set(ox + 15, haloY - 1, '#ffffff');
      }
    }

    // 11. FRAME 3 CRACKLING ELEMENTAL ENERGY!
    if (f === 3) {
      p.set(ox + 6, ty - 4, elCol);
      p.set(ox + 5, ty - 3, '#ffffff');
      p.set(ox + 26, ty - 5, elCol);
      p.set(ox + 27, ty - 4, '#ffffff');
      p.set(ox + 8, ty + 12, elCol);
      p.set(ox + 25, ty + 10, elCol);
      p.rect(ox + 10, 41, 12, 1, elCol); // glowing ground rune under feet
    }

    p.outline();
  }

  /* ------------------------ MONSTERS (facing right, feet at h-2) ------------------------ */
  var M = {};

  // 1. SLIME (26x22)
  M.slime = {
    w: 26, h: 22, f: 3,
    draw: function (p, f) {
      var rx = [10, 11, 8][f], ry = [7, 6, 10][f];
      var cy = 20 - ry;
      // Translucent emerald dome
      p.shadeEll(13, cy, rx, ry, '#3cc668', '#6be888', '#1e8a48');
      // Flat jelly base
      p.rect(13 - rx + 2, 18, (rx - 2) * 2, 2, '#1e8a48');
      // Inner translucent core
      p.ell(13, cy + 1, Math.max(2, rx - 5), Math.max(2, ry - 4), '#28a654');
      p.ell(13, cy + 1, Math.max(1, rx - 7), Math.max(1, ry - 5), '#88ffaa');
      // Floating air bubbles
      p.set(9, cy + 2, '#b8ffd0');
      p.set(17, cy + 3, '#b8ffd0');
      p.set(10, cy - 1, '#d8ffe8');
      // Glossy specular crescent
      p.rect(8, cy - ry + 2, 4, 2, '#e8fff0');
      p.set(7, cy - ry + 4, '#c8ffd8');
      p.set(9, cy - ry + 2, '#ffffff');
      // Cute-menacing eyes with glint
      p.rect(14, cy - 1, 3, 4, '#142018');
      p.rect(19, cy - 1, 3, 4, '#142018');
      p.set(15, cy - 1, '#ffffff');
      p.set(20, cy - 1, '#ffffff');
      p.set(14, cy + 2, '#40ff80');
      p.set(19, cy + 2, '#40ff80');
      // Mouth
      if (f === 2) {
        p.rect(15, cy + 4, 5, 2, '#142018');
        p.set(16, cy + 4, '#ffffff');
        p.set(19, cy + 4, '#ffffff');
      } else {
        p.rect(16, cy + 4, 3, 1, '#142018');
      }
      p.outline('#0d2418');
    }
  };

  // 2. GOBLIN (28x30)
  M.goblin = {
    w: 28, h: 30, f: 3,
    draw: function (p, f) {
      var sk = '#78b83a', skHi = '#a2dc5a', skDk = '#4a7a22';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0;
      // Legs & wrapped sandals (feet at y=27, outline y=28)
      p.rect(9, 21, 3, 6, skDk);
      p.rect(14 + l, 21, 3, 6 - (f === 1 ? 1 : 0), sk);
      p.rect(8, 26, 5, 2, '#5a3a1e');
      p.rect(14 + l, 26, 5, 2, '#5a3a1e');
      // Hunched torso with tattered vest & loincloth
      p.rect(8, 14 + b, 10, 8, '#7a4a24');
      p.rect(9, 14 + b, 3, 7, '#5a3214');
      p.rect(8, 19 + b, 10, 3, '#a8342a'); // red loincloth sash
      p.rect(12, 19 + b, 3, 2, '#c9a24a'); // buckle
      // Back arm
      p.rect(6, 15 + b, 3, 6, skDk);
      // Pointed ears
      p.tri(9, 9 + b, 2, 5 + b, 8, 12 + b, sk);
      p.line(8, 10 + b, 4, 7 + b, skDk);
      p.tri(18, 8 + b, 25, 4 + b, 19, 11 + b, sk);
      p.line(19, 9 + b, 23, 6 + b, skHi);
      // Head
      p.shadeEll(14 + l, 9 + b, 5, 4, sk, skHi, skDk);
      // Tattered red bandana
      p.rect(9 + l, 5 + b, 10, 2, '#c8342a');
      p.rect(11 + l, 5 + b, 5, 1, '#f05a4a');
      p.line(9 + l, 6 + b, 5, 9 + b, '#96221c');
      // Glowing yellow eyes & wicked grin
      p.rect(15 + l, 8 + b, 3, 2, '#ffe44a');
      p.set(17 + l, 9 + b, '#2a0808');
      p.set(15 + l, 8 + b, '#ffffff');
      p.rect(14 + l, 11 + b, 5, 2, '#2a0c0c');
      p.set(15 + l, 11 + b, '#ffffff');
      p.set(17 + l, 11 + b, '#ffffff');
      // Front arm + spiked club / dagger
      if (f === 2) {
        p.rect(18, 15, 5, 3, sk);
        p.rect(22, 12, 3, 7, '#6b4222'); // club
        p.rect(23, 10, 3, 5, '#8a5a30');
        p.set(25, 11, '#dce4f0'); // iron spikes
        p.set(25, 14, '#dce4f0');
      } else {
        p.rect(17, 15 + b, 3, 5, sk);
        p.rect(19, 10 + b, 2, 9, '#6b4222');
        p.rect(19, 8 + b, 3, 4, '#8a5a30');
        p.set(21, 9 + b, '#dce4f0');
        p.set(19, 8 + b, '#dce4f0');
      }
      p.outline();
    }
  };

  // 3. SKELETON (28x34)
  M.skeleton = {
    w: 28, h: 34, f: 3,
    draw: function (p, f) {
      var bn = '#ece6d4', bnHi = '#ffffff', bnDk = '#a89f8c';
      var clk = '#382a4a', clkDk = '#221830';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 1 : 0;
      // Tattered dark cloak
      p.tri(11, 13 + b, 5 - (f === 1 ? 1 : 0), 29, 13, 28, clk);
      p.line(10, 14 + b, 6, 28, clkDk);
      // Bony legs (feet at y=31, outline y=32)
      p.rect(10, 23, 2, 8, bnDk);
      p.rect(11, 23, 1, 7, bn);
      p.rect(16 + l, 23, 2, 8 - (f === 1 ? 1 : 0), bn);
      p.rect(9, 30, 4, 2, bn);
      p.rect(16 + l, 30, 4, 2, bn);
      // Pelvis & Spine & Ribcage
      p.rect(10, 21 + b, 8, 2, bnDk);
      p.rect(13, 13 + b, 2, 9, bn);
      for (var i = 0; i < 4; i++) {
        p.rect(10, 13 + b + i * 2, 8, 1, i === 0 ? bnHi : bn);
        p.set(11, 13 + b + i * 2, bnDk);
      }
      // Cracked buckler on back arm
      p.ell(7, 18 + b, 3, 4, '#6b4828');
      p.ring(7, 18 + b, 3, 4, '#8a92a0');
      p.set(7, 18 + b, '#c8d0dc');
      p.line(6, 16 + b, 8, 20 + b, '#2a1810'); // crack
      // Detailed Skull
      p.shadeEll(14 + l, 8 + b, 5, 4, bn, bnHi, bnDk);
      p.rect(12 + l, 11 + b, 6, 2, bnDk); // jaw
      // Deep eye sockets + glowing red eye
      p.rect(15 + l, 7 + b, 3, 3, '#140a1e');
      p.rect(11 + l, 7 + b, 2, 3, '#140a1e');
      p.set(16 + l, 8 + b, '#ff2e3a');
      p.set(17 + l, 8 + b, '#ff9a9a');
      // Grinning teeth
      p.rect(12 + l, 12 + b, 6, 1, '#140a1e');
      p.set(13 + l, 12 + b, bnHi); p.set(15 + l, 12 + b, bnHi); p.set(17 + l, 12 + b, bnHi);
      // Front arm + rusty notched sword
      if (f === 2) {
        p.rect(18, 15, 5, 2, bn);
        p.rect(22, 12, 1, 8, '#7a522c');
        p.rect(23, 7, 2, 12, '#9aa4b2');
        p.set(24, 9, '#5a3a28'); // rust notch
        p.set(24, 7, '#ffffff');
      } else {
        p.rect(18, 14 + b, 2, 6, bn);
        p.rect(18, 17 + b, 4, 1, '#7a522c');
        p.rect(20, 7 + b, 2, 12, '#9aa4b2');
        p.set(21, 11 + b, '#6a442c');
        p.set(20, 7 + b, '#dce4f0');
      }
      p.outline();
    }
  };

  // 4. UNDEAD (30x34)
  M.undead = {
    w: 30, h: 34, f: 3,
    draw: function (p, f) {
      var sk = '#789872', skHi = '#9ec296', skDk = '#4a6246';
      var rb = '#483858', rbDk = '#2a1e38';
      var wisp = '#72ff9a', wisp2 = '#b86cff';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0;
      // Legs & dragging feet (y=31, outline y=32)
      p.rect(10, 23, 3, 8, rbDk);
      p.rect(15 + l, 23, 3, 8 - (f === 1 ? 1 : 0), rbDk);
      p.rect(9, 30, 5, 2, skDk);
      p.rect(15 + l, 30, 5, 2, sk);
      // Rotting cloak & exposed ribs
      p.rect(8, 13 + b, 11, 11, rb);
      p.rect(8, 13 + b, 3, 12, rbDk);
      p.rect(12, 15 + b, 5, 5, '#261428'); // cavity
      p.rect(12, 16 + b, 4, 1, '#dcd8c0'); // exposed ribs
      p.rect(12, 18 + b, 4, 1, '#dcd8c0');
      // Hunched head
      p.shadeEll(16 + l, 8 + b, 5, 4, sk, skHi, skDk);
      p.rect(11 + l, 6 + b, 4, 4, rb); // tattered hood remnant
      // Eerie mismatched glowing eyes
      p.rect(17 + l, 7 + b, 2, 2, wisp);
      p.set(18 + l, 7 + b, '#ffffff');
      p.rect(14 + l, 7 + b, 2, 2, wisp2);
      p.rect(16 + l, 11 + b, 4, 1, '#1e0a14');
      // Outstretched clawed arms
      var ay = f === 2 ? 15 : 14 + b;
      p.rect(6, 15 + b, 3, 7, skDk);
      p.rect(18 + l, ay, 8, 3, sk);
      p.rect(18 + l, ay + 3, 4, 2, rb); // hanging sleeve
      p.line(26 + l, ay, 28 + l, ay - 1, '#dce4d8'); // claws
      p.line(26 + l, ay + 2, 28 + l, ay + 3, '#dce4d8');
      // Necromantic floating wisps
      p.set(5, 10 + (f % 2), wisp);
      p.set(6, 9 + (f % 2), '#ffffff');
      p.set(24, 7 - (f % 2), wisp2);
      p.set(8, 26 - (f % 2), wisp);
      p.outline();
    }
  };

  // 5. ORC (36x38)
  M.orc = {
    w: 36, h: 38, f: 3,
    draw: function (p, f) {
      var sk = '#5e9634', skHi = '#84be4e', skDk = '#3a621e';
      var ar = '#5a3a22', mt = '#9aa6b8', mtHi = '#dde6f2', mtDk = '#5c6678';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0;
      // Heavy legs & iron-shod boots (y=35, outline y=36)
      p.rect(10, 27, 5, 8, '#364420');
      p.rect(18 + l, 27, 5, 8 - (f === 1 ? 1 : 0), '#364420');
      p.rect(9, 33, 7, 3, '#2a1a10');
      p.rect(18 + l, 33, 7, 3, '#2a1a10');
      p.rect(10, 33, 5, 1, mt);
      p.rect(19 + l, 33, 5, 1, mt);
      // Hulking muscular torso + leather war harness
      p.shadeEll(16, 19 + b, 9, 8, sk, skHi, skDk);
      p.rect(9, 23 + b, 15, 5, ar);
      p.rect(9, 23 + b, 15, 2, '#c9a24a'); // belt
      p.line(10, 14 + b, 21, 23 + b, ar); // chest strap
      p.line(11, 14 + b, 22, 23 + b, '#7a5230');
      // Spiked Metal Pauldrons
      p.shadeEll(8, 15 + b, 4, 4, mt, mtHi, mtDk);
      p.shadeEll(24, 15 + b, 4, 4, mt, mtHi, mtDk);
      p.set(7, 10 + b, mtHi); p.set(25, 10 + b, mtHi); // spikes
      // Back arm
      p.rect(4, 18 + b, 4, 9, skDk);
      p.rect(4, 24 + b, 4, 2, mt);
      // Brutish Head + warpaint + tusks
      p.shadeEll(17 + l, 9 + b, 6, 5, sk, skHi, skDk);
      p.rect(12 + l, 4 + b, 9, 2, '#1e1a1e'); // dark mohawk/hair
      p.rect(14 + l, 8 + b, 2, 3, '#c82828'); // crimson warpaint
      p.rect(18 + l, 8 + b, 4, 2, '#ff3a28'); // glowing red eye
      p.set(20 + l, 8 + b, '#ffe080');
      p.rect(15 + l, 7 + b, 7, 1, '#1a2810'); // heavy brow
      p.rect(16 + l, 12 + b, 6, 2, '#2a0a0a'); // mouth
      p.rect(17 + l, 11 + b, 2, 3, '#fff8e8'); // upturned tusks!
      p.rect(21 + l, 11 + b, 2, 3, '#fff8e8');
      // Massive Double-Headed Battleaxe
      if (f === 2) {
        p.rect(23, 17, 7, 4, sk);
        p.rect(29, 12, 2, 20, '#6a4220');
        p.ell(30, 12, 5, 5, mt);
        p.ell(30, 12, 3, 3, mtDk);
        p.rect(34, 9, 1, 6, '#ffffff'); // gleaming edge
        p.rect(25, 9, 1, 6, mtHi);
      } else {
        p.rect(24, 17 + b, 4, 5, sk);
        p.rect(27, 7 + b, 2, 23, '#6a4220');
        p.ell(28, 9 + b, 5, 5, mt);
        p.ell(28, 9 + b, 3, 3, mtDk);
        p.rect(32, 6 + b, 1, 6, '#ffffff');
        p.rect(23, 6 + b, 1, 6, mtHi);
      }
      p.outline();
    }
  };

  // 6. FLYING FIEND (36x28)
  M.flyer = {
    w: 36, h: 28, f: 3,
    draw: function (p, f) {
      var bd = '#7c3cb4', bdHi = '#b274ea', bdDk = '#461e70';
      var wg = '#4a2078', wgDk = '#2c104c', rib = '#9a68d0';
      var up = f === 0 ? -5 : (f === 1 ? 1 : 5);
      // Veined bat wings (left & right)
      p.tri(16, 12, 2, 5 + up, 6, 17 + Math.floor(up / 2), wg);
      p.tri(16, 12, 6, 16 + Math.floor(up / 2), 12, 18, wgDk);
      p.line(16, 12, 2, 5 + up, rib);
      p.line(10, 9 + Math.floor(up / 2), 5, 16 + Math.floor(up / 2), rib);
      p.tri(19, 12, 33, 5 + up, 29, 17 + Math.floor(up / 2), wg);
      p.tri(19, 12, 29, 16 + Math.floor(up / 2), 23, 18, wgDk);
      p.line(19, 12, 33, 5 + up, rib);
      p.line(25, 9 + Math.floor(up / 2), 30, 16 + Math.floor(up / 2), rib);
      // Barbed tail with glowing tip
      p.line(14, 17, 7, 22, bdDk);
      p.line(7, 22, 4, 20, bd);
      p.rect(3, 19, 2, 2, '#ff6aff');
      p.set(3, 19, '#ffffff');
      // Body & claws
      p.shadeEll(18, 15, 5, 5, bd, bdHi, bdDk);
      p.rect(16, 20, 2, 4, bdDk);
      p.rect(20, 20, 2, 4, bdDk);
      p.set(17, 24, '#e8e0d0'); p.set(21, 24, '#e8e0d0');
      // Horned skull-like head
      p.shadeEll(24, 13, 5, 4, bd, bdHi, bdDk);
      p.line(21, 9, 19, 5, '#efe6cc');
      p.line(25, 9, 27, 5, '#efe6cc');
      // Glowing eyes & fangs
      p.rect(24, 12, 3, 2, '#ffe84a');
      p.set(26, 13, '#2a0808');
      p.rect(24, 16, 4, 1, '#1c0826');
      p.set(25, 16, '#ffffff'); p.set(27, 16, '#ffffff');
      p.outline();
    }
  };

  // 7. DARK KNIGHT (34x40)
  M.knight = {
    w: 34, h: 40, f: 3,
    draw: function (p, f) {
      var ar = '#2e2e46', arHi = '#52527a', arDk = '#1a1a2c';
      var rn = '#9e68ff', rnHi = '#e0c4ff', pl = '#b82848';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0;
      // Tattered cape
      p.tri(11, 14 + b, 4 - (f === 1 ? 1 : 0), 36, 13, 35, '#281436');
      // Armored greaves (feet at y=37, outline y=38)
      p.rect(10, 27, 5, 10, arDk);
      p.rect(11, 27, 2, 9, ar);
      p.rect(18 + l, 27, 5, 10 - (f === 1 ? 1 : 0), ar);
      p.rect(9, 35, 7, 3, arHi);
      p.rect(18 + l, 35, 7, 3, arHi);
      // Plate cuirass with purple runic engravings
      p.rect(9, 14 + b, 14, 14, ar);
      p.rect(9, 14 + b, 3, 14, arDk);
      p.rect(19, 15 + b, 3, 12, arHi);
      p.rect(14, 16 + b, 2, 10, rn); // central runic line
      p.rect(11, 20 + b, 8, 1, rn);
      p.set(15, 20 + b, rnHi);
      // Heavy spiked pauldrons
      p.shadeEll(8, 15 + b, 4, 4, arHi, '#7a7aa4', arDk);
      p.shadeEll(24, 15 + b, 4, 4, arHi, '#7a7aa4', arDk);
      p.set(7, 10 + b, rnHi); p.set(25, 10 + b, rnHi);
      // Back arm
      p.rect(5, 18 + b, 3, 9, arDk);
      // Horned Greathelm + Crimson Plume
      p.rect(11 + l, 5 + b, 10, 10, arHi);
      p.rect(11 + l, 5 + b, 3, 10, ar);
      p.rect(12 + l, 0 + b, 4, 5, pl); // crimson plume
      p.rect(10 + l, 2 + b, 3, 4, hshade(pl, -0.3));
      p.set(15 + l, 1 + b, '#ff6884');
      p.line(11 + l, 6 + b, 8 + l, 2 + b, '#c8d0e0'); // helm horns
      p.line(21 + l, 6 + b, 24 + l, 2 + b, '#c8d0e0');
      // Glowing purple visor
      p.rect(15 + l, 9 + b, 6, 2, '#100818');
      p.rect(16 + l, 9 + b, 4, 2, rn);
      p.set(19 + l, 9 + b, '#ffffff');
      // Glowing Runic Greatsword
      if (f === 2) {
        p.rect(22, 18, 6, 3, arHi);
        p.rect(28, 13, 3, 17, '#c8d4e8');
        p.rect(29, 14, 1, 15, rnHi);
        p.rect(26, 19, 7, 2, rn);
      } else {
        p.rect(23, 17 + b, 4, 5, arHi);
        p.rect(25, 3 + b, 3, 21, '#c8d4e8');
        p.rect(26, 5 + b, 1, 17, rnHi);
        p.rect(23, 22 + b, 7, 2, rn);
      }
      p.outline();
    }
  };

  // 8. DEMON (40x40)
  M.demon = {
    w: 40, h: 40, f: 3,
    draw: function (p, f) {
      var rd = '#c63228', rdHi = '#f05a46', rdDk = '#78181c';
      var wg = '#58121e', wgDk = '#320812', mg = '#ff9a24', mgHi = '#fff080';
      var b = f === 1 ? 1 : 0, up = f === 1 ? -4 : 2;
      // Large torn bat wings
      p.tri(14, 16, 1, 4 + up, 4, 21 + up, wg);
      p.tri(14, 18, 4, 20 + up, 11, 22, wgDk);
      p.line(14, 16, 1, 4 + up, '#2a0810');
      p.tri(24, 16, 38, 4 + up, 35, 21 + up, wg);
      p.tri(24, 18, 35, 20 + up, 28, 22, wgDk);
      p.line(24, 16, 38, 4 + up, '#2a0810');
      // Spiked tail
      p.line(12, 29, 4, 34, rdDk);
      p.line(4, 34, 2, 30, rd);
      p.tri(1, 29, 3, 27, 4, 31, '#221018');
      // Hooved legs (feet at y=37, outline y=38)
      p.rect(13, 27, 5, 9, rdDk);
      p.rect(21, 27, 5, 9 - (f === 1 ? 1 : 0), rd);
      p.rect(12, 35, 6, 3, '#221418');
      p.rect(21, 35, 6, 3, '#221418');
      // Muscular torso + glowing magma cracks
      p.shadeEll(19, 20 + b, 7, 8, rd, rdHi, rdDk);
      p.line(16, 16 + b, 19, 21 + b, mg);
      p.line(22, 16 + b, 19, 21 + b, mg);
      p.set(19, 20 + b, mgHi);
      p.line(19, 21 + b, 19, 25 + b, mg);
      // Head + Curled Obsidian Horns
      p.shadeEll(19, 10 + b, 5, 5, rd, rdHi, rdDk);
      p.line(14, 7 + b, 9, 2 + b, '#2a222c');
      p.line(9, 2 + b, 12, 0 + b, '#4a3e4e');
      p.line(24, 7 + b, 29, 2 + b, '#2a222c');
      p.line(29, 2 + b, 26, 0 + b, '#4a3e4e');
      // Blazing eyes & fangs
      p.rect(20, 9 + b, 3, 2, '#ffe84a');
      p.rect(15, 9 + b, 3, 2, '#ffe84a');
      p.rect(16, 13 + b, 6, 1, '#240808');
      p.set(17, 14 + b, '#ffffff'); p.set(20, 14 + b, '#ffffff');
      // Clawed arm holding blazing fireball
      var ay = f === 2 ? 15 : 17 + b;
      p.rect(25, ay, 7, 4, rd);
      p.ell(34, ay + 1, 4, 4, '#ff5a1a');
      p.ell(34, ay + 1, 2, 2, '#ffe04a');
      p.set(34, ay, '#ffffff');
      p.outline();
    }
  };

  // 9. ELITE CHAMPION (40x42)
  M.elite = {
    w: 40, h: 42, f: 3,
    draw: function (p, f) {
      var gd = '#ffc838', gdHi = '#fff4b0', gdDk = '#a87418';
      var iv = '#f0e8d0', cr = '#c82a34', bl = '#2c5ad0';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0;
      // Flowing Royal Crimson Cape
      p.tri(12, 15 + b, 3 - (f === 1 ? 1 : 0), 38, 15, 38, cr);
      p.line(12, 16 + b, 5, 37, '#ff5a5a');
      p.line(4, 38, 14, 38, gd);
      // Golden greaves (feet at y=39, outline y=40)
      p.rect(12, 28, 5, 10, gdDk);
      p.rect(21 + l, 28, 5, 10 - (f === 1 ? 1 : 0), gdDk);
      p.rect(11, 36, 7, 4, gd);
      p.rect(21 + l, 36, 7, 4, gd);
      p.rect(12, 36, 4, 1, gdHi);
      p.rect(22 + l, 36, 4, 1, gdHi);
      // Radiant Ivory & Gold Cuirass
      p.rect(10, 14 + b, 17, 15, iv);
      p.rect(10, 14 + b, 17, 4, gd);
      p.rect(10, 24 + b, 17, 3, gd);
      p.rect(17, 17 + b, 3, 9, cr); // royal tabard stripe
      p.set(18, 19 + b, gdHi);
      // Winged Golden Pauldrons
      p.shadeEll(9, 15 + b, 4, 4, gd, gdHi, gdDk);
      p.shadeEll(28, 15 + b, 4, 4, gd, gdHi, gdDk);
      // Plumed Winged Helm
      p.rect(13 + l, 5 + b, 11, 10, gd);
      p.rect(14 + l, 5 + b, 5, 3, gdHi);
      p.rect(15 + l, 0 + b, 5, 5, cr); // plume
      p.set(18 + l, 1 + b, '#ff8080');
      p.line(12 + l, 6 + b, 9 + l, 2 + b, '#ffffff'); // helm wings
      p.line(24 + l, 6 + b, 27 + l, 2 + b, '#ffffff');
      p.rect(17 + l, 9 + b, 6, 2, '#181024');
      p.set(20 + l, 9 + b, '#fff8a0');
      // Lion-Crested Tower Shield
      p.rect(2, 16 + b, 9, 15, bl);
      p.rect(2, 16 + b, 9, 2, gdHi);
      p.rect(2, 29 + b, 9, 2, gdDk);
      p.rect(2, 16 + b, 2, 15, gd);
      p.rect(9, 16 + b, 2, 15, gd);
      p.ell(6, 23 + b, 2, 2, gdHi); // lion emblem
      // Holy Halberd / Greatsword
      if (f === 2) {
        p.rect(27, 18, 7, 3, gd);
        p.rect(34, 7, 3, 24, '#fffbe0');
        p.rect(35, 9, 1, 20, '#ffffff');
        p.rect(32, 19, 6, 2, gdHi);
      } else {
        p.rect(28, 17 + b, 4, 5, gd);
        p.rect(30, 3 + b, 3, 22, '#fffbe0');
        p.rect(31, 4 + b, 1, 19, '#ffffff');
        p.rect(28, 22 + b, 7, 2, gdHi);
      }
      p.outline();
    }
  };

  // 10. OGRE WARLORD — MINIBOSS (60x60)
  M.miniboss = {
    w: 60, h: 60, f: 3,
    draw: function (p, f) {
      var sk = '#8e7046', skHi = '#b89464', skDk = '#5a4224';
      var ir = '#687080', irHi = '#a8b4c8', irDk = '#363a46';
      var b = f === 1 ? 1 : 0, l = f === 2 ? 2 : 0, i;
      // Massive Tree-trunk Legs & Iron Boots (feet at y=57, outline y=58)
      p.rect(14, 42, 10, 14, '#443220');
      p.rect(31 + l, 42, 10, 14 - (f === 1 ? 1 : 0), '#443220');
      p.rect(12, 53, 13, 5, irDk);
      p.rect(30 + l, 53, 13, 5, irDk);
      p.rect(13, 53, 10, 2, ir);
      p.rect(31 + l, 53, 10, 2, ir);
      // Towering Muscular Torso
      p.shadeEll(27, 30 + b, 16, 15, sk, skHi, skDk);
      // Leather war-kilt & Skull-Studded Belt
      p.rect(12, 37 + b, 30, 7, '#4a2e1a');
      p.rect(12, 37 + b, 30, 3, '#c9a24a');
      for (i = 0; i < 4; i++) {
        var sx = 15 + i * 7;
        p.ell(sx, 38 + b, 2, 2, '#f0ead6'); // belt skulls!
        p.set(sx - 1, 38 + b, '#140a1e');
        p.set(sx + 1, 38 + b, '#140a1e');
      }
      // Horned Spiked Iron Pauldrons
      p.shadeEll(10, 22 + b, 7, 6, ir, irHi, irDk);
      p.shadeEll(44, 22 + b, 7, 6, ir, irHi, irDk);
      p.line(7, 17 + b, 3, 11 + b, '#efe6cc'); // pauldron horns
      p.line(47, 17 + b, 51, 11 + b, '#efe6cc');
      p.set(10, 15 + b, irHi); p.set(44, 15 + b, irHi);
      // Back massive arm + iron bracer
      p.rect(3, 25 + b, 7, 15, skDk);
      p.rect(3, 34 + b, 7, 4, ir);
      // Scarred Fierce Head
      p.shadeEll(28 + l, 12 + b, 9, 8, sk, skHi, skDk);
      p.rect(20 + l, 16 + b, 16, 5, sk);
      p.line(24 + l, 7 + b, 27 + l, 14 + b, '#6a2828'); // battle scar
      // Head horns
      p.line(20 + l, 6 + b, 17 + l, 1 + b, '#efe6cc');
      p.line(36 + l, 6 + b, 39 + l, 1 + b, '#efe6cc');
      // Glowing red eyes, heavy brow, big fangs
      p.rect(21 + l, 9 + b, 14, 2, '#2a1810');
      p.rect(23 + l, 11 + b, 4, 3, '#ff2e24');
      p.rect(30 + l, 11 + b, 4, 3, '#ff2e24');
      p.set(25 + l, 11 + b, '#ffe080'); p.set(32 + l, 11 + b, '#ffe080');
      p.rect(23 + l, 17 + b, 11, 2, '#240808');
      p.rect(24 + l, 15 + b, 2, 4, '#fff8e8');
      p.rect(31 + l, 15 + b, 2, 4, '#fff8e8');
      // Massive Chained Spiked War-Maul
      if (f === 2) {
        p.rect(42, 24, 10, 6, sk);
        p.rect(47, 25, 4, 28, '#6a4020');
        p.shadeEll(50, 21, 8, 7, ir, irHi, irDk);
        p.set(50, 13, '#ffffff'); p.set(58, 21, '#ffffff'); p.set(42, 21, '#ffffff');
      } else {
        p.rect(43, 24 + b, 7, 7, sk);
        p.rect(47, 10 + b, 4, 34, '#6a4020');
        p.shadeEll(49, 10 + b, 8, 7, ir, irHi, irDk);
        p.set(49, 2 + b, '#ffffff'); p.set(57, 10 + b, '#ffffff'); p.set(41, 10 + b, '#ffffff');
      }
      p.outline();
    }
  };

  // 11. ABYSS DRAGON — WORLDBOSS (78x64)
  M.worldboss = {
    w: 78, h: 64, f: 3,
    draw: function (p, f) {
      var sc = '#9e2234', scHi = '#d64454', scDk = '#560e1c';
      var ob = '#281828', wg = '#521024', wgDk = '#2c0816';
      var bl = '#e8a878', blDk = '#b8764c';
      var mg = '#ff8a20', mgHi = '#fff080';
      var b = f === 1 ? 1 : 0, up = f === 1 ? -7 : (f === 2 ? 2 : 4), i;
      // Massive Ribbed Bat-Dragon Wings
      p.tri(30, 26, 4, 4 + up, 8, 30 + Math.floor(up / 2), wg);
      p.tri(30, 28, 8, 29 + Math.floor(up / 2), 20, 34, wgDk);
      p.line(30, 26, 4, 4 + up, ob);
      p.line(30, 25, 16, 2 + up, ob);
      p.line(18, 15 + Math.floor(up / 2), 8, 29 + Math.floor(up / 2), scDk);
      p.line(23, 20 + Math.floor(up / 2), 16, 32, scDk);
      p.set(4, 3 + up, '#f0e6cc'); // wing claw
      // Curved Spiked Tail
      p.line(22, 46, 8, 54, sc); p.line(22, 47, 8, 55, scDk); p.line(22, 48, 10, 57, scDk);
      p.line(8, 54, 2, 48, sc); p.line(8, 55, 2, 49, scDk);
      p.tri(1, 47, 4, 45, 4, 51, ob); // tail blade
      // Powerful Dragon Legs & Claws (feet at y=61, outline y=62)
      p.rect(24, 46, 8, 14, scDk);
      p.rect(40, 46, 8, 14 - (f === 1 ? 1 : 0), sc);
      p.rect(22, 58, 11, 4, ob);
      p.rect(39, 58, 11, 4, ob);
      p.set(32, 60, '#f4ebd4'); p.set(49, 60, '#f4ebd4'); // claws
      // Scaled Torso + Segmented Belly + Glowing Molten Core
      p.shadeEll(36, 36 + b, 16, 13, sc, scHi, scDk);
      p.shadeEll(39, 40 + b, 10, 9, bl, '#ffd0a4', blDk);
      for (i = 0; i < 4; i++) p.rect(31, 35 + b + i * 3, 15, 1, blDk);
      // Glowing molten chest core
      p.ell(44, 33 + b, 4, 4, '#ff4814');
      p.ell(44, 33 + b, 2, 2, mg);
      p.set(44, 33 + b, mgHi);
      // Dorsal obsidian spines
      for (i = 0; i < 6; i++) {
        p.tri(24 + i * 4, 24 + b - (i % 2) * 2, 26 + i * 4, 19 + b - (i % 2) * 2, 28 + i * 4, 24 + b, ob);
      }
      // Muscular Neck & Horned Royal Dragon Head
      p.rect(45, 16 + b, 9, 20, sc);
      p.rect(46, 17 + b, 3, 18, scHi);
      p.shadeEll(56, 14 + b, 10, 7, sc, scHi, scDk);
      p.rect(61, 15 + b, 10, 6, sc); // snout
      p.rect(61, 15 + b, 9, 2, scHi);
      // Crown of Curved Obsidian & Ivory Horns
      p.line(50, 9 + b, 44, 2 + b, '#efe6cc');
      p.line(51, 9 + b, 46, 2 + b, ob);
      p.line(54, 8 + b, 50, 1 + b, '#efe6cc');
      p.line(58, 9 + b, 56, 4 + b, '#efe6cc');
      // Blazing Dragon Eye & Fanged Jaws
      p.rect(57, 11 + b, 4, 3, '#ffe84a');
      p.set(59, 12 + b, '#2a0808');
      p.set(57, 11 + b, '#ffffff');
      p.rect(62, 20 + b, 9, 2, '#24080c');
      for (i = 0; i < 4; i++) p.set(63 + i * 2, 21 + b, '#ffffff');
      // Blazing Fire Breath on Frame 2!
      if (f === 2) {
        p.tri(70, 19, 77, 12, 77, 26, '#ff4a18');
        p.tri(70, 19, 77, 15, 77, 23, '#ffae24');
        p.tri(71, 19, 76, 17, 76, 21, '#fff6a0');
        p.set(72, 19, '#ffffff');
      }
      p.outline();
    }
  };
  Art.MON = M;

  /* ------------------------ ITEM ICONS (24x24 pixel art) ------------------------ */
  var PAL = {
    N:   { m: '#9ca6b4', d: '#586270', l: '#e2e8f2', g: '#cfd6e0', h: '#7a5230', s: null },
    R:   { m: '#4c9dff', d: '#245aa8', l: '#b4dcff', g: '#72f0ff', h: '#6a482c', s: null },
    SR:  { m: '#b46cff', d: '#6424a8', l: '#e8c4ff', g: '#ff7ae8', h: '#4a2662', s: null },
    SSR: { m: '#ffc93c', d: '#a66e14', l: '#fff4a8', g: '#ff4e3e', h: '#684414', s: '#fff6b8' },
    UR:  { m: '#ff3b58', d: '#861028', l: '#ffd0da', g: '#64ffff', h: '#3a1428', s: '#72ffff' }
  };

  var ICON = {
    sword: function (p, c) {
      // Diagonal beveled blade from top-right to bottom-left
      for (var i = 0; i < 12; i++) {
        p.set(18 - i, 4 + i, c.l);
        p.set(19 - i, 5 + i, c.m);
        p.set(18 - i, 5 + i, i % 3 === 0 ? '#ffffff' : c.l);
        p.set(20 - i, 5 + i, c.d);
      }
      p.rect(18, 3, 3, 3, c.l); p.set(20, 3, '#ffffff'); // tip
      // Ornate crossguard
      p.line(5, 12, 11, 18, c.g); p.line(6, 11, 12, 17, c.m); p.set(8, 15, '#ffffff');
      // Wrapped grip + gem pommel
      p.line(4, 19, 8, 15, c.h); p.line(5, 20, 9, 16, c.d);
      p.rect(3, 19, 2, 2, c.g); p.set(3, 19, '#ffffff');
    },
    greatsword: function (p, c) {
      for (var i = 0; i < 13; i++) {
        p.set(18 - i, 3 + i, c.l);
        p.set(19 - i, 3 + i, '#ffffff');
        p.set(19 - i, 4 + i, c.m);
        p.set(20 - i, 4 + i, c.m);
        p.set(20 - i, 5 + i, c.d);
      }
      p.rect(19, 2, 3, 3, '#ffffff');
      p.line(4, 11, 12, 19, c.g); p.line(5, 10, 13, 18, c.d);
      p.rect(7, 14, 2, 2, c.g); p.set(7, 14, '#ffffff');
      p.line(2, 21, 7, 16, c.h); p.line(3, 21, 8, 16, c.d);
      p.rect(2, 20, 2, 2, c.g);
    },
    bow: function (p, c) {
      for (var i = 0; i < 18; i++) {
        var x = Math.round(5 + 10 * Math.sin(i / 17 * Math.PI));
        p.set(x, 3 + i, c.l);
        p.set(x + 1, 3 + i, c.m);
        p.set(x + 2, 3 + i, c.d);
      }
      p.line(5, 3, 5, 20, '#eef4ff');
      // Fletched arrow
      p.line(4, 12, 19, 12, c.h);
      p.tri(18, 9, 22, 12, 18, 15, c.g);
      p.set(21, 12, '#ffffff');
      p.line(3, 10, 5, 12, c.l); p.line(3, 14, 5, 12, c.l);
    },
    staff: function (p, c) {
      p.line(4, 21, 15, 10, c.h); p.line(5, 21, 16, 10, c.d);
      // Ornate gold cradle
      p.ring(16, 7, 4, 4, c.m);
      p.ell(16, 7, 3, 3, c.g);
      p.set(15, 6, '#ffffff'); p.set(16, 5, '#ffffff');
      p.set(16, 2, c.l); p.set(21, 7, c.l); p.set(11, 7, c.l);
    },
    dagger: function (p, c) {
      for (var i = 0; i < 9; i++) {
        p.set(17 - i, 5 + i, c.l);
        p.set(18 - i, 6 + i, c.m);
        p.set(18 - i, 5 + i, i < 3 ? '#ffffff' : c.l);
      }
      p.set(19, 4, '#ffffff');
      p.line(7, 12, 12, 17, c.g);
      p.line(5, 19, 9, 15, c.h); p.line(6, 19, 10, 15, c.d);
      p.rect(4, 18, 2, 2, c.g);
    },
    shield: function (p, c) {
      p.rect(5, 3, 14, 11, c.m);
      p.rect(6, 14, 12, 3, c.m);
      p.rect(8, 17, 8, 2, c.m);
      p.rect(10, 19, 4, 2, c.d);
      p.rect(5, 3, 14, 2, c.l);
      p.rect(5, 3, 2, 11, c.l);
      p.rect(17, 4, 2, 10, c.d);
      // Central cross & gem boss
      p.rect(11, 5, 2, 14, c.l);
      p.rect(7, 9, 10, 2, c.l);
      p.ell(12, 10, 2, 2, c.g);
      p.set(11, 9, '#ffffff');
    },
    orb: function (p, c) {
      p.shadeEll(12, 10, 7, 7, c.m, c.l, c.d);
      p.ell(12, 10, 4, 4, c.g);
      p.rect(8, 6, 3, 2, '#ffffff');
      p.set(8, 8, '#ffffff');
      p.rect(7, 17, 10, 2, c.m);
      p.rect(6, 19, 12, 2, c.d);
      p.rect(9, 17, 6, 1, c.l);
    },
    helmet: function (p, c) {
      p.shadeEll(12, 11, 7, 7, c.m, c.l, c.d);
      p.rect(5, 11, 14, 8, c.m);
      p.rect(5, 17, 14, 2, c.d);
      p.rect(6, 7, 4, 2, '#ffffff');
      p.rect(9, 12, 10, 3, '#140a1e'); // visor
      p.rect(11, 12, 2, 7, c.d); // nose guard
      p.rect(10, 2, 4, 4, c.g); // crest
      p.set(11, 2, '#ffffff');
    },
    armor: function (p, c) {
      p.rect(6, 5, 12, 15, c.m);
      p.rect(6, 5, 3, 15, c.l);
      p.rect(15, 6, 3, 14, c.d);
      // Pauldrons
      p.shadeEll(5, 7, 3, 3, c.l, '#ffffff', c.m);
      p.shadeEll(19, 7, 3, 3, c.l, '#ffffff', c.m);
      p.rect(9, 4, 6, 2, '#140a1e'); // collar opening
      p.rect(6, 15, 12, 2, c.d); // belt
      p.rect(11, 7, 2, 11, c.l);
      p.ell(12, 11, 2, 2, c.g);
      p.set(11, 10, '#ffffff');
    },
    ring: function (p, c) {
      p.ring(12, 14, 6, 6, c.m);
      p.ring(12, 14, 5, 5, c.l);
      p.ring(12, 15, 5, 5, c.d);
      p.ell(12, 7, 3, 3, c.g);
      p.set(11, 6, '#ffffff'); p.set(12, 5, '#ffffff');
      p.rect(8, 8, 2, 2, c.l); p.rect(14, 8, 2, 2, c.l);
    },
    necklace: function (p, c) {
      p.line(4, 4, 10, 14, c.d); p.line(20, 4, 14, 14, c.d);
      p.line(5, 4, 11, 13, c.l); p.line(19, 4, 13, 13, c.l);
      p.rect(9, 13, 6, 2, c.m);
      p.ell(12, 17, 4, 4, c.g);
      p.ring(12, 17, 4, 4, c.m);
      p.set(10, 15, '#ffffff'); p.set(11, 15, '#ffffff');
    },
    artifact: function (p, c) {
      // Ornate Royal Chalice / Relic
      p.rect(6, 18, 12, 3, c.d);
      p.rect(8, 16, 8, 2, c.m);
      p.rect(10, 11, 4, 5, c.m);
      p.rect(5, 4, 14, 7, c.m);
      p.rect(5, 4, 14, 2, c.l);
      p.rect(3, 5, 2, 4, c.d);
      p.rect(19, 5, 2, 4, c.d);
      p.ell(12, 7, 2, 2, c.g);
      p.set(11, 6, '#ffffff');
    }
  };

  Art.drawIcon = function (type, rar) {
    var p = new PX(24, 24), c = PAL[rar] || PAL.N;
    ICON[type](p, c);
    // Subtle glowing rune sparkles for SSR / UR!
    if (c.s) {
      p.set(3, 3, c.s); p.set(2, 3, '#ffffff'); p.set(3, 2, '#ffffff');
      p.set(20, 20, c.s); p.set(21, 20, '#ffffff');
      if (rar === 'UR') {
        p.set(20, 4, c.s); p.set(4, 20, c.s);
      }
    }
    p.outline();
    return p.canvas();
  };

  /* ------------------------ TREASURE CHEST (56x50) & FX ------------------------ */
  function chest(state) {
    var p = new PX(56, 50);
    var wd = '#7d4420', wdHi = '#a86234', wdDk = '#4a2410';
    var gd = '#ffc93c', gdHi = '#fff4a8', gdDk = '#a87014';
    var gem = '#38e8ff', i;

    // Base box
    p.rect(6, 25, 44, 21, wd);
    p.rect(6, 25, 44, 3, wdHi);
    for (i = 0; i < 4; i++) p.rect(7, 29 + i * 4, 42, 1, wdDk);
    // Riveted gold bands
    p.rect(6, 25, 5, 21, gd); p.rect(7, 25, 2, 21, gdHi); p.rect(10, 25, 1, 21, gdDk);
    p.rect(45, 25, 5, 21, gd); p.rect(46, 25, 2, 21, gdHi); p.rect(49, 25, 1, 21, gdDk);
    p.rect(6, 42, 44, 4, gd); p.rect(6, 42, 44, 1, gdHi); p.rect(6, 45, 44, 1, gdDk);
    // Corner rivets
    p.set(8, 28, gdDk); p.set(8, 36, gdDk); p.set(47, 28, gdDk); p.set(47, 36, gdDk);

    if (state === 0) {
      // Closed ornate arched lid
      p.ell(28, 20, 22, 10, wd);
      p.rect(6, 19, 44, 7, wd);
      for (i = 0; i < 4; i++) p.rect(10, 12 + i * 3, 36, 1, i % 2 ? wdDk : wdHi);
      // Gold straps across lid
      p.rect(6, 14, 5, 12, gd); p.rect(7, 14, 2, 12, gdHi);
      p.rect(45, 14, 5, 12, gd); p.rect(46, 14, 2, 12, gdHi);
      p.rect(25, 10, 6, 16, gd); p.rect(26, 10, 2, 16, gdHi);
      // Glowing emerald/cyan jewel inlay on lid
      p.ell(28, 16, 2, 2, gem); p.set(27, 15, '#ffffff');
    } else if (state === 1) {
      // Cracking open with radiant golden light spilling out
      p.rect(8, 5, 40, 14, wdDk);
      p.rect(6, 5, 5, 14, gd); p.rect(45, 5, 5, 14, gd);
      p.rect(10, 7, 36, 10, wd);
      p.rect(8, 20, 40, 6, '#fff8c4');
      p.rect(12, 21, 32, 4, '#ffffff');
      p.rect(6, 20, 5, 6, gd); p.rect(45, 20, 5, 6, gd);
    } else {
      // Wide open with radiant golden treasure glow
      p.rect(8, 3, 40, 14, wdDk);
      p.rect(6, 3, 5, 14, gd); p.rect(45, 3, 5, 14, gd);
      p.rect(10, 5, 36, 10, wd);
      p.rect(25, 3, 6, 14, gd);
      // Radiant golden interior
      p.rect(8, 17, 40, 9, '#ffd84a');
      p.rect(11, 18, 34, 7, '#fff8c0');
      p.rect(15, 19, 26, 5, '#ffffff');
      // Treasure coin & gem sparkles peeking out
      p.ell(18, 23, 2, 2, '#ff4a5e'); p.set(17, 22, '#ffffff');
      p.ell(37, 23, 2, 2, '#38e8ff'); p.set(36, 22, '#ffffff');
      p.rect(6, 17, 5, 9, gd); p.rect(45, 17, 5, 9, gd);
    }

    // Ornate lock plate
    if (state !== 2) {
      p.rect(23, 24, 10, 9, gd);
      p.rect(24, 25, 8, 7, gdHi);
      p.rect(25, 26, 6, 5, gd);
      p.rect(27, 27, 2, 4, state === 1 ? '#ffffff' : '#140a1e');
      if (state === 0) p.set(27, 27, '#fff4a8');
    }

    p.outline();
    return p.canvas();
  }

  function gemSprite() {
    var p = new PX(14, 16), c = '#38e0ff';
    p.rect(4, 2, 6, 1, '#a8f6ff');
    p.rect(2, 3, 10, 2, c);
    p.rect(1, 5, 12, 3, c);
    p.rect(2, 8, 10, 2, '#1ea8e0');
    p.rect(4, 10, 6, 2, '#1a88c4');
    p.rect(6, 12, 2, 2, '#126498');
    // Facet speculars
    p.rect(4, 3, 3, 2, '#ffffff');
    p.rect(2, 5, 3, 2, '#c8ffff');
    p.rect(8, 6, 3, 2, '#1890cc');
    p.set(9, 4, '#a8f6ff');
    p.outline('#0a2444');
    return p.canvas();
  }

  function sqr(w, h, c) { var p = new PX(w, h); p.rect(0, 0, w, h, c); return p.canvas(); }

  function slashFx() {
    var p = new PX(36, 36), i;
    for (i = 0; i < 36; i++) {
      var t = i / 35;
      var a = -1.05 + t * 2.1;
      var r = 14;
      var x = 16 + Math.cos(a + 2.2) * r * 1.18;
      var y = 18 + Math.sin(a + 2.2) * r;
      var thick = Math.sin(t * Math.PI);
      if (thick > 0.2) p.rect(x - 1, y - 1, 3, 3, '#c8e4ff');
      if (thick > 0.45) p.rect(x, y, 2, 2, '#ffffff');
      else p.set(x, y, '#ffffff');
    }
    p.set(26, 8, '#ffffff'); p.set(28, 27, '#ffffff');
    return p.canvas();
  }

  function spark() {
    var p = new PX(9, 9);
    p.rect(4, 0, 1, 9, '#d8f4ff');
    p.rect(0, 4, 9, 1, '#d8f4ff');
    p.rect(4, 2, 1, 5, '#ffffff');
    p.rect(2, 4, 5, 1, '#ffffff');
    p.rect(3, 3, 3, 3, '#ffffff');
    return p.canvas();
  }

  function ringFx() {
    var p = new PX(44, 44);
    p.ring(22, 22, 19, 19, '#d8e8ff');
    p.ring(22, 22, 18, 18, '#ffffff');
    return p.canvas();
  }

  function orbFx() {
    var p = new PX(14, 14);
    p.ell(7, 7, 5, 5, '#d0e4ff');
    p.ell(7, 7, 3, 3, '#ffffff');
    p.set(5, 5, '#ffffff');
    return p.canvas();
  }

  function arrowFx() {
    var p = new PX(22, 7);
    p.rect(2, 3, 15, 1, '#e0c088');
    p.rect(2, 4, 14, 1, '#9a7444');
    // Broadhead
    p.tri(16, 1, 21, 3, 16, 5, '#dce6f4');
    p.rect(17, 3, 4, 1, '#ffffff');
    // Fletching feathers
    p.line(0, 1, 3, 3, '#ffffff');
    p.line(0, 5, 3, 3, '#e0e8f4');
    p.line(2, 1, 5, 3, '#ffffff');
    p.line(2, 5, 5, 3, '#e0e8f4');
    return p.canvas();
  }

  function fireFx() {
    var p = new PX(18, 18);
    p.ell(10, 9, 6, 6, '#ff4818');
    p.ell(11, 9, 4, 4, '#ff9c24');
    p.ell(12, 9, 2, 2, '#fff490');
    p.set(13, 9, '#ffffff');
    // Flame tails
    p.tri(9, 4, 1, 6, 8, 9, '#ff4818');
    p.tri(9, 13, 2, 12, 8, 9, '#ff6818');
    p.set(3, 8, '#ffae24'); p.set(0, 9, '#ff4818');
    return p.canvas();
  }

  function crossFx() {
    var p = new PX(13, 13);
    p.rect(5, 0, 3, 13, '#d8ffe8');
    p.rect(0, 5, 13, 3, '#d8ffe8');
    p.rect(6, 1, 1, 11, '#ffffff');
    p.rect(1, 6, 11, 1, '#ffffff');
    p.rect(5, 5, 3, 3, '#ffffff');
    return p.canvas();
  }

  function glow() {
    var c = document.createElement('canvas');
    c.width = c.height = 64;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  var TABICON = {
    battle: function (p) {
      p.line(2, 13, 11, 2, '#dce6f4'); p.line(3, 13, 12, 2, '#ffffff');
      p.line(13, 13, 4, 2, '#b8c4d8'); p.line(12, 13, 3, 2, '#eef4ff');
      p.rect(1, 11, 4, 2, '#ffd23c'); p.rect(11, 11, 4, 2, '#ffd23c');
      p.set(2, 14, '#7a4e26'); p.set(13, 14, '#7a4e26');
    },
    summon: function (p) {
      p.rect(2, 7, 12, 7, '#7d4420'); p.rect(2, 4, 12, 4, '#a86234');
      p.rect(2, 7, 12, 1, '#ffc93c'); p.rect(7, 7, 2, 3, '#fff4a8');
      p.set(8, 1, '#ffffff'); p.rect(7, 2, 3, 1, '#fff0a0'); p.rect(8, 0, 1, 3, '#fff0a0');
    },
    characters: function (p) {
      p.shadeEll(8, 5, 3, 3, '#f0c090', '#ffe0c0', '#c48c60');
      p.rect(5, 2, 7, 2, '#6b4423');
      p.rect(4, 9, 8, 5, '#3a6fb0'); p.rect(7, 9, 2, 5, '#ffd23c');
    },
    inventory: function (p) {
      p.shadeEll(8, 10, 5, 4, '#8a5a2b', '#b8824a', '#5a3614');
      p.rect(6, 3, 4, 3, '#6b4423'); p.rect(5, 5, 6, 2, '#ffd23c'); p.rect(7, 9, 2, 3, '#fff0a0');
    },
    equipment: function (p) {
      p.rect(4, 3, 8, 11, '#8a94a4'); p.rect(1, 3, 4, 4, '#c4cedc'); p.rect(11, 3, 4, 4, '#c4cedc');
      p.rect(6, 2, 4, 2, '#140a1e'); p.rect(7, 5, 2, 7, '#ffd23c');
    },
    collection: function (p) {
      p.rect(2, 2, 12, 12, '#6a2ab0'); p.rect(3, 3, 10, 10, '#f4e8cc');
      p.rect(7, 2, 2, 12, '#6a2ab0');
      p.rect(4, 5, 3, 1, '#7a5a3a'); p.rect(4, 7, 3, 1, '#7a5a3a');
      p.rect(10, 5, 3, 1, '#7a5a3a'); p.rect(10, 7, 3, 1, '#7a5a3a');
      p.set(11, 10, '#ffc93c');
    },
    gear: function (p) {
      p.ring(8, 8, 4, 4, '#ffd23c'); p.ring(8, 8, 3, 3, '#c9942a');
      for (var a = 0; a < 8; a++) {
        var x = 8 + Math.round(Math.cos(a * Math.PI / 4) * 6);
        var y = 8 + Math.round(Math.sin(a * Math.PI / 4) * 6);
        p.rect(x - 1, y - 1, 2, 2, '#ffd23c');
      }
      p.rect(7, 7, 2, 2, '#5a4424');
    },
    star: function (p) {
      p.rect(7, 1, 2, 14, '#ffc93c'); p.rect(1, 7, 14, 2, '#ffc93c');
      p.rect(4, 4, 8, 8, '#ffc93c'); p.rect(6, 6, 4, 4, '#fff8c0');
      p.set(7, 7, '#ffffff');
    },
    gem: function (p) {
      var c = '#38e0ff';
      p.rect(5, 2, 6, 1, '#a8f6ff'); p.rect(3, 3, 10, 3, c); p.rect(2, 6, 12, 2, c);
      p.rect(3, 8, 10, 2, '#1ea8e0'); p.rect(5, 10, 6, 2, '#1884be'); p.rect(7, 12, 2, 2, '#106094');
      p.rect(4, 3, 3, 2, '#ffffff');
    }
  };

  /* ------------------------ PARALLAX BACKGROUNDS (320px wide) ------------------------ */
  function rng(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }

  function bgLayers(z, zi) {
    var W = 320, H = 180, R = rng(100 + zi * 13), L = {}, x, y, p, i;

    // 1. SKY (320x180) with Bayer-dithered gradient, twinkling stars, cratered moon, clouds
    p = new PX(W, H);
    var bands = z.sky;
    for (y = 0; y < H; y++) {
      var t = Math.min(0.999, (y / 145) * (bands.length - 1));
      var k = Math.min(bands.length - 2, Math.floor(t));
      var f = t - k;
      var c1 = bands[k], c2 = bands[k + 1];
      var thresh = f * 16;
      for (x = 0; x < W; x++) {
        p.set(x, y, BAYER4[y & 3][x & 3] < thresh ? c2 : c1);
      }
    }
    // Twinkling stars & cross-stars
    var starCount = zi === 2 ? 35 : 75;
    for (i = 0; i < starCount; i++) {
      var sx = Math.floor(R() * W), sy = Math.floor(R() * 88);
      var sc = zi === 2 ? '#ffb878' : (i % 4 === 0 ? '#a8d8ff' : '#fff8e0');
      p.set(sx, sy, sc);
      if (i % 11 === 0 && sy < 65) {
        p.set(sx - 1, sy, hshade(sc, -0.35)); p.set(sx + 1, sy, hshade(sc, -0.35));
        p.set(sx, sy - 1, hshade(sc, -0.35)); p.set(sx, sy + 1, hshade(sc, -0.35));
        p.set(sx, sy, '#ffffff');
      }
    }
    // Detailed Cratered Moon with soft dithered pixel halo
    var mx = 234, my = 40, mr = 14;
    var haloC = hshade(z.moon, -0.35);
    for (y = my - 22; y <= my + 22; y++) {
      for (x = mx - 22; x <= mx + 22; x++) {
        var dist = Math.sqrt((x - mx) * (x - mx) + (y - my) * (y - my));
        if (dist > mr && dist < 21) {
          var hr = (21 - dist) / 7 * 9;
          if (BAYER4[y & 3][x & 3] < hr) p.set(x, y, haloC);
        }
      }
    }
    p.shadeEll(mx, my, mr, mr, z.moon, '#ffffff', hshade(z.moon, -0.22));
    // Moon craters
    p.ell(mx - 4, my - 3, 3, 2, hshade(z.moon, -0.18));
    p.ell(mx + 5, my + 4, 2, 2, hshade(z.moon, -0.22));
    p.ell(mx - 2, my + 6, 2, 1, hshade(z.moon, -0.15));
    // Wispy pixel clouds
    var cldC = hshade(bands[1], 0.16), cldHi = hshade(bands[2], 0.2);
    for (i = 0; i < 6; i++) {
      var cx = Math.floor(R() * W), cy = 54 + Math.floor(R() * 44), cw = 16 + Math.floor(R() * 24);
      p.ell(cx, cy, cw, 3, cldC);
      p.ell(cx - 4, cy - 2, Math.floor(cw * 0.6), 2, cldHi);
    }
    // Zone 2 rising embers in sky
    if (zi === 2) {
      for (i = 0; i < 30; i++) {
        p.set(Math.floor(R() * W), 70 + Math.floor(R() * 80), i % 3 ? '#ff9a2b' : '#fff080');
      }
    }
    L.sky = p.canvas();

    // 2. MOUNTAINS (320x70, seamless tile)
    p = new PX(W, 70); p.wrap = true;
    var mHi = hshade(z.mount, 0.28), mDk = hshade(z.mount, -0.26);
    for (x = 0; x < W; x++) {
      var h = 28 + 16 * Math.sin(2 * Math.PI * 2 * x / W) +
        9 * Math.sin(2 * Math.PI * 5 * x / W + 1.1) +
        5 * Math.sin(2 * Math.PI * 9 * x / W + 2.3);
      var topY = Math.floor(70 - h);
      var slope = Math.cos(2 * Math.PI * 2 * x / W) + 0.6 * Math.cos(2 * Math.PI * 5 * x / W + 1.1);
      for (y = topY; y < 70; y++) {
        var col = y < topY + 2 ? mHi : (slope > 0.2 ? z.mount : mDk);
        p.set(x, y, col);
      }
    }
    if (zi === 0) {
      // Distant Fantasy Castle silhouette on misty peak
      var casX = 112, casY = 26;
      p.rect(casX, casY, 22, 18, mDk);
      p.rect(casX - 4, casY - 8, 6, 26, mDk); p.tri(casX - 5, casY - 8, casX - 1, casY - 15, casX + 3, casY - 8, mHi);
      p.rect(casX + 20, casY - 6, 6, 24, mDk); p.tri(casX + 19, casY - 6, casX + 23, casY - 13, casX + 27, casY - 6, mHi);
      p.rect(casX + 8, casY - 12, 7, 16, z.mount); p.tri(casX + 7, casY - 12, casX + 11, casY - 21, casX + 16, casY - 12, mHi);
      // Tiny glowing amber windows
      p.set(casX + 11, casY - 8, '#ffd260'); p.set(casX - 1, casY - 3, '#ffd260'); p.set(casX + 23, casY - 1, '#ffd260');
    } else if (zi === 1) {
      // Haunted Gothic Spires
      [78, 224].forEach(function (gx) {
        p.rect(gx, 16, 12, 32, mDk);
        p.tri(gx - 1, 16, gx + 6, 4, gx + 13, 16, mHi);
        p.rect(gx + 5, 22, 2, 5, '#78b0e8');
      });
    } else {
      // Volcanic Lava Rivers snaking down peaks
      [64, 198].forEach(function (vx) {
        for (y = 22; y < 68; y++) {
          var lx = vx + Math.round(Math.sin(y * 0.25) * 3);
          p.set(lx, y, '#ff5a18');
          p.set(lx + 1, y, y % 3 === 0 ? '#fff080' : '#ff9a24');
        }
      });
    }
    L.mount = p.canvas();

    // 3. MIDGROUND (320x64, seamless tile): Gnarled Pines / Dead Trees & Fences / Obsidian Spires
    p = new PX(W, 64); p.wrap = true;
    var midHi = hshade(z.mid, 0.24), midDk = hshade(z.mid, -0.28);
    for (x = 0; x < W; x += 11 + Math.floor(R() * 8)) {
      var th = 22 + Math.floor(R() * 26), tw = 6 + Math.floor(R() * 5);
      if (zi === 0) {
        // Layered fantasy pine trees with tiered boughs
        p.rect(x - 1, 64 - 10, 3, 10, '#2c1e18');
        for (var tier = 0; tier < 3; tier++) {
          var ty0 = 64 - th + tier * Math.floor(th * 0.26);
          var tw0 = Math.floor(tw * (0.55 + tier * 0.25));
          p.tri(x, ty0 - 6, x - tw0, ty0 + 10, x + tw0, ty0 + 10, tier === 0 ? midHi : z.mid);
          p.tri(x, ty0 - 5, x, ty0 + 10, x + tw0, ty0 + 10, midDk);
        }
        if (R() > 0.65) p.set(x + 3, 52 - Math.floor(R() * 14), '#ffe878'); // distant firefly
      } else if (zi === 1) {
        // Crooked dead trees & gothic iron fence
        p.rect(x - 1, 64 - th, 3, th, z.mid);
        p.line(x, 64 - th + 6, x - 7, 64 - th - 2, midDk);
        p.line(x, 64 - th + 10, x + 7, 64 - th + 2, midHi);
        p.line(x - 4, 64 - th + 2, x - 5, 64 - th - 4, midDk);
      } else {
        // Jagged obsidian spires with glowing magma veins
        p.tri(x, 64 - th, x - Math.floor(tw * 0.7), 64, x + Math.floor(tw * 0.7), 64, z.mid);
        p.tri(x, 64 - th, x, 64, x + Math.floor(tw * 0.7), 64, midDk);
        p.line(x, 64 - th + 2, x - 1, 64 - th + 10, '#ff8a24');
        p.set(x, 64 - th, '#fff080');
      }
    }
    if (zi === 1) {
      // Wrought-iron cemetery fence along base
      p.rect(0, 56, W, 1, midDk);
      p.rect(0, 61, W, 1, midDk);
      for (x = 0; x < W; x += 6) {
        p.rect(x, 53, 1, 11, midDk);
        p.set(x, 52, midHi);
      }
    }
    L.mid = p.canvas();

    // 4. NEARGROUND (320x24, seamless tile): Firefly Bushes / Tombstones / Basalt Rocks
    p = new PX(W, 24); p.wrap = true;
    var nrHi = hshade(z.near, 0.28), nrDk = hshade(z.near, -0.28);
    for (x = 0; x < W; x += 14 + Math.floor(R() * 12)) {
      var s = 4 + Math.floor(R() * 4);
      if (zi === 0) {
        p.shadeEll(x, 24 - s, s + 2, s, z.near, nrHi, nrDk);
        p.shadeEll(x + 4, 24 - s + 2, s, s - 1, z.near, nrHi, nrDk);
        if (R() > 0.5) p.set(x - 1, 20 - s, '#fff080'); // firefly
        if (R() > 0.7) { p.set(x + 2, 22, '#ff5a7a'); } // forest flower
      } else if (zi === 1 && R() > 0.35) {
        // Weathered tombstone with carved cross/rune
        var tw2 = 6, th2 = 9 + Math.floor(R() * 5);
        p.rect(x, 24 - th2, tw2, th2, z.near);
        p.rect(x + 1, 24 - th2 - 1, tw2 - 2, 1, nrHi);
        p.rect(x, 24 - th2, 1, th2, nrHi);
        p.rect(x + 2, 24 - th2 + 2, 2, 4, nrDk);
        p.rect(x + 1, 24 - th2 + 3, 4, 1, nrDk);
      } else if (zi === 2) {
        p.tri(x, 24 - s - 2, x - s, 24, x + s, 24, z.near);
        p.line(x, 24 - s - 2, x - s, 24, nrHi);
        if (R() > 0.5) p.set(x, 23, '#ff7a20');
      } else {
        p.shadeEll(x, 24 - s, s + 1, s, z.near, nrHi, nrDk);
      }
    }
    L.near = p.canvas();

    // 5. GROUND (320x54, seamless tile — looks crisp at both 40px and 54px heights)
    p = new PX(W, 54); p.wrap = true;
    var grHi = hshade(z.grass, 0.25), grDk = hshade(z.grass, -0.32);
    var gdHi = hshade(z.ground, 0.22), gdDk = hshade(z.ground, -0.3);
    for (y = 0; y < 54; y++) {
      for (x = 0; x < W; x++) {
        if (y < 5) {
          // Lush mossy grass / scorched basalt top verge
          var wave = (x * 7 + y * 3) % 11 === 0;
          var col = y === 0 ? grHi : (y === 4 ? grDk : (wave ? grHi : z.grass));
          p.set(x, y, col);
        } else if (y < 14) {
          // Cobblestone / flagstone / cracked basalt RPG path
          var bx = (x + (y >= 9 ? 7 : 0)) % 14;
          var by = (y - 5) % 4;
          if (bx === 0 || by === 0) {
            p.set(x, y, zi === 2 && ((x + y) % 9 < 3) ? '#ff7a20' : gdDk);
          } else if (bx === 1 || by === 1) {
            p.set(x, y, gdHi);
          } else {
            p.set(x, y, z.ground);
          }
        } else {
          // Layered RPG earth / volcanic magma veins
          var n1 = (x * 13 + y * 17) % 31;
          var n2 = (x * 7 + y * 11) % 23;
          var gc = z.ground;
          if (zi === 2 && (Math.abs(((x + y * 2) % 38) - 19) < 1)) gc = '#ff6a18';
          else if (n1 === 0) gc = gdHi;
          else if (n2 < 3 || y > 34) gc = gdDk;
          p.set(x, y, gc);
        }
      }
    }
    // Grass tufts & pebbles
    for (x = 0; x < W; x += 9 + Math.floor(R() * 8)) {
      p.set(x, 5, grDk);
      if (zi === 0) p.set(x + 1, 0, '#78cc68');
    }
    L.ground = p.canvas();

    return L;
  }

  /* ------------------------ GACHA BACKGROUNDS (320x180) ------------------------ */
  function gachaBg(kind) {
    var W = 320, H = 180, p = new PX(W, H), R = rng(kind === 'cosmic' ? 19 : 7), x, y, i;

    if (kind === 'cosmic') {
      // Deep-Space Pixel Nebula for UR Summons!
      for (y = 0; y < H; y++) {
        for (x = 0; x < W; x++) {
          var v = Math.sin(x * 0.032 + Math.sin(y * 0.04)) +
            Math.cos(y * 0.045 - x * 0.015) +
            Math.sin((x + y) * 0.025);
          var b = BAYER4[y & 3][x & 3] / 16;
          var vn = v + (b - 0.5) * 0.45;
          var col = vn > 1.55 ? '#ff58c8'
            : vn > 1.05 ? '#7c28c8'
            : vn > 0.45 ? '#36187c'
            : vn > -0.2 ? '#1a104e'
            : vn > -0.9 ? '#100834'
            : '#07031c';
          if (vn > 0.7 && vn < 1.0 && Math.sin(x * 0.05 - y * 0.03) > 0.6) col = '#1e68b8';
          p.set(x, y, col);
        }
      }
      // Ringed Gas Giant Planet
      p.shadeEll(66, 48, 16, 16, '#5838a8', '#b88cff', '#20104a');
      p.line(42, 54, 90, 42, '#ffd888');
      p.line(44, 55, 88, 43, '#b88cff');
      // Distant cyan moon
      p.shadeEll(262, 42, 7, 7, '#38c8ff', '#d8ffff', '#124880');
      // Dense Twinkling Star Clusters & 4-Point Cross Stars
      for (i = 0; i < 160; i++) {
        var sx = Math.floor(R() * W), sy = Math.floor(R() * H);
        var sc = i % 5 === 0 ? '#72ffff' : (i % 7 === 0 ? '#ffd0ff' : '#ffffff');
        p.set(sx, sy, sc);
        if (i % 14 === 0) {
          p.set(sx - 1, sy, sc); p.set(sx + 1, sy, sc);
          p.set(sx, sy - 1, sc); p.set(sx, sy + 1, sc);
          p.set(sx, sy, '#ffffff');
        }
      }
      // Cosmic Star-Ring Sanctuary Floor
      p.ring(160, 146, 98, 14, '#7a4aff');
      p.ring(160, 146, 74, 10, '#38e8ff');
      p.ring(160, 146, 46, 6, '#ffd2ff');
    } else {
      // Grand Dark-Fantasy Summoning Sanctuary
      var skyC = ['#0a061c', '#120c30', '#1c1248', '#281a62', '#342278'];
      for (y = 0; y < 142; y++) {
        var t = (y / 142) * (skyC.length - 1);
        var k = Math.min(skyC.length - 2, Math.floor(t));
        var th = (t - k) * 16;
        for (x = 0; x < W; x++) {
          p.set(x, y, BAYER4[y & 3][x & 3] < th ? skyC[k + 1] : skyC[k]);
        }
      }
      // Starry Cathedral Ceiling
      for (i = 0; i < 85; i++) {
        var cx = Math.floor(R() * W), cy = Math.floor(R() * 98);
        p.set(cx, cy, i % 4 === 0 ? '#a8d8ff' : '#fff8e0');
      }
      // Cathedral Gothic Arch framing top
      for (x = 0; x < W; x++) {
        var arch = Math.floor(14 + 12 * Math.abs(Math.sin(x / W * Math.PI * 2)));
        for (y = 0; y < arch - 6; y++) p.set(x, y, '#140e2e');
        p.set(x, Math.max(0, arch - 6), '#3a2c6e');
      }
      // Ornate Fluted Marble Pillars + Hanging Braziers
      [44, 96, 224, 276].forEach(function (px0) {
        p.rect(px0 - 7, 18, 14, 124, '#28204c');
        p.rect(px0 - 5, 22, 3, 116, '#44387a'); // moonlit flute highlight
        p.rect(px0 + 2, 22, 3, 116, '#1a1436'); // flute shadow
        // Carved capital & base
        p.rect(px0 - 10, 14, 20, 6, '#4a3e84');
        p.rect(px0 - 10, 14, 20, 2, '#7062b0');
        p.rect(px0 - 10, 138, 20, 7, '#3c3070');
        p.rect(px0 - 9, 138, 18, 2, '#ffd23c'); // gold trim
      });
      // Hanging Braziers with Pixel Flames
      [70, 250].forEach(function (bx) {
        p.line(bx, 0, bx, 52, '#5a5078');
        p.rect(bx - 6, 52, 12, 4, '#3a3054');
        p.rect(bx - 4, 56, 8, 2, '#ffd23c');
        p.ell(bx, 48, 4, 4, '#ff5a18');
        p.ell(bx, 49, 2, 3, '#ffd23c');
        p.set(bx, 49, '#ffffff');
      });
      // Checkered Sanctuary Stone Floor
      for (y = 142; y < H; y++) {
        for (x = 0; x < W; x++) {
          var tile = ((Math.floor(x / 16) + Math.floor((y - 142) / 6)) % 2 === 0);
          p.set(x, y, tile ? '#1a1238' : '#241a4a');
          if (y === 142) p.set(x, y, '#4a3a82');
        }
      }
      // Glowing Purple & Gold Magic Summoning Circle
      p.ring(160, 156, 96, 12, '#6a46d8');
      p.ring(160, 156, 78, 9, '#ffd23c');
      p.ring(160, 156, 56, 6, '#a884ff');
      p.ring(160, 156, 32, 4, '#fff0a0');
      // Glowing Rune Nodes around circle
      for (i = 0; i < 8; i++) {
        var ang = i * Math.PI / 4;
        var rx = Math.round(160 + Math.cos(ang) * 78);
        var ry = Math.round(156 + Math.sin(ang) * 9);
        p.rect(rx - 1, ry - 1, 2, 2, '#fff4b0');
      }
    }
    return p.canvas();
  }

  /* ------------------------ REGISTER EVERYTHING ------------------------ */
  Art.build = function (scene) {
    var T = scene.textures;
    function reg(key, canvas) {
      Art.canvases[key] = canvas;
      if (T.exists(key)) T.remove(key);
      T.addCanvas(key, canvas);
    }

    // Heroes (36x44)
    IP.CHARS.forEach(function (c) {
      for (var f = 0; f < 4; f++) {
        var p = new PX(36, 44);
        drawHero(p, c.look, f, c);
        reg('hero_' + c.id + '_' + f, p.canvas());
      }
    });

    // Monsters (11 distinct types)
    Object.keys(M).forEach(function (k) {
      for (var f = 0; f < M[k].f; f++) {
        var p = new PX(M[k].w, M[k].h);
        M[k].draw(p, f);
        reg('mon_' + k + '_' + f, p.canvas());
      }
    });

    // Item Icons (24x24)
    IP.ITEMS.forEach(function (it) {
      reg('item_' + it.id, Art.drawIcon(it.type, it.rar));
    });

    // Chests (56x50) & FX & Misc
    [0, 1, 2].forEach(function (s) { reg('chest_' + s, chest(s)); });
    reg('gem', gemSprite());
    reg('px', sqr(2, 2, '#ffffff'));
    reg('px4', sqr(4, 4, '#ffffff'));
    reg('fx_slash', slashFx());
    reg('fx_spark', spark());
    reg('fx_ring', ringFx());
    reg('fx_orb', orbFx());
    reg('fx_arrow', arrowFx());
    reg('fx_fire', fireFx());
    reg('fx_cross', crossFx());
    reg('glow', glow());

    // Tab Icons (16x16)
    Object.keys(TABICON).forEach(function (k) {
      var p = new PX(16, 16);
      TABICON[k](p);
      p.outline();
      reg('ico_' + k, p.canvas());
    });

    // Parallax Zone Backgrounds (320px wide)
    IP.ZONES.forEach(function (z, zi) {
      var L = bgLayers(z, zi);
      Object.keys(L).forEach(function (n) { reg('bg' + zi + '_' + n, L[n]); });
    });

    // Gacha Scene Backgrounds (320x180)
    reg('gbg_fantasy', gachaBg('fantasy'));
    reg('gbg_cosmic', gachaBg('cosmic'));

    Object.keys(Art.canvases).forEach(function (k) { Art.urls[k] = null; });
  };

  Art.registerRealAssets = function (scene) {
    if (!scene || !scene.textures) return;
    function getImg(key) {
      if (!scene.textures.exists(key)) return null;
      var img = scene.textures.get(key).getSourceImage();
      return (img && img.width > 0 && img.height > 0) ? img : null;
    }

    var gbgF = getImg('real_gbg_fantasy');
    if (gbgF) {
      Art.canvases.gbg_fantasy = gbgF;
      Art.urls.gbg_fantasy = 'assets/bg/summon.jpg';
    }
    var gbgC = getImg('real_gbg_cosmic');
    if (gbgC) {
      Art.canvases.gbg_cosmic = gbgC;
      Art.urls.gbg_cosmic = 'assets/bg/cosmic.jpg';
    }
    var ch0 = getImg('real_chest_0');
    if (ch0) {
      Art.canvases.chest_0 = ch0;
      Art.urls.chest_0 = 'assets/chest/closed.png';
    }
    var ch1 = getImg('real_chest_1');
    if (ch1) {
      Art.canvases.chest_1 = ch1;
      Art.canvases.chest_2 = ch1;
      Art.urls.chest_1 = 'assets/chest/open.png';
      Art.urls.chest_2 = 'assets/chest/open.png';
    }

    IP.CHARS.forEach(function (c) {
      if (getImg('real_hero_' + c.id)) {
        var url = 'assets/heroes/' + c.id + '.png';
        Art.urls['hero_' + c.id + '_0'] = url;
        Art.urls['hero_' + c.id + '_1'] = url;
        Art.urls['hero_' + c.id + '_2'] = url;
        Art.urls['hero_' + c.id + '_3'] = url;
      }
    });

    Object.keys(IP.MONSTERS).forEach(function (k) {
      if (getImg('real_mon_' + k)) {
        Art.urls['mon_' + k + '_0'] = 'assets/monsters/' + k + '.png';
      }
    });

    IP.ITEMS.forEach(function (it) {
      if (getImg('real_item_' + it.type)) {
        Art.urls['item_' + it.id] = 'assets/items/' + it.type + '.png';
      }
    });
  };

  Art.url = function (key) {
    if (!Art.urls[key]) {
      var c = Art.canvases[key];
      Art.urls[key] = (c && typeof c.toDataURL === 'function') ? c.toDataURL() : '';
    }
    return Art.urls[key];
  };
})(window.IP);
