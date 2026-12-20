// ─── Låtbok — app.js ───

import {
  transposeChordName, parseChordLine,
  escHtml, renderChordDiagrams, lookupChord,
  getAllVoicings, chordSVG,
  renderChordFlow,
  parseUgImportText,
} from './chords.js';
import {
  ALL_SONGS_ID, parseHaftenIndex, resolveHaftId, withSongInHaften, haftenForSong,
  slugifyHaftId, uniqueHaftId, moveInList,
  toggleInHaft, sameFileList, matchesSongQuery,
  SORT_MODES, compareSongs,
  isValidSongFilename,
} from './haften.js';

// Column layout modes
const COL = {
  ONE:   0,  // 1 kolumn
  TWO:   1,  // 2 kolumner
  COUNT: 2,  // antal lägen (för cykling)
};

const COL_CLASSES = [' columns-1c', ' columns-2c'];

// Speglar brytpunkten i @media (max-width: 768px) i style.css
const MOBILE_BREAKPOINT = 768;

// Songs loaded dynamically from songs/ folder
let songs = [];
let haften = [];        // [{ id, namn }] — inklusive __alla lokalt
let haftLists = {};     // { häftes-id: [filnamn] }
let pool = [];          // hela låtpoolen (songs/index.json) — inte bara aktivt häfte
let poolMeta = {};      // { filnamn: { title, artist } } — titlar för hela poolen, fylls vid behov
let currentHaftId = null;
let currentSongFile = null;
let haftUrlConsumed = false;

// ─── State ───
let currentSong = 0;
let transposeSemitones = 0;
let fontSize = 13;
let columnsMode = COL.ONE;
let hideChords = false;
let sidebarHidden = false;
let songEditorMode = false;
let variantEditorMode = false;
let variantEditorSong = null; // Copy of original song being edited
let ugImportParsed = null; // Senaste tolkningsresultatet från UG-importdialogen
let haftManager = null;    // { id, namn, filenames } — häftet som redigeras i häftesdialogen
let haftDragIndex = null;  // Raden som dras i häftesdialogens låtlista
let haftPoolQuery = '';    // Sökfältet i häftesdialogens poolkolumn
let sortMode = 'haft';     // 'haft' | 'title' | 'artist' — bara en vy, se haften.js
let storageReady = false;

// ─── Auto-scroll ───
let scrollLevel = 3;       // 1–9, visas i knappen
let scrollActive = false;
let scrollRAF = null;
let scrollLastTime = null;
let scrollPos = 0;        // exakt (flyttal) scrollposition
let scrollLastSet = 0;    // senast satta värde, för att upptäcka manuell scroll
let wakeLock = null;

const PREFS_KEY = 'latbok-preferences';

// ─── Song Loading ───
// Omladdning vid ny version får inte slå till mitt i en låtladdning — anroparen
// (t.ex. changeHaft) har ofta kvar att spara sitt tillstånd efter await.
async function loadSongs(bustCache = false) {
  swBusy++;
  try {
    return await loadSongsImpl(bustCache);
  } finally {
    swBusy--;
    scheduleSwReload();
  }
}

async function loadSongsImpl(bustCache = false) {
  const qs = bustCache ? `?t=${Date.now()}` : '';
  try {
    const poolResp = await fetch(`songs/index.json${qs}`).catch(() => null);
    const poolFiles = poolResp && poolResp.ok ? await poolResp.json() : [];
    pool = Array.isArray(poolFiles) ? poolFiles : [];
    if (bustCache) poolMeta = {};

    const haftenResp = await fetch(`songs/haften/index.json${qs}`).catch(() => null);
    const haftenRaw = haftenResp && haftenResp.ok ? await haftenResp.json().catch(() => null) : null;
    const definierade = parseHaftenIndex(haftenRaw);

    haftLists = {};
    await Promise.all(definierade.map(async (h) => {
      const resp = await fetch(`songs/haften/${h.id}.json${qs}`).catch(() => null);
      const lista = resp && resp.ok ? await resp.json().catch(() => null) : null;
      haftLists[h.id] = Array.isArray(lista) ? lista : [];
    }));

    haften = definierade.length > 0
      ? [...definierade, { id: ALL_SONGS_ID, namn: 'Alla låtar' }]
      : definierade;

    const urlId = haftUrlConsumed ? null : new URLSearchParams(location.search).get('haft');
    haftUrlConsumed = true;
    currentHaftId = resolveHaftId(haften, urlId, currentHaftId);

    // Utan häften (saknad eller trasig index.json) visas hela poolen.
    const files = currentHaftId && currentHaftId !== ALL_SONGS_ID
      ? haftLists[currentHaftId] || []
      : poolFiles;

    const loaded = await Promise.all(
      files.map(async (filename) => {
        try {
          const resp = await fetch(`songs/${filename}${qs}`);
          if (!resp.ok) return null;
          const song = await resp.json();
          song._filename = filename;
          return song;
        } catch (e) {
          console.warn(`Could not load songs/${filename}:`, e);
          return null;
        }
      })
    );

    songs = loaded.filter(s => s !== null);
    for (const s of songs) poolMeta[s._filename] = { title: s.title, artist: s.artist };

    const idx = songs.findIndex(s => s._filename === currentSongFile);
    currentSong = idx !== -1 ? idx : 0;
    currentSongFile = songs[currentSong]?._filename || null;

    renderHaftSelect();

    const subtitle = document.querySelector('.sidebar-header p');
    if (subtitle) subtitle.textContent = `${songs.length} låtar — ackord & text`;

  } catch (e) {
    console.error('Failed to load song index:', e);
    renderHaftSelect();
    document.getElementById('songDisplay').innerHTML = `
      <div style="text-align:center;padding:80px 20px;color:var(--text-dim)">
        <p style="font-size:40px;margin-bottom:12px">⚠️</p>
        <p style="font-family:'JetBrains Mono',monospace;font-size:13px">
          Kunde inte ladda låtfiler.<br>
          Kontrollera att songs/index.json finns.
        </p>
      </div>`;
  }
}

function renderHaftSelect() {
  const wrap = document.getElementById('haftSelectWrap');
  const sel = document.getElementById('haftSelect');
  if (!wrap || !sel) return;
  if (haften.length < 2) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = '';
  sel.innerHTML = haften.map(h =>
    `<option value="${escHtml(h.id)}"${h.id === currentHaftId ? ' selected' : ''}>${escHtml(h.namn)}</option>`
  ).join('');
}

function renderEmptyHaft() {
  const display = document.getElementById('songDisplay');
  if (!display) return;
  display.className = 'song-display';
  display.innerHTML = `
    <div style="text-align:center;padding:80px 20px;color:var(--text-dim)">
      <p style="font-family:'JetBrains Mono',monospace;font-size:13px">Häftet är tomt.</p>
    </div>`;
}

async function changeHaft(id) {
  if (id === currentHaftId) return;
  if (scrollActive) toggleAutoScroll();
  songEditorMode = false;
  variantEditorMode = false;
  variantEditorSong = null;
  transposeSemitones = 0;
  currentHaftId = id;
  currentSongFile = null;
  await loadSongs(true);
  updateMobileEditorBtn();
  renderSongList();
  renderSong();
  savePrefs();
}

// ─── Persistent Storage (localStorage) ───
async function loadFromStorage() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p.fontSize) fontSize = p.fontSize;
      if (p.columnsMode !== undefined) {
        // Mappa tidigare 4-läges värden (0=1smal,1=1bred,2=2smal,3=2bred) till nya 2-läges
        columnsMode = (p.columnsMode >= 2) ? COL.TWO : COL.ONE;
      }
      else if (p.twoColumns !== undefined) columnsMode = p.twoColumns ? COL.TWO : COL.ONE;
      if (p.hideChords !== undefined) hideChords = p.hideChords;
      if (p.sidebarHidden !== undefined) sidebarHidden = p.sidebarHidden;
      if (p.scrollLevel !== undefined) scrollLevel = p.scrollLevel;
      if (SORT_MODES.includes(p.sortMode)) sortMode = p.sortMode;
      if (p.haftId) currentHaftId = p.haftId;
      if (p.currentSongFile) currentSongFile = p.currentSongFile;
    }
  } catch (e) {}
  storageReady = true;
}

async function savePrefs() {
  if (!storageReady) return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      fontSize, columnsMode, hideChords, sidebarHidden, scrollLevel, sortMode,
      haftId: currentHaftId,
      currentSongFile: songs[currentSong]?._filename || null,
    }));
  } catch (e) {
    console.error('Failed to save prefs:', e);
  }
}


// ─── Init ───
async function init() {
  try {
    await loadFromStorage();
    await loadSongs();

    // Reset editor modes
    if (songEditorMode) { songEditorMode = false; updateMobileEditorBtn(); }
    if (variantEditorMode) { variantEditorMode = false; variantEditorSong = null; }

    renderSongList();
    setupGlobalEvents();

    // Sync initial state to mobile elements
    const sortSel = document.getElementById('sortSelect');
    if (sortSel) sortSel.value = sortMode;
    const mfl = document.getElementById('mobileFontLabel');
    if (mfl) mfl.textContent = fontSize;
    const msl = document.getElementById('mobileScrollSpeedLabel');
    if (msl) msl.textContent = scrollLevel;
    updateMobileChordsBtn();
    updateMobileColBtn();
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!isLocal) {
      const editorRow = document.getElementById('mobileEditorRow');
      if (editorRow) editorRow.style.display = 'none';
      const importRow = document.getElementById('mobileImportRow');
      if (importRow) importRow.style.display = 'none';
      const haftRow = document.getElementById('mobileHaftRow');
      if (haftRow) haftRow.style.display = 'none';
    }
    if (sidebarHidden && window.innerWidth > 768) {
      document.querySelector('.app').classList.add('sidebar-hidden');
    }
    renderSong();
    // Utan häfte är tomheten ett laddningsfel, inte ett tomt häfte — skrivs
    // efter renderSong() som annars ritar "Häftet är tomt" över meddelandet.
    if (songs.length === 0 && !currentHaftId) {
      document.getElementById('songDisplay').innerHTML =
        `<div style="padding:40px;color:#f66;font-family:monospace">Inga låtar laddades. Kontrollera konsolen.</div>`;
    }
    // Persistera valt häfte (t.ex. från ?haft=) redan vid start. Hoppas över när
    // inga häften kunde laddas, så ett misslyckat anrop inte nollar sparat val.
    if (haften.length > 0) savePrefs();
    // Håll skärmen tänd så länge låten visas — telefonens skärmsläckare slår
    // annars till mitt i en sång.
    requestWakeLock();
  } catch (e) {
    console.error('init() kraschade:', e);
    document.getElementById('songDisplay').innerHTML =
      `<div style="padding:40px;color:#f66;font-family:monospace">Startfel: ${escHtml(e.message)}<br><pre style="font-size:11px;margin-top:8px;opacity:.7">${escHtml(e.stack)}</pre></div>`;
  }
}

function renderSongList(filter = '') {
  const list = document.getElementById('songList');
  list.innerHTML = '';
  const f = filter.toLowerCase();

  // currentSong och selectSong() är index i songs-arrayen, så den får aldrig
  // sorteras om. Sorteringen sker på en kopia som bär originalindexet med sig.
  const poster = songs
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !f || s.title.toLowerCase().includes(f) || s.artist.toLowerCase().includes(f))
    .sort((a, b) => compareSongs(a.s, b.s, sortMode));

  poster.forEach(({ s, i }) => {
    const div = document.createElement('div');
    div.className = 'song-item';
    div.dataset.index = i;
    div.setAttribute('role', 'listitem');
    div.setAttribute('tabindex', '0');
    setSongItemActive(div, i === currentSong);
    div.innerHTML = `
      <div class="song-title">${escHtml(s.title)}</div>
      <div class="song-artist">${escHtml(s.artist)}</div>
      <div class="song-meta">
        <span class="tag">${escHtml(s.key)}</span>
        <span class="tag">${escHtml(s.difficulty)}</span>
        ${s.bpm ? `<span class="tag">${escHtml(s.bpm)} bpm</span>` : ''}
      </div>
    `;
    div.onclick = () => selectSong(i);
    div.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSong(i); } };
    list.appendChild(div);
  });
  scrollActiveSongIntoView();
}

function setSongItemActive(el, active) {
  el.classList.toggle('active', active);
  el.setAttribute('aria-current', active ? 'true' : 'false');
}

function currentSongQuery() {
  return document.getElementById('songSearch')?.value || '';
}

function changeSort(mode) {
  if (!SORT_MODES.includes(mode)) return;
  sortMode = mode;
  savePrefs();
  renderSongList(currentSongQuery());
}

async function reloadSongs() {
  const btn = document.getElementById('mobileReloadBtn');
  if (btn) btn.disabled = true;
  try {
    await loadSongs(true);
    renderSongList(currentSongQuery());
    renderSong();
  } finally {
    if (btn) btn.disabled = false;
  }
}

function setupGlobalEvents() {
  // Tangentbordsgenvägar
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    
    if (e.code === 'Space') {
      e.preventDefault();
      userToggleAutoScroll();
    } else if (e.key === '+' || e.key === '=') {
      changeFontSize(1);
    } else if (e.key === '-') {
      changeFontSize(-1);
    } else if (e.code === 'ArrowUp') {
      if (scrollActive) changeScrollSpeed(1);
    } else if (e.code === 'ArrowDown') {
      if (scrollActive) changeScrollSpeed(-1);
    }
  });

  // Sökfilter (vi antar att index.html har fått en .search-input i sidebar)
  const searchInput = document.querySelector('.search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => renderSongList(e.target.value));
  }

  // Taktbredderna sätts som inline-stil utifrån skärmbredden, så de måste
  // räknas om när vyn ändrar storlek — annars ligger t.ex. desktopbredderna
  // kvar efter att telefonen roterats till porträtt.
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(alignMeasureColumns, 150);
  });

  // Återaktivera Wake Lock varje gång fliken blir synlig igen
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      await requestWakeLock();
    }
  });
}

function alignMeasureColumns() {
  // Kolumnjusteringen låser varje takt till sitt innehålls bredd. På smala
  // skärmar ryms inte de bredderna, och eftersom de sätts som inline-stil
  // vinner de över mobilreglerna i @media (max-width: 768px) som annars låter
  // takterna stretcha och radbrytas — resultatet blev en rad som spillde
  // utanför skärmen. Rensa inline-stilarna där och låt CSS:en styra.
  const isNarrow = window.innerWidth <= MOBILE_BREAKPOINT;

  document.querySelectorAll('.song-block').forEach(block => {
    const cells = block.querySelectorAll('.cl-abs-pair[data-mi]');
    if (isNarrow) {
      cells.forEach(c => { c.style.flex = ''; c.style.minWidth = ''; });
      return;
    }
    // Sätt flex: 0 0 auto så varje cell mäter sitt eget innehåll (inte flex:1-medelvärdet)
    cells.forEach(c => { c.style.flex = '0 0 auto'; c.style.minWidth = ''; });
    
    const colWidths = {};
    cells.forEach(c => {
      const mi = parseInt(c.dataset.mi);
      const cellRect = c.getBoundingClientRect();
      let w = cellRect.width;
      // Räkna in absolut-positionerade chord-tags som kan sticka ut bortom cellens textbredd
      c.querySelectorAll('.chord-tag').forEach(tag => {
        const tagRight = tag.getBoundingClientRect().right - cellRect.left;
        if (tagRight > w) w = tagRight;
      });
      colWidths[mi] = Math.max(colWidths[mi] || 0, w);
    });

    cells.forEach(c => {
      const mi = parseInt(c.dataset.mi);
      c.style.flex = `0 0 ${colWidths[mi]}px`;
    });
  });
}

async function requestWakeLock() {
  if (wakeLock || !('wakeLock' in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    // Webbläsaren släpper låset själv när fliken göms eller skärmen låses —
    // nolla variabeln så nästa visibilitychange kan ta ett nytt.
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch (err) {
    console.warn('Screen Wake Lock kunde inte aktiveras:', err);
  }
}

function updateMobileScrollBtn() {
  const btn = document.getElementById('mobileScrollBtn');
  if (!btn) return;
  btn.textContent = scrollActive ? '■ Stopp' : '▶ Scrolla';
  btn.className = 'mobile-bar__scroll' + (scrollActive ? ' active' : '');
  btn.setAttribute('aria-pressed', scrollActive);
}

function updateMobileChordsBtn() {
  const btn = document.getElementById('mobileHideChordsBtn');
  if (!btn) return;
  btn.textContent = hideChords ? 'Dold' : 'Visas';
  btn.className = 'mobile-sheet__toggle' + (hideChords ? '' : ' mobile-sheet__toggle--on');
  btn.setAttribute('aria-pressed', !hideChords);
}

function updateMobileColBtn() {
  const btn = document.getElementById('mobileColBtn');
  if (!btn) return;
  const is2col = columnsMode === COL.TWO;
  btn.textContent = is2col ? '2 kolumner' : '1 kolumn';
  btn.className = 'mobile-sheet__toggle' + (is2col ? ' mobile-sheet__toggle--on' : '');
}

function updateMobileEditorBtn() {
  const btn = document.getElementById('mobileEditorBtn');
  if (!btn) return;
  btn.textContent = songEditorMode ? 'På' : 'Av';
  btn.className = 'mobile-sheet__toggle' + (songEditorMode ? ' mobile-sheet__toggle--on' : '');
  btn.setAttribute('aria-pressed', songEditorMode);
}

function closeSettingsSheet() {
  const sheet = document.getElementById('mobileSheet');
  const btn = document.getElementById('mobileSettingsBtn');
  const backdrop = document.getElementById('mobileSheetBackdrop');
  if (!sheet) return;
  sheet.classList.remove('mobile-sheet--open');
  sheet.setAttribute('aria-hidden', 'true');
  if (btn) { btn.classList.remove('active'); btn.setAttribute('aria-expanded', 'false'); }
  if (backdrop) backdrop.classList.remove('mobile-sheet-backdrop--active');
}

function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('open');
}

function toggleSettingsSheet() {
  const sheet = document.getElementById('mobileSheet');
  const btn = document.getElementById('mobileSettingsBtn');
  const backdrop = document.getElementById('mobileSheetBackdrop');
  if (!sheet) return;
  const isOpen = sheet.classList.contains('mobile-sheet--open');
  if (isOpen) {
    closeSettingsSheet();
  } else {
    closeMobileSidebar();
    // Sync current values into sheet before opening
    const mfl = document.getElementById('mobileFontLabel');
    if (mfl) mfl.textContent = fontSize;
    const msl = document.getElementById('mobileScrollSpeedLabel');
    if (msl) msl.textContent = scrollLevel;
    updateMobileChordsBtn();
    updateMobileColBtn();
    updateMobileEditorBtn();
    sheet.classList.add('mobile-sheet--open');
    sheet.setAttribute('aria-hidden', 'false');
    if (btn) { btn.classList.add('active'); btn.setAttribute('aria-expanded', 'true'); }
    if (backdrop) backdrop.classList.add('mobile-sheet-backdrop--active');
  }
}

// Start/stopp från knappen eller mellanslag. Bara ett stopp användaren själv gör
// får trigga en väntande omladdning — inte stoppet vid låtens slut eller när
// changeHaft/selectSong stänger av scrollen mitt i ett byte.
function userToggleAutoScroll() {
  toggleAutoScroll();
  if (!scrollActive) scheduleSwReload();
}

function toggleAutoScroll() {
  scrollActive = !scrollActive;
  updateMobileScrollBtn();
  const display = document.getElementById('songDisplay');
  if (scrollActive) {
    scrollLastTime = null;
    scrollPos = window.scrollY;
    scrollLastSet = Math.floor(scrollPos);
    if (display) display.classList.add('autoscrolling');
    scrollRAF = requestAnimationFrame(autoScrollStep);
  } else {
    cancelAnimationFrame(scrollRAF);
    scrollRAF = null;
    if (display) {
      display.classList.remove('autoscrolling');
      display.style.transform = '';
    }
  }
}

// Positionen hålls som flyttal och delas i två: heltalsdelen sätts som riktig
// scrollposition, bråkdelen läggs på låttexten som translateY() på GPU:n.
// Sidan rör sig då i exakt rätt takt varje bildruta i stället för att hoppa en
// hel pixel var tredje–fjärde ruta. När heltalsdelen ökar nollställs bråkdelen
// i samma bildruta, så skarven syns inte.
function autoScrollStep(ts) {
  if (!scrollActive) return;
  const display = document.getElementById('songDisplay');
  if (scrollLastTime !== null) {
    // Användaren har scrollat för hand → fortsätt därifrån
    if (Math.abs(window.scrollY - scrollLastSet) > 1) scrollPos = window.scrollY;
    // Tak på dt så att en bakgrundsflik eller ett tappat ramfönster inte ger ett ryck
    const dt = Math.min(ts - scrollLastTime, 100) / 1000;
    scrollPos += scrollLevel * 6 * dt;
    const whole = Math.floor(scrollPos);
    if (whole !== scrollLastSet) {
      window.scrollTo(0, whole);
      scrollLastSet = whole;
    }
    // Stanna automatiskt vid sidans slut
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      toggleAutoScroll();
      return;
    }
    // Bråkdelen räknas mot den faktiska scrollpositionen, så att det blir rätt
    // även om webbläsaren avrundar scrollTo() till enhetspixlar
    const frac = Math.max(0, Math.min(1, scrollPos - window.scrollY));
    if (display) display.style.transform = `translate3d(0, ${-frac.toFixed(3)}px, 0)`;
  }
  scrollLastTime = ts;
  scrollRAF = requestAnimationFrame(autoScrollStep);
}

function changeScrollSpeed(dir) {
  scrollLevel = Math.max(1, Math.min(9, scrollLevel + dir));
  const msl = document.getElementById('mobileScrollSpeedLabel');
  if (msl) msl.textContent = scrollLevel;
  savePrefs();
}

function selectSong(idx) {
  if (scrollActive) toggleAutoScroll();
  if (songEditorMode) { songEditorMode = false; updateMobileEditorBtn(); }
  currentSong = idx;
  currentSongFile = songs[idx]?._filename || null;
  transposeSemitones = 0;
  // Listan är sorterad/filtrerad, så DOM-positionen är inte songs-indexet.
  document.querySelectorAll('.song-item').forEach(el => {
    setSongItemActive(el, Number(el.dataset.index) === idx);
  });
  renderSong();
  savePrefs();
  if (window.innerWidth <= 768) {
    closeMobileSidebar();
    closeSettingsSheet();
  }
}

// ─── Chord parsing (imported from chords.js) ───

// ─── Render ───

function renderSong() {
  try {
  const display = document.getElementById('songDisplay');
  // Verktygsraden återställs före den tomma grenen — annars ligger
  // redigerarens läge kvar när sista låten raderas.
  const controls = document.querySelector('.controls');
  if (controls) controls.style.display = songEditorMode ? 'none' : '';

  if (songs.length === 0) {
    renderEmptyHaft();
    return;
  }

  if (variantEditorMode) {
    if (display) display.innerHTML = renderVariantEditor();
    attachVariantEditorHandlers();
    return;
  }

  if (songEditorMode) {
    display.className = 'song-display song-display--editor';
    display.innerHTML = renderSongEditor();
    attachEditorHandlers();
    return;
  }
  const s = songs[currentSong];
  const transposedKey = transposeSemitones !== 0
    ? transposeChordName(s.key, transposeSemitones) : s.key;

  let info = `Tonart: ${transposedKey}`;
  if (s.capio) info += ` · Capo: ${s.capio}`;
  if (s.timeSignature) info += ` · ${s.timeSignature}`;
  if (s.bpm) info += ` · ${s.bpm} bpm`;
  info += ` · ${s.difficulty}`;

  let html = `
    <div class="header">
      <h2>${escHtml(s.title)}</h2>
      <div class="artist">${escHtml(s.artist)}</div>
      <div class="info">${escHtml(info)}</div>
    </div>
  `;

  html += renderChordDiagrams(s, transposeSemitones);

  html += `<div class="song-body" style="font-size:${fontSize}px">`;

  s.sections.forEach((sec, si) => {
    html += `<div class="song-block" data-section="${si}">`;
    html += `<div class="section-label">${escHtml(sec.label)}</div>`;

    sec.lines.forEach((line) => {
      const rawC = line.c || '';
      const cStr = rawC.startsWith('@') && s.chordTemplates
        ? (s.chordTemplates[rawC.slice(1)] || '')
        : rawC;
      const cMeasures = cStr.split('|');
      const lMeasures = (line.l || '').split('|');
      const isMultiMeasure = cMeasures.length > 1;

      // Validera att antalet takter matchar mellan ackord och text
      if (cMeasures.length !== lMeasures.length && (isMultiMeasure || lMeasures.length > 1)) {
        html += `
          <div class="render-error-tag">
            ⚠️ Takt-mismatch: ${cMeasures.length} ackord / ${lMeasures.length} text
          </div>
        `;
      }

      // If a measure boundary falls mid-word, move the trailing fragment
      // to the next measure so the full word appears together.
      const displayLyrics = [...lMeasures];
      for (let mi = 0; mi < displayLyrics.length - 1; mi++) {
        const cur = displayLyrics[mi] || '';
        const nxt = displayLyrics[mi + 1] || '';
        if (cur.length > 0 && cur[cur.length - 1] !== ' ' &&
            nxt.length > 0 && nxt[0] !== ' ') {
          const m = cur.match(/\S+$/);
          if (m && cur.length > m[0].length) {
            displayLyrics[mi] = cur.slice(0, cur.length - m[0].length);
            displayLyrics[mi + 1] = m[0] + nxt;
          }
        }
      }

      if (isMultiMeasure && hideChords) {
        const joinedLyric = lMeasures.join('').replace(/\s+/g, ' ').trim();
        if (joinedLyric) html += `<div class="cl-pair"><span class="cl-segment-plain">${escHtml(joinedLyric)}</span></div>`;
        return;
      }

      if (isMultiMeasure) {
        const hasPickup = cMeasures[0].trim() === '.';
        html += `<div class="cl-line-measures${hasPickup ? ' cl-has-pickup' : ''}">`;
      }

      cMeasures.forEach((cPart, mi) => {
        const chords = parseChordLine(cPart);
        const lyric = displayLyrics[mi] || '';

        const hasPickup = isMultiMeasure && cMeasures[0].trim() === '.';
        const isPickup = isMultiMeasure && mi === 0 && hasPickup;
        const realMi = hasPickup ? mi - 1 : mi; // -1 för pickup, 0+ för riktiga takter

        // Taktstreck mellan grupper (om vi inte är vid en pickup eller första takten)
        if (isMultiMeasure && !isPickup && realMi > 0 && realMi % 2 === 0) {
          html += `<div class="cl-measure-bar"></div>`;
        }

        // Öppna taktgrupp om 2 (anakrus räknas inte)
        if (isMultiMeasure && !isPickup && realMi % 2 === 0) {
          html += `<div class="cl-measure-row">`;
        }

        // Taktstreck inuti grupp (ej före första takten i gruppen, och ej direkt efter pickup)
        if (isMultiMeasure && !isPickup && realMi % 2 !== 0 && !(hasPickup && mi === 1)) {
          html += `<div class="cl-measure-bar"></div>`;
        }

        if (isMultiMeasure) {
          html += `<div class="cl-abs-pair${isPickup ? ' cl-pickup' : ''}" data-mi="${realMi}">`;
          const hyphenClass = lyric.trimEnd().endsWith('-') ? ' cl-lyric--hyphen' : '';
          if (isPickup) {
            html += `<div class="cl-abs-chord-row"></div>`;
            if (lyric.trim()) html += `<div class="cl-display-lyric${hyphenClass}">${escHtml(lyric)}</div>`;
          } else {
            html += `<div class="cl-abs-chord-row">`;
            chords.forEach(ch => {
              const name = transposeSemitones !== 0
                ? transposeChordName(ch.name, transposeSemitones) : ch.name;
              html += `<span class="chord-tag" style="left:${ch.pos}ch"><span>${escHtml(name)}</span></span>`;
            });
            html += `</div>`;
            if (lyric.trim()) {
              html += `<div class="cl-display-lyric${hyphenClass}">${escHtml(lyric)}</div>`;
            }
          }
          html += `</div>`;
        } else {
          html += `<div class="cl-abs-pair">`;
          if (lyric.trim()) {
            // Ackorden vävs in i textflödet så att de följer med sin stavelse
            // när raden radbryts (se renderChordFlow i chords.js).
            html += `<div class="cl-flow">${renderChordFlow(lyric, chords, transposeSemitones)}</div>`;
          } else {
            // Ackordrad utan text (intro, mellanspel) — inget flöde att haka i,
            // så här behålls den teckenpositionerade ackordraden.
            html += `<div class="cl-abs-chord-row">`;
            chords.forEach(ch => {
              const name = transposeSemitones !== 0
                ? transposeChordName(ch.name, transposeSemitones) : ch.name;
              html += `<span class="chord-tag" style="left:${ch.pos}ch"><span>${escHtml(name)}</span></span>`;
            });
            html += `</div>`;
          }
          html += `</div>`;
        }

        // Stäng taktgrupp
        if (isMultiMeasure && !isPickup && (realMi % 2 === 1 || mi === cMeasures.length - 1)) {
          html += `</div>`;
        }
      });

      if (isMultiMeasure) html += `</div>`;
    });

    html += `</div>`;
  });

  html += `</div>`;
  display.innerHTML = html;
  const colClass = COL_CLASSES[columnsMode] || '';
  display.className = 'song-display' + colClass + (scrollActive ? ' autoscrolling' : '');
  if (hideChords) display.classList.add('hide-chords');
  alignMeasureColumns();
  attachChordDiagramListeners();
  } catch (e) {
    console.error('renderSong crash:', e);
    document.getElementById('songDisplay').innerHTML =
      `<div style="padding:40px;color:#f66;font-family:monospace">FEL: ${escHtml(e.message)}</div>`;
  }
}

// ─── Chord voicing popup ───

function showChordPopup(chordName, anchorEl) {
  closeChordPopup();
  const voicings = getAllVoicings(chordName);
  if (voicings.length === 0) return;

  const isMobile = window.innerWidth <= 768;

  // Backdrop (mobile only — closes popup on tap outside)
  const backdrop = document.createElement('div');
  backdrop.className = 'chord-popup-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  document.body.appendChild(backdrop);

  const popup = document.createElement('div');
  popup.className = 'chord-popup';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', `Greppvarianter för ${chordName}`);

  let html = `<div class="chord-popup-header">
    <span class="chord-popup-title">${escHtml(chordName)} — ${voicings.length} variant${voicings.length > 1 ? 'er' : ''}</span>
    <button class="chord-popup-close" aria-label="Stäng">&times;</button>
  </div><div class="chord-popup-grid">`;

  voicings.forEach((v, i) => {
    const highlight = i === 0 ? ' chord-popup-item--active' : '';
    // Extract short description from label (part in parentheses)
    const labelMatch = (v.label || '').match(/\((.+)\)/);
    const desc = labelMatch ? labelMatch[1] : (i === 0 ? 'standard' : '');
    html += `<div class="chord-popup-item${highlight}">
      ${chordSVG({ ...v, name: chordName }, 72)}
      <div class="chord-popup-label">${escHtml(desc)}</div>
    </div>`;
  });

  html += `</div>`;
  popup.innerHTML = html;

  document.body.appendChild(popup);

  if (isMobile) {
    // On mobile: CSS centres the popup; no JS positioning needed
    backdrop.classList.add('chord-popup-backdrop--active');
  } else {
    // On desktop: position near the clicked diagram
    const rect = anchorEl.getBoundingClientRect();
    const popupRect = popup.getBoundingClientRect();
    let left = rect.left + rect.width / 2 - popupRect.width / 2;
    let top = rect.bottom + 8;

    // Keep within viewport
    if (left < 8) left = 8;
    if (left + popupRect.width > window.innerWidth - 8) left = window.innerWidth - popupRect.width - 8;
    if (top + popupRect.height > window.innerHeight - 8) top = rect.top - popupRect.height - 8;

    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  }

  popup.querySelector('.chord-popup-close').addEventListener('click', closeChordPopup);
  popup.querySelector('.chord-popup-close').addEventListener('touchend', (e) => { e.preventDefault(); closeChordPopup(); });
  backdrop.addEventListener('click', closeChordPopup);
  backdrop.addEventListener('touchend', (e) => { e.preventDefault(); closeChordPopup(); });

  // Close on click outside or Escape
  setTimeout(() => {
    document.addEventListener('click', onClickOutsidePopup);
    document.addEventListener('keydown', onEscapePopup);
  }, 0);
}

function closeChordPopup() {
  document.querySelector('.chord-popup')?.remove();
  document.querySelector('.chord-popup-backdrop')?.remove();
  document.removeEventListener('click', onClickOutsidePopup);
  document.removeEventListener('keydown', onEscapePopup);
}

function onClickOutsidePopup(e) {
  const popup = document.querySelector('.chord-popup');
  if (popup && !popup.contains(e.target) && !e.target.closest('.chord-diagram')) {
    closeChordPopup();
  }
}

function onEscapePopup(e) {
  if (e.key === 'Escape') closeChordPopup();
}

function attachChordDiagramListeners() {
  document.querySelectorAll('.chord-diagram[data-chord]').forEach(el => {
    const handler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      showChordPopup(el.dataset.chord, el);
    };
    el.addEventListener('click', handler);
    // Touch support for mobile (fires before click; prevents ghost-click via preventDefault)
    el.addEventListener('touchend', (e) => {
      e.preventDefault();
      handler(e);
    }, { passive: false });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handler(e); }
    });
  });
}

// ─── Controls ───
function transpose(dir) {
  transposeSemitones = ((transposeSemitones + dir) + 12) % 12;
  renderSong();
}

function changeFontSize(dir) {
  fontSize = Math.max(9, Math.min(20, fontSize + dir));
  const mfl = document.getElementById('mobileFontLabel');
  if (mfl) mfl.textContent = fontSize;
  renderSong();
  savePrefs();
}

function toggleColumns() {
  columnsMode = (columnsMode + 1) % COL.COUNT;
  updateMobileColBtn();
  renderSong();
  savePrefs();
}

function toggleHideChords() {
  hideChords = !hideChords;
  updateMobileChordsBtn();
  renderSong();
  savePrefs();
}

function toggleSongEditor() {
  songEditorMode = !songEditorMode;
  if (songEditorMode && scrollActive) toggleAutoScroll();
  updateMobileEditorBtn();
  renderSong();
  if (!songEditorMode) scheduleSwReload();
}

function toggleVariantEditor(song) {
  if (!song) return;
  variantEditorMode = true;
  // Create a deep copy of the song
  variantEditorSong = JSON.parse(JSON.stringify(song));
  // Modify title to indicate it's a variant
  variantEditorSong.title = (song.title || '') + ' (variant)';
  variantEditorSong._originalFilename = song._filename;
  renderSong();
}

function closeVariantEditor() {
  variantEditorMode = false;
  variantEditorSong = null;
  renderSong();
  scheduleSwReload();
}

function transposeAllChords(semitones) {
  if (!variantEditorSong || !variantEditorSong.chordTemplates) return;
  Object.keys(variantEditorSong.chordTemplates).forEach(tplName => {
    const chords = variantEditorSong.chordTemplates[tplName].split('|');
    const transposed = chords.map(chord => {
      if (!chord || chord === '.') return chord;
      return transposeChordName(chord, semitones);
    });
    variantEditorSong.chordTemplates[tplName] = transposed.join('|');
  });
  const currentKey = variantEditorSong.key || 'C';
  variantEditorSong.key = transposeChordName(currentKey, semitones);
  renderSong();
}

// Synkar line.l mot det aktuella antalet takter i chordTemplates för rader
// som refererar en mall (@tplName), så att text och ackord inte hamnar i otakt.
function syncTemplateLines() {
  if (!variantEditorSong) return;
  variantEditorSong.sections.forEach(sec => {
    sec.lines.forEach(line => {
      if (line.c && line.c.startsWith('@')) syncLyricsToChords(line, variantEditorSong);
    });
  });
}

function extendAllMeasures() {
  if (!variantEditorSong || !variantEditorSong.chordTemplates) return;
  Object.keys(variantEditorSong.chordTemplates).forEach(tplName => {
    const tpl = variantEditorSong.chordTemplates[tplName];
    variantEditorSong.chordTemplates[tplName] = tpl + '|';
  });
  syncTemplateLines();
  renderSong();
}

function shortenAllMeasures() {
  if (!variantEditorSong || !variantEditorSong.chordTemplates) return;
  Object.keys(variantEditorSong.chordTemplates).forEach(tplName => {
    const measures = variantEditorSong.chordTemplates[tplName].split('|');
    if (measures.length > 1) {
      measures.pop();
      variantEditorSong.chordTemplates[tplName] = measures.join('|');
    }
  });
  syncTemplateLines();
  renderSong();
}

function openVariantSaveDialog() {
  // Create backdrop
  const backdrop = document.createElement('div');
  backdrop.className = 'variant-save-dialog-backdrop';
  backdrop.id = 'variantSaveDialogBackdrop';

  // Create dialog
  const dialog = document.createElement('div');
  dialog.className = 'variant-save-dialog';
  dialog.id = 'variantSaveDialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Spara variant som ny låt');

  dialog.innerHTML = `
    <div class="variant-save-dialog-header">Spara som ny låt</div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Titel</label>
      <input type="text" class="variant-save-dialog-input" id="variantSaveTitle" placeholder="t.ex. Min variant">
    </div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Artist</label>
      <input type="text" class="variant-save-dialog-input" id="variantSaveArtist" placeholder="t.ex. Okänd">
    </div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Tonart (frivilligt)</label>
      <input type="text" class="variant-save-dialog-input" id="variantSaveKey" placeholder="t.ex. G">
    </div>
    <div class="variant-save-dialog-buttons">
      <button class="variant-save-dialog-btn" onclick="closeVariantSaveDialog()">Avbryt</button>
      <button class="variant-save-dialog-btn variant-save-dialog-btn--primary" onclick="saveVariantSong()">Spara</button>
    </div>
  `;

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  // Make backdrop active
  setTimeout(() => backdrop.classList.add('active'), 0);

  // Focus title input
  document.getElementById('variantSaveTitle').focus();

  // Close on Escape
  const onEscape = (e) => {
    if (e.key === 'Escape') {
      closeVariantSaveDialog();
    }
  };
  document.addEventListener('keydown', onEscape);

  // Close on backdrop click
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeVariantSaveDialog();
    }
  });

  // Store listener for cleanup
  backdrop._escapeListener = onEscape;
}

function closeVariantSaveDialog() {
  const backdrop = document.getElementById('variantSaveDialogBackdrop');
  if (backdrop) {
    if (backdrop._escapeListener) {
      document.removeEventListener('keydown', backdrop._escapeListener);
    }
    backdrop.remove();
  }
  scheduleSwReload();
}

// Genererar ett snake_case-filnamn från en låttitel (t.ex. "Min Låt" → "min_lat.json").
function filenameFromTitle(title) {
  return title.toLowerCase()
    .replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
    .replace(/\s+/g, '_').replace(/[^\w_]/g, '') + '.json';
}

// Sparar en ny låtfil via den lokala servern. Servern lägger själv till
// filnamnet i songs/index.json. Kastar vid nätverksfel/icke-OK-svar.
async function saveNewSongToBackend(filename, songObj) {
  if (!isValidSongFilename(filename)) {
    throw new Error(`Ogiltigt filnamn "${filename}" — titeln måste innehålla bokstäver a–z eller siffror`);
  }
  const resp = await fetch('/save-song', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, content: songObj }),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
}

function saveVariantSong() {
  const title = document.getElementById('variantSaveTitle')?.value.trim();
  const artist = document.getElementById('variantSaveArtist')?.value.trim();
  let key = document.getElementById('variantSaveKey')?.value.trim();

  // Validation
  if (!title) {
    alert('Du måste ange en titel.');
    return;
  }

  if (!variantEditorSong) {
    alert('Ingen variant att spara.');
    return;
  }

  // Validate key
  if (key && !lookupChord(key)) {
    key = 'C';
  }

  const filename = filenameFromTitle(title);

  if (songs.some(s => s._filename === filename)) {
    alert(`Det finns redan en låt med filnamnet ${filename}. Byt titel.`);
    return;
  }

  // Prepare the new song object
  const newSong = {
    title: title,
    artist: artist || 'Okänd',
    key: key || variantEditorSong.key || 'C',
    timeSignature: variantEditorSong.timeSignature || '4/4',
    difficulty: variantEditorSong.difficulty || 'Lätt',
    sections: variantEditorSong.sections || [],
    chordTemplates: variantEditorSong.chordTemplates || {},
  };

  saveNewSongToBackend(filename, newSong)
    .then(async () => {
      newSong._filename = filename;
      closeVariantSaveDialog();
      alert(`Låten "${title}" sparades!`);
      closeVariantEditor();
      await reloadSongs();
    })
    .catch(err => {
      console.error('Failed to save variant:', err);
      alert(`Fel vid sparning: ${err.message}`);
    });
}

// ─── Häfteshantering (lokalt) ───

async function postJson(url, body) {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(await resp.text().catch(() => `HTTP ${resp.status}`));
}

async function saveHaftToBackend(id, namn, filenames) {
  await postJson('/save-haft', { id, namn, filenames });
}

// songs[] innehåller bara det aktiva häftets låtar, så häftesvyn måste hämta
// titlarna för resten av poolen själv. Sker en gång per session — filerna är
// ändå precachade av service workern.
async function ensurePoolMeta() {
  const saknade = pool.filter(f => !poolMeta[f]);
  if (saknade.length === 0) return;
  await Promise.all(saknade.map(async (filename) => {
    try {
      const resp = await fetch(`songs/${filename}`);
      if (!resp.ok) return;
      const song = await resp.json();
      poolMeta[filename] = { title: song.title, artist: song.artist };
    } catch (e) {
      console.warn(`Could not load songs/${filename}:`, e);
    }
  }));
}

function poolSongMeta(filename) {
  const m = poolMeta[filename] || {};
  return { filename, title: m.title || filename, artist: m.artist || '' };
}

function redigerbaraHaften() {
  return haften.filter(h => h.id !== ALL_SONGS_ID);
}

function haftManagerLoad(id) {
  const h = redigerbaraHaften().find(x => x.id === id);
  if (!h) {
    haftManager = null;
    return;
  }
  const filenames = [...(haftLists[h.id] || [])];
  haftManager = { id: h.id, namn: h.namn, filenames, sparatNamn: h.namn, sparadeFiler: [...filenames] };
}

function haftManagerDirty() {
  if (!haftManager) return false;
  return haftManager.namn.trim() !== haftManager.sparatNamn
    || !sameFileList(haftManager.filenames, haftManager.sparadeFiler);
}

async function openHaftManagerDialog() {
  // Kräver backend (POST /save-haft) och finns bara lokalt.
  if (!isLocalHost()) return;
  destroyHaftManagerDialog();   // stapla inte dialoger om knappen trycks två gånger

  const valbara = redigerbaraHaften();
  haftManagerLoad(valbara.some(h => h.id === currentHaftId) ? currentHaftId : valbara[0]?.id);
  haftDragIndex = null;
  haftPoolQuery = '';

  const backdrop = document.createElement('div');
  backdrop.className = 'variant-save-dialog-backdrop haft-manager-backdrop';
  backdrop.id = 'haftManagerBackdrop';

  const dialog = document.createElement('div');
  dialog.className = 'variant-save-dialog haft-manager-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Hantera häften');

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  setTimeout(() => backdrop.classList.add('active'), 0);
  redrawHaftManager();
  document.getElementById(haftManager ? 'haftManagerName' : 'haftManagerNewName')?.focus();

  const onEscape = (e) => {
    if (e.key === 'Escape') closeHaftManagerDialog();
  };
  document.addEventListener('keydown', onEscape);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeHaftManagerDialog();
  });
  backdrop._escapeListener = onEscape;

  await refreshHaftManagerPoolMeta();
}

function closeHaftManagerDialog() {
  if (haftManagerDirty() && !confirm('Häftet har osparade ändringar som går förlorade. Stänga ändå?')) return;
  destroyHaftManagerDialog();
}

function destroyHaftManagerDialog() {
  const backdrop = document.getElementById('haftManagerBackdrop');
  if (backdrop) {
    if (backdrop._escapeListener) document.removeEventListener('keydown', backdrop._escapeListener);
    backdrop.remove();
  }
  haftManager = null;
  haftDragIndex = null;
  haftPoolQuery = '';
  scheduleSwReload();
}

function haftManagerHtml() {
  const valbara = redigerbaraHaften();
  const options = valbara.map(h =>
    `<option value="${escHtml(h.id)}"${h.id === haftManager?.id ? ' selected' : ''}>${escHtml(h.namn)}</option>`
  ).join('');

  return `
    <div class="variant-save-dialog-header">Hantera häften</div>
    <div class="haft-manager-top">
      <div class="haft-manager-field">
        <label class="variant-save-dialog-label" for="haftManagerSelect">Häfte att redigera</label>
        <select class="variant-save-dialog-input" id="haftManagerSelect" onchange="selectHaftInManager(this.value)"${valbara.length === 0 ? ' disabled' : ''}>
          ${valbara.length === 0 ? '<option>Inga häften än</option>' : options}
        </select>
      </div>
      <div class="haft-manager-field">
        <label class="variant-save-dialog-label" for="haftManagerNewName">Nytt häfte</label>
        <div class="haft-manager-new">
          <input type="text" class="variant-save-dialog-input" id="haftManagerNewName" placeholder="t.ex. Vårkonsert">
          <button class="variant-save-dialog-btn haft-manager-new-btn" onclick="createHaft()">+ Skapa</button>
        </div>
      </div>
    </div>
    ${haftManager ? `
    <div class="haft-manager-field">
      <label class="variant-save-dialog-label" for="haftManagerName">Namn</label>
      <input type="text" class="variant-save-dialog-input" id="haftManagerName" value="${escHtml(haftManager.namn)}" oninput="haftManagerRename(this.value)">
    </div>
    <div class="haft-manager-cols">
      <div class="haft-manager-col">
        <div class="haft-manager-col__head">
          <span class="variant-save-dialog-label">Låtpool <span id="haftManagerPoolCount"></span></span>
          <input type="search" class="variant-save-dialog-input haft-manager-search" id="haftManagerSearch" placeholder="Sök titel eller artist…" value="${escHtml(haftPoolQuery)}" oninput="filterHaftPool(this.value)">
        </div>
        <div class="haft-manager-pool" id="haftManagerPool"></div>
        <span class="haft-manager-hint">Kryssa i en låt för att lägga den sist i häftet.</span>
      </div>
      <div class="haft-manager-col">
        <div class="haft-manager-col__head">
          <span class="variant-save-dialog-label">I häftet <span id="haftManagerListCount"></span></span>
        </div>
        <div class="haft-manager-list" id="haftManagerList"></div>
        <span class="haft-manager-hint">Dra raderna eller använd ▲▼ för menyordningen. ✕ tar bort låten ur häftet — låtfilen ligger kvar i poolen.</span>
      </div>
    </div>` : `
    <span class="haft-manager-hint">Skapa ett häfte ovan för att välja låtar till det.</span>`}
    <div class="variant-save-dialog-buttons">
      ${haftManager ? `<button class="variant-save-dialog-btn variant-save-dialog-btn--danger" onclick="deleteHaft()">🗑 Radera häftet</button>` : ''}
      <span class="haft-manager-dirty" id="haftManagerDirty" aria-live="polite"></span>
      <button class="variant-save-dialog-btn" onclick="closeHaftManagerDialog()">Stäng</button>
      ${haftManager ? `<button class="variant-save-dialog-btn variant-save-dialog-btn--primary" id="haftManagerSaveBtn" onclick="saveHaftManager()">💾 Spara häftet</button>` : ''}
    </div>
  `;
}

function redrawHaftManager() {
  const dialog = document.querySelector('#haftManagerBackdrop .haft-manager-dialog');
  if (!dialog) return;
  dialog.innerHTML = haftManagerHtml();
  renderHaftManagerPool();
  refreshHaftManager();
}

// Poolen ritas bara om när urvalet ändras — kryssrutorna synkas på plats så att
// scrollpositionen överlever att man bockar i en låt.
function refreshHaftManager() {
  renderHaftManagerList();
  syncHaftManagerPoolChecks();
  updateHaftManagerDirty();
}

async function refreshHaftManagerPoolMeta() {
  await ensurePoolMeta();
  if (document.getElementById('haftManagerBackdrop')) {
    renderHaftManagerPool();
    refreshHaftManager();
  }
}

function updateHaftManagerDirty() {
  const el = document.getElementById('haftManagerDirty');
  if (el) el.textContent = haftManagerDirty() ? '● Osparade ändringar' : '';
}

function renderHaftManagerPool() {
  const box = document.getElementById('haftManagerPool');
  if (!box || !haftManager) return;

  const träffar = pool.map(poolSongMeta)
    .filter(m => matchesSongQuery(m, haftPoolQuery))
    .sort((a, b) => a.title.localeCompare(b.title, 'sv'));

  const count = document.getElementById('haftManagerPoolCount');
  if (count) count.textContent = träffar.length === pool.length ? `(${pool.length})` : `(${träffar.length}/${pool.length})`;

  if (träffar.length === 0) {
    box.innerHTML = `<p class="haft-manager-empty">${pool.length === 0 ? 'Låtpoolen är tom.' : 'Ingen låt matchar sökningen.'}</p>`;
    return;
  }

  box.innerHTML = träffar.map(m => {
    const andra = haftenForSong(haftLists, m.filename).filter(id => id !== haftManager.id).length;
    const badgeTitel = andra === 1 ? 'Ingår även i 1 annat häfte' : `Ingår även i ${andra} andra häften`;
    return `
      <label class="haft-manager-pool-item" data-file="${escHtml(m.filename)}">
        <input type="checkbox">
        <span class="haft-manager-pool-item__text">
          <span class="haft-manager-pool-item__title">${escHtml(m.title)}</span>
          ${m.artist ? `<span class="haft-manager-pool-item__artist">${escHtml(m.artist)}</span>` : ''}
        </span>
        ${andra > 0 ? `<span class="haft-manager-pool-item__badge" title="${escHtml(badgeTitel)}">${andra}</span>` : ''}
      </label>`;
  }).join('');

  box.querySelectorAll('.haft-manager-pool-item').forEach(row => {
    row.querySelector('input').addEventListener('change', (e) => {
      toggleHaftSong(row.dataset.file, e.target.checked);
    });
  });

  syncHaftManagerPoolChecks();
}

function syncHaftManagerPoolChecks() {
  if (!haftManager) return;
  document.querySelectorAll('#haftManagerPool .haft-manager-pool-item').forEach(row => {
    const ingår = haftManager.filenames.includes(row.dataset.file);
    row.classList.toggle('is-in', ingår);
    row.querySelector('input').checked = ingår;
  });
}

function toggleHaftSong(filename, skaIngå) {
  if (!haftManager) return;
  haftManager.filenames = toggleInHaft(haftManager.filenames, filename, skaIngå);
  refreshHaftManager();
}

function renderHaftManagerList() {
  const list = document.getElementById('haftManagerList');
  if (!list || !haftManager) return;

  const filer = haftManager.filenames;
  const count = document.getElementById('haftManagerListCount');
  if (count) count.textContent = `(${filer.length})`;

  if (filer.length === 0) {
    list.innerHTML = `<p class="haft-manager-empty">Häftet är tomt — kryssa i låtar ur poolen till vänster.</p>`;
    return;
  }

  list.innerHTML = filer.map((f, i) => `
    <div class="haft-manager-item" draggable="true" data-index="${i}">
      <span class="haft-manager-item__grip" aria-hidden="true">⠿</span>
      <span class="haft-manager-item__nr">${i + 1}</span>
      <span class="haft-manager-item__title">${escHtml(poolSongMeta(f).title)}</span>
      <span class="haft-manager-item__ctrl">
        <button onclick="moveHaftSong(${i}, -1)" aria-label="Flytta upp"${i === 0 ? ' disabled' : ''}>▲</button>
        <button onclick="moveHaftSong(${i}, 1)" aria-label="Flytta ner"${i === filer.length - 1 ? ' disabled' : ''}>▼</button>
        <button onclick="removeHaftSong(${i})" aria-label="Ta bort ur häftet">✕</button>
      </span>
    </div>
  `).join('');

  list.querySelectorAll('.haft-manager-item').forEach(el => {
    el.addEventListener('dragstart', () => { haftDragIndex = Number(el.dataset.index); });
    el.addEventListener('dragend', () => {
      haftDragIndex = null;
      list.querySelectorAll('.haft-manager-item').forEach(r => r.classList.remove('drag-over'));
    });
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      if (haftDragIndex === null) return;
      haftManager.filenames = moveInList(haftManager.filenames, haftDragIndex, Number(el.dataset.index));
      haftDragIndex = null;
      refreshHaftManager();
    });
  });
}

function moveHaftSong(index, delta) {
  if (!haftManager) return;
  haftManager.filenames = moveInList(haftManager.filenames, index, index + delta);
  refreshHaftManager();
}

function removeHaftSong(index) {
  if (!haftManager) return;
  haftManager.filenames = haftManager.filenames.filter((_, i) => i !== index);
  refreshHaftManager();
}

function haftManagerRename(namn) {
  if (!haftManager) return;
  haftManager.namn = namn;
  updateHaftManagerDirty();
}

function filterHaftPool(query) {
  haftPoolQuery = query;
  renderHaftManagerPool();
}

function selectHaftInManager(id) {
  if (!haftManager || id === haftManager.id) return;
  if (haftManagerDirty() && !confirm(`"${haftManager.sparatNamn}" har osparade ändringar som går förlorade. Byta häfte ändå?`)) {
    const sel = document.getElementById('haftManagerSelect');
    if (sel) sel.value = haftManager.id;
    return;
  }
  haftManagerLoad(id);
  haftPoolQuery = '';
  redrawHaftManager();
}

async function createHaft() {
  const namn = document.getElementById('haftManagerNewName')?.value.trim();
  if (!namn) {
    alert('Ge häftet ett namn.');
    return;
  }
  if (haftManagerDirty() && !confirm(`"${haftManager.sparatNamn}" har osparade ändringar som går förlorade. Skapa det nya häftet ändå?`)) return;

  const id = uniqueHaftId(slugifyHaftId(namn), haften.map(h => h.id));
  try {
    await saveHaftToBackend(id, namn, []);
    // Nya häften hamnar sist i songs/haften/index.json — men före pseudo-häftet __alla.
    const allaIdx = haften.findIndex(h => h.id === ALL_SONGS_ID);
    haften.splice(allaIdx === -1 ? haften.length : allaIdx, 0, { id, namn });
    haftLists[id] = [];
    renderHaftSelect();
    haftManagerLoad(id);
    haftPoolQuery = '';
    redrawHaftManager();
  } catch (err) {
    console.error('Kunde inte skapa häfte:', err);
    alert(`Fel vid sparning: ${err.message}`);
  }
}

async function deleteHaft() {
  if (!haftManager) return;
  const { id, sparatNamn, sparadeFiler } = haftManager;
  const antal = sparadeFiler.length;
  const medLatar = antal === 1 ? 'med 1 låt' : `med ${antal} låtar`;
  if (!confirm(`Radera häftet "${sparatNamn}" ${medLatar}? Låtarna ligger kvar i låtpoolen.`)) return;

  try {
    await postJson('/delete-haft', { id });

    // loadSongs() bygger om haften och haftLists från disk och låter
    // resolveHaftId() peka ut ett nytt aktivt häfte när det raderade var det.
    if (currentHaftId === id) currentHaftId = null;
    await loadSongs(true);
    updateMobileEditorBtn();
    renderSongList();
    renderSong();
    savePrefs();

    haftManagerLoad(redigerbaraHaften()[0]?.id);
    haftPoolQuery = '';
    redrawHaftManager();
    await refreshHaftManagerPoolMeta();
  } catch (err) {
    console.error('Kunde inte radera häftet:', err);
    alert(`Fel vid radering: ${err.message}`);
  }
}

async function saveHaftManager() {
  if (!haftManager) return;
  const namn = haftManager.namn.trim();
  if (!namn) {
    alert('Häftet måste ha ett namn.');
    return;
  }
  const btn = document.getElementById('haftManagerSaveBtn');
  if (btn) btn.disabled = true;
  const sparatId = haftManager.id;
  try {
    await saveHaftToBackend(sparatId, namn, haftManager.filenames);

    haftLists[sparatId] = [...haftManager.filenames];
    const post = haften.find(h => h.id === sparatId);
    if (post) post.namn = namn;
    Object.assign(haftManager, { namn, sparatNamn: namn, sparadeFiler: [...haftManager.filenames] });
    renderHaftSelect();
    redrawHaftManager();

    if (sparatId === currentHaftId) {
      await loadSongs(true);
      renderSongList();
      renderSong();
      await refreshHaftManagerPoolMeta();   // loadSongs nollställer poolMeta
    }
  } catch (err) {
    console.error('Kunde inte spara häftet:', err);
    alert(`Fel vid sparning: ${err.message}`);
  } finally {
    const aktuell = document.getElementById('haftManagerSaveBtn');
    if (aktuell) aktuell.disabled = false;
  }
}

// ─── Import från urklipp ───

function isLocalHost() {
  return location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}

function openUgImportDialog() {
  // Importen kräver backend (POST /save-song) och finns bara lokalt.
  if (!isLocalHost()) return;

  ugImportParsed = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'variant-save-dialog-backdrop ug-import-dialog-backdrop';
  backdrop.id = 'ugImportDialogBackdrop';

  const dialog = document.createElement('div');
  dialog.className = 'variant-save-dialog ug-import-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Importera låt från urklipp');

  const haftVal = haften.filter(h => h.id !== ALL_SONGS_ID).map(h =>
    `<label class="sed-haft-check"><input type="checkbox" class="ug-haft-check" value="${escHtml(h.id)}"${h.id === currentHaftId ? ' checked' : ''}> ${escHtml(h.namn)}</label>`
  ).join('');

  dialog.innerHTML = `
    <div class="variant-save-dialog-header">Importera från urklipp</div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Klistra in ackord/text (t.ex. kopierad från en ackordsida på webben)</label>
      <textarea class="variant-save-dialog-input ug-import-textarea" id="ugImportText" rows="12" placeholder="[Vers 1]&#10;G          D&#10;Amazing grace, how sweet the sound&#10;..."></textarea>
    </div>
    <div class="ug-import-dialog-row">
      <button class="variant-save-dialog-btn" id="ugImportParseBtn" onclick="parseUgImportPreview()">🔍 Tolka text</button>
      <span class="ug-import-dialog-hint">Ackordrad ovanför textrad eller inline som <code>[G]text</code>, sektioner som <code>[Vers]</code>/<code>[Refräng]</code> eller <code>Intro:</code></span>
    </div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Titel</label>
      <input type="text" class="variant-save-dialog-input" id="ugImportTitle" placeholder="t.ex. Amazing Grace">
    </div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Artist</label>
      <input type="text" class="variant-save-dialog-input" id="ugImportArtist" placeholder="t.ex. Traditionell">
    </div>
    <div class="ug-import-dialog-row">
      <div class="variant-save-dialog-group ug-import-dialog-col">
        <label class="variant-save-dialog-label">Tonart (frivilligt)</label>
        <input type="text" class="variant-save-dialog-input" id="ugImportKey" placeholder="t.ex. G">
      </div>
      <div class="variant-save-dialog-group ug-import-dialog-col">
        <label class="variant-save-dialog-label">Svårighetsgrad</label>
        <select class="variant-save-dialog-input" id="ugImportDifficulty">
          <option>Lätt</option>
          <option selected>Medel</option>
          <option>Svår</option>
        </select>
      </div>
    </div>
    <div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Förhandsvisning</label>
      <div class="ug-import-preview" id="ugImportPreview">
        <p class="ug-preview-empty">Klistra in text och klicka "Tolka text" ovan.</p>
      </div>
    </div>
    ${haftVal ? `<div class="variant-save-dialog-group">
      <label class="variant-save-dialog-label">Lägg i häfte</label>
      <div>${haftVal}</div>
    </div>` : ''}
    <div class="variant-save-dialog-buttons">
      <button class="variant-save-dialog-btn" onclick="closeUgImportDialog()">Avbryt</button>
      <button class="variant-save-dialog-btn variant-save-dialog-btn--primary" id="ugImportSaveBtn" onclick="saveUgImportSong()">💾 Spara till fil</button>
    </div>
  `;

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  setTimeout(() => backdrop.classList.add('active'), 0);
  document.getElementById('ugImportText').focus();

  const onEscape = (e) => {
    if (e.key === 'Escape') closeUgImportDialog();
  };
  document.addEventListener('keydown', onEscape);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeUgImportDialog();
  });
  backdrop._escapeListener = onEscape;
}

function closeUgImportDialog() {
  const backdrop = document.getElementById('ugImportDialogBackdrop');
  if (backdrop) {
    if (backdrop._escapeListener) document.removeEventListener('keydown', backdrop._escapeListener);
    backdrop.remove();
  }
  ugImportParsed = null;
  scheduleSwReload();
}

function parseUgImportPreview() {
  const textEl = document.getElementById('ugImportText');
  const previewEl = document.getElementById('ugImportPreview');
  if (!textEl || !previewEl) return;

  const parsed = parseUgImportText(textEl.value);
  ugImportParsed = parsed;

  const titleEl = document.getElementById('ugImportTitle');
  const artistEl = document.getElementById('ugImportArtist');
  const keyEl = document.getElementById('ugImportKey');
  if (titleEl && !titleEl.value.trim() && parsed.title) titleEl.value = parsed.title;
  if (artistEl && !artistEl.value.trim() && parsed.artist) artistEl.value = parsed.artist;
  if (keyEl && !keyEl.value.trim() && parsed.key) keyEl.value = parsed.key;

  if (!parsed.sections.length) {
    previewEl.innerHTML = `<p class="ug-preview-empty">Inget kunde tolkas — kontrollera att texten har ackordrader ovanför textrader eller [sektions]-headers.</p>`;
  } else {
    previewEl.innerHTML = parsed.sections.map(sec => `
      <div class="ug-preview-section">
        <div class="ug-preview-label">${escHtml(sec.label)}</div>
        ${sec.lines.map(line => line.c.includes('|')
          // Takter ("Em|D" / "|(X2)") visas som en rad med taktstreck.
          ? `<pre class="ug-preview-line">${escHtml(line.c.split('|').join(' | '))}  ${escHtml(line.l.replace(/\|/g, ''))}</pre>`
          : `<pre class="ug-preview-line">${escHtml(line.c)}${line.c ? '\n' : ''}${escHtml(line.l)}</pre>`
        ).join('')}
      </div>
    `).join('');
  }

  const saveBtn = document.getElementById('ugImportSaveBtn');
  if (saveBtn) saveBtn.disabled = parsed.sections.length === 0;
}

// Bygger ett komplett låtobjekt från senaste tolkningsresultatet + dialogens fält.
// Returnerar null (och visar en alert) om något krävt saknas.
function buildUgImportSong() {
  if (!ugImportParsed || !ugImportParsed.sections.length) {
    alert('Tolka texten innan du sparar.');
    return null;
  }
  const title = document.getElementById('ugImportTitle')?.value.trim();
  if (!title) {
    alert('Du måste ange en titel.');
    return null;
  }
  const artist = document.getElementById('ugImportArtist')?.value.trim();
  let key = document.getElementById('ugImportKey')?.value.trim();
  if (key && !lookupChord(key)) key = 'C';
  const difficulty = document.getElementById('ugImportDifficulty')?.value || 'Medel';

  return {
    title,
    artist: artist || 'Okänd',
    key: key || 'C',
    timeSignature: '4/4',
    difficulty,
    chordTemplates: {},
    sections: ugImportParsed.sections.map(s => ({ label: s.label, lines: s.lines.map(l => ({ c: l.c, l: l.l })) })),
  };
}

async function saveUgImportSong() {
  if (!isLocalHost()) {
    alert('Importen fungerar bara på localhost.');
    return;
  }
  const song = buildUgImportSong();
  if (!song) return;

  const filename = filenameFromTitle(song.title);
  if (songs.some(s => s._filename === filename)) {
    alert(`Det finns redan en låt med filnamnet ${filename}. Byt titel.`);
    return;
  }

  try {
    await saveNewSongToBackend(filename, song);
    const valda = [...document.querySelectorAll('.ug-haft-check:checked')].map(i => i.value);
    if (valda.length > 0) {
      const resp = await fetch('/set-song-haften', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename, haften: valda }),
      });
      if (!resp.ok) throw new Error(await resp.text());
    }
    song._filename = filename;
    closeUgImportDialog();
    alert(`Låten "${song.title}" importerades!`);
    await reloadSongs();
  } catch (err) {
    console.error('Failed to save UG import:', err);
    alert(`Fel vid sparning: ${err.message}`);
  }
}

function addMeasureToTemplate(tplName, afterIndex) {
  if (!variantEditorSong || !variantEditorSong.chordTemplates[tplName]) return;

  const measures = variantEditorSong.chordTemplates[tplName].split('|');
  measures.splice(afterIndex + 1, 0, '');
  variantEditorSong.chordTemplates[tplName] = measures.join('|');

  renderSong();
}

function removeMeasureFromTemplate(tplName, index) {
  if (!variantEditorSong || !variantEditorSong.chordTemplates[tplName]) return;

  const measures = variantEditorSong.chordTemplates[tplName].split('|');
  if (measures.length > 1) {
    measures.splice(index, 1);
    variantEditorSong.chordTemplates[tplName] = measures.join('|');
  }

  renderSong();
}

function updateTemplateMeasure(tplName, index, newChord) {
  if (!variantEditorSong || !variantEditorSong.chordTemplates[tplName]) return;

  const measures = variantEditorSong.chordTemplates[tplName].split('|');
  measures[index] = newChord;
  variantEditorSong.chordTemplates[tplName] = measures.join('|');

  renderSong();
}

function toggleSidebar() {
  if (window.innerWidth <= 768) {
    const open = document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('overlay').classList.toggle('open');
    if (open) {
      closeSettingsSheet();
      scrollActiveSongIntoView();
    }
  } else {
    sidebarHidden = !sidebarHidden;
    document.querySelector('.app').classList.toggle('sidebar-hidden', sidebarHidden);
    savePrefs();
    if (!sidebarHidden) scrollActiveSongIntoView();
  }
}

// Scrollar bara låtlistan (inte sidan) så att aktiv låt hamnar i mitten.
function scrollActiveSongIntoView() {
  const list = document.getElementById('songList');
  const el = list?.querySelector('.song-item.active');
  if (!el || !list.clientHeight) return;
  const offset = el.getBoundingClientRect().top - list.getBoundingClientRect().top;
  list.scrollTop += offset - (list.clientHeight - el.offsetHeight) / 2;
}

// ─── Editor: transponera sångdata ───
function transposeSongData(semitones) {
  const s = songs[currentSong];
  s.key = transposeChordName(s.key, semitones);
  if (s.chordTemplates) {
    Object.keys(s.chordTemplates).forEach(name => {
      s.chordTemplates[name] = transposeChordName(s.chordTemplates[name], semitones);
    });
  }
  s.sections.forEach(sec => {
    sec.lines.forEach(line => {
      if (line.c && !line.c.startsWith('@')) {
        line.c = transposeChordName(line.c, semitones);
      }
    });
  });
  renderSong();
}

// Hjälpfunktion för att reparera rader där texten saknar taktstreck (|)
function syncLyricsToChords(line, s) {
  const c = line.c || '';
  const cStr = c.startsWith('@') ? (s.chordTemplates?.[c.slice(1)] || '') : c;
  const cCount = cStr.split('|').length;
  const lParts = (line.l || '').split('|');
  if (lParts.length !== cCount) {
    while (lParts.length < cCount) lParts.push('');
    line.l = lParts.slice(0, cCount).join('|');
    return true;
  }
  return false;
}

// ─── Editor Validation ───

const VALID_TIME_SIGNATURES = ['2/4','3/4','4/4','5/4','6/8','3/8','7/8','12/8'];
const VALID_DIFFICULTIES = ['Lätt','Medel','Svår'];

function validateSong(s) {
  const errors = [];
  if (!s.title || !s.title.trim()) errors.push('Titel saknas');
  if (!s.artist || !s.artist.trim()) errors.push('Artist saknas');
  if (!s.key || !s.key.trim()) errors.push('Tonart saknas');
  else if (!lookupChord(s.key)) errors.push(`Okänd tonart: "${s.key}"`);
  if (s.timeSignature && !VALID_TIME_SIGNATURES.includes(s.timeSignature))
    errors.push(`Ogiltig taktart: "${s.timeSignature}" (giltiga: ${VALID_TIME_SIGNATURES.join(', ')})`);
  if (s.difficulty && !VALID_DIFFICULTIES.includes(s.difficulty))
    errors.push(`Okänd svårighetsgrad: "${s.difficulty}" (giltiga: ${VALID_DIFFICULTIES.join(', ')})`);
  if (!s.sections || s.sections.length === 0) errors.push('Inga sektioner');
  return errors;
}

function validateChordString(chordStr) {
  if (!chordStr || chordStr.trim() === '') return [];
  const warnings = [];
  const parts = chordStr.split('|');
  parts.forEach(part => {
    if (part.trim() === '.') return; // anakrus-markör, inte ett ackord
    const regex = /(\S+)/g;
    let m;
    while ((m = regex.exec(part)) !== null) {
      if (m[1] === '.') continue;
      if (!lookupChord(m[1])) warnings.push(m[1]);
    }
  });
  return warnings;
}

// ─── Song Editor ───

function renderSongEditor() {
  const s = songs[currentSong];
  const tplNames = s.chordTemplates ? Object.keys(s.chordTemplates) : [];
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  let html = `<div class="sed-wrap">`;

  // Metadata
  html += `<div class="sed-card">
    <div class="sed-card-title">Metadata</div>
    <div class="sed-meta-grid">
      <label class="sed-field">Titel<input class="sed-input" data-prop="title" value="${escHtml(s.title || '')}"></label>
      <label class="sed-field">Artist<input class="sed-input" data-prop="artist" value="${escHtml(s.artist || '')}"></label>
      <label class="sed-field">Tonart<input class="sed-input sed-input--sm" data-prop="key" value="${escHtml(s.key || '')}"></label>
      <label class="sed-field">Taktart<input class="sed-input sed-input--sm" data-prop="timeSignature" value="${escHtml(s.timeSignature || '')}"></label>
      <label class="sed-field">Svårigh.<select class="sed-input sed-input--sm" data-prop="difficulty">
        <option value="">—</option>
        ${VALID_DIFFICULTIES.map(d => `<option value="${d}"${s.difficulty === d ? ' selected' : ''}>${d}</option>`).join('')}
      </select></label>
      <label class="sed-field">Capo<input class="sed-input sed-input--sm" data-prop="capio" value="${escHtml(s.capio || '')}" placeholder="ex. 5th Fret"></label>
    </div>
    <div style="margin-top:12px">
      <button class="sed-btn" id="sed-fix-all-pipes">🛠 Reparera alla saknade taktstreck i texten</button>
    </div>
  </div>`;

  // ChordTemplates
  html += `<div class="sed-card">
    <div class="sed-card-title">Ackordmallar</div>
    <div class="sed-tpl-list">`;
  tplNames.forEach(name => {
    const tplMeasures = (s.chordTemplates[name] || '').split('|');
    html += `<div class="sed-tpl-row">
      <input class="sed-input sed-tpl-name" data-orig="${escHtml(name)}" value="${escHtml(name)}" placeholder="mallnamn">
      <span class="sed-colon">:</span>
      <div class="sed-tpl-measures">`;
    tplMeasures.forEach((m, mi) => {
      const ms = Math.max(4, m.length + 2);
      html += `<input class="sed-input sed-tpl-measure" data-name="${escHtml(name)}" data-mi="${mi}" value="${escHtml(m)}" size="${ms}" placeholder="ackord">`;
      if (tplMeasures.length > 1) {
        html += `<button class="sed-btn sed-btn--danger sed-del-tpl-measure" data-name="${escHtml(name)}" data-mi="${mi}">✕</button>`;
      }
    });
    html += `<button class="sed-btn sed-btn--add sed-add-tpl-measure" data-name="${escHtml(name)}">+ Takt</button>`;
    html += `</div>
      <button class="sed-btn sed-btn--danger sed-del-tpl" data-name="${escHtml(name)}">✕</button>
    </div>`;
  });
  html += `</div>
    <button class="sed-btn sed-btn--add" id="sed-add-tpl">+ Ny mall</button>
  </div>`;

  // Sections
  html += `<div id="sed-sections">`;
  s.sections.forEach((sec, si) => {
    html += renderEditorSection(s, sec, si, tplNames);
  });
  html += `</div>
  <div class="sed-section-actions">
    <button class="sed-btn sed-btn--add sed-add-section">+ Ny del</button>
  </div>`;

  // Validation panel
  const songErrors = validateSong(s);
  const allUnknownChords = new Set();
  s.sections.forEach(sec => {
    sec.lines.forEach(line => {
      const rawC = line.c || '';
      const cStr = rawC.startsWith('@') && s.chordTemplates
        ? (s.chordTemplates[rawC.slice(1)] || '') : rawC;
      validateChordString(cStr).forEach(c => allUnknownChords.add(c));
    });
  });
  if (s.chordTemplates) {
    Object.values(s.chordTemplates).forEach(tpl => {
      validateChordString(tpl).forEach(c => allUnknownChords.add(c));
    });
  }

  if (songErrors.length > 0 || allUnknownChords.size > 0) {
    html += `<div class="sed-card sed-validation-panel">
      <div class="sed-card-title">Validering</div>`;
    songErrors.forEach(err => {
      html += `<div class="sed-validation-error">${escHtml(err)}</div>`;
    });
    if (allUnknownChords.size > 0) {
      html += `<div class="sed-validation-warn">Okända ackord (saknas i biblioteket): <strong>${[...allUnknownChords].map(c => escHtml(c)).join(', ')}</strong></div>`;
    }
    html += `</div>`;
  }

  const ingårI = haftenForSong(haftLists, s._filename);
  const haftCheckboxes = isLocal
    ? haften.filter(h => h.id !== ALL_SONGS_ID).map(h =>
        `<label class="sed-haft-check"><input type="checkbox" value="${escHtml(h.id)}"${ingårI.includes(h.id) ? ' checked' : ''} onchange="setSongHaften()"> ${escHtml(h.namn)}</label>`
      ).join('')
    : '';

  // Save bar
  html += `<div class="sed-save-bar">
    <div class="sed-transpose-group">
      <span class="sed-save-note">Transponera:</span>
      <button class="sed-btn sed-transpose-btn" onclick="transposeSongData(-1)">♭</button>
      <button class="sed-btn sed-transpose-btn" onclick="transposeSongData(1)">♯</button>
    </div>
    <button class="sed-save-btn"${isLocal ? '' : ' disabled'}${songErrors.length > 0 ? ' title="Åtgärda valideringsfel först"' : ''}>Spara till fil</button>
    ${isLocal ? `<button class="sed-btn" id="sed-clone-btn">🔄 Klona</button>` : ''}
    ${isLocal ? `<button class="sed-btn sed-btn--danger" onclick="deleteSong()">🗑 Radera låt</button>` : ''}
    ${haftCheckboxes ? `<span class="sed-save-note">Ingår i:</span>${haftCheckboxes}` : ''}
    <span class="sed-save-note">${isLocal ? `songs/${escHtml(s._filename || '?')}` : 'Sparning fungerar bara på localhost'}</span>
    <span class="sed-save-error" id="sed-save-error"></span>
  </div>`;

  html += `</div>`;
  return html;
}

async function deleteSong() {
  const s = songs[currentSong];
  if (!s || !s._filename) return;
  const filename = s._filename;

  const ingårI = haftenForSong(haftLists, filename)
    .map(id => haften.find(h => h.id === id)?.namn || id);
  const häftesrad = ingårI.length === 0
    ? 'Den ingår inte i något häfte.'
    : `Den tas bort ur ${ingårI.length === 1 ? '1 häfte' : `${ingårI.length} häften`}: ${ingårI.join(', ')}.`;

  if (!confirm(`Radera låten "${s.title || filename}"?\n\n${häftesrad}\nFilen songs/${filename} raderas och det går inte att ångra i appen.`)) return;

  try {
    await postJson('/delete-song', { filename });

    songEditorMode = false;
    currentSongFile = null;
    await loadSongs(true);
    updateMobileEditorBtn();
    renderSongList();
    renderSong();
    savePrefs();
  } catch (err) {
    console.error('Kunde inte radera låten:', err);
    alert(`Fel vid radering: ${err.message}`);
  }
}

async function setSongHaften() {
  const s = songs[currentSong];
  if (!s || !s._filename) return;
  const valda = [...document.querySelectorAll('.sed-save-bar .sed-haft-check input:checked')].map(i => i.value);
  try {
    const resp = await fetch('/set-song-haften', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: s._filename, haften: valda }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    haftLists = withSongInHaften(haftLists, s._filename, valda);
  } catch (e) {
    alert('Kunde inte uppdatera häften: ' + e.message);
  }
}

function renderEditorSection(s, sec, si, tplNames) {
  let html = `<div class="sed-song-section" data-si="${si}">
    <div class="sed-section-header">
      <input class="sed-input sed-section-label" data-si="${si}" value="${escHtml(sec.label || '')}">
      <button class="sed-btn sed-btn--danger sed-del-section" data-si="${si}">✕ Ta bort</button>
    </div>
    <div class="sed-line-list">`;
  sec.lines.forEach((line, li) => {
    html += renderEditorLine(s, line, si, li, tplNames);
  });
  html += `</div>
    <button class="sed-btn sed-btn--add sed-add-line" data-si="${si}">+ Ny rad</button>
  </div>`;
  return html;
}

function renderEditorLine(s, line, si, li, tplNames) {
  const rawC = line.c || '';
  const isTemplate = rawC.startsWith('@') && s.chordTemplates && tplNames.length > 0;
  const tplKey = isTemplate ? rawC.slice(1) : '';
  const cStr = isTemplate ? (s.chordTemplates[tplKey] || '') : rawC;
  const cMeasures = cStr.split('|');
  const lMeasures = (line.l || '').split('|');
  const origLCount = lMeasures.length;
  const hasMultipleMeasures = cMeasures.length > 1 || lMeasures.length > 1;
  const mismatch = hasMultipleMeasures && origLCount !== cMeasures.length;
  while (lMeasures.length < cMeasures.length) lMeasures.push('');

  let html = `<div class="sed-line-row" data-si="${si}" data-li="${li}">`;

  // Header: mall-väljare + ta bort rad
  html += `<div class="sed-line-header">`;
  if (tplNames.length > 0) {
    html += `<select class="sed-select sed-chord-sel" data-si="${si}" data-li="${li}">`;
    tplNames.forEach(name => {
      html += `<option value="@${escHtml(name)}"${tplKey === name ? ' selected' : ''}>@${escHtml(name)}</option>`;
    });
    html += `<option value="__custom__"${!isTemplate ? ' selected' : ''}>Eget ackord…</option>`;
    html += `</select>`;
  }
  if (mismatch) {
    html += `<span class="sed-mismatch-badge">⚠ ${origLCount} text / ${cMeasures.length} takt</span>`;
    html += `<button class="sed-btn sed-sync-measures" data-si="${si}" data-li="${li}">Synka</button>`;
  }
  html += `<button class="sed-btn sed-btn--danger sed-del-line" data-si="${si}" data-li="${li}">✕ Rad</button>`;
  html += `</div>`;

  // En cell per takt
  html += `<div class="sed-measures-row">`;
  cMeasures.forEach((cPart, mi) => {
    const isPickup = mi === 0 && cPart.trim() === '.';
    html += `<div class="sed-measure-cell${isPickup ? ' sed-measure-cell--pickup' : ''}">`;
    if (isTemplate) {
      html += `<div class="sed-chord-readonly">${isPickup ? '(anakrus)' : (escHtml(cPart) || '—')}</div>`;
    } else {
      const cs = Math.max(6, cPart.length + 2);
      html += `<input class="sed-input sed-chord-measure" data-si="${si}" data-li="${li}" data-mi="${mi}" value="${escHtml(cPart)}" placeholder="ackord" size="${cs}">`;
    }
    const ls = Math.max(6, (lMeasures[mi] || '').length + 2);
    html += `<input class="sed-input sed-lyric-measure" data-si="${si}" data-li="${li}" data-mi="${mi}" value="${escHtml(lMeasures[mi] || '')}" placeholder="text" size="${ls}">`;
    if (!isTemplate && cMeasures.length > 1) {
      html += `<button class="sed-btn sed-btn--danger sed-del-measure" data-si="${si}" data-li="${li}" data-mi="${mi}">✕</button>`;
    }
    html += `</div>`;
  });
  if (!isTemplate) {
    html += `<button class="sed-btn sed-btn--add sed-add-measure" data-si="${si}" data-li="${li}">+ Takt</button>`;
  }
  html += `</div>`; // measures-row

  html += `</div>`; // line-row
  return html;
}

function renderVariantEditor() {
  const s = variantEditorSong;
  if (!s) return '';

  let html = `<div class="variant-editor">`;

  // Header
  html += `<div class="variant-editor-header">
    <h2>Variant av ${escHtml(s._originalFilename ? songs.find(song => song._filename === s._originalFilename)?.title || 'låt' : 'låt')}</h2>
    <button class="variant-editor-back" onclick="closeVariantEditor()">← Tillbaka</button>
  </div>`;

  // Chord Templates Section
  const tplNames = s.chordTemplates ? Object.keys(s.chordTemplates) : [];
  html += `<div class="variant-editor-card">
    <div class="variant-editor-card-title">Ackordmallar</div>
    <div class="variant-tpl-list">`;

  tplNames.forEach(name => {
    const tplStr = s.chordTemplates[name] || '';
    const measures = tplStr.split('|');
    html += `<div class="variant-tpl-row">
      <input class="variant-tpl-name" data-name="${escHtml(name)}" value="${escHtml(name)}" placeholder="mallnamn">
      <span class="variant-colon">:</span>
      <div class="variant-tpl-measures">`;

    measures.forEach((m, mi) => {
      const ms = Math.max(4, m.length + 2);
      html += `<input class="variant-tpl-measure"
        data-name="${escHtml(name)}"
        data-mi="${mi}"
        value="${escHtml(m)}"
        size="${ms}"
        placeholder="ackord">
        <button class="variant-btn variant-btn--add"
          data-name="${escHtml(name)}"
          data-mi="${mi}">+</button>`;
      if (measures.length > 1) {
        html += `<button class="variant-btn variant-btn--danger"
          data-name="${escHtml(name)}"
          data-mi="${mi}">−</button>`;
      }
    });

    html += `</div></div>`;
  });

  html += `</div></div>`;

  // Live Preview Section
  html += `<div class="variant-editor-card">
    <div class="variant-editor-card-title">Förhandsvisning</div>
    <div class="variant-preview">`;

  // Render the variant song using existing renderSong logic
  s.sections.forEach((sec, si) => {
    html += `<div class="variant-section">
      <h3>${escHtml(sec.label)}</h3>`;

    sec.lines.forEach(line => {
      const chords = (line.c || '').startsWith('@')
        ? (s.chordTemplates[(line.c || '').slice(1)] || '')
        : (line.c || '');
      const chordArr = chords.split('|');
      const textParts = (line.l || '').split('|');

      html += `<div class="variant-line">
        <div class="variant-chords">${chordArr.map(c => `<span>${escHtml(c)}</span>`).join('')}</div>
        <div class="variant-text">${textParts.map(t => `<span>${escHtml(t)}</span>`).join('')}</div>
      </div>`;
    });

    html += `</div>`;
  });

  html += `</div></div>`;

  // Macro Tools Section
  html += `<div class="variant-editor-card">
    <div class="variant-editor-card-title">Makro-verktyg</div>
    <div class="variant-macro-buttons">
      <button class="variant-btn variant-macro-btn" onclick="transposeAllChords(1)">▲ Transponera +1</button>
      <button class="variant-btn variant-macro-btn" onclick="transposeAllChords(-1)">▼ Transponera -1</button>
      <button class="variant-btn variant-macro-btn" onclick="extendAllMeasures()">➕ Förläng verser</button>
      <button class="variant-btn variant-macro-btn" onclick="shortenAllMeasures()">➖ Förkorta verser</button>
    </div>
  </div>`;

  // Save Section
  html += `<div class="variant-editor-card">
    <button class="variant-btn variant-btn--primary" onclick="openVariantSaveDialog()">💾 Spara som ny låt</button>
  </div>`;

  html += `</div>`;
  return html;
}

function attachVariantEditorHandlers() {
  document.querySelectorAll('.variant-tpl-list .variant-tpl-measure').forEach(el => {
    el.addEventListener('change', () => {
      updateTemplateMeasure(el.dataset.name, +el.dataset.mi, el.value);
    });
  });
  document.querySelectorAll('.variant-tpl-list .variant-btn--add').forEach(el => {
    el.addEventListener('click', () => {
      addMeasureToTemplate(el.dataset.name, +el.dataset.mi);
    });
  });
  document.querySelectorAll('.variant-tpl-list .variant-btn--danger').forEach(el => {
    el.addEventListener('click', () => {
      removeMeasureFromTemplate(el.dataset.name, +el.dataset.mi);
    });
  });
}

function attachEditorHandlers() {
  const s = songs[currentSong];

  // Metadata
  document.querySelectorAll('.sed-input[data-prop]').forEach(el => {
    el.addEventListener('change', () => { s[el.dataset.prop] = el.value; });
  });

  // Template name rename
  document.querySelectorAll('.sed-tpl-name').forEach(el => {
    el.addEventListener('change', () => {
      const origName = el.dataset.orig;
      const newName = el.value.trim();
      if (!newName || newName === origName) { el.value = origName; return; }
      if (s.chordTemplates[newName] !== undefined) {
        el.value = origName;
        el.style.borderColor = '#f88';
        setTimeout(() => el.style.borderColor = '', 1500);
        return;
      }
      s.chordTemplates[newName] = s.chordTemplates[origName];
      delete s.chordTemplates[origName];
      s.sections.forEach(sec => sec.lines.forEach(line => {
        if (line.c === '@' + origName) line.c = '@' + newName;
      }));
      renderSong();
    });
  });

  // Ackord per takt i mall (live)
  document.querySelectorAll('.sed-tpl-measure').forEach(el => {
    el.addEventListener('input', () => {
      el.size = Math.max(4, el.value.length + 2);
      const name = el.dataset.name;
      if (!s.chordTemplates) return;
      const parts = (s.chordTemplates[name] || '').split('|');
      while (parts.length <= +el.dataset.mi) parts.push('');
      parts[+el.dataset.mi] = el.value;
      s.chordTemplates[name] = parts.join('|');
    });
  });

  // Lägg till takt i mall
  document.querySelectorAll('.sed-add-tpl-measure').forEach(el => {
    el.addEventListener('click', () => {
      const name = el.dataset.name;
      if (s.chordTemplates) s.chordTemplates[name] = (s.chordTemplates[name] || '') + '|';
      renderSong();
    });
  });

  // Ta bort takt från mall
  document.querySelectorAll('.sed-del-tpl-measure').forEach(el => {
    el.addEventListener('click', () => {
      const name = el.dataset.name, mi = +el.dataset.mi;
      if (!s.chordTemplates) return;
      const parts = (s.chordTemplates[name] || '').split('|');
      parts.splice(mi, 1);
      s.chordTemplates[name] = parts.join('|');
      renderSong();
    });
  });

  // Synka textantal till ackordantal
  document.querySelectorAll('.sed-sync-measures').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si, li = +el.dataset.li;
      if (syncLyricsToChords(s.sections[si].lines[li], s)) {
        renderSong();
      }
    });
  });

  // Delete template (expand references inline first)
  document.querySelectorAll('.sed-del-tpl').forEach(el => {
    el.addEventListener('click', () => {
      const name = el.dataset.name;
      const val = s.chordTemplates?.[name] || '';
      s.sections.forEach(sec => sec.lines.forEach(line => {
        if (line.c === '@' + name) line.c = val;
      }));
      if (s.chordTemplates) delete s.chordTemplates[name];
      renderSong();
    });
  });

  // Add template
  document.getElementById('sed-add-tpl')?.addEventListener('click', () => {
    if (!s.chordTemplates) s.chordTemplates = {};
    let newName = 'ny_mall'; let i = 2;
    while (s.chordTemplates[newName] !== undefined) newName = 'ny_mall_' + (i++);
    s.chordTemplates[newName] = '';
    renderSong();
  });

  // Section label
  document.querySelectorAll('.sed-section-label').forEach(el => {
    el.addEventListener('change', () => {
      s.sections[+el.dataset.si].label = el.value || 'Del';
    });
  });

  // Delete section
  document.querySelectorAll('.sed-del-section').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si;
      if (s.sections.length <= 1) return;
      s.sections.splice(si, 1);
      renderSong();
    });
  });

  // Add section
  document.querySelector('.sed-add-section')?.addEventListener('click', () => {
    const tplNames = s.chordTemplates ? Object.keys(s.chordTemplates) : [];
    s.sections.push({ label: 'Ny del', lines: [{ c: tplNames.length ? '@' + tplNames[0] : '', l: '' }] });
    renderSong();
  });

  // Mall-väljare: byt mellan template och eget ackord
  document.querySelectorAll('.sed-chord-sel').forEach(el => {
    el.addEventListener('change', () => {
      const si = +el.dataset.si, li = +el.dataset.li;
      const line = s.sections[si].lines[li];
      if (el.value === '__custom__') {
        const oldKey = (line.c || '').startsWith('@') ? line.c.slice(1) : '';
        line.c = s.chordTemplates?.[oldKey] || '';
      } else {
        const tplKey = el.value.slice(1);
        const tplStr = s.chordTemplates?.[tplKey] || '';
        const tplCount = tplStr.split('|').length;
        const lParts = (line.l || '').split('|');
        while (lParts.length < tplCount) lParts.push('');
        line.l = lParts.slice(0, tplCount).join('|');
        line.c = el.value;
      }
      renderSong();
    });
  });

  // Ackord per takt (eget läge)
  document.querySelectorAll('.sed-chord-measure').forEach(el => {
    el.addEventListener('input', () => {
      el.size = Math.max(6, el.value.length + 2);
      const si = +el.dataset.si, li = +el.dataset.li, mi = +el.dataset.mi;
      const line = s.sections[si].lines[li];
      const parts = (line.c || '').split('|');
      while (parts.length <= mi) parts.push('');
      parts[mi] = el.value;
      line.c = parts.join('|');
    });
  });

  // Text per takt
  document.querySelectorAll('.sed-lyric-measure').forEach(el => {
    el.addEventListener('input', () => {
      el.size = Math.max(6, el.value.length + 2);
      const si = +el.dataset.si, li = +el.dataset.li, mi = +el.dataset.mi;
      const line = s.sections[si].lines[li];
      const parts = (line.l || '').split('|');
      while (parts.length <= mi) parts.push('');
      parts[mi] = el.value;
      line.l = parts.join('|');
    });
  });

  // Lägg till takt
  document.querySelectorAll('.sed-add-measure').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si, li = +el.dataset.li;
      const line = s.sections[si].lines[li];
      line.c = (line.c || '') + '|';
      line.l = (line.l || '') + '|';
      renderSong();
    });
  });

  // Ta bort takt
  document.querySelectorAll('.sed-del-measure').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si, li = +el.dataset.li, mi = +el.dataset.mi;
      const line = s.sections[si].lines[li];
      const cParts = (line.c || '').split('|');
      const lParts = (line.l || '').split('|');
      cParts.splice(mi, 1);
      lParts.splice(mi, 1);
      line.c = cParts.join('|');
      line.l = lParts.join('|');
      renderSong();
    });
  });

  // Delete line
  document.querySelectorAll('.sed-del-line').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si, li = +el.dataset.li;
      if (s.sections[si].lines.length <= 1) return;
      s.sections[si].lines.splice(li, 1);
      renderSong();
    });
  });

  // Add line
  document.querySelectorAll('.sed-add-line').forEach(el => {
    el.addEventListener('click', () => {
      const si = +el.dataset.si;
      const tplNames = s.chordTemplates ? Object.keys(s.chordTemplates) : [];
      s.sections[si].lines.push({ c: tplNames.length ? '@' + tplNames[0] : '', l: '' });
      renderSong();
    });
  });

  // Reparera alla rader i hela låten
  document.getElementById('sed-fix-all-pipes')?.addEventListener('click', () => {
    let fixedCount = 0;
    s.sections.forEach(sec => {
      sec.lines.forEach(line => {
        if (syncLyricsToChords(line, s)) fixedCount++;
      });
    });
    if (fixedCount > 0) renderSong();
  });

  // Clone
  const cloneBtn = document.getElementById('sed-clone-btn');
  if (cloneBtn) {
    cloneBtn.addEventListener('click', () => toggleVariantEditor(songs[currentSong]));
  }

  // Save
  document.querySelector('.sed-save-btn')?.addEventListener('click', saveSongEditorToFile);
}

async function saveSongEditorToFile() {
  if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  const s = songs[currentSong];
  if (!s._filename) return;
  const { _filename, ...exportSong } = s;
  if (exportSong.chordTemplates && Object.keys(exportSong.chordTemplates).length === 0) {
    delete exportSong.chordTemplates;
  }
  const errEl = document.getElementById('sed-save-error');
  try {
    const resp = await fetch('/save-song', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: _filename, content: exportSong })
    });
    if (!resp.ok) throw new Error(await resp.text());
    if (errEl) errEl.textContent = '';
  } catch (e) {
    if (errEl) errEl.textContent = 'Fel: ' + e.message;
    console.error('saveSongEditorToFile:', e);
  }
}

// ─── Expose to HTML onclick handlers ───
Object.assign(window, {
  toggleSidebar, reloadSongs, changeHaft, setSongHaften, changeFontSize, toggleColumns,
  toggleHideChords, transpose, toggleSongEditor, toggleAutoScroll, userToggleAutoScroll,
  changeScrollSpeed, transposeSongData, selectSong, renderSongList, changeSort,
  toggleSettingsSheet, closeSettingsSheet,
  toggleVariantEditor, closeVariantEditor, closeVariantSaveDialog, saveVariantSong,
  transposeAllChords, extendAllMeasures, shortenAllMeasures, openVariantSaveDialog,
  updateTemplateMeasure, addMeasureToTemplate, removeMeasureFromTemplate,
  openHaftManagerDialog, closeHaftManagerDialog, createHaft, saveHaftManager,
  moveHaftSong, removeHaftSong, selectHaftInManager, haftManagerRename, filterHaftPool,
  deleteHaft, deleteSong,
  openUgImportDialog, closeUgImportDialog, parseUgImportPreview, saveUgImportSong,
});

// ─── Service Worker ───
// sw.js gör skipWaiting() + clients.claim(), så en ny version tar över direkt —
// men sidan som redan är öppen kör fortfarande den gamla koden tills den laddas
// om. Utan det här krävdes två omstarter för att se en ny version, och en
// hemskärms-PWA som bara väcks ur bakgrunden letade aldrig efter uppdateringar.
let swReloadPending = false;
let swBusy = 0;   // pågående loadSongs() — se där

// Ladda aldrig om mitt i en synlig auto-scroll, mitt i en låtladdning eller med
// låtredigeraren, varianteditorn eller en dialog öppen (osparade ändringar).
// Anropas igen när något av det tar slut (scheduleSwReload) och när appen göms.
function reloadIfSwPending() {
  if (!swReloadPending || swBusy) return;
  if (songEditorMode || variantEditorMode ||
      document.querySelector('.variant-save-dialog-backdrop')) return;
  if (scrollActive && document.visibilityState === 'visible') return;
  swReloadPending = false;
  location.reload();
}

// Uppskjutet ett varv så att anroparen hinner köra klart sin synkrona kod
// (t.ex. sätta igång loadSongs() efter att en dialog stängts).
function scheduleSwReload() {
  if (swReloadPending) setTimeout(reloadIfSwPending, 0);
}

if ('serviceWorker' in navigator) {
  // Efter en hård omladdning (shift-reload) är controller null fast en SW är
  // aktiv — kolla registreringen så att nästa uppdatering inte tas för en
  // förstagångsinstallation.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.getRegistration()
    .then(r => { if (r?.active) hadController = true; })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Första installationen ska inte trigga en omladdning
    if (!hadController) { hadController = true; return; }
    swReloadPending = true;
    reloadIfSwPending();
  });

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
      else reloadIfSwPending();
    });
  }).catch(err => {
    console.warn('SW registration failed:', err);
  });
}

// ─── Start ───
init();
