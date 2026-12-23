// ─── chords.js — SVG Guitar Chord Diagrams & Music Theory ───

export const NOTES_SHARP = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export const NOTES_FLAT  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];

// Appen stavar alltid med #. NOTES_FLAT används bara för att tolka b-namn som
// redan finns i låtdata eller klistras in vid import — aldrig som utdata.
export function transposeChordName(chord, semitones) {
  if (semitones === 0) return chord;
  // N.C. (no chord) är inget ackord — C:et där får inte transponeras
  return chord.replace(/(?<![A-Za-z]|N\.)([A-G])(#|b)?/g, (match, note, acc) => {
    let idx = NOTES_SHARP.indexOf(note + (acc || ''));
    if (idx === -1) idx = NOTES_FLAT.indexOf(note + (acc || ''));
    if (idx === -1) return match;
    return NOTES_SHARP[(((idx + semitones) % 12) + 12) % 12];
  });
}

// Transponerar en låts tonart, mallar och egna ackordrader på plats. Rader som
// pekar på en mall (@namn) följer med mallen.
export function transposeSong(song, semitones) {
  song.key = transposeChordName(song.key || 'C', semitones);
  for (const name of Object.keys(song.chordTemplates || {})) {
    song.chordTemplates[name] = transposeChordName(song.chordTemplates[name] || '', semitones);
  }
  song.sections.forEach(sec => sec.lines.forEach(line => {
    if (line.c && !line.c.startsWith('@')) line.c = transposeChordName(line.c, semitones);
  }));
}

// Skriver om b-stavade ackord till # utan att flytta något: alla fem bytena är
// två tecken mot två tecken, så kolumnpositionerna i en ackordrad överlever.
// 'b' som inte föregås av A–G (m7b5, 7b9) rörs inte.
const FLAT_TO_SHARP = { 'Db':'C#', 'Eb':'D#', 'Gb':'F#', 'Ab':'G#', 'Bb':'A#' };

export function preferSharpSpelling(text) {
  return (text || '').replace(/([A-G])b/g, (m, rot) => FLAT_TO_SHARP[rot + 'b'] || m);
}

// Anpassar en textrads takter (|) till ett givet antal. Saknade takter fylls på
// tomma; överskjutande text läggs ihop med sista takten — den får aldrig kastas.
export function fitLyricMeasures(lyric, count) {
  const parts = (lyric || '').split('|');
  while (parts.length < count) parts.push('');
  return [...parts.slice(0, count - 1), parts.slice(count - 1).join('')].join('|');
}

export function parseChordLine(chordStr) {
  const chords = [];
  const regex = /(\S+)/g;
  let m;
  while ((m = regex.exec(chordStr)) !== null) {
    chords.push({ name: m[1], pos: m.index });
  }
  return chords;
}

// ─── Import från urklipp ───
// Tolkar text kopierad från Ultimate Guitars ackord-vy och bygger om den
// till Låtboks låt-schema ({ label, lines: [{c, l}] }). Två format stöds:
//   1. Klassiskt: ackordrad ovanför textrad ("G          D" / lyrics-raden
//      under). Kolumnpositionen i den inklistrade texten är redan korrekt
//      (ackordet står över den stavelse det hör till), så raderna sparas
//      rakt av som c = ackordraden, l = textraden — chord-tag-
//      positioneringen i renderSong() bygger redan på tecken-index
//      (parseChordLine), så ingen omräkning behövs.
//   2. Inline: ackord i hakparenteser mitt i texten ("[G]Amazing [D]grace"),
//      se isUgInlineChordLine/parseUgInlineChordLine som lyfter ut dem till
//      en egen ackordrad i samma format som (1).
// Sektioner markeras med "[Vers]"/"[Chorus]"-headers.

// Delarna efter grundtonen får komma i den ordning de faktiskt skrivs: först
// dur/moll-kvaliteten, sedan ett tal (7, 9, 13), sedan sus/add med eget tal.
// Den gamla varianten hade suffixet före talet och matchade därför "Gsus4" men
// inte "G7sus4" — en ackordrad med ett enda sådant ackord underkändes i sin
// helhet och importerades som sångtext. Samma sak med "E7+".
const UG_CHORD_TOKEN_RE = /^(?:N\.?C\.?|[A-G](?:#|b)?(?:maj|min|m|dim|aug)?\d{0,2}(?:(?:sus|add)\d{0,2})?(?:[#b+\-]\d{0,2})*(?:\/[A-G](?:#|b)?)?)$/i;
const UG_REPEAT_TOKEN_RE = /^\(?[xX]?\d+[xX]?\)?$/;
const UG_SECTION_HEADER_RE = /^\[(.+?)\]\s*$/;
const UG_META_SKIP_RE = /^(tabbed by|tuning|difficulty|tab|album|submitter)\s*[:\-]/i;

const UG_SECTION_LABELS = {
  'intro': 'Intro',
  'verse': 'Vers',
  'chorus': 'Refräng',
  'refrain': 'Refräng',
  'pre-chorus': 'Pre-refräng',
  'prechorus': 'Pre-refräng',
  'bridge': 'Brygga',
  'interlude': 'Mellanspel',
  'instrumental': 'Instrumental',
  'solo': 'Solo',
  'outro': 'Outro',
  'ending': 'Slut',
  'hook': 'Hook',
  'breakdown': 'Breakdown',
};

// Rubriker utan hakparentes ("Intro:", "Refräng 2:") godtas bara för kända
// sektionsord — annars skulle en textrad som "Han sa:" bli en rubrik.
const UG_COLON_HEADER_RE = /^([A-Za-zÀ-ÿ\- ]+?)\s*(\d+)?\s*:$/;
const UG_COLON_HEADER_WORDS = new Set([
  ...Object.keys(UG_SECTION_LABELS),
  'vers', 'refräng', 'brygga', 'stick', 'mellanspel', 'slut', 'förspel', 'efterspel',
]);

// Avgör om en rad ser ut att bestå enbart av ackord (ev. blandat med
// repetitionsmarkörer som "x2") snarare än sångtext. Taktstreck räknas som
// avgränsare, så "|C|G/B|Am|" är en ackordrad och inte en textrad.
export function isUgChordLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return false;
  const tokens = trimmed.split(/[\s|]+/).filter(t => t && !UG_REPEAT_TOKEN_RE.test(t));
  if (tokens.length === 0) return false;
  return tokens.every(t => UG_CHORD_TOKEN_RE.test(t));
}

// Avgör om en rad är en sektionsrubrik, dvs. HELA raden är en enda
// hakparentes vars innehåll INTE ser ut som ett ackord — "[Vers 1]" är en
// rubrik, "[C]" är ett inline-ackord (se isUgInlineChordLine).
function ugSectionHeaderText(line) {
  const trimmed = line.trim();
  const m = trimmed.match(UG_SECTION_HEADER_RE);
  if (m) return UG_CHORD_TOKEN_RE.test(m[1].trim()) ? null : m[1];
  const c = trimmed.match(UG_COLON_HEADER_RE);
  if (c && UG_COLON_HEADER_WORDS.has(c[1].trim().toLowerCase().replace(/\s+/g, '-'))) {
    return trimmed.slice(0, -1);
  }
  return null;
}

function isUgSectionHeader(line) {
  return ugSectionHeaderText(line) !== null;
}

// Avgör om en rad innehåller ackord skrivna inline i hakparenteser mitt i
// texten, t.ex. "[G]Amazing [D]grace" — ett vanligt alternativt UG-format
// till den klassiska ackordrad-ovanför-textrad-varianten.
export function isUgInlineChordLine(line) {
  if (isUgSectionHeader(line)) return false;
  const re = /\[([^\]]+)\]/g;
  let m;
  while ((m = re.exec(line)) !== null) {
    if (UG_CHORD_TOKEN_RE.test(m[1].trim())) return true;
  }
  return false;
}

// Bygger om en rad med inline-ackord ("[G]Amazing [D]grace") till { c, l } —
// ackorden lyfts ut till en egen ackordrad med samma tecken-position som de
// hade i den ursprungliga texten (kolliderande grannackord får minst ett
// mellanslags marginal så de inte växer ihop till en enda token vid rendering).
export function parseUgInlineChordLine(line) {
  const re = /\[([^\]]+)\]/g;
  let m;
  let lastIndex = 0;
  let plain = '';
  const chords = [];

  while ((m = re.exec(line)) !== null) {
    plain += line.slice(lastIndex, m.index);
    chords.push({ name: m[1].trim(), pos: plain.length });
    lastIndex = re.lastIndex;
  }
  plain += line.slice(lastIndex);

  let chordLine = '';
  let cursor = 0;
  chords.forEach(({ name, pos }) => {
    const start = Math.max(pos, cursor);
    if (chordLine.length < start) chordLine += ' '.repeat(start - chordLine.length);
    chordLine += name;
    cursor = chordLine.length + 1; // minst ett mellanslag innan nästa ackord
  });

  return { c: chordLine, l: plain };
}

// "| Em Em | D D | (X2)" → { c: "Em Em|D D", l: "|(X2)" }: appens taktformat,
// med lika många (tomma) texttakter så renderSong() inte flaggar takt-mismatch.
// En repetitionsmarkör hamnar som text i sista takten.
function ugBarLineToMeasures(raw) {
  const delar = raw.trim().split('|').map(d => d.trim().replace(/\s+/g, ' '));
  let repeat = '';
  const sista = delar[delar.length - 1];
  if (sista && sista.split(' ').every(t => UG_REPEAT_TOKEN_RE.test(t))) {
    repeat = sista;
    delar.pop();
  }
  const takter = delar.filter(Boolean);
  return {
    c: preferSharpSpelling(takter.join('|')),
    l: takter.map((_, k) => (k === takter.length - 1 ? repeat : '')).join('|'),
  };
}

// Slår upp en sektionsrubrik ("Verse 1", "Chorus") mot svenska etiketter.
// counts håller reda på hur många gånger varje ospecificerad rubrik setts
// tidigare i låten, så upprepade "[Verse]"-headers blir "Vers", "Vers 2", ...
function mapUgSectionLabel(raw, counts) {
  const m = raw.trim().match(/^([A-Za-zÀ-ÿ\- ]+?)\s*(\d+)?$/);
  if (!m) return raw.trim();
  const baseKey = m[1].trim().toLowerCase().replace(/\s+/g, '-');
  const explicitNum = m[2];
  const mapped = UG_SECTION_LABELS[baseKey] || m[1].trim();
  if (explicitNum) return `${mapped} ${explicitNum}`;
  counts[baseKey] = (counts[baseKey] || 0) + 1;
  return counts[baseKey] > 1 ? `${mapped} ${counts[baseKey]}` : mapped;
}

// Tolkar rå text (kopierad från Ultimate Guitar) till { title, artist, key,
// capo, sections }. title/artist/key gissas bara om texten börjar med en
// tydlig "Låtnamn by Artist"-rad resp. "Key: ..."/"Capo: ..."-rader —
// annars lämnas de tomma så användaren fyller i dem själv.
export function parseUgImportText(rawText) {
  const detected = { title: '', artist: '', key: '', capo: '' };
  const bodyLines = [];
  let sawFirstLine = false;

  (rawText || '').replace(/\r\n?/g, '\n').split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) { bodyLines.push(line); return; }

    const keyMatch = trimmed.match(/^key\s*[:\-]\s*(.+)$/i);
    if (keyMatch) { detected.key = preferSharpSpelling(keyMatch[1].trim()); return; }

    const capoMatch = trimmed.match(/^capo\s*[:\-]\s*(.+)$/i);
    if (capoMatch) { detected.capo = capoMatch[1].trim(); return; }

    if (UG_META_SKIP_RE.test(trimmed)) return;

    if (!sawFirstLine) {
      sawFirstLine = true;
      const byMatch = trimmed.match(/^(.+?)\s+by\s+(.+)$/i);
      if (byMatch && !isUgChordLine(trimmed) && !isUgSectionHeader(trimmed)) {
        detected.title = byMatch[1].trim();
        detected.artist = byMatch[2].trim();
        return;
      }
    }

    bodyLines.push(line);
  });

  const sections = [];
  const labelCounts = {};
  let current = null;
  let currentIsAuto = false;
  let currentIsColon = false;
  let currentHasLyrics = false;
  let i = 0;

  const isLyric = l => l !== undefined && l.trim() !== '' && !isUgChordLine(l) && !isUgSectionHeader(l);
  const lyricsFollow = (from) => {
    let j = from;
    while (j < bodyLines.length && !bodyLines[j].trim()) j++;
    return isLyric(bodyLines[j]) || (j < bodyLines.length && isUgChordLine(bodyLines[j]) && isLyric(bodyLines[j + 1]));
  };

  while (i < bodyLines.length) {
    const raw = bodyLines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      // Tom rad avslutar bara en auto-genererad sektion (utan [header]) —
      // sektioner med explicit header behåller sina tomrader som styckepaus.
      // Undantag: ett "Intro:" med bara ackord slutar där sångtexten börjar,
      // annars hamnar hela låten under introt när inga fler rubriker finns.
      if (current && currentIsAuto) { current = null; }
      else if (current && currentIsColon && !currentHasLyrics && lyricsFollow(i)) {
        current = null;
      }
      i++;
      continue;
    }

    const headerText = ugSectionHeaderText(trimmed);
    if (headerText !== null) {
      current = { label: mapUgSectionLabel(headerText, labelCounts), lines: [] };
      sections.push(current);
      currentIsAuto = false;
      currentIsColon = !UG_SECTION_HEADER_RE.test(trimmed);
      currentHasLyrics = false;
      i++;
      continue;
    }

    if (!current) {
      current = { label: '', lines: [], auto: true };
      sections.push(current);
      currentIsAuto = true;
    }

    if (isUgChordLine(raw)) {
      if (isLyric(bodyLines[i + 1])) {
        const next = bodyLines[i + 1];
        // '|' är taktsyntax i appen och måste matcha textens takter — ovanför
        // en textrad blankas de ut, ett-mot-ett så positionerna står kvar.
        const c = raw.replace(/\|/g, ' ').replace(/\s+$/, '');
        current.lines.push({ c: preferSharpSpelling(c), l: next.replace(/\s+$/, '') });
        currentHasLyrics = true;
        i += 2;
      } else if (raw.includes('|')) {
        current.lines.push(ugBarLineToMeasures(raw));
        i += 1;
      } else {
        current.lines.push({ c: preferSharpSpelling(raw.replace(/\s+$/, '')), l: '' });
        i += 1;
      }
    } else if (isUgInlineChordLine(raw)) {
      const rad = parseUgInlineChordLine(raw.replace(/\s+$/, ''));
      current.lines.push({ ...rad, c: preferSharpSpelling(rad.c) });
      if (rad.l.trim()) currentHasLyrics = true;
      i += 1;
    } else {
      current.lines.push({ c: '', l: raw.replace(/\s+$/, '') });
      currentHasLyrics = true;
      i += 1;
    }
  }

  return {
    ...detected,
    sections: labelAutoSections(sections.filter(s => s.lines.length > 0).map(rescueChordLines)),
  };
}

// Sektioner utan rubrik namnges i efterhand: ett textblock som förekommer
// minst två gånger är refrängen, resten numreras som verser i ordning.
function labelAutoSections(sections) {
  const textOf = s => s.lines.map(r => r.l.replace(/\|/g, '').trim()).filter(Boolean).join('\n');
  const antal = {};
  sections.forEach(s => {
    const t = s.auto && textOf(s);
    if (t) antal[t] = (antal[t] || 0) + 1;
  });
  let vers = 0;
  return sections.map(({ auto, ...s }) => {
    if (!auto) return s;
    const label = antal[textOf(s)] > 1 ? 'Refräng' : `Vers ${++vers}`;
    return { ...s, label };
  });
}

// Sista skyddsnät: en ackordrad som ändå hamnat i l flyttas till c. Kriteriet är
// medvetet ett annat än isUgChordLine — här krävs att varje token slår upp ett
// riktigt grepp — så ett hål i UG_CHORD_TOKEN_RE inte tar båda kontrollerna med
// sig. Ligger nästa rad ren text där, hör de ihop och slås ihop till ett par.
function looksLikeChordRow(s) {
  const tokens = (s || '').split(/[\s|]+/).filter(Boolean);
  return tokens.length > 0 && tokens.every(t => lookupChord(t));
}

export function rescueChordLines(section) {
  const lines = [];
  for (let i = 0; i < section.lines.length; i++) {
    const rad = section.lines[i];
    if ((rad.c || '').trim() || !looksLikeChordRow(rad.l)) { lines.push(rad); continue; }

    const nästa = section.lines[i + 1];
    const nästaÄrText = nästa && !(nästa.c || '').trim()
      && (nästa.l || '').trim() && !looksLikeChordRow(nästa.l);

    if (nästaÄrText) { lines.push({ c: rad.l, l: nästa.l }); i++; }
    else lines.push({ c: rad.l, l: '' });
  }
  return { ...section, lines };
}

// Bygger en textrad där ackorden ligger som nollbreda ankare inne i själva
// texten, i stället för på en egen rad ovanför den.
//
// Den gamla lösningen ritade ackorden absolutpositionerade på teckenoffset
// (`left: 23ch`) i en ackordrad som alltid är exakt en rad hög. Så fort
// textraden radbröts kände ackorden inte till brytpunkten: de som hörde till
// den ombrutna delen blev kvar på första radens ackordrad, och de som hamnade
// bortom radbredden klipptes bort helt.
//
// Ankaret här har noll bredd och deltar i det normala textflödet, så det följer
// med sin stavelse till nästa rad vid en radbrytning. Ackordnamnet hängs upp
// absolut ovanför ankaret (se .cl-anchor i style.css).
//
// chords är utdata från parseChordLine(): [{ name, pos }] med pos i tecken.
export function renderChordFlow(lyric, chords, transposeSemitones = 0) {
  const text = lyric || '';
  let html = '';
  let cursor = 0;
  let slut = null; // kolumnen efter senaste ackordet bortom textens slut

  chords.forEach(ch => {
    const name = transposeSemitones !== 0
      ? transposeChordName(ch.name, transposeSemitones) : ch.name;
    const anchor = `<span class="cl-anchor"><span class="chord-tag"><span>${escHtml(name)}</span></span></span>`;

    if (ch.pos < text.length) {
      const pos = Math.max(cursor, ch.pos);
      html += escHtml(text.slice(cursor, pos)) + anchor;
      cursor = pos;
      return;
    }

    // Ackordraden är ofta längre än texten. Ankarna har ingen bredd, så utan text
    // att vila på skulle ackorden ritas ovanpå varandra: fyll ut med blanksteg fram
    // till ackordets kolumn. De hårda blankstegen är lika breda som namnet och får
    // ackordet att radbrytas som ett ord.
    html += escHtml(text.slice(cursor));
    cursor = text.length;
    const gap = slut === null ? ch.pos - text.length : Math.max(1, ch.pos - slut);
    html += `<span class="cl-tail">${' '.repeat(gap)}${anchor}${'\u00a0'.repeat(name.length)}</span>`;
    slut = (slut ?? text.length) + gap + name.length;
  });

  html += escHtml(text.slice(cursor));
  return html;
}

// Chord library: [strings low E to high E] = fret number, 0=open, -1=muted
// Format: { frets: [E,A,D,G,B,e], fingers: [f,f,f,f,f,f], baseFret: 1 }
// Varje kategori nedan täcker alla 12 grundtoner — en stavning per grundton
// räcker, lookupChord() slår upp enharmoniska namn (Ebm → D#m).
// tests/chords-lib.test.js kontrollerar både täckningen och att varje grepp
// verkligen ger ackordets toner.
export const CHORD_LIB = {
  // ─── Major ───
  'C':      { frets: [-1,3,2,0,1,0], fingers: [0,3,2,0,1,0] },
  'C#':     { frets: [-1,4,3,1,2,1], fingers: [0,4,3,1,2,1], baseFret: 1 },
  'D':      { frets: [-1,-1,0,2,3,2], fingers: [0,0,0,1,3,2] },
  'D#':     { frets: [-1,-1,1,3,4,3], fingers: [0,0,1,2,4,3] },
  'E':      { frets: [0,2,2,1,0,0], fingers: [0,2,3,1,0,0] },
  'F':      { frets: [1,3,3,2,1,1], fingers: [1,3,4,2,1,1], barre: 1 },
  'F#':     { frets: [2,4,4,3,2,2], fingers: [1,3,4,2,1,1], baseFret: 2, barre: 2 },
  'G':      { frets: [3,2,0,0,0,3], fingers: [2,1,0,0,0,3] },
  'G#':     { frets: [4,6,6,5,4,4], fingers: [1,3,4,2,1,1], baseFret: 4, barre: 4 },
  'A':      { frets: [-1,0,2,2,2,0], fingers: [0,0,1,2,3,0] },
  'A#':     { frets: [-1,1,3,3,3,1], fingers: [0,1,2,3,4,1], barre: 1 },
  'B':      { frets: [-1,2,4,4,4,2], fingers: [0,1,2,3,4,1], baseFret: 2, barre: 2 },

  // ─── Minor ───
  'Cm':     { frets: [-1,3,5,5,4,3], fingers: [0,1,3,4,2,1], baseFret: 3, barre: 3 },
  'C#m':    { frets: [-1,4,6,6,5,4], fingers: [0,1,3,4,2,1], baseFret: 4, barre: 4 },
  'Dm':     { frets: [-1,-1,0,2,3,1], fingers: [0,0,0,2,3,1] },
  'D#m':    { frets: [-1,6,8,8,7,6], fingers: [0,1,3,3,2,1], baseFret: 6, barre: 6 },
  'Em':     { frets: [0,2,2,0,0,0], fingers: [0,2,3,0,0,0] },
  'Fm':     { frets: [1,3,3,1,1,1], fingers: [1,3,4,1,1,1], barre: 1 },
  'F#m':    { frets: [2,4,4,2,2,2], fingers: [1,3,4,1,1,1], baseFret: 2, barre: 2 },
  'Gm':     { frets: [3,5,5,3,3,3], fingers: [1,3,4,1,1,1], baseFret: 3, barre: 3 },
  'G#m':    { frets: [4,6,6,4,4,4], fingers: [1,3,4,1,1,1], baseFret: 4, barre: 4 },
  'Am':     { frets: [-1,0,2,2,1,0], fingers: [0,0,2,3,1,0] },
  'A#m':    { frets: [-1,1,3,3,2,1], fingers: [0,1,3,4,2,1], barre: 1 },
  'Bm':     { frets: [-1,2,4,4,3,2], fingers: [0,1,3,4,2,1], baseFret: 2, barre: 2 },

  // ─── 7th (dominant) ───
  'C7':     { frets: [-1,3,2,3,1,0], fingers: [0,3,2,4,1,0] },
  'C#7':    { frets: [-1,4,3,1,0,1], fingers: [0,4,3,1,0,1] },
  'D7':     { frets: [-1,-1,0,2,1,2], fingers: [0,0,0,2,1,3] },
  'D#7':    { frets: [-1,6,8,6,8,6], fingers: [0,1,3,1,4,1], baseFret: 6, barre: 6 },
  'E7':     { frets: [0,2,0,1,0,0], fingers: [0,2,0,1,0,0] },
  'F7':     { frets: [1,3,1,2,1,1], fingers: [1,3,1,2,1,1], barre: 1 },
  'F#7':    { frets: [2,4,2,3,2,2], fingers: [1,3,1,2,1,1], baseFret: 2, barre: 2 },
  'G7':     { frets: [3,2,0,0,0,1], fingers: [3,2,0,0,0,1] },
  'G#7':    { frets: [4,6,4,5,4,4], fingers: [1,3,1,2,1,1], baseFret: 4, barre: 4 },
  'A7':     { frets: [-1,0,2,0,2,0], fingers: [0,0,2,0,3,0] },
  'A#7':    { frets: [-1,1,3,1,3,1], fingers: [0,1,3,1,3,1], barre: 1 },
  'B7':     { frets: [-1,2,1,2,0,2], fingers: [0,2,1,3,0,4] },

  // ─── Minor 7th ───
  'Cm7':    { frets: [-1,3,5,3,4,3], fingers: [0,1,3,1,2,1], baseFret: 3, barre: 3 },
  'C#m7':   { frets: [-1,4,6,4,5,4], fingers: [0,1,3,1,2,1], baseFret: 4, barre: 4 },
  'Dm7':    { frets: [-1,-1,0,2,1,1], fingers: [0,0,0,2,1,1] },
  'D#m7':   { frets: [-1,6,8,6,7,6], fingers: [0,1,3,1,2,1], baseFret: 6, barre: 6 },
  'Em7':    { frets: [0,2,0,0,0,0], fingers: [0,2,0,0,0,0] },
  'Fm7':    { frets: [-1,-1,3,5,4,4], fingers: [0,0,1,3,2,2], baseFret: 3 },
  'F#m7':   { frets: [-1,-1,4,6,5,5], fingers: [0,0,1,3,2,2], baseFret: 4 },
  'Gm7':    { frets: [3,5,3,3,3,3], fingers: [1,3,1,1,1,1], baseFret: 3, barre: 3 },
  'G#m7':   { frets: [-1,-1,6,8,7,7], fingers: [0,0,1,3,2,2], baseFret: 6 },
  'Am7':    { frets: [-1,0,2,0,1,0], fingers: [0,0,2,0,1,0] },
  'A#m7':   { frets: [-1,1,3,1,2,1], fingers: [0,1,3,1,2,1], barre: 1 },
  'Bm7':    { frets: [-1,2,0,2,0,2], fingers: [0,1,0,2,0,3] },

  // ─── 6th ───
  'C6':     { frets: [-1,3,2,2,1,0], fingers: [0,4,2,3,1,0] },
  'C#6':    { frets: [-1,4,6,-1,6,6], fingers: [0,1,2,0,3,4], baseFret: 4 },
  'D6':     { frets: [-1,-1,0,2,0,2], fingers: [0,0,0,2,0,3] },
  'D#6':    { frets: [-1,-1,1,3,1,3], fingers: [0,0,1,3,1,4], barre: 1 },
  'E6':     { frets: [0,2,2,1,2,0], fingers: [0,2,3,1,4,0] },
  'F6':     { frets: [-1,-1,3,2,3,1], fingers: [0,0,3,2,4,1] },
  'F#6':    { frets: [-1,-1,4,3,4,2], fingers: [0,0,3,2,4,1], baseFret: 2 },
  'G6':     { frets: [3,2,0,0,0,0], fingers: [2,1,0,0,0,0] },
  'G#6':    { frets: [4,-1,6,5,6,-1], fingers: [1,0,3,2,4,0], baseFret: 4 },
  'A6':     { frets: [-1,0,2,2,2,2], fingers: [0,0,1,1,1,1], barre: 2 },
  'A#6':    { frets: [-1,1,0,0,3,3], fingers: [0,1,0,0,3,4] },
  'B6':     { frets: [-1,2,1,1,0,2], fingers: [0,3,1,2,0,4] },

  // ─── Minor 6th ───
  'Cm6':    { frets: [-1,3,5,-1,4,5], fingers: [0,1,3,0,2,4], baseFret: 3 },
  'C#m6':   { frets: [-1,4,6,-1,5,6], fingers: [0,1,3,0,2,4], baseFret: 4 },
  'Dm6':    { frets: [-1,-1,0,2,0,1], fingers: [0,0,0,2,0,1] },
  'D#m6':   { frets: [-1,-1,1,3,1,2], fingers: [0,0,1,3,1,2], barre: 1 },
  'Em6':    { frets: [0,2,2,0,2,0], fingers: [0,2,3,0,4,0] },
  'Fm6':    { frets: [1,3,3,1,3,1], fingers: [1,2,3,1,4,1], barre: 1 },
  'F#m6':   { frets: [2,4,4,2,4,2], fingers: [1,2,3,1,4,1], baseFret: 2, barre: 2 },
  'Gm6':    { frets: [3,5,5,3,5,3], fingers: [1,2,3,1,4,1], baseFret: 3, barre: 3 },
  'G#m6':   { frets: [4,6,6,4,6,4], fingers: [1,2,3,1,4,1], baseFret: 4, barre: 4 },
  'Am6':    { frets: [-1,0,2,2,1,2], fingers: [0,0,2,3,1,4] },
  'A#m6':   { frets: [-1,1,3,-1,2,3], fingers: [0,1,3,0,2,4] },
  'Bm6':    { frets: [-1,2,4,-1,3,4], fingers: [0,1,3,0,2,4], baseFret: 2 },

  // ─── Major 7th ───
  'Cmaj7':  { frets: [-1,3,2,0,0,0], fingers: [0,3,2,0,0,0] },
  'C#maj7': { frets: [-1,4,6,5,6,4], fingers: [0,1,3,2,4,1], baseFret: 4, barre: 4 },
  'Dmaj7':  { frets: [-1,-1,0,2,2,2], fingers: [0,0,0,1,2,3] },
  'D#maj7': { frets: [-1,6,8,7,8,6], fingers: [0,1,3,2,4,1], baseFret: 6, barre: 6 },
  'Emaj7':  { frets: [0,2,1,1,0,0], fingers: [0,2,1,1,0,0], barre: 1 },
  'Fmaj7':  { frets: [1,0,2,2,1,0], fingers: [1,0,3,3,2,0] },
  'F#maj7': { frets: [2,4,3,3,2,2], fingers: [1,3,2,2,1,1], baseFret: 2, barre: 2 },
  'Gmaj7':  { frets: [3,2,0,0,0,2], fingers: [3,2,0,0,0,1] },
  'G#maj7': { frets: [4,6,5,5,4,4], fingers: [1,3,2,2,1,1], baseFret: 4, barre: 4 },
  'Amaj7':  { frets: [-1,0,2,1,2,0], fingers: [0,0,2,1,3,0] },
  'A#maj7': { frets: [-1,1,3,2,3,1], fingers: [0,1,3,2,4,1], barre: 1 },
  'Bmaj7':  { frets: [-1,2,1,3,0,2], fingers: [0,2,1,4,0,3] },

  // ─── sus4 ───
  'Csus4':  { frets: [-1,3,3,0,1,1], fingers: [0,3,4,0,1,1] },
  'C#sus4': { frets: [-1,4,6,6,7,4], fingers: [0,1,2,2,3,1], baseFret: 4, barre: 4 },
  'Dsus4':  { frets: [-1,-1,0,2,3,3], fingers: [0,0,0,1,2,3] },
  'D#sus4': { frets: [-1,-1,1,3,4,4], fingers: [0,0,1,3,4,4] },
  'Esus4':  { frets: [0,2,2,2,0,0], fingers: [0,2,3,4,0,0] },
  'Fsus4':  { frets: [1,3,3,3,1,1], fingers: [1,3,4,4,1,1], barre: 1 },
  'F#sus4': { frets: [-1,-1,4,6,7,7], fingers: [0,0,1,3,4,4], baseFret: 4 },
  'Gsus4':  { frets: [3,5,5,5,3,3], fingers: [1,3,4,4,1,1], baseFret: 3, barre: 3 },
  'G#sus4': { frets: [4,6,6,6,4,4], fingers: [1,3,4,4,1,1], baseFret: 4, barre: 4 },
  'Asus4':  { frets: [-1,0,2,2,3,0], fingers: [0,0,1,2,3,0] },
  'A#sus4': { frets: [-1,1,3,3,4,1], fingers: [0,1,3,3,4,1], barre: 1 },
  'Bsus4':  { frets: [7,9,9,9,7,7], fingers: [1,3,4,4,1,1], baseFret: 7, barre: 7 },

  // ─── 7sus4 ───
  'C7sus4':  { frets: [-1,3,3,3,1,1], fingers: [0,2,3,4,1,1], barre: 1 },
  'C#7sus4': { frets: [-1,4,4,4,2,2], fingers: [0,2,3,4,1,1], baseFret: 2, barre: 2 },
  'D7sus4':  { frets: [-1,-1,0,2,1,3], fingers: [0,0,0,2,1,3] },
  'D#7sus4': { frets: [-1,-1,1,3,2,4], fingers: [0,0,1,3,2,4] },
  'E7sus4':  { frets: [0,2,0,2,0,0], fingers: [0,2,0,3,0,0] },
  'F7sus4':  { frets: [1,3,1,3,1,1], fingers: [1,3,1,4,1,1], barre: 1 },
  'F#7sus4': { frets: [2,4,2,4,2,2], fingers: [1,3,1,4,1,1], baseFret: 2, barre: 2 },
  'G7sus4':  { frets: [3,3,0,0,1,1], fingers: [3,4,0,0,1,1], barre: 1 },
  'G#7sus4': { frets: [4,6,4,6,4,4], fingers: [1,3,1,4,1,1], baseFret: 4, barre: 4 },
  'A7sus4':  { frets: [-1,0,2,0,3,0], fingers: [0,0,2,0,3,0] },
  'A#7sus4': { frets: [-1,1,3,1,4,1], fingers: [0,1,3,1,4,1], barre: 1 },
  'B7sus4':  { frets: [-1,2,4,2,5,2], fingers: [0,1,3,1,4,1], baseFret: 2, barre: 2 },

  // ─── sus2 ───
  'Csus2':  { frets: [-1,3,0,0,3,3], fingers: [0,1,0,0,2,2] },
  'C#sus2': { frets: [-1,4,6,6,4,4], fingers: [0,1,3,4,1,1], baseFret: 4, barre: 4 },
  'Dsus2':  { frets: [-1,-1,0,2,3,0], fingers: [0,0,0,1,3,0] },
  'D#sus2': { frets: [-1,-1,1,3,4,1], fingers: [0,0,1,3,4,1] },
  'Esus2':  { frets: [0,2,4,4,0,0], fingers: [0,1,3,4,0,0] },
  'Fsus2':  { frets: [-1,-1,3,0,1,1], fingers: [0,0,3,0,1,1] },
  'F#sus2': { frets: [-1,-1,4,1,2,2], fingers: [0,0,4,1,2,3] },
  'Gsus2':  { frets: [3,0,0,0,3,3], fingers: [1,0,0,0,3,4] },
  'G#sus2': { frets: [4,6,6,3,4,4], fingers: [2,3,4,1,2,2], baseFret: 3 },
  'Asus2':  { frets: [-1,0,2,2,0,0], fingers: [0,0,2,3,0,0] },
  'A#sus2': { frets: [-1,1,3,3,1,1], fingers: [0,1,3,4,1,1], barre: 1 },
  'Bsus2':  { frets: [-1,2,4,4,2,2], fingers: [0,1,3,4,1,1], baseFret: 2, barre: 2 },

  // ─── add9 ───
  'Cadd9':  { frets: [-1,3,2,0,3,0], fingers: [0,2,1,0,3,0] },
  'C#add9': { frets: [-1,4,1,1,2,1], fingers: [0,3,1,1,2,1], barre: 1 },
  'Dadd9':  { frets: [-1,5,2,2,3,2], fingers: [0,3,1,1,2,1], baseFret: 2, barre: 2 },
  'D#add9': { frets: [-1,6,3,3,4,3], fingers: [0,3,1,1,2,1], baseFret: 3, barre: 3 },
  'Eadd9':  { frets: [0,2,2,1,0,2], fingers: [0,2,3,1,0,4] },
  'Fadd9':  { frets: [1,0,3,0,1,1], fingers: [1,0,3,0,2,2] },
  'F#add9': { frets: [-1,9,6,6,7,6], fingers: [0,3,1,1,2,1], baseFret: 6, barre: 6 },
  'Gadd9':  { frets: [3,2,0,2,0,3], fingers: [3,1,0,2,0,4] },
  'G#add9': { frets: [4,1,1,1,1,4], fingers: [2,1,1,1,1,3], barre: 1 },
  'Aadd9':  { frets: [-1,0,2,4,2,0], fingers: [0,0,1,3,2,0] },
  'A#add9': { frets: [6,3,3,3,3,6], fingers: [2,1,1,1,1,3], baseFret: 3, barre: 3 },
  'Badd9':  { frets: [7,4,4,4,4,7], fingers: [2,1,1,1,1,3], baseFret: 4, barre: 4 },

  // ─── Diminished ───
  'Cdim':   { frets: [-1,3,4,5,4,-1], fingers: [0,1,2,3,2,0], baseFret: 3 },
  'C#dim':  { frets: [-1,4,5,6,5,-1], fingers: [0,1,2,3,2,0], baseFret: 4 },
  'Ddim':   { frets: [-1,-1,0,1,3,1], fingers: [0,0,0,1,3,2] },
  'D#dim':  { frets: [-1,6,7,8,7,-1], fingers: [0,1,2,3,2,0], baseFret: 6 },
  'Edim':   { frets: [0,1,2,0,-1,-1], fingers: [0,1,2,0,0,0] },
  'Fdim':   { frets: [1,2,3,1,0,1], fingers: [1,3,4,1,0,2] },
  'F#dim':  { frets: [2,3,4,2,-1,-1], fingers: [1,2,3,1,0,0], baseFret: 2, barre: 2 },
  'Gdim':   { frets: [3,4,5,3,-1,-1], fingers: [1,2,3,1,0,0], baseFret: 3, barre: 3 },
  'G#dim':  { frets: [4,5,6,4,-1,-1], fingers: [1,2,3,1,0,0], baseFret: 4, barre: 4 },
  'Adim':   { frets: [-1,0,1,2,1,-1], fingers: [0,0,1,3,2,0] },
  'A#dim':  { frets: [-1,1,2,3,2,-1], fingers: [0,1,2,3,2,0] },
  'Bdim':   { frets: [-1,2,3,4,3,-1], fingers: [0,1,2,4,3,0] },

  // ─── Diminished 7th ───
  'Cdim7':  { frets: [-1,3,4,2,4,2], fingers: [0,2,3,1,4,1] },
  'C#dim7': { frets: [-1,4,5,3,5,3], fingers: [0,2,3,1,4,1], baseFret: 3, barre: 3 },
  'Ddim7':  { frets: [-1,-1,0,1,0,1], fingers: [0,0,0,1,0,2] },
  'D#dim7': { frets: [-1,-1,1,2,1,2], fingers: [0,0,1,3,2,4] },
  'Edim7':  { frets: [0,1,2,0,2,0], fingers: [0,1,3,0,4,0] },
  'Fdim7':  { frets: [1,2,3,1,3,1], fingers: [1,2,3,1,4,1], barre: 1 },
  'F#dim7': { frets: [2,3,4,2,4,2], fingers: [1,2,3,1,4,1], baseFret: 2, barre: 2 },
  'Gdim7':  { frets: [3,4,2,3,2,-1], fingers: [2,3,1,4,1,0] },
  'G#dim7': { frets: [4,5,6,4,6,4], fingers: [1,2,3,1,4,1], baseFret: 4, barre: 4 },
  'Adim7':  { frets: [-1,0,1,2,1,2], fingers: [0,0,1,3,2,4] },
  'A#dim7': { frets: [6,7,8,6,8,6], fingers: [1,2,3,1,4,1], baseFret: 6, barre: 6 },
  'Bdim7':  { frets: [-1,2,0,1,0,1], fingers: [0,2,0,1,0,1] },

  // ─── Augmented ───
  'Caug':   { frets: [-1,3,2,1,1,0], fingers: [0,4,3,1,2,0] },
  'C#aug':  { frets: [-1,4,7,6,6,-1], fingers: [0,1,3,2,2,0], baseFret: 4 },
  'Daug':   { frets: [-1,-1,0,3,3,2], fingers: [0,0,0,2,3,1] },
  'D#aug':  { frets: [-1,6,9,8,8,-1], fingers: [0,1,3,2,2,0], baseFret: 6 },
  'Eaug':   { frets: [0,3,2,1,1,0], fingers: [0,4,3,1,2,0] },
  'Faug':   { frets: [1,0,3,2,2,1], fingers: [1,0,4,3,2,1], barre: 1 },
  'F#aug':  { frets: [2,5,4,3,-1,-1], fingers: [1,4,3,2,0,0], baseFret: 2 },
  'Gaug':   { frets: [3,2,1,0,0,3], fingers: [3,2,1,0,0,4] },
  'G#aug':  { frets: [4,7,6,5,-1,-1], fingers: [1,4,3,2,0,0], baseFret: 4 },
  'Aaug':   { frets: [-1,0,3,2,2,1], fingers: [0,0,4,3,2,1] },
  'A#aug':  { frets: [-1,1,4,3,3,-1], fingers: [0,1,3,2,2,0] },
  'Baug':   { frets: [-1,2,1,0,0,3], fingers: [0,2,1,0,0,3] },

  // ─── 9th (dominant) ───
  'C9':     { frets: [-1,3,2,3,3,3], fingers: [0,2,1,3,4,4] },
  'C#9':    { frets: [-1,4,3,4,4,4], fingers: [0,2,1,3,3,3], baseFret: 3 },
  'D9':     { frets: [-1,5,4,5,5,5], fingers: [0,2,1,3,3,3], baseFret: 4 },
  'D#9':    { frets: [-1,6,5,6,6,6], fingers: [0,2,1,3,3,3], baseFret: 5 },
  'E9':     { frets: [0,2,0,1,0,2], fingers: [0,2,0,1,0,3] },
  'F9':     { frets: [1,0,1,0,1,1], fingers: [1,0,2,0,3,3] },
  'F#9':    { frets: [2,4,2,3,2,4], fingers: [1,3,1,2,1,4], baseFret: 2, barre: 2 },
  'G9':     { frets: [3,0,0,0,0,1], fingers: [3,0,0,0,0,1] },
  'G#9':    { frets: [4,6,4,5,4,6], fingers: [1,3,1,2,1,4], baseFret: 4, barre: 4 },
  'A9':     { frets: [-1,0,2,4,2,3], fingers: [0,0,1,3,1,2], barre: 2 },
  'A#9':    { frets: [6,8,6,7,6,8], fingers: [1,3,1,2,1,4], baseFret: 6, barre: 6 },
  'B9':     { frets: [-1,2,1,2,2,2], fingers: [0,2,1,3,3,3] },

  // ─── Major 9th ───
  'Cmaj9':  { frets: [-1,3,0,0,0,0], fingers: [0,1,0,0,0,0] },
  'C#maj9': { frets: [-1,4,3,5,4,-1], fingers: [0,2,1,4,3,0], baseFret: 3 },
  'Dmaj9':  { frets: [-1,5,4,6,5,-1], fingers: [0,2,1,4,3,0], baseFret: 4 },
  'D#maj9': { frets: [-1,6,5,7,6,-1], fingers: [0,2,1,4,3,0], baseFret: 5 },
  'Emaj9':  { frets: [0,2,1,1,0,2], fingers: [0,3,1,2,0,4] },
  'Fmaj9':  { frets: [1,0,2,0,1,0], fingers: [2,0,3,0,1,0] },
  'F#maj9': { frets: [2,1,3,1,2,1], fingers: [2,1,4,1,3,1], barre: 1 },
  'Gmaj9':  { frets: [3,-1,0,2,0,2], fingers: [3,0,0,1,0,2] },
  'G#maj9': { frets: [4,3,5,3,4,3], fingers: [2,1,4,1,3,1], baseFret: 3, barre: 3 },
  'Amaj9':  { frets: [5,4,6,4,5,4], fingers: [2,1,4,1,3,1], baseFret: 4, barre: 4 },
  'A#maj9': { frets: [-1,1,0,2,1,-1], fingers: [0,2,0,4,3,0] },
  'Bmaj9':  { frets: [-1,2,1,3,2,-1], fingers: [0,2,1,4,3,0] },

  // ─── m7b5 (half-diminished) ───
  'Cm7b5':  { frets: [-1,3,4,3,4,6], fingers: [0,1,2,1,3,4], baseFret: 3, barre: 3 },
  'C#m7b5': { frets: [-1,4,5,4,5,7], fingers: [0,1,2,1,3,4], baseFret: 4, barre: 4 },
  'Dm7b5':  { frets: [-1,-1,0,1,1,1], fingers: [0,0,0,1,2,3] },
  'D#m7b5': { frets: [-1,6,7,6,7,9], fingers: [0,1,2,1,3,4], baseFret: 6, barre: 6 },
  'Em7b5':  { frets: [0,1,2,0,3,0], fingers: [0,1,2,0,3,0] },
  'Fm7b5':  { frets: [1,2,1,1,0,1], fingers: [1,3,1,1,0,2] },
  'F#m7b5': { frets: [2,0,2,2,1,0], fingers: [2,0,3,4,1,0] },
  'Gm7b5':  { frets: [3,4,3,3,6,-1], fingers: [1,2,1,1,4,0], baseFret: 3, barre: 3 },
  'G#m7b5': { frets: [4,5,4,4,7,4], fingers: [1,2,1,1,3,1], baseFret: 4, barre: 4 },
  'Am7b5':  { frets: [-1,0,1,0,1,3], fingers: [0,0,1,0,2,4] },
  'A#m7b5': { frets: [-1,1,2,1,2,4], fingers: [0,1,2,1,3,4], barre: 1 },
  'Bm7b5':  { frets: [-1,2,3,2,3,-1], fingers: [0,1,3,2,4,0] },

  // ─── Slash chords (show base chord) ───
  'C/D':    { frets: [-1,-1,0,0,1,0], fingers: [0,0,0,0,1,0] },
  'C/E':    { frets: [0,3,2,0,1,0], fingers: [0,3,2,0,1,0] },
  'C/F':    { frets: [1,3,2,0,1,0], fingers: [1,4,2,0,1,0] },
  'C/G':    { frets: [3,3,2,0,1,0], fingers: [3,4,2,0,1,0] },
  'C/A':    { frets: [-1,0,2,0,1,0], fingers: [0,0,2,0,1,0] },
  'C/B':    { frets: [-1,2,2,0,1,0], fingers: [0,2,3,0,1,0] },
  'Cmaj9/G':{ frets: [3,2,0,0,1,0], fingers: [3,2,0,0,1,0] },
  'D/E':    { frets: [0,0,0,2,3,2], fingers: [0,0,0,1,3,2] },
  'Dm/C':   { frets: [-1,3,0,2,3,1], fingers: [0,3,0,2,4,1] },
  'Dm/F':   { frets: [-1,-1,3,2,3,1], fingers: [0,0,3,2,4,1] },
  'E/B':    { frets: [-1,2,2,1,0,0], fingers: [0,2,3,1,0,0] },
  'E7/G#':  { frets: [4,2,0,1,0,0], fingers: [4,2,0,1,0,0] },
  'E7/B':   { frets: [-1,2,0,1,0,0], fingers: [0,2,0,1,0,0] },
  'Em/D':   { frets: [-1,-1,0,0,0,0], fingers: [0,0,0,0,0,0] },
  'Em/G':   { frets: [3,2,2,0,0,0], fingers: [3,1,2,0,0,0] },
  'F/E':    { frets: [0,3,3,2,1,1], fingers: [0,3,4,2,1,1], barre: 1 },
  'G/D':    { frets: [-1,-1,0,0,0,3], fingers: [0,0,0,0,0,3] },
  'G/F':    { frets: [1,2,0,0,0,3], fingers: [1,2,0,0,0,4] },
  'G/B':    { frets: [-1,2,0,0,0,3], fingers: [0,1,0,0,0,3] },
  'A/D':    { frets: [-1,-1,0,2,2,0], fingers: [0,0,0,1,2,0] },
  'Bm/A':   { frets: [-1,0,4,4,3,2], fingers: [0,0,3,4,2,1] },
  'Bm/G#':  { frets: [4,-1,4,4,3,2], fingers: [4,0,3,3,2,1] },
  'D/F#':   { frets: [2,0,0,2,3,2], fingers: [1,0,0,2,4,3] },
  'D7/F#':  { frets: [2,0,0,2,1,2], fingers: [2,0,0,3,1,4] },
  'B7add11':{ frets: [-1,2,1,2,0,0], fingers: [0,2,1,3,0,0] },
  'A/C#':   { frets: [-1,4,2,2,2,0], fingers: [0,4,1,2,3,0] },
  'A7/C#':  { frets: [-1,4,2,0,2,0], fingers: [0,3,1,0,2,0] },
  'Am/E':   { frets: [0,0,2,2,1,0], fingers: [0,0,2,3,1,0] },
  'Am/G':   { frets: [3,0,2,2,1,0], fingers: [4,0,2,3,1,0] },

  // ─── 7+ / augmented 7 ───
  'C7+':    { frets: [-1,3,6,3,5,4], fingers: [0,1,4,1,3,2], baseFret: 3, barre: 3 },
  'C#7+':   { frets: [-1,4,7,4,6,5], fingers: [0,1,4,1,3,2], baseFret: 4, barre: 4 },
  'D7+':    { frets: [-1,-1,0,3,1,2], fingers: [0,0,0,3,1,2] },
  'D#7+':   { frets: [-1,6,9,6,8,7], fingers: [0,1,4,1,3,2], baseFret: 6, barre: 6 },
  'E7+':    { frets: [0,3,0,1,1,0], fingers: [0,2,0,1,1,0] },
  'F7+':    { frets: [1,0,1,2,2,1], fingers: [1,0,2,3,3,2] },
  'F#7+':   { frets: [2,5,2,3,3,2], fingers: [1,3,1,2,2,1], baseFret: 2, barre: 2 },
  'G7+':    { frets: [3,2,1,0,0,1], fingers: [4,3,1,0,0,2] },
  'G#7+':   { frets: [4,7,4,5,5,4], fingers: [1,3,1,2,2,1], baseFret: 4, barre: 4 },
  'A7+':    { frets: [-1,0,3,0,2,1], fingers: [0,0,3,0,2,1] },
  'A#7+':   { frets: [-1,1,4,1,3,2], fingers: [0,1,4,1,3,2], barre: 1 },
  'B7+':    { frets: [-1,2,1,2,0,3], fingers: [0,2,1,3,0,4] },
};

// ─── Alternative voicings ───
// Each key maps to an array of { label, frets, fingers, baseFret?, barre? }
// The primary voicing from CHORD_LIB is always shown first; these are extras.
export const CHORD_VOICINGS = {
  // ─── Major ───
  'C': [
    { label: 'C (A-form, 3:e bandet)', frets: [-1,3,5,5,5,3], fingers: [0,1,3,3,3,1], baseFret: 3, barre: 3 },
    { label: 'C (E-form, 8:e bandet)', frets: [8,10,10,9,8,8], fingers: [1,3,4,2,1,1], baseFret: 8, barre: 8 },
    { label: 'C (öppen med hög G)', frets: [-1,3,2,0,1,3], fingers: [0,3,2,0,1,4] },
    { label: 'C (C-form, 12:e bandet)', frets: [-1,15,14,12,13,12], fingers: [0,4,3,1,2,1], baseFret: 12, barre: 12 },
    { label: 'C (D-form, 10:e bandet)', frets: [-1,-1,10,12,13,12], fingers: [0,0,1,3,4,2], baseFret: 10 },
  ],
  'D': [
    { label: 'D (A-form, 5:e bandet)', frets: [-1,5,7,7,7,5], fingers: [0,1,3,3,3,1], baseFret: 5, barre: 5 },
    { label: 'D (E-form, 10:e bandet)', frets: [10,12,12,11,10,10], fingers: [1,3,4,2,1,1], baseFret: 10, barre: 10 },
    { label: 'D (C-form, 2:a bandet)', frets: [-1,5,4,2,3,2], fingers: [0,4,3,1,2,1], baseFret: 2 },
    { label: 'D (öppen D + 5:e bandet)', frets: [-1,-1,0,7,7,5], fingers: [0,0,0,3,3,1], baseFret: 5 },
    { label: 'D (öppen D + 9:e bandet)', frets: [-1,-1,0,11,10,10], fingers: [0,0,0,3,1,2], baseFret: 9 },
  ],
  'E': [
    { label: 'E (A-form, 7:e bandet)', frets: [-1,7,9,9,9,7], fingers: [0,1,3,3,3,1], baseFret: 7, barre: 7 },
    { label: 'E (C-form, 3:e bandet)', frets: [-1,7,6,4,5,4], fingers: [0,4,3,1,2,1], baseFret: 4 },
    { label: 'E (utan bas, D–e)', frets: [-1,-1,2,1,0,0], fingers: [0,0,2,1,0,0] },
    { label: 'E (D-form, D–e)', frets: [-1,-1,2,4,5,4], fingers: [0,0,1,3,4,3], baseFret: 2 },
  ],
  'F': [
    { label: 'F (A-form, 8:e bandet)', frets: [-1,8,10,10,10,8], fingers: [0,1,3,3,3,1], baseFret: 8, barre: 8 },
    { label: 'F (C-form, 4:e bandet)', frets: [-1,8,7,5,6,5], fingers: [0,4,3,1,2,1], baseFret: 5 },
    { label: 'F (utan barré, D–e)', frets: [-1,-1,3,2,1,1], fingers: [0,0,3,2,1,1] },
    { label: 'F (D-form, 2:a bandet)', frets: [-1,-1,3,5,6,5], fingers: [0,0,1,3,4,3], baseFret: 3 },
  ],
  'G': [
    { label: 'G (E-form, 3:e bandet)', frets: [3,5,5,4,3,3], fingers: [1,3,4,2,1,1], baseFret: 3, barre: 3 },
    { label: 'G (A-form, 10:e bandet)', frets: [-1,10,12,12,12,10], fingers: [0,1,3,3,3,1], baseFret: 10, barre: 10 },
    { label: 'G (C-form, 6:e bandet)', frets: [-1,10,9,7,8,7], fingers: [0,4,3,1,2,1], baseFret: 7 },
    { label: 'G (öppen variant)', frets: [3,2,0,0,3,3], fingers: [2,1,0,0,3,4] },
    { label: 'G (utan bas, D–e)', frets: [-1,-1,5,4,3,3], fingers: [0,0,3,2,1,1], baseFret: 3 },
    { label: 'G (D-form, 4:e bandet)', frets: [-1,-1,5,7,8,7], fingers: [0,0,1,3,4,3], baseFret: 5 },
  ],
  'A': [
    { label: 'A (E-form, 5:e bandet)', frets: [5,7,7,6,5,5], fingers: [1,3,4,2,1,1], baseFret: 5, barre: 5 },
    { label: 'A (C-form, 8:e bandet)', frets: [-1,12,11,9,10,9], fingers: [0,4,3,1,2,1], baseFret: 9 },
    { label: 'A (öppen + 4:e bandet)', frets: [-1,0,7,6,5,5], fingers: [0,0,4,3,1,1], baseFret: 5 },
    { label: 'A (öppen + 6:e bandet)', frets: [-1,0,7,9,10,9], fingers: [0,0,1,3,4,3], baseFret: 7 },
    { label: 'A (A-form, 12:e bandet)', frets: [-1,12,14,14,14,12], fingers: [0,1,3,3,3,1], baseFret: 12, barre: 12 },
  ],
  'B': [
    { label: 'B (E-form, 7:e bandet)', frets: [7,9,9,8,7,7], fingers: [1,3,4,2,1,1], baseFret: 7, barre: 7 },
    { label: 'B (utan bas, 6:e bandet)', frets: [-1,-1,9,8,7,7], fingers: [0,0,3,2,1,1], baseFret: 7 },
    { label: 'B (D-form, 8:e bandet)', frets: [-1,-1,9,11,12,11], fingers: [0,0,1,3,4,3], baseFret: 9 },
    { label: 'B (C-form, 10:e bandet)', frets: [-1,14,13,11,12,11], fingers: [0,4,3,1,2,1], baseFret: 11 },
  ],
  'A#': [
    { label: 'A# (E-form, 6:e bandet)', frets: [6,8,8,7,6,6], fingers: [1,3,4,2,1,1], baseFret: 6, barre: 6 },
    { label: 'A# (D-form, D–e)', frets: [-1,-1,3,3,3,1], fingers: [0,0,2,3,4,1], baseFret: 1 },
    { label: 'A# (utan bas, G–e)', frets: [-1,-1,-1,3,3,1], fingers: [0,0,0,2,3,1] },
  ],
  'D#': [
    { label: 'D# (utan bas, D–e)', frets: [-1,-1,5,3,4,3], fingers: [0,0,3,1,2,1], baseFret: 3, barre: 3 },
    { label: 'D# (A-form, 6:e bandet)', frets: [-1,6,8,8,8,6], fingers: [0,1,3,3,3,1], baseFret: 6, barre: 6 },
  ],
  'G#': [
    { label: 'G# (A-form, utan E)', frets: [-1,11,13,13,13,11], fingers: [0,1,3,3,3,1], baseFret: 11, barre: 11 },
    { label: 'G# (utan bas, D–e)', frets: [-1,-1,6,5,4,4], fingers: [0,0,3,2,1,1], baseFret: 4 },
  ],
  'F#': [
    { label: 'F# (A-form, 9:e bandet)', frets: [-1,9,11,11,11,9], fingers: [0,1,3,3,3,1], baseFret: 9, barre: 9 },
    { label: 'F# (utan bas, D–e)', frets: [-1,-1,4,3,2,2], fingers: [0,0,3,2,1,1], baseFret: 2 },
  ],
  'C#': [
    { label: 'C# (A-form, 4:e bandet)', frets: [-1,4,6,6,6,4], fingers: [0,1,3,3,3,1], baseFret: 4, barre: 4 },
    { label: 'C# (E-form, 9:e bandet)', frets: [9,11,11,10,9,9], fingers: [1,3,4,2,1,1], baseFret: 9, barre: 9 },
  ],

  // ─── Minor ───
  'Am': [
    { label: 'Am (E-form, 5:e bandet)', frets: [5,7,7,5,5,5], fingers: [1,3,4,1,1,1], baseFret: 5, barre: 5 },
    { label: 'Am (öppen + A-sträng)', frets: [-1,0,2,5,5,5], fingers: [0,0,1,3,3,3], baseFret: 2 },
    { label: 'Am (utan bas, 6:e bandet)', frets: [-1,-1,7,9,10,8], fingers: [0,0,1,3,4,2], baseFret: 7 },
    { label: 'Am (A-form, 12:e bandet)', frets: [-1,12,14,14,13,12], fingers: [0,1,3,4,2,1], baseFret: 12, barre: 12 },
  ],
  'Bm': [
    { label: 'Bm (E-form, 7:e bandet)', frets: [7,9,9,7,7,7], fingers: [1,3,4,1,1,1], baseFret: 7, barre: 7 },
    { label: 'Bm (utan bas, D–e)', frets: [-1,-1,4,4,3,2], fingers: [0,0,3,4,2,1], baseFret: 2 },
    { label: 'Bm (A-form, utan E)', frets: [-1,2,4,4,3,2], fingers: [0,1,3,4,2,1], baseFret: 2, barre: 2 },
  ],
  'Cm': [
    { label: 'Cm (E-form, 8:e bandet)', frets: [8,10,10,8,8,8], fingers: [1,3,4,1,1,1], baseFret: 8, barre: 8 },
    { label: 'Cm (A-form, utan E)', frets: [-1,3,5,5,4,3], fingers: [0,1,3,4,2,1], baseFret: 3, barre: 3 },
    { label: 'Cm (utan bas, D–e)', frets: [-1,-1,5,5,4,3], fingers: [0,0,3,4,2,1], baseFret: 3 },
  ],
  'Dm': [
    { label: 'Dm (A-form, 5:e bandet)', frets: [-1,5,7,7,6,5], fingers: [0,1,3,4,2,1], baseFret: 5, barre: 5 },
    { label: 'Dm (E-form, 10:e bandet)', frets: [10,12,12,10,10,10], fingers: [1,3,4,1,1,1], baseFret: 10, barre: 10 },
  ],
  'Em': [
    { label: 'Em (A-form, 7:e bandet)', frets: [-1,7,9,9,8,7], fingers: [0,1,3,4,2,1], baseFret: 7, barre: 7 },
    { label: 'Em (öppen + 7:e bandet)', frets: [0,10,9,0,8,0], fingers: [0,4,3,0,2,0], baseFret: 7 },
    { label: 'Em (utan bas, D–e)', frets: [-1,-1,2,4,5,3], fingers: [0,0,1,3,4,2], baseFret: 2 },
  ],
  'Fm': [
    { label: 'Fm (A-form, 8:e bandet)', frets: [-1,8,10,10,9,8], fingers: [0,1,3,4,2,1], baseFret: 8, barre: 8 },
    { label: 'Fm (utan bas, D–e)', frets: [-1,-1,3,1,1,1], fingers: [0,0,3,1,1,1], barre: 1 },
    { label: 'Fm (D-form, G–e)', frets: [-1,-1,-1,10,9,8], fingers: [0,0,0,3,2,1], baseFret: 8 },
  ],
  'Gm': [
    { label: 'Gm (A-form, 10:e bandet)', frets: [-1,10,12,12,11,10], fingers: [0,1,3,4,2,1], baseFret: 10, barre: 10 },
    { label: 'Gm (utan bas, D–e)', frets: [-1,-1,5,3,3,3], fingers: [0,0,3,1,1,1], baseFret: 3, barre: 3 },
    { label: 'Gm (D-form, G–e)', frets: [-1,-1,-1,3,3,3], fingers: [0,0,0,1,1,1], baseFret: 3, barre: 3 },
  ],
  'F#m': [
    { label: 'F#m (A-form, 9:e bandet)', frets: [-1,9,11,11,10,9], fingers: [0,1,3,4,2,1], baseFret: 9, barre: 9 },
    { label: 'F#m (utan bas, D–e)', frets: [-1,-1,4,2,2,2], fingers: [0,0,3,1,1,1], baseFret: 2, barre: 2 },
  ],
  'C#m': [
    { label: 'C#m (utan bas, D–e)', frets: [-1,-1,6,6,5,4], fingers: [0,0,3,4,2,1], baseFret: 4 },
    { label: 'C#m (E-form, 9:e bandet)', frets: [9,11,11,9,9,9], fingers: [1,3,4,1,1,1], baseFret: 9, barre: 9 },
  ],
  'A#m': [
    { label: 'A#m (E-form, 6:e bandet)', frets: [6,8,8,6,6,6], fingers: [1,3,4,1,1,1], baseFret: 6, barre: 6 },
    { label: 'A#m (utan bas, D–e)', frets: [-1,-1,3,3,2,1], fingers: [0,0,3,4,2,1] },
  ],

  // ─── Dominant 7 ───
  // CAGED-former: E7=[n,n+2,n,n+1,n,n]  A7=[x,n,n+2,n,n+2,n]  D7=[x,x,n,n+2,n+1,n+2]
  'A7': [
    { label: 'A7 (E-form, 5:e bandet)', frets: [5,7,5,6,5,5], fingers: [1,3,1,2,1,1], baseFret: 5, barre: 5 },
    { label: 'A7 (A-form, öppen)', frets: [-1,0,2,0,2,0], fingers: [0,0,2,0,3,0] },
    { label: 'A7 (D-form, 7:e bandet)', frets: [-1,-1,7,9,8,9], fingers: [0,0,1,3,2,4], baseFret: 7 },
    { label: 'A7 (utan bas, G–e)', frets: [-1,-1,-1,2,2,3], fingers: [0,0,0,1,1,2] },
  ],
  'B7': [
    { label: 'B7 (E-form, 7:e bandet)', frets: [7,9,7,8,7,7], fingers: [1,3,1,2,1,1], baseFret: 7, barre: 7 },
    { label: 'B7 (A-form, 2:a bandet)', frets: [-1,2,4,2,4,2], fingers: [0,1,3,1,4,1], baseFret: 2, barre: 2 },
    { label: 'B7 (D-form, 9:e bandet)', frets: [-1,-1,9,11,10,11], fingers: [0,0,1,3,2,4], baseFret: 9 },
    { label: 'B7 (utan bas, D–e)', frets: [-1,-1,1,2,0,2], fingers: [0,0,1,3,0,4] },
  ],
  'C7': [
    { label: 'C7 (E-form, 8:e bandet)', frets: [8,10,8,9,8,8], fingers: [1,3,1,2,1,1], baseFret: 8, barre: 8 },
    { label: 'C7 (A-form, 3:e bandet)', frets: [-1,3,5,3,5,3], fingers: [0,1,3,1,4,1], baseFret: 3, barre: 3 },
    { label: 'C7 (D-form, 10:e bandet)', frets: [-1,-1,10,12,11,12], fingers: [0,0,1,3,2,4], baseFret: 10 },
    { label: 'C7 (öppen variant)', frets: [-1,3,2,3,1,0], fingers: [0,3,2,4,1,0] },
  ],
  'D7': [
    { label: 'D7 (E-form, 10:e bandet)', frets: [10,12,10,11,10,10], fingers: [1,3,1,2,1,1], baseFret: 10, barre: 10 },
    { label: 'D7 (A-form, 5:e bandet)', frets: [-1,5,7,5,7,5], fingers: [0,1,3,1,4,1], baseFret: 5, barre: 5 },
    { label: 'D7 (D-form, öppen)', frets: [-1,-1,0,2,1,2], fingers: [0,0,0,2,1,3] },
    { label: 'D7 (utan bas, D–e)', frets: [-1,-1,0,2,1,2], fingers: [0,0,0,2,1,3] },
  ],
  'E7': [
    { label: 'E7 (E-form, öppen)', frets: [0,2,0,1,0,0], fingers: [0,2,0,1,0,0] },
    { label: 'E7 (A-form, 7:e bandet)', frets: [-1,7,9,7,9,7], fingers: [0,1,3,1,4,1], baseFret: 7, barre: 7 },
    { label: 'E7 (D-form, 2:a bandet)', frets: [-1,-1,2,4,3,4], fingers: [0,0,1,3,2,4], baseFret: 2 },
    { label: 'E7 (öppen variant)', frets: [0,2,0,1,3,0], fingers: [0,2,0,1,3,0] },
  ],
  'F7': [
    { label: 'F7 (E-form, 1:a bandet)', frets: [1,3,1,2,1,1], fingers: [1,3,1,2,1,1], baseFret: 1, barre: 1 },
    { label: 'F7 (A-form, 8:e bandet)', frets: [-1,8,10,8,10,8], fingers: [0,1,3,1,4,1], baseFret: 8, barre: 8 },
    { label: 'F7 (D-form, 3:e bandet)', frets: [-1,-1,3,5,4,5], fingers: [0,0,1,3,2,4], baseFret: 3 },
    { label: 'F7 (utan bas, D–e)', frets: [-1,-1,3,2,4,1], fingers: [0,0,2,1,4,1] },
  ],
  'G7': [
    { label: 'G7 (E-form, 3:e bandet)', frets: [3,5,3,4,3,3], fingers: [1,3,1,2,1,1], baseFret: 3, barre: 3 },
    { label: 'G7 (A-form, 10:e bandet)', frets: [-1,10,12,10,12,10], fingers: [0,1,3,1,4,1], baseFret: 10, barre: 10 },
    { label: 'G7 (D-form, 5:e bandet)', frets: [-1,-1,5,7,6,7], fingers: [0,0,1,3,2,4], baseFret: 5 },
    { label: 'G7 (öppen variant)', frets: [3,2,0,0,0,1], fingers: [3,2,0,0,0,1] },
  ],

  // ─── Minor 7 ───
  // CAGED-former: Em7=[n,n+2,n,n,n,n]  Am7=[x,n,n+2,n,n+1,n]  Dm7=[x,x,n,n+2,n+1,n+1]
  'Am7': [
    { label: 'Am7 (öppen)', frets: [-1,0,2,0,1,0], fingers: [0,0,2,0,1,0] },
    { label: 'Am7 (E-form, 5:e bandet)', frets: [5,7,5,5,5,5], fingers: [1,3,1,1,1,1], baseFret: 5, barre: 5 },
    { label: 'Am7 (D-form, 7:e bandet)', frets: [-1,-1,7,9,8,8], fingers: [0,0,1,3,2,2], baseFret: 7 },
  ],
  'Dm7': [
    { label: 'Dm7 (D-form, öppen)', frets: [-1,-1,0,2,1,1], fingers: [0,0,0,2,1,1] },
    { label: 'Dm7 (A-form, 5:e bandet)', frets: [-1,5,7,5,6,5], fingers: [0,1,3,1,2,1], baseFret: 5, barre: 5 },
    { label: 'Dm7 (E-form, 10:e bandet)', frets: [10,12,10,10,10,10], fingers: [1,3,1,1,1,1], baseFret: 10, barre: 10 },
  ],
  'Em7': [
    { label: 'Em7 (E-form, öppen)', frets: [0,2,0,0,0,0], fingers: [0,2,0,0,0,0] },
    { label: 'Em7 (D-form, 2:a bandet)', frets: [-1,-1,2,4,3,3], fingers: [0,0,1,3,2,2], baseFret: 2 },
    { label: 'Em7 (A-form, 7:e bandet)', frets: [-1,7,9,7,8,7], fingers: [0,1,3,1,2,1], baseFret: 7, barre: 7 },
  ],
  'Bm7': [
    { label: 'Bm7 (A-form, 2:a bandet)', frets: [-1,2,4,2,3,2], fingers: [0,1,3,1,2,1], baseFret: 2, barre: 2 },
    { label: 'Bm7 (E-form, 7:e bandet)', frets: [7,9,7,7,7,7], fingers: [1,3,1,1,1,1], baseFret: 7, barre: 7 },
    { label: 'Bm7 (D-form, 9:e bandet)', frets: [-1,-1,9,11,10,10], fingers: [0,0,1,3,2,2], baseFret: 9 },
  ],
  'Cm7': [
    { label: 'Cm7 (A-form, 3:e bandet)', frets: [-1,3,5,3,4,3], fingers: [0,1,3,1,2,1], baseFret: 3, barre: 3 },
    { label: 'Cm7 (E-form, 8:e bandet)', frets: [8,10,8,8,8,8], fingers: [1,3,1,1,1,1], baseFret: 8, barre: 8 },
    { label: 'Cm7 (D-form, 10:e bandet)', frets: [-1,-1,10,12,11,11], fingers: [0,0,1,3,2,2], baseFret: 10 },
  ],
  'F#m7': [
    { label: 'F#m7 (E-form, 2:a bandet)', frets: [2,4,2,2,2,2], fingers: [1,3,1,1,1,1], baseFret: 2, barre: 2 },
    { label: 'F#m7 (D-form, 4:e bandet)', frets: [-1,-1,4,6,5,5], fingers: [0,0,1,3,2,2], baseFret: 4 },
    { label: 'F#m7 (A-form, 9:e bandet)', frets: [-1,9,11,9,10,9], fingers: [0,1,3,1,2,1], baseFret: 9, barre: 9 },
  ],
  'Gm7': [
    { label: 'Gm7 (E-form, 3:e bandet)', frets: [3,5,3,3,3,3], fingers: [1,3,1,1,1,1], baseFret: 3, barre: 3 },
    { label: 'Gm7 (D-form, 5:e bandet)', frets: [-1,-1,5,7,6,6], fingers: [0,0,1,3,2,2], baseFret: 5 },
    { label: 'Gm7 (A-form, 10:e bandet)', frets: [-1,10,12,10,11,10], fingers: [0,1,3,1,2,1], baseFret: 10, barre: 10 },
  ],
};

// Enharmonic equivalents: C#=Db, D#=Eb, F#=Gb, G#=Ab, A#=Bb (and reverse)
export const ENHARMONIC = {
  'C#':'Db','Db':'C#','D#':'Eb','Eb':'D#',
  'F#':'Gb','Gb':'F#','G#':'Ab','Ab':'G#','A#':'Bb','Bb':'A#'
};

export function toEnharmonic(name) {
  const m = name.match(/^([A-G][#b]?)(.*)$/);
  if (!m) return null;
  const alt = ENHARMONIC[m[1]];
  return alt ? alt + m[2] : null;
}

// Try to find a chord, including enharmonic equivalents and slash chord fallback
export function lookupChord(name) {
  // Direct match
  if (CHORD_LIB[name]) return { ...CHORD_LIB[name], name };

  // Try enharmonic equivalent (e.g. A#m → Bbm, Eb7 → D#7)
  const enh = toEnharmonic(name);
  if (enh && CHORD_LIB[enh]) return { ...CHORD_LIB[enh], name };

  // Strip bass note for slash chords not in library
  if (name.includes('/')) {
    const base = name.split('/')[0];
    if (CHORD_LIB[base]) return { ...CHORD_LIB[base], name };
    const enhBase = toEnharmonic(base);
    if (enhBase && CHORD_LIB[enhBase]) return { ...CHORD_LIB[enhBase], name };
  }

  return null;
}

const HTML_ESC = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };

export function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => HTML_ESC[c]);
}

// Spotify-länk i kanonisk form, eller '' om värdet inte är en Spotify-länk.
// Hamnar i href, där escHtml() inte stoppar javascript:-URL:er.
export function normalizeSpotifyUrl(value) {
  const v = String(value ?? '').trim();
  const uri = /^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/.exec(v);
  if (uri) return `https://open.spotify.com/${uri[1]}/${uri[2]}`;
  const url = /^https?:\/\/open\.spotify\.com\/(\S+)$/.exec(v);
  return url ? `https://open.spotify.com/${url[1]}` : '';
}

// Android-intent som öppnar länken i Spotify-appen, eller på webben om appen
// saknas. En vanlig https-länk från en installerad PWA öppnas annars i en
// Chrome-flik utan att lämnas över till appen.
export function spotifyAndroidIntent(webUrl) {
  const url = normalizeSpotifyUrl(webUrl).split('#')[0];
  if (!url) return '';
  return `intent://${url.slice('https://'.length)}#Intent;scheme=https;package=com.spotify.music;`
    + `S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

// Generate SVG chord diagram
export function chordSVG(chordData, size = 60) {
  if (!chordData) return '';

  const { frets, name, baseFret = 1, barre } = chordData;
  const w = size;
  const h = size * 1.35;
  const padTop = size * 0.35;
  const padSide = size * 0.12;
  const gridW = w - padSide * 2;
  const gridH = h - padTop - size * 0.12;
  const stringSpacing = gridW / 5;
  const fretSpacing = gridH / 4;
  const dotR = stringSpacing * 0.28;
  const nutH = fretSpacing * 0.12;

  let svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ackorddiagram för ${escHtml(name)}">`;

  // Title
  const fontSize = size * 0.19;
  svg += `<text x="${w/2}" y="${fontSize + 1}" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="${fontSize}" font-weight="700" fill="#e8c86a">${escHtml(name)}</text>`;

  const gridTop = padTop;
  const gridLeft = padSide;

  // Nut (thick bar at top) or fret position indicator
  if (baseFret === 1) {
    svg += `<rect x="${gridLeft}" y="${gridTop}" width="${gridW}" height="${nutH + 1.5}" rx="0.5" fill="#e8e4dc"/>`;
  } else {
    const fpSize = size * 0.14;
    svg += `<text x="${gridLeft - fpSize * 0.5}" y="${gridTop + fretSpacing * 0.6}" text-anchor="end" font-family="JetBrains Mono,monospace" font-size="${fpSize}" fill="#8a8578">${baseFret}fr</text>`;
  }

  // Grid lines - frets (horizontal)
  for (let i = 0; i <= 4; i++) {
    const y = gridTop + i * fretSpacing;
    svg += `<line x1="${gridLeft}" y1="${y}" x2="${gridLeft + gridW}" y2="${y}" stroke="#555" stroke-width="${i === 0 && baseFret === 1 ? 0 : 0.8}"/>`;
  }

  // Grid lines - strings (vertical)
  for (let i = 0; i < 6; i++) {
    const x = gridLeft + i * stringSpacing;
    svg += `<line x1="${x}" y1="${gridTop}" x2="${x}" y2="${gridTop + gridH}" stroke="#555" stroke-width="0.8"/>`;
  }

  // Barre
  if (barre !== undefined) {
    const barFret = frets.reduce((min, f) => (f > 0 && f < min ? f : min), 99);
    const barreStrings = [];
    frets.forEach((f, i) => { if (f === barFret) barreStrings.push(i); });
    const firstStr = barreStrings[0];
    const lastStr = barreStrings[barreStrings.length - 1];
    const y = gridTop + (barFret - (baseFret - 1) - 0.5) * fretSpacing;
    if (lastStr > firstStr) {
      svg += `<rect x="${gridLeft + firstStr * stringSpacing - dotR}" y="${y - dotR}" width="${(lastStr - firstStr) * stringSpacing + dotR * 2}" height="${dotR * 2}" rx="${dotR}" fill="#e8c86a" opacity="0.7"/>`;
    }
  }

  // Dots and markers
  frets.forEach((fret, i) => {
    const x = gridLeft + i * stringSpacing;
    const markerY = gridTop - size * 0.07;
    const markerSize = size * 0.1;

    if (fret === -1) {
      // X for muted
      svg += `<text x="${x}" y="${markerY + markerSize * 0.3}" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="${markerSize}" fill="#8a8578">×</text>`;
    } else if (fret === 0) {
      // O for open
      svg += `<circle cx="${x}" cy="${markerY}" r="${dotR * 0.7}" fill="none" stroke="#8a8578" stroke-width="1"/>`;
    } else {
      // Dot for fretted note
      const adjustedFret = fret - (baseFret - 1);
      const y = gridTop + (adjustedFret - 0.5) * fretSpacing;
      svg += `<circle cx="${x}" cy="${y}" r="${dotR}" fill="#e8c86a"/>`;
    }
  });

  svg += `</svg>`;
  return svg;
}

// Extract unique chords from a song, respecting transpose
export function getUniqueChords(song, transposeSemitones) {
  const seen = new Set();
  const chords = [];

  song.sections.forEach(sec => {
    sec.lines.forEach(line => {
      const rawC = line.c || '';
      const cStr = rawC.startsWith('@') && song.chordTemplates
        ? (song.chordTemplates[rawC.slice(1)] || '')
        : rawC;
      const flatStr = cStr.split('|').join(' ');
      const regex = /(\S+)/g;
      let m;
      while ((m = regex.exec(flatStr)) !== null) {
        let name = m[1];
        if (transposeSemitones !== 0) {
          name = transposeChordName(name, transposeSemitones);
        }
        if (!seen.has(name)) {
          seen.add(name);
          chords.push(name);
        }
      }
    });
  });

  return chords;
}

// Get all voicings for a chord name (primary + alternatives)
export function getAllVoicings(name) {
  const primary = lookupChord(name);
  if (!primary) return [];

  const voicings = [{ ...primary, label: `${name} (standard)` }];

  // Look up alternatives by the canonical library key
  const keys = [name];
  const enh = toEnharmonic(name);
  if (enh) keys.push(enh);
  // Strip suffix-less root for matching (e.g. "C#m" → try "C#m")
  if (name.includes('/')) keys.push(name.split('/')[0]);

  for (const key of keys) {
    const alts = CHORD_VOICINGS[key];
    if (alts) {
      alts.forEach(v => {
        // Avoid duplicates based on fret pattern
        const sig = v.frets.join(',');
        if (!voicings.some(existing => existing.frets.join(',') === sig)) {
          voicings.push({ ...v, name });
        }
      });
    }
  }

  return voicings;
}

// Render chord diagram strip for a song
export function renderChordDiagrams(song, transposeSemitones) {
  const chordNames = getUniqueChords(song, transposeSemitones);
  const diagrams = chordNames
    .map(name => {
      const data = lookupChord(name);
      if (!data) return '';
      return `<div class="chord-diagram" data-chord="${escHtml(name)}" role="button" tabindex="0" aria-label="Visa greppvarianter för ${escHtml(name)}">${chordSVG(data, 56)}</div>`;
    })
    .filter(d => d !== '');

  if (diagrams.length === 0) return '';

  return `<div class="chord-diagrams-strip">${diagrams.join('')}</div>`;
}
