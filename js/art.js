/* ===== INFINITE PIXEL — procedural pixel-art generator =====
   All sprites are drawn pixel by pixel into low-res canvases (no anti-aliasing),
   then registered as Phaser textures / data URLs. Replace any texture key with a
   real sprite sheet later without touching game logic. */
(function (IP) {
  var OL = '#140a1e';
  var cc = {};
  function shade(c, f) {
    var k = c + f; if (cc[k]) return cc[k];
    var n = parseInt(c.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f >= 0) { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; } else { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    return cc[k] = '#' + [r, g, b].map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join('');
  }
  function PX(w, h) { this.w = w; this.h = h; this.d = new Array(w * h).fill(null); this.ox = 0; this.oy = 0; this.wrap = false; }
  PX.prototype = {
    set: function (x, y, c) {
      x = Math.floor(x + this.ox); y = Math.floor(y + this.oy);
      if (this.wrap) x = ((x % this.w) + this.w) % this.w;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      this.d[y * this.w + x] = c;
    },
    get: function (x, y) { return (x < 0 || y < 0 || x >= this.w || y >= this.h) ? null : this.d[y * this.w + x]; },
    rect: function (x, y, w, h, c) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, c); },
    ell: function (cx, cy, rx, ry, c) {
      for (var y = -ry; y <= ry; y++) for (var x = -rx; x <= rx; x++) {
        var a = x / (rx + 0.5), b = y / (ry + 0.5); if (a * a + b * b <= 1) this.set(cx + x, cy + y, c);
      }
    },
    ring: function (cx, cy, rx, ry, c) {
      for (var y = -ry - 1; y <= ry + 1; y++) for (var x = -rx - 1; x <= rx + 1; x++) {
        var a = x / (rx + 0.5), b = y / (ry + 0.5), d = a * a + b * b; if (d <= 1.15 && d >= 0.6) this.set(cx + x, cy + y, c);
      }
    },
    line: function (x0, y0, x1, y1, c) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy;
      for (;;) { this.set(x0, y0, c); if (x0 === x1 && y0 === y1) break; var e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } }
    },
    bevel: function () {
      var n = this.d.slice(), w = this.w, h = this.h;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var c = this.d[y * w + x]; if (!c) continue;
        if (!this.get(x, y - 1) || !this.get(x - 1, y)) n[y * w + x] = shade(c, 0.28);
        else if (!this.get(x, y + 1) || !this.get(x + 1, y)) n[y * w + x] = shade(c, -0.3);
      }
      this.d = n; return this;
    },
    outline: function (c) {
      var n = this.d.slice(), w = this.w, h = this.h, o = c || OL;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        if (this.d[y * w + x]) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) n[y * w + x] = o;
      }
      this.d = n; return this;
    },
    canvas: function () {
      var c = document.createElement('canvas'); c.width = this.w; c.height = this.h;
      var g = c.getContext('2d');
      for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) { var v = this.d[y * this.w + x]; if (v) { g.fillStyle = v; g.fillRect(x, y, 1, 1); } }
      return c;
    }
  };

  var Art = IP.Art = { canvases: {}, urls: {}, shade: shade, PX: PX };

  /* ------------------------ HEROES ------------------------ */
  function weapon(p, type, hx, hy, dx, dy, L) {
    var px = -dy, py = dx; // perpendicular
    function at(k, s) { return [hx + dx * k + px * (s || 0), hy + dy * k + py * (s || 0)]; }
    var steel = '#e6ecf5', wood = '#7a4e26', gold = '#ffd23c', i, a;
    if (type === 'sword' || type === 'greatsword' || type === 'dagger') {
      var len = type === 'dagger' ? 5 : type === 'sword' ? 9 : 12, wide = type === 'greatsword';
      for (i = -2; i <= 0; i++) { a = at(i); p.set(a[0], a[1], wood); }
      for (i = -1; i <= 1; i++) { a = at(1, i); p.set(a[0], a[1], gold); }
      for (i = 2; i <= len; i++) {
        a = at(i); p.set(a[0], a[1], i === len ? '#ffffff' : steel);
        if (wide && i < len) { a = at(i, 1); p.set(a[0], a[1], '#aeb8c8'); }
      }
      if (L.trim) { a = at(3); p.set(a[0], a[1], '#ffffff'); }
    } else if (type === 'staff') {
      for (i = -3; i <= 9; i++) { a = at(i); p.set(a[0], a[1], wood); }
      a = at(11); p.ell(a[0], a[1], 2, 2, L.trim || '#7ad7ff'); p.set(a[0] - 1, a[1] - 1, '#ffffff');
    } else if (type === 'bow') {
      var pts = [[0, -6], [1, -5], [2, -4], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2], [3, 3], [2, 4], [1, 5], [0, 6]];
      pts.forEach(function (q) { p.set(hx + q[0], hy + q[1], wood); });
      p.line(hx, hy - 6, hx, hy + 6, '#f0f0f0');
    }
  }

  function drawHero(p, L, f) {
    p.oy = 4; var b = f === 1 ? 1 : 0, ex = L.extra, i;
    var legC = shade(L.armor, -0.45);
    if (ex === 'wings' || ex === 'both') {
      var wc = ex === 'both' ? '#f4f8ff' : (L.cape || L.trim);
      for (i = 0; i < 6; i++) p.line(9, 14 + b, 0 + i, 3 + i * 3 - (f === 3 ? 4 : 0), wc);
      p.rect(2, 8 + b, 6, 5, wc);
    }
    if (L.cape) { p.rect(6, 13 + b, 4, 14, L.cape); p.rect(5, 22 + b, 2, 5, L.cape); }
    if (L.hs === 1 || L.hs === 4) p.rect(7, 6 + b, 3, 14, L.hair); else if (L.hs === 3) { p.rect(6, 8 + b, 3, 8, L.hair); }
    p.rect(8, 15 + b, 2, 6, L.armor); // back arm
    var l1 = f === 1 ? 5 : 6, l2 = f === 1 ? 6 : 5;
    p.rect(9, 22, 3, l1, legC); p.rect(14, 22, 3, l2, legC);
    p.rect(9, 22 + l1 - 2, 4, 2, L.boots); p.rect(14, 22 + l2 - 2, 4, 2, L.boots);
    p.rect(9, 13 + b, 9, 10, L.armor);
    if (L.hs >= 0 && (L.helm === 'knight' || L.extra || L.helm === 'horns')) { p.rect(8, 12 + b, 3, 3, L.trim); p.rect(16, 12 + b, 3, 3, L.trim); }
    p.ell(13, 8 + b, 4, 4, L.skin);
    // hair / headgear
    var hc = L.hair;
    if (L.helm === 'knight') { p.rect(9, 3 + b, 9, 7, '#b9c2d0'); p.rect(14, 3 + b, 2, 1, '#ff4a4a'); p.rect(12, 1 + b, 3, 3, L.trim); }
    else if (L.helm === 'hood') { p.ell(13, 7 + b, 5, 5, L.cape || L.armor); p.rect(14, 6 + b, 4, 4, L.skin); p.rect(9, 10 + b, 3, 4, L.cape || L.armor); }
    else {
      p.rect(9, 3 + b, 9, 3, hc);
      if (L.hs === 0) p.rect(9, 6 + b, 2, 3, hc);
      if (L.hs === 2) { p.rect(10, 1 + b, 2, 2, hc); p.rect(13, 0 + b, 2, 3, hc); p.rect(16, 1 + b, 2, 2, hc); }
      if (L.hs === 1 || L.hs === 3 || L.hs === 4) p.rect(9, 6 + b, 2, 4, hc);
      if (L.hs === 4) p.rect(14, 5 + b, 4, 2, hc);
      if (L.helm === 'crown') { p.rect(9, 2 + b, 9, 2, L.trim); p.set(9, 1 + b, L.trim); p.set(13, 0 + b, L.trim); p.set(17, 1 + b, L.trim); p.set(11, 1 + b, L.trim); p.set(15, 1 + b, L.trim); }
      if (L.helm === 'horns') { p.rect(8, 2 + b, 2, 3, '#efe6cc'); p.rect(7, 0 + b, 2, 3, '#efe6cc'); p.rect(17, 2 + b, 2, 3, '#efe6cc'); p.rect(18, 0 + b, 2, 3, '#efe6cc'); }
    }
    // front arm & weapon
    var hx, hy, dx, dy;
    if (f === 2) { p.rect(16, 15, 6, 3, L.armor); p.rect(22, 15, 2, 3, L.skin); hx = 23; hy = 16; dx = 1; dy = 0; }
    else if (f === 3) { p.rect(16, 8 + b, 3, 8, L.armor); p.rect(16, 6, 3, 2, L.skin); hx = 17; hy = 6; dx = 0; dy = -1; }
    else { p.rect(16, 15 + b, 3, 5, L.armor); p.rect(17, 20 + b, 2, 2, L.skin); hx = 18; hy = 20 + b; dx = 0; dy = -1; }
    if (L.weapon === 'bow') { weapon(p, 'bow', hx + 1, hy - (f === 3 ? 0 : 3), 1, 0, L); } else weapon(p, L.weapon, hx, hy, dx, dy, L);
    p.bevel();
    // details after shading
    p.set(15, 8 + b, '#1a1020'); p.set(15, 7 + b, '#1a1020');
    if (L.helm === 'knight') p.rect(14, 7 + b, 4, 1, '#1a1020');
    p.rect(9, 20 + b, 9, 1, L.trim); p.rect(12, 14 + b, 2, 5, shade(L.armor, 0.2)); p.set(13, 15 + b, L.trim); p.set(13, 17 + b, L.trim);
    if (ex === 'halo' || ex === 'both') { p.rect(9, -2 + b, 9, 1, '#fff3a0'); p.rect(8, -1 + b, 1, 1, '#fff3a0'); p.rect(18, -1 + b, 1, 1, '#fff3a0'); p.rect(9, 0 + b, 9, 1, '#e0b84a'); }
    p.oy = 0; p.outline();
  }

  /* ------------------------ MONSTERS (facing right) ------------------------ */
  var M = {};
  M.slime = { w: 22, h: 18, f: 3, draw: function (p, f) {
    var rx = [8, 9, 7][f], ry = [6, 5, 9][f], cy = 15 - ry, c = '#4cc36b';
    p.ell(11, cy, rx, ry, c); p.ell(11, cy, rx - 2, ry - 2, '#5fd87c'); p.bevel();
    p.rect(6, cy - ry + 2, 3, 2, '#c8ffd2'); p.set(5, cy - ry + 4, '#c8ffd2');
    p.rect(12, cy - 1, 3, 4, '#fff'); p.rect(17, cy - 1, 3, 4, '#fff'); p.rect(14, cy + 1, 1, 2, '#102'); p.rect(19, cy + 1, 1, 2, '#102');
    p.rect(13, cy + 5, f === 2 ? 5 : 3, f === 2 ? 2 : 1, '#1a3a24');
    p.outline(); } };
  M.goblin = { w: 22, h: 24, f: 3, draw: function (p, f) {
    var sk = '#86c240', b = f === 1 ? 1 : 0;
    p.rect(8, 17, 3, 5, sk); p.rect(12, 17, 3, 5 - (f === 1 ? 1 : 0), sk); p.rect(8, 21, 4, 1, '#5a3b20'); p.rect(12, 21, 4, 1, '#5a3b20');
    p.rect(8, 11 + b, 8, 7, '#8a5a2b'); p.rect(8, 15 + b, 8, 3, '#6b4423');
    p.rect(6, 12 + b, 2, 5, sk); // back arm
    p.ell(12, 7 + b, 5, 4, sk); // head
    p.line(7, 6 + b, 3, 3 + b, sk); p.line(7, 7 + b, 3, 5 + b, sk); p.line(17, 5 + b, 20, 2 + b, sk); p.line(17, 6 + b, 20, 3 + b, sk); // ears
    if (f === 2) { p.rect(15, 12, 5, 2, sk); p.rect(20, 11, 3, 1, '#d8dde6'); p.rect(20, 12, 2, 1, '#8a5a2b'); }
    else { p.rect(15, 12 + b, 2, 4, sk); p.rect(16, 9 + b, 1, 4, '#d8dde6'); }
    p.bevel();
    p.rect(14, 6 + b, 2, 2, '#ffe14a'); p.set(15, 7 + b, '#200'); p.rect(14, 10 + b, 3, 1, '#fff'); p.set(10, 8 + b, '#1a3a10');
    p.outline(); } };
  M.skeleton = { w: 24, h: 28, f: 3, draw: function (p, f) {
    var bn = '#e8e4d0', b = f === 1 ? 1 : 0;
    p.rect(9, 19, 2, 7, bn); p.rect(14, 19, 2, 7 - (f === 1 ? 1 : 0), bn); p.rect(8, 25, 4, 1, bn); p.rect(14, 25, 4, 1, bn);
    p.rect(10, 17 + b, 6, 3, bn);
    for (var i = 0; i < 4; i++) p.rect(8, 11 + b + i * 2, 9, 1, bn);
    p.rect(12, 10 + b, 2, 9, bn);
    p.rect(7, 11 + b, 2, 6, bn);
    p.ell(12, 6 + b, 4, 4, bn); p.rect(10, 10 + b, 5, 2, bn);
    if (f === 2) { p.rect(17, 12, 5, 2, bn); p.rect(22, 9, 1, 8, '#9aa0a8'); p.rect(21, 12, 3, 1, '#7a5a30'); }
    else { p.rect(17, 12 + b, 2, 5, bn); p.rect(18, 7 + b, 1, 9, '#9aa0a8'); p.rect(17, 14 + b, 3, 1, '#7a5a30'); }
    p.bevel();
    p.rect(13, 5 + b, 3, 3, '#140a1e'); p.rect(9, 5 + b, 2, 3, '#140a1e'); p.set(14, 6 + b, '#ff3a3a'); p.rect(10, 10 + b, 5, 1, '#140a1e'); p.set(11, 10 + b, bn); p.set(13, 10 + b, bn);
    p.outline(); } };
  M.undead = { w: 26, h: 28, f: 3, draw: function (p, f) {
    var sk = '#7f9a78', b = f === 1 ? 1 : 0;
    p.rect(9, 20, 3, 6, '#4a4030'); p.rect(14, 20, 3, 6 - (f === 1 ? 1 : 0), '#4a4030'); p.rect(8, 25, 5, 2, sk); p.rect(14, 25, 5, 2, sk);
    p.rect(8, 11 + b, 10, 10, '#5a4a6a'); p.rect(9, 14 + b, 4, 4, sk); // torn shirt, exposed
    p.ell(14, 7 + b, 4, 4, sk); p.rect(8, 8 + b, 3, 3, sk);
    var ay = f === 2 ? 14 : 12 + b; p.rect(17, ay, 8, 3, sk); p.rect(17, ay + 3, 3, 2, '#5a4a6a'); p.rect(23, ay - 1, 2, 5, sk);
    p.rect(6, 12 + b, 3, 6, sk);
    p.bevel();
    p.rect(15, 6 + b, 2, 2, '#ffe14a'); p.rect(12, 6 + b, 2, 2, '#c33'); p.set(10, 12 + b, '#2a1a30'); p.rect(10, 15 + b, 3, 1, '#2a1a30'); p.rect(13, 10 + b, 3, 1, '#2a0a0a'); p.set(14, 11 + b, '#fff');
    p.rect(11, 3 + b, 3, 1, '#3a4a38'); p.set(9, 5 + b, '#3a4a38');
    p.outline(); } };
  M.orc = { w: 30, h: 32, f: 3, draw: function (p, f) {
    var sk = '#6a9a3a', ar = '#6b4a2a', mt = '#9aa0a8', b = f === 1 ? 1 : 0;
    p.rect(9, 23, 5, 7, '#3d4f22'); p.rect(16, 23, 5, 7 - (f === 1 ? 1 : 0), '#3d4f22'); p.rect(8, 29, 6, 2, '#2a1a10'); p.rect(16, 29, 6, 2, '#2a1a10');
    p.ell(14, 17 + b, 8, 7, sk); p.rect(8, 14 + b, 13, 8, ar); p.rect(8, 20 + b, 13, 2, '#3a2a18');
    p.ell(7, 14 + b, 3, 3, mt); p.ell(22, 14 + b, 3, 3, mt);
    p.rect(11, 5 + b, 9, 8, sk); p.rect(10, 8 + b, 2, 4, sk);
    p.rect(11, 3 + b, 8, 2, '#222');
    p.rect(4, 15 + b, 3, 7, sk);
    if (f === 2) { p.rect(22, 15, 6, 4, sk); p.line(27, 16, 27, 28, '#7a4e26'); p.rect(25, 10, 5, 7, mt); }
    else { p.rect(22, 15 + b, 4, 4, sk); p.rect(25, 7 + b, 1, 18, '#7a4e26'); p.rect(25, 5 + b, 5, 6, mt); p.rect(29, 6 + b, 1, 4, '#d8dde6'); }
    p.bevel();
    p.rect(16, 8 + b, 3, 2, '#ff3a2a'); p.rect(14, 7 + b, 6, 1, '#1a2a10'); p.rect(18, 12 + b, 1, 3, '#fff'); p.rect(13, 12 + b, 1, 3, '#fff'); p.rect(14, 12 + b, 4, 1, '#2a0a0a');
    p.outline(); } };
  M.flyer = { w: 30, h: 24, f: 3, draw: function (p, f) {
    var bd = '#7a3ca8', wg = '#4a2878', up = f === 1 ? -4 : (f === 2 ? 2 : 3);
    p.line(14, 9, 5, 6 + up, wg); p.line(13, 10, 2, 8 + up, wg); p.line(14, 9, 9, 14 + (f === 1 ? -2 : 2), wg); p.line(15, 9, 24, 6 + up, wg); p.line(16, 10, 27, 8 + up, wg);
    for (var i = 0; i < 6; i++) { p.line(14 - i, 9, 5 - Math.min(i, 3), 6 + up + i * (f === 1 ? 1 : 0.5), wg); p.line(15 + i, 9, 24 + Math.min(i, 3), 6 + up + i * (f === 1 ? 1 : 0.5), wg); }
    p.ell(15, 13, 5, 5, bd); p.ell(21, 12, 4, 3, bd); p.set(19, 8, bd); p.set(23, 8, bd); p.set(20, 7, bd); p.set(24, 7, bd); // head + ears
    p.rect(14, 18, 2, 3, '#5a2c80'); p.rect(17, 18, 2, 3, '#5a2c80'); p.line(10, 15, 6, 19, bd);
    p.bevel();
    p.rect(21, 11, 2, 2, '#ffe14a'); p.set(22, 12, '#200'); p.rect(22, 15, 1, 2, '#fff'); p.rect(24, 15, 1, 2, '#fff'); p.rect(14, 16, 6, 1, '#d89cff');
    p.outline(); } };
  M.knight = { w: 28, h: 34, f: 3, draw: function (p, f) {
    var ar = '#323248', ac = '#8a5cff', b = f === 1 ? 1 : 0;
    p.rect(9, 24, 4, 8, '#26263a'); p.rect(15, 24, 4, 8 - (f === 1 ? 1 : 0), '#26263a'); p.rect(8, 30, 6, 2, ar); p.rect(15, 30, 6, 2, ar);
    p.rect(8, 13 + b, 12, 12, ar); p.rect(7, 12 + b, 14, 4, '#42425e');
    p.ell(6, 14 + b, 3, 3, '#42425e'); p.ell(22, 14 + b, 3, 3, '#42425e');
    p.rect(10, 4 + b, 9, 9, '#42425e'); p.rect(12, 0 + b, 3, 5, '#9a2a4a'); p.rect(11, 3 + b, 5, 2, '#9a2a4a');
    p.rect(4, 16 + b, 3, 8, ar);
    if (f === 2) { p.rect(20, 16, 6, 3, ar); p.rect(26, 14, 2, 14, '#c0c8d8'); p.rect(24, 17, 6, 1, ac); }
    else { p.rect(20, 16 + b, 3, 5, ar); p.rect(22, 3 + b, 2, 19, '#c0c8d8'); p.rect(20, 20 + b, 6, 1, ac); }
    p.bevel();
    p.rect(14, 8 + b, 5, 2, ac); p.set(18, 9 + b, '#fff'); p.rect(11, 17 + b, 8, 1, ac); p.rect(13, 14 + b, 2, 8, '#5a5a7a');
    p.outline(); } };
  M.demon = { w: 34, h: 34, f: 3, draw: function (p, f) {
    var rd = '#c83a30', dk = '#7a1a22', b = f === 1 ? 1 : 0, up = f === 1 ? -3 : 2;
    p.line(10, 14, 2, 6 + up, dk); p.line(11, 13, 4, 4 + up, dk); p.line(10, 16, 3, 12 + up, dk); p.rect(3, 6 + up, 7, 7, dk);
    p.line(22, 14, 30, 6 + up, dk); p.line(21, 13, 28, 4 + up, dk); p.line(22, 16, 29, 12 + up, dk); p.rect(23, 6 + up, 7, 7, dk);
    p.line(8, 26, 3, 30, rd); p.line(3, 30, 1, 27, rd);
    p.rect(11, 24, 4, 8, rd); p.rect(17, 24, 4, 8 - (f === 1 ? 1 : 0), rd); p.rect(10, 30, 5, 2, '#222'); p.rect(17, 30, 5, 2, '#222');
    p.ell(16, 18 + b, 6, 7, rd); p.ell(16, 8 + b, 5, 5, rd);
    p.line(11, 5 + b, 8, 0, '#efe6cc'); p.line(12, 4 + b, 10, 0, '#efe6cc'); p.line(21, 5 + b, 24, 0, '#efe6cc'); p.line(20, 4 + b, 22, 0, '#efe6cc');
    var ay = f === 2 ? 14 : 15 + b; p.rect(21, ay, 6, 3, rd); p.rect(27, ay - 1, 4, 5, '#ff9a2b');
    p.bevel();
    p.rect(17, 7 + b, 3, 2, '#ffe14a'); p.rect(12, 7 + b, 3, 2, '#ffe14a'); p.rect(14, 12 + b, 5, 1, '#200'); p.set(15, 13 + b, '#fff'); p.set(18, 13 + b, '#fff'); p.rect(14, 16 + b, 5, 1, dk); p.rect(14, 19 + b, 5, 1, dk);
    p.outline(); } };
  M.elite = { w: 34, h: 36, f: 3, draw: function (p, f) {
    var sk = '#7aa84a', gd = '#ffc93c', gs = '#e8d8a0', b = f === 1 ? 1 : 0;
    p.rect(10, 26, 5, 8, '#8a6a20'); p.rect(18, 26, 5, 8 - (f === 1 ? 1 : 0), '#8a6a20'); p.rect(9, 32, 7, 2, gd); p.rect(18, 32, 7, 2, gd);
    p.rect(8, 14 + b, 18, 13, gs); p.rect(8, 22 + b, 18, 3, gd); p.rect(7, 12 + b, 20, 4, gd);
    p.ell(6, 14 + b, 4, 4, gd); p.ell(27, 14 + b, 4, 4, gd);
    p.rect(12, 4 + b, 11, 9, sk); p.rect(11, 3 + b, 13, 4, gd); p.rect(10, 0 + b, 2, 5, gd); p.rect(23, 0 + b, 2, 5, gd);
    p.rect(2, 16 + b, 7, 11, '#4a6ad8'); p.rect(3, 17 + b, 5, 9, gd); // shield
    if (f === 2) { p.rect(24, 16, 7, 3, gd); p.rect(30, 8, 2, 20, '#fff6c8'); }
    else { p.rect(25, 16 + b, 4, 4, gd); p.rect(27, 3 + b, 2, 18, '#fff6c8'); p.rect(25, 19 + b, 6, 1, gd); }
    p.bevel();
    p.rect(19, 8 + b, 3, 2, '#fff'); p.set(21, 9 + b, '#200'); p.rect(13, 8 + b, 3, 2, '#fff'); p.set(15, 9 + b, '#200'); p.rect(14, 12 + b, 7, 1, '#2a0a0a'); p.set(19, 12 + b, '#fff');
    p.rect(14, 17 + b, 6, 2, '#c33'); p.set(16, 8 + b, '#f33');
    p.outline(); } };
  M.miniboss = { w: 52, h: 54, f: 3, draw: function (p, f) {
    var sk = '#9a7a4a', ar = '#5a3a22', b = f === 1 ? 1 : 0, i;
    p.rect(13, 38, 9, 13, '#4a3a22'); p.rect(27, 38, 9, 13 - (f === 1 ? 1 : 0), '#4a3a22'); p.rect(11, 49, 12, 3, '#2a1a10'); p.rect(27, 49, 12, 3, '#2a1a10');
    p.ell(24, 28 + b, 14, 13, sk); p.rect(11, 34 + b, 26, 6, ar); p.rect(11, 36 + b, 26, 2, '#c9a24a');
    for (i = 0; i < 5; i++) p.rect(12 + i * 5, 32 + b, 3, 4, '#d8d0b0');
    p.ell(8, 20 + b, 6, 5, sk); p.ell(40, 20 + b, 6, 5, sk);
    p.ell(24, 11 + b, 8, 8, sk); p.rect(16, 15 + b, 16, 5, sk);
    p.rect(17, 2 + b, 2, 4, '#efe6cc'); p.rect(29, 2 + b, 2, 4, '#efe6cc');
    p.rect(3, 22 + b, 6, 14, sk);
    if (f === 2) { p.rect(40, 22, 10, 6, sk); p.rect(46, 24, 5, 26, '#6b4423'); p.ell(48, 18, 6, 6, '#7a5a30'); }
    else { p.rect(40, 22 + b, 6, 6, sk); p.rect(44, 6 + b, 5, 32, '#6b4423'); p.ell(46, 6 + b, 6, 6, '#7a5a30'); }
    p.bevel();
    p.rect(25, 9 + b, 4, 3, '#ff3a2a'); p.rect(19, 9 + b, 4, 3, '#ff3a2a'); p.rect(19, 8 + b, 11, 1, '#2a1a10'); p.rect(20, 17 + b, 10, 2, '#2a0a0a');
    p.rect(21, 15 + b, 2, 3, '#fff'); p.rect(27, 15 + b, 2, 3, '#fff'); p.set(46, 3 + b, '#d8d0b0'); p.set(44, 5 + b, '#d8d0b0'); p.set(48, 5 + b, '#d8d0b0');
    p.outline(); } };
  M.worldboss = { w: 66, h: 56, f: 3, draw: function (p, f) {
    var sc = '#a02a3a', bl = '#e8a080', wg = '#5a1428', b = f === 1 ? 1 : 0, up = f === 1 ? -8 : (f === 2 ? 2 : 4), i;
    // wings
    p.line(26, 22, 6, 4 + up, wg); p.line(28, 20, 14, 0 + up, wg); p.line(22, 26, 2, 16 + up, wg); p.line(30, 24, 4, 24 + up, wg);
    for (i = 0; i < 20; i++) p.line(26 - i, 22, 6 + Math.floor(i / 4) * 2, 4 + up + i, wg);
    // tail
    p.line(20, 40, 8, 48, sc); p.line(20, 41, 8, 49, sc); p.line(20, 42, 10, 52, sc); p.line(8, 48, 3, 44, sc); p.line(8, 49, 3, 45, sc);
    // legs
    p.rect(22, 42, 7, 11, sc); p.rect(36, 42, 7, 11 - (f === 1 ? 1 : 0), sc); p.rect(20, 51, 9, 3, '#2a0a10'); p.rect(36, 51, 9, 3, '#2a0a10');
    p.ell(32, 32 + b, 14, 12, sc); p.ell(34, 36 + b, 9, 9, bl);
    // neck + head
    p.rect(40, 14 + b, 7, 20, sc); p.ell(50, 12 + b, 9, 7, sc); p.rect(54, 14 + b, 10, 6, sc);
    p.rect(44, 3 + b, 3, 6, '#efe6cc'); p.rect(40, 1 + b, 3, 6, '#efe6cc'); p.rect(48, 5 + b, 2, 3, '#efe6cc');
    p.rect(22, 20 + b, 4, 6, sc); // arm
    for (i = 0; i < 6; i++) p.rect(26 + i * 4, 18 + b - (i % 2) * 2, 3, 4, '#efe6cc');
    p.bevel();
    p.rect(51, 9 + b, 4, 3, '#ffe14a'); p.set(53, 10 + b, '#200'); p.rect(56, 19 + b, 8, 1, '#2a0a10');
    for (i = 0; i < 4; i++) p.set(57 + i * 2, 20 + b, '#fff');
    for (i = 0; i < 6; i++) p.rect(26 + i * 2, 30 + b + i % 2, 1, 10, shade(bl, -0.2));
    if (f === 2) { p.rect(64, 14, 2, 8, '#ff9a2b'); p.rect(62, 16, 3, 4, '#ffe14a'); }
    p.outline(); } };
  Art.MON = M;

  /* ------------------------ ITEM ICONS (16x16) ------------------------ */
  var PAL = {
    N: { m: '#9aa0a8', d: '#5a606a', l: '#d8dde6', g: '#c9c9d0', h: '#7a5a3a' },
    R: { m: '#4c9dff', d: '#2a5fa8', l: '#a8d4ff', g: '#7ad7ff', h: '#6a4a30' },
    SR: { m: '#b46cff', d: '#6a2ab0', l: '#e0b8ff', g: '#ff7ae0', h: '#4a2a60' },
    SSR: { m: '#ffc93c', d: '#a8741a', l: '#fff0a0', g: '#ff5a4a', h: '#6a4a1a' },
    UR: { m: '#ff4a5e', d: '#8a1228', l: '#ffd0d8', g: '#7affff', h: '#3a1a2a' }
  };
  var ICON = {
    sword: function (p, c) { p.line(11, 2, 4, 9, c.l); p.line(12, 3, 5, 10, c.m); p.rect(11, 1, 3, 3, c.l); p.line(3, 8, 7, 12, c.g); p.line(4, 7, 8, 11, c.g); p.line(2, 13, 5, 10, c.h); p.line(3, 14, 6, 11, c.h); },
    greatsword: function (p, c) { p.line(12, 1, 5, 8, c.l); p.line(13, 2, 6, 9, c.m); p.line(12, 2, 5, 9, c.m); p.line(11, 1, 4, 8, c.l); p.rect(12, 0, 3, 3, c.l); p.line(2, 7, 8, 13, c.g); p.line(3, 6, 9, 12, c.d); p.line(1, 14, 5, 10, c.h); p.line(2, 15, 6, 11, c.h); p.set(7, 7, c.g); },
    bow: function (p, c) { for (var i = 0; i < 12; i++) { var x = Math.round(4 + 7 * Math.sin(i / 11 * Math.PI)); p.set(x, 2 + i, c.m); p.set(x + 1, 2 + i, c.d); } p.line(4, 2, 4, 13, c.l); p.line(3, 8, 13, 8, c.h); p.set(13, 7, c.g); p.set(14, 8, c.g); p.set(13, 9, c.g); p.set(2, 7, c.l); p.set(2, 9, c.l); },
    staff: function (p, c) { p.line(3, 14, 10, 7, c.h); p.line(4, 14, 11, 7, c.d); p.ell(11, 5, 3, 3, c.m); p.ell(11, 5, 1, 1, c.g); p.set(9, 3, c.l); p.set(13, 3, c.l); p.set(11, 1, c.l); p.set(13, 7, c.l); },
    dagger: function (p, c) { p.line(11, 3, 6, 8, c.l); p.line(12, 4, 7, 9, c.m); p.rect(11, 2, 2, 2, c.l); p.line(4, 7, 8, 11, c.g); p.line(4, 12, 6, 10, c.h); p.line(3, 13, 5, 11, c.h); p.set(13, 1, c.l); },
    shield: function (p, c) { p.rect(3, 2, 10, 8, c.m); p.rect(4, 10, 8, 2, c.m); p.rect(5, 12, 6, 1, c.m); p.rect(7, 13, 2, 1, c.m); p.rect(3, 2, 10, 1, c.l); p.rect(7, 3, 2, 10, c.l); p.rect(4, 6, 8, 2, c.l); p.rect(7, 6, 2, 2, c.g); p.rect(12, 3, 1, 7, c.d); },
    orb: function (p, c) { p.ell(8, 7, 5, 5, c.m); p.ell(8, 7, 3, 3, c.g); p.set(5, 4, '#ffffff'); p.set(6, 4, '#ffffff'); p.set(5, 5, '#ffffff'); p.rect(4, 12, 8, 2, c.d); p.rect(5, 14, 6, 1, c.h); p.set(11, 9, c.l); },
    helmet: function (p, c) { p.ell(8, 8, 5, 5, c.m); p.rect(3, 8, 10, 5, c.m); p.rect(3, 12, 10, 1, c.d); p.rect(6, 8, 7, 2, '#140a1e'); p.rect(7, 2, 2, 3, c.g); p.rect(4, 5, 3, 1, c.l); p.rect(8, 10, 1, 3, c.d); },
    armor: function (p, c) { p.rect(4, 3, 8, 11, c.m); p.rect(1, 3, 4, 4, c.l); p.rect(11, 3, 4, 4, c.l); p.rect(6, 2, 4, 2, '#140a1e'); p.rect(4, 11, 8, 1, c.d); p.rect(7, 5, 2, 7, c.l); p.set(8, 7, c.g); p.rect(4, 13, 8, 1, c.d); },
    ring: function (p, c) { p.ring(8, 9, 4, 4, c.m); p.ring(8, 9, 3, 3, c.d); p.rect(6, 3, 4, 3, c.g); p.set(7, 3, '#ffffff'); p.set(8, 2, c.l); p.set(5, 4, c.m); p.set(10, 4, c.m); },
    necklace: function (p, c) { p.line(2, 2, 7, 10, c.d); p.line(14, 2, 9, 10, c.d); p.line(3, 2, 7, 9, c.m); p.line(13, 2, 9, 9, c.m); p.ell(8, 12, 2, 2, c.g); p.set(7, 11, '#ffffff'); p.rect(7, 9, 3, 1, c.m); },
    artifact: function (p, c) { p.rect(4, 12, 8, 2, c.d); p.rect(5, 10, 6, 2, c.m); p.rect(7, 6, 2, 4, c.m); p.rect(3, 3, 10, 3, c.m); p.rect(3, 2, 10, 1, c.l); p.rect(2, 3, 1, 2, c.d); p.rect(13, 3, 1, 2, c.d); p.rect(7, 3, 2, 3, c.g); p.set(4, 4, c.l); }
  };
  Art.drawIcon = function (type, rar) {
    var p = new PX(16, 16); ICON[type](p, PAL[rar]); p.outline(); return p.canvas();
  };

  /* ------------------------ UI / FX / MISC ------------------------ */
  function chest(state) {
    var p = new PX(44, 40), wood = '#8a5028', dk = '#5a3018', gd = '#ffc93c', i;
    p.rect(4, 20, 36, 18, wood); p.rect(4, 20, 36, 3, shade(wood, 0.2));
    for (i = 0; i < 4; i++) p.rect(5, 24 + i * 4, 34, 1, dk);
    p.rect(4, 20, 4, 18, gd); p.rect(36, 20, 4, 18, gd); p.rect(4, 35, 36, 3, gd);
    if (state === 0) { p.ell(22, 16, 18, 8, wood); p.rect(4, 16, 36, 6, wood); p.rect(4, 12, 4, 10, gd); p.rect(36, 12, 4, 10, gd); p.rect(20, 8, 4, 14, gd); for (i = 0; i < 5; i++) p.rect(8, 10 + i * 2, 28, 1, i % 2 ? dk : shade(wood, 0.15)); }
    else if (state === 1) { p.rect(4, 17, 36, 4, wood); p.rect(4, 17, 4, 4, gd); p.rect(36, 17, 4, 4, gd); p.rect(6, 2, 32, 12, dk); p.rect(4, 2, 4, 12, gd); p.rect(36, 2, 4, 12, gd); p.rect(10, 18, 24, 2, '#fff7c0'); }
    else { p.rect(6, 2, 32, 12, dk); p.rect(4, 2, 4, 12, gd); p.rect(36, 2, 4, 12, gd); p.rect(8, 4, 28, 8, wood); p.rect(6, 17, 32, 5, '#fffbe0'); p.rect(4, 17, 4, 5, gd); p.rect(36, 17, 4, 5, gd); }
    p.bevel();
    if (state !== 2) { p.rect(19, 21, 6, 6, '#c9a24a'); p.rect(21, 22, 2, 3, '#140a1e'); p.set(20, 22, '#fff0a0'); }
    p.outline(); return p.canvas();
  }
  function gemSprite() {
    var p = new PX(12, 14), c = '#38e0ff';
    p.rect(4, 2, 4, 1, c); p.rect(2, 3, 8, 2, c); p.rect(1, 5, 10, 2, c); p.rect(2, 7, 8, 2, c); p.rect(3, 9, 6, 1, c); p.rect(4, 10, 4, 1, c); p.rect(5, 11, 2, 1, c);
    p.rect(3, 3, 2, 1, '#ffffff'); p.rect(2, 4, 2, 2, '#d8ffff'); p.rect(7, 6, 3, 2, '#1a90c8'); p.rect(6, 8, 2, 2, '#1a90c8');
    p.outline('#0a2a4a'); return p.canvas();
  }
  function sqr(w, h, c) { var p = new PX(w, h); p.rect(0, 0, w, h, c); return p.canvas(); }
  function slashFx() {
    var p = new PX(32, 32), i;
    for (i = 0; i < 26; i++) { var a = -0.9 + i * 0.07, r = 13; var x = 16 + Math.cos(a + 2.2) * r * 1.2, y = 16 + Math.sin(a + 2.2) * r; p.rect(x, y, 3, 3, '#ffffff'); p.rect(x + 1, y + 1, 2, 2, '#ffffff'); }
    return p.canvas();
  }
  function spark() { var p = new PX(7, 7); p.rect(3, 0, 1, 7, '#fff'); p.rect(0, 3, 7, 1, '#fff'); p.rect(2, 2, 3, 3, '#fff'); return p.canvas(); }
  function ringFx() { var p = new PX(40, 40); p.ring(20, 20, 17, 17, '#fff'); p.ring(20, 20, 16, 16, '#fff'); return p.canvas(); }
  function orbFx() { var p = new PX(10, 10); p.ell(5, 5, 3, 3, '#fff'); p.outline('#bbb'); return p.canvas(); }
  function arrowFx() { var p = new PX(18, 5); p.rect(0, 2, 14, 1, '#d8c090'); p.rect(14, 1, 3, 3, '#e6ecf5'); p.set(17, 2, '#fff'); p.rect(0, 1, 2, 3, '#e8e8e8'); return p.canvas(); }
  function fireFx() { var p = new PX(14, 14); p.ell(7, 7, 5, 5, '#ff7a2b'); p.ell(8, 7, 3, 3, '#ffd23c'); p.set(9, 7, '#fff'); p.rect(0, 5, 3, 3, '#ff4a1a'); p.rect(2, 8, 3, 2, '#ff4a1a'); return p.canvas(); }
  function crossFx() { var p = new PX(11, 11); p.rect(4, 0, 3, 11, '#fff'); p.rect(0, 4, 11, 3, '#fff'); return p.canvas(); }
  function glow() { var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'); var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; }

  var TABICON = {
    battle: function (p) { p.line(2, 13, 11, 2, '#e6ecf5'); p.line(13, 13, 4, 2, '#cfd6e2'); p.line(3, 13, 12, 2, '#fff'); p.rect(1, 11, 4, 2, '#c9a24a'); p.rect(11, 11, 4, 2, '#c9a24a'); p.set(2, 14, '#7a4e26'); p.set(13, 14, '#7a4e26'); },
    summon: function (p) { p.rect(2, 7, 12, 7, '#8a5028'); p.rect(2, 4, 12, 4, '#a8683a'); p.rect(2, 7, 12, 1, '#ffc93c'); p.rect(7, 7, 2, 3, '#ffc93c'); p.set(8, 1, '#fff0a0'); p.rect(7, 2, 3, 1, '#fff0a0'); p.rect(8, 0, 1, 3, '#fff0a0'); },
    characters: function (p) { p.ell(8, 6, 3, 3, '#f0c090'); p.rect(5, 3, 7, 2, '#6b4423'); p.rect(4, 10, 8, 5, '#3a6fb0'); p.rect(7, 10, 2, 5, '#c9a24a'); },
    inventory: function (p) { p.ell(8, 10, 5, 4, '#8a5a2b'); p.rect(6, 3, 4, 3, '#6b4423'); p.rect(5, 5, 6, 2, '#c9a24a'); p.rect(7, 9, 2, 3, '#c9a24a'); },
    equipment: function (p) { p.rect(4, 3, 8, 11, '#8a8f99'); p.rect(1, 3, 4, 4, '#b0b8c4'); p.rect(11, 3, 4, 4, '#b0b8c4'); p.rect(6, 2, 4, 2, '#140a1e'); p.rect(7, 5, 2, 7, '#c9a24a'); },
    collection: function (p) { p.rect(2, 2, 12, 12, '#6a2ab0'); p.rect(3, 3, 10, 10, '#f0e4c8'); p.rect(7, 2, 2, 12, '#6a2ab0'); p.rect(4, 5, 3, 1, '#7a5a3a'); p.rect(4, 7, 3, 1, '#7a5a3a'); p.rect(10, 5, 3, 1, '#7a5a3a'); p.rect(10, 7, 3, 1, '#7a5a3a'); p.set(11, 10, '#ffc93c'); },
    gear: function (p) { p.ring(8, 8, 4, 4, '#c9a24a'); p.ring(8, 8, 3, 3, '#c9a24a'); for (var a = 0; a < 8; a++) { var x = 8 + Math.round(Math.cos(a * Math.PI / 4) * 6), y = 8 + Math.round(Math.sin(a * Math.PI / 4) * 6); p.rect(x - 1, y - 1, 2, 2, '#c9a24a'); } p.rect(7, 7, 2, 2, '#6a5a3a'); },
    star: function (p) { p.rect(7, 1, 2, 14, '#ffc93c'); p.rect(1, 7, 14, 2, '#ffc93c'); p.rect(4, 4, 8, 8, '#ffc93c'); p.rect(6, 6, 4, 4, '#fff0a0'); },
    gem: function (p) { var c = '#38e0ff'; p.rect(5, 2, 6, 1, c); p.rect(3, 3, 10, 3, c); p.rect(2, 6, 12, 2, c); p.rect(3, 8, 10, 2, c); p.rect(5, 10, 6, 2, c); p.rect(7, 12, 2, 2, c); p.rect(4, 3, 3, 2, '#fff'); p.rect(9, 7, 4, 2, '#1a90c8'); p.rect(7, 10, 3, 2, '#1a90c8'); }
  };

  /* ------------------------ BACKGROUNDS (240x135 logical) ------------------------ */
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
  function bgLayers(z, zi) {
    var W = 240, H = 135, R = rng(100 + zi * 7), L = {}, x, y, p, c, i;
    // sky
    p = new PX(W, H); var bands = z.sky;
    for (y = 0; y < 100; y++) { var t = y / 100 * (bands.length - 1), k = Math.min(bands.length - 2, Math.floor(t)), f = t - k; var col = (y % 2 === 0 && f > 0.4 && f < 0.6) ? bands[k + 1] : (f < 0.5 ? bands[k] : bands[k + 1]); for (x = 0; x < W; x++) { p.set(x, y, ((x + y) % 2 === 0 && f > 0.3 && f < 0.7) ? bands[k + 1] : col); } }
    for (i = 0; i < 40; i++) p.set(Math.floor(R() * W), Math.floor(R() * 50), '#fff6dc');
    p.ell(176, 28, 10, 10, z.moon); p.ell(180, 25, 8, 8, shade(z.moon, -0.12)); p.ell(173, 27, 9, 9, z.moon);
    L.sky = p.canvas();
    // mountains (tile)
    p = new PX(W, 70);
    for (x = 0; x < W; x++) {
      var h = 30 + 14 * Math.sin(2 * Math.PI * 2 * x / W) + 8 * Math.sin(2 * Math.PI * 5 * x / W + 1) + 4 * Math.sin(2 * Math.PI * 11 * x / W + 2);
      for (y = Math.floor(70 - h); y < 70; y++) p.set(x, y, y < 70 - h + 2 ? shade(z.mount, 0.25) : z.mount);
    }
    L.mount = p.canvas();
    // mid: trees / spires
    p = new PX(W, 64); p.wrap = true;
    for (x = 0; x < W; x += 9 + Math.floor(R() * 7)) {
      var th = 18 + Math.floor(R() * 22), tw = 5 + Math.floor(R() * 4);
      if (zi === 0) { for (y = 0; y < th; y++) { var ww = Math.max(1, Math.floor(tw * (y / th))); p.rect(x - ww, 64 - th - 6 + y, ww * 2 + 1, 1, z.mid); } p.rect(x, 64 - 6, 2, 6, z.mid); }
      else if (zi === 1) { p.rect(x - 1, 64 - th, 3, th, z.mid); p.rect(x - 4, 64 - th + 4, 9, 2, z.mid); p.rect(x - 3, 64 - th - 3, 1, 4, z.mid); p.rect(x + 3, 64 - th - 2, 1, 3, z.mid); }
      else { for (y = 0; y < th; y++) p.rect(x - Math.floor((th - y) / 4), 64 - y, Math.floor((th - y) / 2) + 2, 1, z.mid); p.rect(x, 64 - th - 2, 1, 3, '#ff8a2b'); }
    }
    L.mid = p.canvas();
    // near: bushes / stones
    p = new PX(W, 24); p.wrap = true;
    for (x = 0; x < W; x += 14 + Math.floor(R() * 14)) {
      var s = 3 + Math.floor(R() * 4);
      if (zi === 1 && R() > 0.4) { p.rect(x, 24 - s - 4, 5, s + 4, z.near); p.rect(x + 1, 24 - s - 5, 3, 1, z.near); p.rect(x + 2, 24 - s - 3, 1, 3, shade(z.near, 0.3)); }
      else p.ell(x, 24 - s, s + 1, s, z.near);
    }
    L.near = p.canvas();
    // ground
    p = new PX(W, 40);
    for (y = 0; y < 40; y++) for (x = 0; x < W; x++) {
      var g = y < 3 ? z.grass : z.ground; if (y < 3 && (x + y * 3) % 7 === 0) g = shade(z.grass, 0.2);
      if (y >= 3) { if ((x * 7 + y * 13) % 29 === 0) g = shade(z.ground, 0.2); else if ((x * 3 + y * 5) % 37 === 0) g = shade(z.ground, -0.25); if (y === 3) g = shade(z.grass, -0.3); }
      p.set(x, y, g);
    }
    L.ground = p.canvas();
    return L;
  }

  /* ------------------------ gacha scene bg ------------------------ */
  function gachaBg(kind) {
    var W = 240, H = 135, p = new PX(W, H), R = rng(kind === 'cosmic' ? 9 : 4), x, y, i;
    if (kind === 'cosmic') {
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var v = Math.sin(x / 17) + Math.sin(y / 11) + Math.sin((x + y) / 23); var c = v > 1.3 ? '#4a1a7a' : v > 0.4 ? '#2a1056' : v > -0.5 ? '#160a36' : '#0a0420'; p.set(x, y, c); }
      for (i = 0; i < 90; i++) p.set(Math.floor(R() * W), Math.floor(R() * H), i % 5 ? '#ffffff' : '#ffd0ff');
    } else {
      for (y = 0; y < H; y++) { var cs = ['#0e0a24', '#16103a', '#201650', '#2a1c66', '#36247a']; var col = cs[Math.min(4, Math.floor(y / 27))]; for (x = 0; x < W; x++) p.set(x, y, ((x + y) % 2 && y % 27 > 22) ? cs[Math.min(4, Math.floor(y / 27) + 1)] : col); }
      for (i = 0; i < 60; i++) p.set(Math.floor(R() * W), Math.floor(R() * 80), '#ffffff');
      // pillars
      [20, 60, 180, 220].forEach(function (px0) { p.rect(px0 - 5, 20, 10, 90, '#2a2250'); p.rect(px0 - 7, 16, 14, 5, '#3a3068'); p.rect(px0 - 7, 108, 14, 5, '#3a3068'); p.rect(px0 - 3, 24, 2, 80, '#3a3068'); p.rect(px0 + 2, 24, 2, 80, '#1c1640'); });
      p.rect(0, 112, W, 23, '#1a1236');
      for (y = 112; y < H; y++) for (x = 0; x < W; x++) if ((x + (y % 2) * 8) % 16 === 0 || y % 8 === 0) p.set(x, y, '#2a2050');
      p.ring(120, 118, 70, 8, '#6a4ad0'); p.ring(120, 118, 54, 6, '#8a6af0'); p.ring(120, 118, 36, 4, '#a98aff');
    }
    return p.canvas();
  }

  /* ------------------------ register everything ------------------------ */
  Art.build = function (scene) {
    var T = scene.textures;
    function reg(key, canvas) { Art.canvases[key] = canvas; if (T.exists(key)) T.remove(key); T.addCanvas(key, canvas); }
    IP.CHARS.forEach(function (c) {
      for (var f = 0; f < 4; f++) { var p = new PX(30, 40); drawHero(p, c.look, f); reg('hero_' + c.id + '_' + f, p.canvas()); }
    });
    Object.keys(M).forEach(function (k) {
      for (var f = 0; f < M[k].f; f++) { var p = new PX(M[k].w, M[k].h); M[k].draw(p, f); reg('mon_' + k + '_' + f, p.canvas()); }
    });
    IP.ITEMS.forEach(function (it) { reg('item_' + it.id, Art.drawIcon(it.type, it.rar)); });
    [0, 1, 2].forEach(function (s) { reg('chest_' + s, chest(s)); });
    reg('gem', gemSprite()); reg('px', sqr(2, 2, '#ffffff')); reg('px4', sqr(4, 4, '#ffffff'));
    reg('fx_slash', slashFx()); reg('fx_spark', spark()); reg('fx_ring', ringFx()); reg('fx_orb', orbFx());
    reg('fx_arrow', arrowFx()); reg('fx_fire', fireFx()); reg('fx_cross', crossFx()); reg('glow', glow());
    Object.keys(TABICON).forEach(function (k) { var p = new PX(16, 16); TABICON[k](p); p.outline(); reg('ico_' + k, p.canvas()); });
    IP.ZONES.forEach(function (z, zi) { var L = bgLayers(z, zi); Object.keys(L).forEach(function (n) { reg('bg' + zi + '_' + n, L[n]); }); });
    reg('gbg_fantasy', gachaBg('fantasy')); reg('gbg_cosmic', gachaBg('cosmic'));
    // main-hero avatar sprites keyed for HTML use
    Object.keys(Art.canvases).forEach(function (k) { Art.urls[k] = null; });
  };
  Art.url = function (key) {
    if (!Art.urls[key]) { var c = Art.canvases[key]; Art.urls[key] = c ? c.toDataURL() : ''; }
    return Art.urls[key];
  };
})(window.IP);
