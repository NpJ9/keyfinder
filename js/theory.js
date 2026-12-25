/* Music theory: scales, spelling, and how well two keys fit together.
   A "key" everywhere in this app is { root: 0-11 (C = 0), type: id in SCALES }. */
const Theory = (() => {
  const mod = (n, m = 12) => ((n % m) + m) % m;

  const SCALES = {
    major:      { name: 'major',             fam: 'modes', deg: '1 2 3 4 5 6 7',       mood: 'Bright, settled' },
    minor:      { name: 'minor',             fam: 'modes', deg: '1 2 b3 4 5 b6 b7',    mood: 'Dark, emotional' },
    dorian:     { name: 'Dorian',            fam: 'modes', deg: '1 2 b3 4 5 6 b7',     mood: 'Moody but hopeful, groovy' },
    mixolydian: { name: 'Mixolydian',        fam: 'modes', deg: '1 2 3 4 5 6 b7',      mood: 'Loose, bluesy, warm' },
    lydian:     { name: 'Lydian',            fam: 'modes', deg: '1 2 3 #4 5 6 7',      mood: 'Dreamy, floating' },
    phrygian:   { name: 'Phrygian',          fam: 'modes', deg: '1 b2 b3 4 5 b6 b7',   mood: 'Tense, heavy, exotic' },
    locrian:    { name: 'Locrian',           fam: 'modes', deg: '1 b2 b3 4 b5 b6 b7',  mood: 'Unstable, unresolved' },
    harmMinor:  { name: 'harmonic minor',    fam: 'minors', deg: '1 2 b3 4 5 b6 7',    mood: 'Dramatic, classical' },
    melMinor:   { name: 'melodic minor',     fam: 'minors', deg: '1 2 b3 4 5 6 7',     mood: 'Jazzy, restless' },
    phrygDom:   { name: 'Phrygian dominant', fam: 'minors', deg: '1 b2 3 4 5 b6 b7',   mood: 'Desert heat, flamenco' },
    lydDom:     { name: 'Lydian dominant',   fam: 'minors', deg: '1 2 3 #4 5 6 b7',    mood: 'Quirky, cinematic' },
    majPent:    { name: 'major pentatonic',  fam: 'pent',  deg: '1 2 3 5 6',           mood: 'Open, folky, safe' },
    minPent:    { name: 'minor pentatonic',  fam: 'pent',  deg: '1 b3 4 5 b7',         mood: 'Riffs and hooks' },
    blues:      { name: 'blues',             fam: 'pent',  deg: '1 b3 4 b5 5 b7',      mood: 'Gritty, vocal' },
    dblHarm:    { name: 'double harmonic',   fam: 'world', deg: '1 b2 3 4 5 b6 7',     mood: 'Ornate, intense' },
    hungMinor:  { name: 'Hungarian minor',   fam: 'world', deg: '1 2 b3 #4 5 b6 7',    mood: 'Sinister, theatrical' },
    hirajoshi:  { name: 'Hirajoshi',         fam: 'world', deg: '1 2 b3 5 b6',         mood: 'Sparse, haunting' },
    wholeTone:  { name: 'whole tone',        fam: 'world', deg: '1 2 3 #4 #5 b7',      mood: 'Dissolving, weightless' },
  };
  const FAMILIES = { modes: 'Modes', minors: 'Harmonic and melodic', pent: 'Pentatonic and blues', world: 'Unusual' };

  const LETTERS = 'CDEFGAB';
  const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
  const ACC = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };

  for (const s of Object.values(SCALES)) {
    s.degrees = s.deg.split(' ').map(d => {
      const num = +d.at(-1);
      const alt = d[0] === 'b' ? -1 : d[0] === '#' ? 1 : 0;
      return { step: num - 1, semis: LETTER_PC[num - 1] + alt };
    });
  }

  const notes = key => SCALES[key.type].degrees.map(d => mod(key.root + d.semis));
  const same = (a, b) => !!a && !!b && a.root === b.root && a.type === b.type;
  const id = key => key.root + '-' + key.type;

  /* Correct letter names: each degree gets its own letter. Of the possible root
     spellings, take the one with fewest accidentals that agrees with `ref`
     (pitch class -> name), so a comparison never says G♭ where you say F♯. */
  function spell(key, ref = {}) {
    let best = null;
    for (let l = 0; l < 7; l++) {
      const rootAcc = mod(key.root - LETTER_PC[l] + 6) - 6;
      if (Math.abs(rootAcc) > 1) continue;
      if (rootAcc && LETTER_PC.includes(key.root)) continue; // no E♯ or C♭ roots
      const names = {};
      let cost = 0;
      for (const d of SCALES[key.type].degrees) {
        const letter = (l + d.step) % 7;
        const pc = mod(key.root + d.semis);
        const acc = mod(pc - LETTER_PC[letter] + 6) - 6;
        names[pc] = LETTERS[letter] + (ACC[acc] ?? '?');
        cost += Math.abs(acc) + (Math.abs(acc) > 1 ? 4 : 0) + (ref[pc] && ref[pc] !== names[pc] ? 1 : 0);
      }
      if (!best || cost < best.cost) best = { cost, names };
    }
    return best.names;
  }
  const keyName = (key, ref) => spell(key, ref)[key.root] + ' ' + SCALES[key.type].name;

  /* What happens when `other` plays over `home`.
     clashes = notes that cannot be reconciled. A scale that sits wholly inside
     the other (say a pentatonic) clashes with nothing. */
  function compare(home, other) {
    const a = notes(home), b = notes(other);
    const shared = a.filter(n => b.includes(n));
    const onlyHome = a.filter(n => !b.includes(n));
    const onlyOther = b.filter(n => !a.includes(n));
    const clashes = Math.min(onlyHome.length, onlyOther.length);
    const up = mod(other.root - home.root);
    const semis = up > 6 ? up - 12 : up;
    if (same(home, other)) return { shared, onlyHome, onlyOther, clashes, semis, fit: 100 };

    let fit = 100 - clashes * 13;
    if (!b.includes(home.root)) fit -= 6;                 // it lacks your home note
    if (!a.includes(other.root)) fit -= 5;                // its home note is foreign to you
    const fifth = mod(home.root + 7);
    if (a.includes(fifth) && !b.includes(fifth)) fit -= 3;
    const steps = mod((other.root - home.root) * 7);      // distance round the circle of fifths
    fit -= [1, 1, 2, 1, 2, 4, 5][Math.min(steps, 12 - steps)];
    if (!b.includes(mod(other.root + 7))) fit -= 3;       // no fifth of its own, weak centre
    return { shared, onlyHome, onlyOther, clashes, semis, fit: Math.max(5, fit) };
  }

  /* Every key in the given families, best fit first. */
  function rank(home, fams) {
    const order = Object.keys(SCALES);
    const out = [];
    for (const type of order) {
      if (!fams.includes(SCALES[type].fam)) continue;
      for (let root = 0; root < 12; root++) {
        const key = { root, type };
        if (!same(key, home)) out.push({ key, id: id(key), ...compare(home, key) });
      }
    }
    return out.sort((x, y) => x.clashes - y.clashes || y.fit - x.fit ||
      order.indexOf(x.key.type) - order.indexOf(y.key.type) || Math.abs(x.semis) - Math.abs(y.semis));
  }

  /* Best pitch shift (-6..+6) for a sample in `other`; ties go to the smallest move. */
  function bestShift(home, other) {
    let best = null;
    for (const n of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6]) {
      const c = compare(home, { root: mod(other.root + n), type: other.type });
      if (!best || c.clashes < best.clashes) best = { n, clashes: c.clashes };
    }
    return best;
  }

  return { SCALES, FAMILIES, mod, notes, same, id, spell, keyName, compare, rank, bestShift };
})();
if (typeof module !== 'undefined') module.exports = Theory;
