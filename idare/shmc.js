/* SHM Mobil · cədvəl faylının (.shmc) formatı və imza yoxlaması.
 * Fayl: JSON {f:'SHM-CEDVEL', v:1, role, keyId, seq, sig, data}. data — cədvəlin JSON mətni (rol, seq, nəşr vaxtı içindədir).
 * İmza: ECDSA P-256 + SHA-256 (WebCrypto formatı: r||s, 64 bayt), imzalanan mətn: "SHM-CEDVEL|v1|<role>|<seq>|<keyId>|<data>".
 * Yoxlama: brauzerin WebCrypto-su varsa onunla, yoxdursa (köhnə WebView/Safari, təhlükəsiz kontekst olmayanda) eyni riyaziyyatla
 * işləyən daxili modul ilə (BigInt). Hər iki yol testlərdə bir-biri ilə müqayisə olunur.
 * Bu fayl həm tətbiqdə, həm SHM masaüstündə (imzalama tərəfi eyni mətni qurur), həm də testlərdə istifadə olunur. */
(function (root) {
  'use strict';
  const FORMAT = 'SHM-CEDVEL', VERSION = 1, ROLES = ['student', 'teacher', 'admin'];
  const ROLE_LABEL = { student: 'Tələbə', teacher: 'Müəllim', admin: 'İdarəetmə' };
  const MAX_FILE = 20 * 1024 * 1024;

  const utf8 = s => new TextEncoder().encode(s);
  const b64ToBytes = s => { const bin = atob(String(s || '').replace(/[\r\n\s]/g, '')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
  const b64uToBytes = s => b64ToBytes(String(s || '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s || '').length + 3) % 4));
  const bytesToB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const bytesToBig = b => { let h = ''; for (const x of b) h += x.toString(16).padStart(2, '0'); return BigInt('0x' + (h || '0')); };
  const signedText = (role, seq, keyId, data) => `${FORMAT}|v${VERSION}|${role}|${seq}|${keyId}|${data}`;

  // ---------- SHA-256 (daxili; WebCrypto olmayanda) ----------
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(bytes) {
    const l = bytes.length, bitLen = l * 8, n = ((l + 9 + 63) >> 6) << 6, m = new Uint8Array(n);
    m.set(bytes); m[l] = 0x80; const dv = new DataView(m.buffer);
    dv.setUint32(n - 4, bitLen >>> 0); dv.setUint32(n - 8, Math.floor(bitLen / 4294967296));
    const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), W = new Uint32Array(64);
    const r = (x, k) => (x >>> k) | (x << (32 - k));
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(b, 17) ^ r(b, 19) ^ (b >>> 10))) >>> 0; }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer); for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]); return out;
  }

  // ---------- ECDSA P-256 yoxlaması (daxili) ----------
  const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
  const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
  const A = P - 3n, B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
  const G = [0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n, 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n];
  const mod = (a, m) => { const r = a % m; return r >= 0n ? r : r + m; };
  function inv(a, m) { let [lo, hi, x0, x1] = [mod(a, m), m, 1n, 0n]; while (lo > 1n) { const q = hi / lo; [lo, hi] = [hi - q * lo, lo]; [x0, x1] = [x1 - q * x0, x0]; } return mod(x0, m); }
  // Yakobi koordinatları
  function jDouble(p) { if (!p || p[2] === 0n) return null; const [X, Y, Z] = p; const YY = mod(Y * Y, P), S = mod(4n * X * YY, P), ZZ = mod(Z * Z, P), M = mod(3n * X * X + A * ZZ * ZZ, P); const X3 = mod(M * M - 2n * S, P); return [X3, mod(M * (S - X3) - 8n * YY * YY, P), mod(2n * Y * Z, P)]; }
  function jAdd(p, q) {
    if (!p) return q; if (!q) return p;
    const Z1Z1 = mod(p[2] * p[2], P), Z2Z2 = mod(q[2] * q[2], P), U1 = mod(p[0] * Z2Z2, P), U2 = mod(q[0] * Z1Z1, P), S1 = mod(p[1] * q[2] * Z2Z2, P), S2 = mod(q[1] * p[2] * Z1Z1, P);
    if (U1 === U2) return S1 === S2 ? jDouble(p) : null;
    const H = mod(U2 - U1, P), R = mod(S2 - S1, P), HH = mod(H * H, P), HHH = mod(H * HH, P), V = mod(U1 * HH, P), X3 = mod(R * R - HHH - 2n * V, P);
    return [X3, mod(R * (V - X3) - S1 * HHH, P), mod(H * p[2] * q[2], P)];
  }
  function jMul(k, pt) { let r = null, a = [pt[0], pt[1], 1n]; while (k > 0n) { if (k & 1n) r = jAdd(r, a); a = jDouble(a); k >>= 1n; } return r; }
  const toAffine = p => { if (!p) return null; const zi = inv(p[2], P), z2 = mod(zi * zi, P); return [mod(p[0] * z2, P), mod(p[1] * z2 * zi, P)]; };
  const onCurve = ([x, y]) => x >= 0n && x < P && y >= 0n && y < P && mod(y * y - (x * x * x + A * x + B), P) === 0n;
  function verifyInternal(jwk, msgBytes, sig) {
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || sig.length !== 64) return false;
    const Q = [bytesToBig(b64uToBytes(jwk.x)), bytesToBig(b64uToBytes(jwk.y))]; if (!onCurve(Q)) return false;
    const r = bytesToBig(sig.subarray(0, 32)), s = bytesToBig(sig.subarray(32)); if (r <= 0n || r >= N || s <= 0n || s >= N) return false;
    const e = bytesToBig(sha256(msgBytes)), w = inv(s, N), u1 = mod(e * w, N), u2 = mod(r * w, N);
    const X = toAffine(jAdd(jMul(u1, G), jMul(u2, Q))); return !!X && mod(X[0], N) === r;
  }
  async function verifyWebCrypto(jwk, msgBytes, sig) {
    const subtle = root.crypto && root.crypto.subtle; if (!subtle) return null;
    try { const key = await subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); return await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, msgBytes); } catch (_) { return null; }
  }

  // ---------- faylın oxunması ----------
  // config: {role, publicKeyJwk, keyId}; state: {seq, dataHash} (tətbiqdəki son qəbul edilmiş fayl). Nəticə: {ok, data, seq, ...} və ya {ok:false, code, error}
  async function openFile(text, config, state = {}, opts = {}) {
    const fail = (code, error) => ({ ok: false, code, error });
    if (typeof text !== 'string' || !text.length) return fail('empty', 'Fayl boşdur.');
    if (text.length > MAX_FILE) return fail('too-big', 'Fayl çox böyükdür.');
    let f; try { f = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (_) { return fail('not-shmc', 'Bu fayl SHM cədvəl faylı deyil.'); }
    if (!f || f.f !== FORMAT || typeof f.data !== 'string' || typeof f.sig !== 'string') return fail('not-shmc', 'Bu fayl SHM cədvəl faylı deyil.');
    if (Number(f.v) !== VERSION) return fail('version', 'Faylın formatı bu tətbiq versiyası üçün deyil. Tətbiqin yeni versiyasını quraşdırın.');
    if (!ROLES.includes(f.role)) return fail('not-shmc', 'Bu fayl SHM cədvəl faylı deyil.');
    if (f.role !== config.role) return fail('wrong-role', `Bu fayl "${ROLE_LABEL[f.role]}" tətbiqi üçündür. Bu tətbiq "${ROLE_LABEL[config.role]}" faylını qəbul edir.`);
    if (!config.publicKeyJwk || f.keyId !== config.keyId) return fail('other-key', 'Fayl başqa müəssisənin və ya başqa nəşr açarının faylıdır.');
    let sig; try { sig = b64ToBytes(f.sig); } catch (_) { return fail('bad-signature', 'Faylın imzası pozulub.'); }
    const msg = utf8(signedText(f.role, f.seq, f.keyId, f.data));
    let ok = opts.forceInternal ? null : await verifyWebCrypto(config.publicKeyJwk, msg, sig);
    if (ok === null) ok = verifyInternal(config.publicKeyJwk, msg, sig);
    if (!ok) return fail('bad-signature', 'Faylın imzası təsdiqlənmədi: fayl dəyişdirilib və ya saxtadır. Faylı yenidən istəyin.');
    let data; try { data = JSON.parse(f.data); } catch (_) { return fail('bad-data', 'Faylın məzmunu oxunmadı.'); }
    if (!data || data.role !== f.role || Number(data.seq) !== Number(f.seq) || data.keyId !== f.keyId) return fail('bad-data', 'Faylın məzmunu imza ilə uyğun deyil.');
    const seq = Number(f.seq), hash = bytesToB64(sha256(utf8(f.data))).slice(0, 22);
    if (state && Number.isFinite(Number(state.seq)) && state.seq !== null && state.seq !== undefined) {
      if (seq < Number(state.seq)) return fail('older', `Bu fayl telefondakı cədvəldən köhnədir (nəşr №${seq} < №${state.seq}). Yeni faylı istəyin.`);
      if (seq === Number(state.seq)) return state.dataHash === hash ? { ok: true, same: true, data, seq, dataHash: hash } : fail('bad-data', 'Eyni nömrəli, amma fərqli məzmunlu fayl qəbul edilmir.');
    }
    return { ok: true, data, seq, dataHash: hash };
  }

  const api = { FORMAT, VERSION, ROLES, ROLE_LABEL, signedText, openFile, sha256, verifyInternal, verifyWebCrypto, b64ToBytes, bytesToB64, utf8 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SHMC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
