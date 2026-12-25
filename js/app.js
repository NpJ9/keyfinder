/* One wheel, one list. `home` is your key; `open` is the suggestion you clicked;
   `peek` is whatever the wheel is previewing (hovered suggestion, or a sample's key). */
{
  const { SCALES, FAMILIES, mod, notes, same, id, spell, keyName, compare, rank, bestShift } = Theory;
  const $ = s => document.getElementById(s);
  const svgEl = (tag, attrs, parent) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    parent.append(e);
    return e;
  };
  const range = n => Array.from({ length: n }, (_, i) => i);

  /* ---------- state ---------- */
  const STORE = 'keyfinder';
  const validKey = k => k && Number.isInteger(k.root) && k.root >= 0 && k.root < 12 && Object.hasOwn(SCALES, k.type);
  let home = { root: 6, type: 'minor' }, trail = [];
  let open = null, sample = null, peek = null, extra = false;
  let clip = null;       // the dropped file: { name, bytes, buffer }
  let oneNote = null;    // set when the sample is a single pitch rather than a key
  let names = {}, fits = [], near = [];
  try {
    const s = JSON.parse(localStorage.getItem(STORE)) || {};
    if (validKey(s.home)) home = s.home;
    if (Array.isArray(s.trail)) trail = s.trail.filter(validKey).slice(-20);
  } catch { /* nothing saved, or storage is blocked */ }

  const SHARP = 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
  const FLAT = 'C D♭ D E♭ E F G♭ G A♭ A B♭ B'.split(' ');

  /* ---------- wheel ---------- */
  const at = (r, deg) => {
    const a = (deg - 90) * Math.PI / 180;
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  const SHAPE = `M${at(118, -13.6)}L${at(238, -14.2)}A238 238 0 0 1 ${at(238, 14.2)}L${at(118, 13.6)}A118 118 0 0 0 ${at(118, -13.6)}Z`;
  const wedges = range(12).map(pc => {
    const g = svgEl('g', { class: 'wedge', 'data-pc': pc, role: 'button', tabindex: 0 }, $('wheel'));
    svgEl('path', { d: SHAPE, 'stroke-linejoin': 'round' }, g);
    return { g, text: svgEl('text', {}, g), turn: mod(pc - home.root) * 30 };
  });
  const hubRoot = svgEl('text', { id: 'hubRoot', y: -12 }, $('wheel'));
  const hubType = [34, 56].map(y => svgEl('text', { class: 'hubType', y }, $('wheel')));

  function drawWheel() {
    const other = peek || open || sample;
    const lone = !other && oneNote !== null;
    const mine = notes(home), theirs = other ? notes(other) : lone ? [...mine, oneNote] : mine;
    const otherNames = other ? spell(other, names) : {};
    const spare = Object.values(names).some(n => n.includes('♭')) ? FLAT : SHARP;
    const clash = other && compare(home, other).clashes > 0;
    wedges.forEach((w, pc) => {
      const goal = mod(pc - home.root) * 30;
      w.turn += mod(goal - w.turn + 180, 360) - 180; // shortest way round
      w.g.style.transform = `rotate(${w.turn}deg)`;
      w.text.style.transform = `translate(0px, -180px) rotate(${-w.turn}deg)`;
      w.text.textContent = names[pc] || otherNames[pc] || spare[pc];
      w.g.setAttribute('aria-label', w.text.textContent);
      const m = mine.includes(pc), t = theirs.includes(pc);
      w.g.classList.toggle('mine', m);
      w.g.classList.toggle('root', pc === home.root);
      w.g.classList.toggle('off', t && !m);
      w.g.classList.toggle('unused', !!clash && m && !t);
      w.g.classList.toggle('theirRoot', other ? pc === other.root : lone && pc === oneNote);
    });
  }

  /* ---------- list ---------- */
  const and = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs.at(-1);
  const distance = n => n === 0 ? 'same root' : `${Math.abs(n)} semitone${Math.abs(n) === 1 ? '' : 's'} ${n < 0 ? 'down' : 'up'}`;

  function explain(x) {
    const theirNames = spell(x.key, names);
    const mood = SCALES[x.key.type].mood;
    const adds = x.onlyOther.map(n => theirNames[n]), lacks = x.onlyHome.map(n => names[n]);
    if (!adds.length) return `${mood}. ${lacks.length ? 'All its notes are in your key' : 'Same notes as your key'}.`;
    if (!lacks.length) return `${mood}. Has all your notes, plus ${and(adds)}.`;
    return `${mood}. Has ${and(adds)} where you have ${and(lacks)}.`;
  }

  function drawList() {
    const row = x => {
      const on = same(x.key, open);
      return `<div class="item${on ? ' open' : ''}" data-key="${x.id}"><button aria-expanded="${on}"><b>${keyName(x.key, names)}</b><span>${distance(x.semis)}</span></button>` +
        (on ? `<div class="detail"><p>${explain(x)}</p><div><button class="play">Listen</button><button class="use">Switch to this key</button></div></div>` : '') + '</div>';
    };
    $('list').innerHTML = fits.map(row).join('') +
      (extra && near.length ? '<h2>Nearly fit</h2>' + near.map(row).join('') : '');
    $('more').hidden = !near.length;
    $('more').textContent = extra ? 'Show fewer' : 'Show some that nearly fit';
  }

  /* Semitones that bring the current sample closest to your key. */
  const nudge = () => oneNote === null ? bestShift(home, sample).n
    : [0, -1, 1, -2, 2].find(n => notes(home).includes(mod(oneNote + n))) ?? 0;

  function drawSample() {
    const root = $('sampleRoot').value;
    sample = root === '' ? null : { root: +root, type: $('sampleType').value };
    $('playSample').hidden = !clip || (!sample && oneNote === null);
    if (oneNote !== null) {
      const n = nudge(), now = mod(oneNote + n);
      return $('sampleResult').textContent = n ? `Pitch it ${distance(n)}, to ${names[now]}.` : 'That note is in your key. No pitching needed.';
    }
    if (!sample) return $('sampleResult').textContent = '';
    const best = bestShift(home, sample);
    const land = keyName({ root: mod(sample.root + best.n), type: sample.type }, names);
    const off = best.clashes ? ` Closest it gets: ${best.clashes} note${best.clashes === 1 ? '' : 's'} off.` : '';
    $('sampleResult').textContent = best.n ? `Pitch it ${distance(best.n)}. It becomes ${land}.${off}`
      : best.clashes ? `Leave it where it is.${off}` : 'It already fits. No pitching needed.';
  }

  function drawAll() {
    names = spell(home);
    const all = rank(home, ['modes']);
    const clean = all.filter(x => !x.clashes);
    // Some scales have no perfect partner among the modes: then the closest ones lead.
    fits = (clean.length ? clean : all).slice(0, 6);
    near = all.filter(x => x.clashes === 1 && !fits.includes(x)).slice(0, 6);
    document.querySelector('h1').textContent = clean.length ? 'These fit' : 'Closest fits';
    $('homeRoot').innerHTML = range(12).map(r => `<option value="${r}">${spell({ root: r, type: home.type })[r]}</option>`).join('');
    $('homeRoot').value = home.root;
    $('homeType').value = home.type;
    hubRoot.textContent = names[home.root];
    const words = SCALES[home.type].name.split(' ');
    hubType.forEach((t, i) => t.textContent = words[i] || '');
    $('back').hidden = !trail.length;
    $('back').textContent = trail.length ? 'Back to ' + keyName(trail.at(-1)) : '';
    drawList();
    drawSample();
    drawWheel();
    try { localStorage.setItem(STORE, JSON.stringify({ home, trail })); } catch { /* storage blocked */ }
  }

  function setHome(key, remember = true) {
    if (same(key, home)) return;
    Sound.stop();
    if (remember) trail = [...trail, home].slice(-20);
    home = key;
    open = peek = null;
    extra = false;
    drawAll();
  }

  /* ---------- dropped samples ---------- */
  const say = (...parts) => $('heard').replaceChildren(...parts);
  const keyButton = key => {
    const b = document.createElement('button');
    b.textContent = keyName(key, names);
    b.addEventListener('click', () => { say(`Using ${keyName(key, names)}.`); useSample(key); });
    return b;
  };
  function useSample(key, note = null) {
    Sound.stop();
    open = peek = null;
    oneNote = note;
    $('sampleRoot').value = key ? key.root : '';
    if (key) $('sampleType').value = key.type;
    drawSample();
    drawList();
    drawWheel();
  }

  let job = 0;
  async function detect(file) {
    const mine = ++job; // a newer drop makes this one stale
    clip = null;
    useSample(null);
    if (file.size > 200e6) return say('That file is too big. Try one under 200 MB.');
    say(`Listening to ${file.name}…`);
    let bytes, result;
    try {
      bytes = await file.arrayBuffer();
      // Decoding into an 11 kHz context resamples cleanly, and that's all the detail pitch needs.
      const audio = await new OfflineAudioContext(1, 1, 11025).decodeAudioData(bytes.slice(0));
      const mono = new Float32Array(audio.length);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const d = audio.getChannelData(c);
        for (let i = 0; i < d.length; i++) mono[i] += d[i] / audio.numberOfChannels;
      }
      result = await Detect.listen(mono, audio.sampleRate);
    } catch {
      if (mine === job) say(`Couldn't read ${file.name}. Try a WAV or MP3.`);
      return;
    }
    if (mine !== job) return;
    clip = { bytes };
    const named = Detect.fromName(file.name), { kind, key, other, sure, root } = result;
    const agree = named && key && !compare(named, key).clashes;
    if (named) {
      if (kind !== 'key' || agree) say(`${file.name} is in ${keyName(named, names)}, going by its name.`);
      else say(`The file name says ${keyName(named, names)}, but it sounds like `, keyButton(key), '.');
      useSample(named);
    } else if (kind === 'note') {
      say(`${file.name} is one note: ${names[root] || SHARP[root]}.`);
      useSample(null, root);
    } else if (kind === 'key') {
      if (sure) say(`${file.name} sounds like ${keyName(key, names)}.`);
      else say(`${file.name} is probably ${keyName(key, names)}. It could also be `, keyButton(other), '.');
      useSample(key);
    } else {
      clip = null;
      say(result.why === 'silent' ? `${file.name} is silent.` : `No clear notes in ${file.name}. If it's drums, it will go with anything.`);
    }
  }

  /* ---------- sound ---------- */
  const homeMidi = () => 54 + mod(home.root - 6);
  function chord(dur) {
    const semis = SCALES[home.type].degrees.map(d => d.semis), low = homeMidi() - 12;
    const third = [4, 3].find(n => semis.includes(n)), fifth = [7, 6, 8].find(n => semis.includes(n));
    return [low - 12, low, low + fifth, ...(third ? [low + 12 + third] : [])].map(midi => ({ midi, at: 0, dur, kind: 'pad' }));
  }
  function listen(key) {
    const root = homeMidi() + compare(home, key).semis;
    const up = [...SCALES[key.type].degrees.map(d => root + d.semis), root + 12];
    const tune = [...up, ...up.slice(0, -1).reverse()];
    const end = 0.5 + tune.length * 0.24 + 1.2;
    Sound.play([
      ...chord(end),
      ...tune.map((midi, i) => ({ midi, at: 0.5 + i * 0.24, dur: i === tune.length - 1 ? 1.2 : 0.45, kind: 'lead' })),
    ]);
  }
  /* The sample, pitched to fit, over a chord of your key. */
  async function listenSample() {
    const c = clip, at = job;
    c.buffer ??= await new OfflineAudioContext(2, 1, 44100).decodeAudioData(c.bytes.slice(0));
    if (at !== job) return;
    const rate = 2 ** (nudge() / 12), dur = Math.min(16, c.buffer.duration / rate);
    Sound.play(chord(Math.max(2, dur)), { buffer: c.buffer, rate, dur });
    $('playSample').textContent = 'Stop';
  }
  Sound.onEnd = () => document.querySelectorAll('.play').forEach(b => b.textContent = 'Listen');
  Sound.onNote = (midi, ms) => {
    const { g } = wedges[midi % 12];
    g.classList.add('hit');
    clearTimeout(g.timer);
    g.timer = setTimeout(() => g.classList.remove('hit'), ms * 0.7);
  };

  /* ---------- events ---------- */
  const parse = k => { const [root, type] = k.split('-'); return { root: +root, type }; };
  const tap = g => Sound.tap(homeMidi() + mod(+g.dataset.pc - home.root));

  $('homeType').innerHTML = $('sampleType').innerHTML = Object.entries(FAMILIES).map(([f, label]) => `<optgroup label="${label}">` +
    Object.entries(SCALES).filter(([, s]) => s.fam === f).map(([t, s]) => `<option value="${t}">${s.name}</option>`).join('') + '</optgroup>').join('');
  $('sampleRoot').innerHTML = '<option value="">Note</option>' + SHARP.map((n, i) => `<option value="${i}">${n === FLAT[i] ? n : n + ' / ' + FLAT[i]}</option>`).join('');

  $('homeRoot').addEventListener('change', e => setHome({ root: +e.target.value, type: home.type }));
  $('homeType').addEventListener('change', e => setHome({ root: home.root, type: e.target.value }));
  $('back').addEventListener('click', () => setHome(trail.pop(), false));
  $('more').addEventListener('click', () => {
    extra = !extra;
    if (!extra && near.some(x => same(x.key, open))) { open = null; Sound.stop(); }
    drawList();
    drawWheel();
  });
  for (const s of ['sampleRoot', 'sampleType']) $(s).addEventListener('change', () => {
    const root = $('sampleRoot').value;
    say();
    useSample(root === '' ? null : { root: +root, type: $('sampleType').value });
  });

  $('choose').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', e => {
    if (e.target.files[0]) detect(e.target.files[0]);
    e.target.value = ''; // so choosing the same file again still works
  });
  $('playSample').addEventListener('click', e => e.currentTarget.textContent === 'Stop' ? Sound.stop() : listenSample());
  // A file can be dropped anywhere on the page.
  addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    document.body.classList.add('dropping');
  });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
  addEventListener('drop', e => {
    document.body.classList.remove('dropping');
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (e.dataTransfer.files[0]) detect(e.dataTransfer.files[0]);
  });

  $('list').addEventListener('click', e => {
    const item = e.target.closest('.item'), b = e.target.closest('button');
    if (!b) return;
    const key = parse(item.dataset.key);
    if (b.className === 'use') return setHome(key);
    if (b.className === 'play') {
      if (b.textContent === 'Stop') return Sound.stop();
      listen(key);
      b.textContent = 'Stop';
      return;
    }
    Sound.stop();
    open = same(key, open) ? null : key;
    peek = null;
    drawList();
    drawWheel();
    $('list').querySelector(`[data-key="${item.dataset.key}"] button`).focus({ preventScroll: true });
  });
  const setPeek = key => {
    if (key ? same(key, peek) : !peek) return;
    peek = key;
    drawWheel();
  };
  $('list').addEventListener('pointermove', e => { // not pointerover: that also fires when the list redraws under a still mouse
    if (e.pointerType !== 'mouse') return;
    const item = e.target.closest('.item');
    setPeek(item ? parse(item.dataset.key) : null);
  });
  $('list').addEventListener('pointerleave', () => setPeek(null));

  $('wheel').addEventListener('pointerdown', e => { const g = e.target.closest('.wedge'); if (g) tap(g); });
  $('wheel').addEventListener('keydown', e => {
    const g = e.target.closest('.wedge');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(g); }
  });

  drawAll();
}
