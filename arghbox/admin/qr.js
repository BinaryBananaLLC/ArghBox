/*
 * ArghBox admin: a small QR code encoder, so the Notifications card can show a code that a phone camera opens
 * (SPEC section 7c). Byte mode, error correction level M, versions 1 to 10 (up to 213 bytes). No dependencies.
 *
 *   ArghBoxQr.encode('https://example.com/')   {version, size, modules: rows of 0 (light) and 1 (dark)}, or null when too long
 *
 * The steps follow ISO/IEC 18004: data codewords, Reed-Solomon error correction per block, interleaving,
 * function patterns, the zigzag placement, and the mask with the lowest penalty.
 */
(function (root) {
  'use strict';

  // Level M, versions 1 to 10: [EC codewords per block, [blocks, data codewords per block], ...].
  var BLOCKS = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  // Row and column centres of the alignment patterns.
  var ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  // The eight masks, with x the column and y the row.
  var MASKS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
  ];

  function dataCodewords(v) {
    var n = 0;
    for (var i = 1; i < BLOCKS[v].length; i++) n += BLOCKS[v][i][0] * BLOCKS[v][i][1];
    return n;
  }

  /** Multiplication in GF(256) modulo x^8 + x^4 + x^3 + x^2 + 1. */
  function mul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  /** The Reed-Solomon generator polynomial of this degree, highest power first (its leading 1 left out). */
  function rsDivisor(degree) {
    var r = [];
    for (var i = 0; i < degree - 1; i++) r.push(0);
    r.push(1);
    var x = 1;
    for (i = 0; i < degree; i++) {
      for (var j = 0; j < r.length; j++) {
        r[j] = mul(r[j], x);
        if (j + 1 < r.length) r[j] ^= r[j + 1];
      }
      x = mul(x, 2);
    }
    return r;
  }
  function rsRemainder(data, divisor) {
    var r = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift();
      r.push(0);
      divisor.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }

  /** The final codeword sequence: data (mode, length, bytes, terminator, padding), blocks with EC, interleaved. */
  function codewords(bytes, v) {
    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    var cap = dataCodewords(v);
    put(4, 4);
    put(bytes.length, v < 10 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) put(bytes[i], 8);
    put(0, Math.min(4, cap * 8 - bits.length));
    put(0, (8 - bits.length % 8) % 8);
    var data = [];
    for (i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    for (var pad = 0xEC; data.length < cap; pad ^= 0xEC ^ 0x11) data.push(pad);

    var spec = BLOCKS[v], div = rsDivisor(spec[0]), blocks = [], at = 0;
    for (i = 1; i < spec.length; i++) {
      for (j = 0; j < spec[i][0]; j++) {
        var d = data.slice(at, at + spec[i][1]);
        at += spec[i][1];
        blocks.push([d, rsRemainder(d, div)]);
      }
    }
    var out = [];
    [0, 1].forEach(function (part) {
      var longest = Math.max.apply(null, blocks.map(function (bl) { return bl[part].length; }));
      for (var k = 0; k < longest; k++) {
        blocks.forEach(function (bl) { if (k < bl[part].length) out.push(bl[part][k]); });
      }
    });
    return out;
  }

  /** The whole symbol for one mask. */
  function draw(v, cw, mask) {
    var n = 17 + 4 * v, m = [], fn = [], i, x, y;
    for (y = 0; y < n; y++) {
      m.push([]);
      fn.push([]);
      for (x = 0; x < n; x++) { m[y].push(0); fn[y].push(false); }
    }
    function set(px, py, dark) { m[py][px] = dark ? 1 : 0; fn[py][px] = true; }

    for (i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) { // finders with their light separators
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var px = c[0] + dx, py = c[1] + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
          if (px >= 0 && px < n && py >= 0 && py < n) set(px, py, d !== 2 && d !== 4);
        }
      }
    });
    var al = ALIGN[v], last = al.length - 1;
    al.forEach(function (cy, iy) {
      al.forEach(function (cx, ix) {
        if ((ix === 0 && iy === 0) || (ix === 0 && iy === last) || (ix === last && iy === 0)) return; // under a finder
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      });
    });

    // Format information: level M (00) and the mask, BCH protected, both copies, and the dark module.
    var fdata = mask, rem = fdata;
    for (i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var fbits = ((fdata << 10) | rem) ^ 0x5412;
    function fbit(k) { return (fbits >>> k) & 1; }
    for (i = 0; i <= 5; i++) set(8, i, fbit(i));
    set(8, 7, fbit(6));
    set(8, 8, fbit(7));
    set(7, 8, fbit(8));
    for (i = 9; i < 15; i++) set(14 - i, 8, fbit(i));
    for (i = 0; i < 8; i++) set(n - 1 - i, 8, fbit(i));
    for (i = 8; i < 15; i++) set(8, n - 15 + i, fbit(i));
    set(8, n - 8, 1);

    if (v >= 7) { // version information, two copies
      rem = v;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vbits = (v << 12) | rem;
      for (i = 0; i < 18; i++) {
        var bit = (vbits >>> i) & 1, a = n - 11 + i % 3, b = Math.floor(i / 3);
        set(a, b, bit);
        set(b, a, bit);
      }
    }

    // Data in the zigzag order: two columns at a time from the right, skipping the vertical timing column.
    var k = 0;
    for (var right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) {
        for (var j = 0; j < 2; j++) {
          x = right - j;
          y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
          if (!fn[y][x] && k < cw.length * 8) {
            m[y][x] = (cw[k >>> 3] >>> (7 - (k & 7))) & 1;
            k++;
          }
        }
      }
    }
    for (y = 0; y < n; y++) {
      for (x = 0; x < n; x++) if (!fn[y][x] && MASKS[mask](x, y)) m[y][x] ^= 1;
    }
    return m;
  }

  /** The standard penalty: long runs, 2x2 blocks, finder-like patterns, and dark/light imbalance. */
  function penalty(m) {
    var n = m.length, p = 0, dark = 0;
    for (var pass = 0; pass < 2; pass++) {
      for (var a = 0; a < n; a++) {
        var run = 0, prev = -1, seen = 0;
        for (var b = 0; b < n; b++) {
          var c = pass ? m[b][a] : m[a][b];
          if (c === prev) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else {
            prev = c;
            run = 1;
          }
          seen = ((seen << 1) | c) & 0x7FF; // the last 11 modules: 1011101 with 4 light ones on either side
          if (b >= 10 && (seen === 0x05D || seen === 0x5D0)) p += 40;
          if (!pass) {
            dark += c;
            if (a < n - 1 && b < n - 1 && c === m[a][b + 1] && c === m[a + 1][b] && c === m[a + 1][b + 1]) p += 3;
          }
        }
      }
    }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  }

  function utf8(text) {
    var s = encodeURIComponent(text), out = [];
    for (var i = 0; i < s.length; i++) {
      if (s.charAt(i) === '%') { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else out.push(s.charCodeAt(i));
    }
    return out;
  }

  /** Encode text (UTF-8). mask (0 to 7) is for tests; without it the mask with the lowest penalty wins. */
  function encode(text, mask) {
    var bytes = utf8(String(text));
    var v = 1;
    while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataCodewords(v) * 8) v++;
    if (v > 10) return null;
    var cw = codewords(bytes, v), best = null, bestPenalty = Infinity;
    for (var k = 0; k < 8; k++) {
      if (mask !== undefined && k !== mask) continue;
      var m = draw(v, cw, k), p = penalty(m);
      if (p < bestPenalty) { best = m; bestPenalty = p; }
    }
    return { version: v, size: best.length, modules: best };
  }

  root.ArghBoxQr = { encode: encode };
})(typeof window !== 'undefined' ? window : globalThis);
