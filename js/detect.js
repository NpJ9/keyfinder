/* Works out what key a recording is in. Pure maths on mono samples, no browser needed.
   listen(samples, rate) resolves to one of:
     { kind: 'none' }                                nothing tonal (drums, noise, silence)
     { kind: 'note', root }                          one pitch, e.g. an 808 or a one-shot
     { kind: 'key', key, sure, other }               other = next best key with different notes
   fromName(filename) reads a key out of names like "Pad_F#min_120.wav". */
const Detect = (() => {
  const SIZE = 8192, MAX_FRAMES = 300;
  const mod = (n, m = 12) => ((n % m) + m) % m;

  /* In-place radix-2 FFT. */
  const COS = new Float64Array(SIZE / 2), SIN = new Float64Array(SIZE / 2);
  for (let i = 0; i < SIZE / 2; i++) {
    COS[i] = Math.cos(2 * Math.PI * i / SIZE);
    SIN[i] = Math.sin(2 * Math.PI * i / SIZE);
  }
  function fft(re, im) {
    for (let i = 1, j = 0; i < SIZE; i++) {
      let bit = SIZE >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) [re[i], re[j]] = [re[j], re[i]];
    }
    for (let len = 2; len <= SIZE; len <<= 1) {
      const half = len >> 1, step = SIZE / len;
      for (let i = 0; i < SIZE; i += len) for (let k = 0; k < half; k++) {
        const c = COS[k * step], s = -SIN[k * step], a = i + k, b = a + half;
        const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
        re[b] = re[a] - x; im[b] = im[a] - y;
        re[a] += x; im[a] += y;
      }
    }
  }

  /* The clear pitches in one moment of audio: [{ p: fractional midi note, w: strength }]. */
  function peaks(samples, start, rate) {
    const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
    const len = Math.min(SIZE, samples.length - start);
    let energy = 0;
    for (let i = 0; i < len; i++) {
      const v = samples[start + i];
      energy += v * v;
      re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (len - 1)));
    }
    if (energy / len < 1e-7) return null;
    fft(re, im);
    const lo = Math.ceil(45 * SIZE / rate), hi = Math.min(SIZE / 2 - 8, Math.floor(2200 * SIZE / rate));
    const mag = new Float64Array(hi + 8);
    let top = 0, total = 0;
    for (let i = lo - 6; i < hi + 8; i++) {
      mag[i] = Math.hypot(re[i], im[i]);
      top = Math.max(top, mag[i]);
      total += mag[i] ** 2;
    }
    const found = [];
    let tonal = 0;
    for (let i = lo; i < hi; i++) {
      const m = mag[i];
      if (m < top * 0.02 || m <= mag[i - 1] || m < mag[i + 1]) continue;
      // A held note stands well clear of its surroundings; a drum hit does not.
      const around = (mag[i - 6] + mag[i - 5] + mag[i - 4] + mag[i + 4] + mag[i + 5] + mag[i + 6]) / 6;
      if (m < around * 4) continue;
      const a = Math.log(mag[i - 1] + 1e-12), b = Math.log(m), c = Math.log(mag[i + 1] + 1e-12);
      const f = (i + 0.5 * (a - c) / (a - 2 * b + c)) * rate / SIZE;
      for (let k = -2; k <= 2; k++) tonal += mag[i + k] ** 2;
      found.push({ p: 69 + 12 * Math.log2(f / 440), m });
    }
    // Overtones are not notes: play down any peak that a lower one explains.
    for (const x of found) {
      x.w = (x.m / top) ** 0.6;
      for (const h of [3, 5, 6, 7]) {
        const base = x.p - 12 * Math.log2(h);
        if (found.some(y => Math.abs(y.p - base) < 0.35 && y.m > x.m * 0.6)) { x.w *= 0.15; break; }
      }
    }
    return { found, loud: Math.sqrt(energy / len), tonal: tonal / total };
  }

  /* How much each scale step is typically heard in music in that key. The other
     modes are major or minor with one step swapped, and are rarer, so they need
     to win by `rare`. */
  const major = [5, 1.2, 3.4, 1.4, 4.4, 3.6, 1.4, 4.6, 1.4, 3.5, 1.6, 3.2];
  const minor = [5, 1.2, 3.2, 4.4, 1.2, 3.7, 1.4, 4.6, 3.3, 1.6, 3.5, 1.8];
  const swap = (profile, a, b) => profile.map((v, i) => profile[i === a ? b : i === b ? a : i]);
  const MODES = [
    { type: 'major', profile: major, steps: [0, 2, 4, 5, 7, 9, 11], rare: 0 },
    { type: 'minor', profile: minor, steps: [0, 2, 3, 5, 7, 8, 10], rare: 0 },
    { type: 'dorian', profile: swap(minor, 8, 9), steps: [0, 2, 3, 5, 7, 9, 10], rare: 0.08 },
    { type: 'phrygian', profile: swap(minor, 1, 2), steps: [0, 1, 3, 5, 7, 8, 10], rare: 0.08 },
    { type: 'mixolydian', profile: swap(major, 10, 11), steps: [0, 2, 4, 5, 7, 9, 10], rare: 0.08 },
    { type: 'lydian', profile: swap(major, 5, 6), steps: [0, 2, 4, 6, 7, 9, 11], rare: 0.08 },
  ];
  function match(chroma, root, profile) {
    const n = 12, ma = chroma.reduce((a, b) => a + b) / n, mb = profile.reduce((a, b) => a + b) / n;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < n; i++) {
      const a = chroma[mod(root + i)] - ma, b = profile[i] - mb;
      ab += a * b; aa += a * a; bb += b * b;
    }
    return ab / Math.sqrt(aa * bb || 1);
  }

  async function listen(samples, rate) {
    const last = Math.max(0, samples.length - SIZE);
    const count = Math.min(MAX_FRAMES, Math.floor(last / (SIZE / 2)) + 1);
    const frames = [];
    for (let i = 0; i < count; i++) {
      const f = peaks(samples, count > 1 ? Math.round(i * last / (count - 1)) : 0, rate);
      if (f) frames.push(f);
      if (i % 25 === 24) await new Promise(r => setTimeout(r)); // let the page breathe
    }
    if (!frames.length) return { kind: 'none', why: 'silent' };

    const loudSum = frames.reduce((a, f) => a + f.loud, 0);
    const tonal = frames.reduce((a, f) => a + f.tonal * f.loud, 0) / loudSum;

    // Samples are often a few cents off concert pitch: find by how much, then round to notes.
    let x = 0, y = 0;
    for (const f of frames) for (const { p, w } of f.found) {
      x += w * f.loud * Math.cos(2 * Math.PI * p);
      y += w * f.loud * Math.sin(2 * Math.PI * p);
    }
    const drift = Math.atan2(y, x) / (2 * Math.PI);
    const chroma = new Array(12).fill(0);
    for (const f of frames) for (const { p, w } of f.found) {
      const q = p - drift, note = Math.round(q);
      const near = Math.cos(Math.PI * (q - note)) ** 2;
      chroma[mod(note)] += w * near * Math.sqrt(f.loud) * (p < 52 ? 1.5 : 1); // the bass usually knows the root
    }
    const sum = chroma.reduce((a, b) => a + b);
    if (!sum) return { kind: 'none', tonal };
    const share = chroma.map(c => c / sum), top = Math.max(...share);
    const stats = { tonal, share: share.map(v => +v.toFixed(3)) };
    if (tonal < 0.3) return { kind: 'none', ...stats };
    if (top > 0.68) return { kind: 'note', root: share.indexOf(top), ...stats };

    // Judge each key on how well the balance of notes matches, less any notes it
    // can't account for. Square roots let a quiet note still count as present.
    const present = share.map(Math.sqrt), whole = present.reduce((a, b) => a + b);
    // Loops tend to start on their home note, so the first bass note is a hint.
    const opening = frames[0].found.filter(k => k.w > 0.25)[0];
    const first = opening ? mod(Math.round(opening.p - drift)) : -1;
    const all = [];
    for (let root = 0; root < 12; root++) for (const m of MODES) {
      const steps = m.steps.map(s => mod(root + s));
      const stray = present.reduce((a, v, pc) => steps.includes(pc) ? a : a + v, 0) / whole;
      const score = match(chroma, root, m.profile);
      all.push({ root, type: m.type, score, rank: score - 2 * stray - m.rare + (root === first ? 0.15 : 0), notes: steps.sort((a, b) => a - b).join() });
    }
    all.sort((a, b) => b.rank - a.rank);
    const best = all[0], rival = all.find(k => k.notes !== best.notes);
    if (best.score < 0.4) return { kind: 'none', ...stats, score: best.score };
    const key = ({ root, type }) => ({ root, type });
    return { kind: 'key', ...stats, score: best.score, key: key(best), other: key(rival), sure: best.rank - rival.rank > 0.1 && best.score > 0.55 };
  }

  /* Only trusts a full key: "F#min", "Am", "C maj". A bare letter could mean anything. */
  function fromName(name) {
    const stem = name.replace(/\.[^.]+$/, '');
    const m = stem.match(/(?:^|[\s_\-.([])([A-G])(#|♯|b|♭|[ _-]?sharp|[ _-]?flat)?(?:[\s_-]?(minor|major|min|maj|m)(?![a-z]))?(?=$|[\s_\-.)\]\d])/i);
    if (!m || !m[3]) return null;
    if (m[1] !== m[1].toUpperCase() && !/^(min|maj)/i.test(m[3])) return null; // "am", "eb" could be words
    if (m[3] === 'M') return null;
    const acc = !m[2] ? 0 : /#|♯|sharp/i.test(m[2]) ? 1 : -1;
    const root = mod({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] + acc);
    return { root, type: /^maj/i.test(m[3]) ? 'major' : 'minor' };
  }

  return { listen, fromName };
})();
if (typeof module !== 'undefined') module.exports = Detect;
