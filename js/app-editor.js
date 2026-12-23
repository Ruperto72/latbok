// ─── Låtbok — app-editor.js ───
// Redigering: låtredigeraren, varianteditorn, häfteshanteraren och importen. Allt som
// sparar till disk kräver den lokala servern (server.py).

import {
  escHtml, fitLyricMeasures, lookupChord, normalizeSpotifyUrl, parseUgImportText, transposeChordName,
} from './chords.js';
import {
  ALL_SONGS_ID, RESERVED_SONG_FILENAMES, haftenForSong, isValidSongFilename, moveInList, sameFileList,
  slugifyHaftId, toggleInHaft, uniqueHaftId, withSongInHaften,
} from './haften.js';
import {
  VALID_DIFFICULTIES, VALID_TIME_SIGNATURES, getCurrentSong, getSongList, saveState, state,
} from './app-state.js';
import {
  closeVariantEditor, loadSongs, reloadSongs, scheduleSwReload, toggleVariantEditor,
} from './app-actions.js';
import {
  haftManagerHtml, renderHaftManagerList, renderHaftManagerPool, renderHaftSelect,
  renderSong, renderSongList,
} from './app-render.js';
import { isLocalHost, showChordPopup, updateMobileEditorBtn } from './app-ui.js';

export function attachChordDiagramListeners() {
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

export function transposeAllChords(semitones) {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates) return;
  Object.keys(state.variantEditorSong.chordTemplates).forEach(tplName => {
    const chords = state.variantEditorSong.chordTemplates[tplName].split('|');
    const transposed = chords.map(chord => {
      if (!chord || chord === '.') return chord;
      return transposeChordName(chord, semitones);
    });
    state.variantEditorSong.chordTemplates[tplName] = transposed.join('|');
  });
  const currentKey = state.variantEditorSong.key || 'C';
  state.variantEditorSong.key = transposeChordName(currentKey, semitones);
  renderSong();
}

// Synkar line.l mot det aktuella antalet takter i chordTemplates för rader
// som refererar en mall (@tplName), så att text och ackord inte hamnar i otakt.
function syncTemplateLines() {
  if (!state.variantEditorSong) return;
  state.variantEditorSong.sections.forEach(sec => {
    sec.lines.forEach(line => {
      if (line.c && line.c.startsWith('@')) syncLyricsToChords(line, state.variantEditorSong);
    });
  });
}

export function extendAllMeasures() {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates) return;
  Object.keys(state.variantEditorSong.chordTemplates).forEach(tplName => {
    const tpl = state.variantEditorSong.chordTemplates[tplName];
    state.variantEditorSong.chordTemplates[tplName] = tpl + '|';
  });
  syncTemplateLines();
  renderSong();
}

export function shortenAllMeasures() {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates) return;
  Object.keys(state.variantEditorSong.chordTemplates).forEach(tplName => {
    const measures = state.variantEditorSong.chordTemplates[tplName].split('|');
    if (measures.length > 1) {
      measures.pop();
      state.variantEditorSong.chordTemplates[tplName] = measures.join('|');
    }
  });
  syncTemplateLines();
  renderSong();
}

export function openVariantSaveDialog() {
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

export function closeVariantSaveDialog() {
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
    throw new Error(RESERVED_SONG_FILENAMES.includes(filename)
      ? `Filnamnet "${filename}" är reserverat — byt titel`
      : `Ogiltigt filnamn "${filename}" — titeln måste innehålla bokstäver a–z eller siffror`);
  }
  // ny: servern svarar 409 i stället för att skriva över en befintlig fil
  await postJson('/save-song', { filename, content: songObj, ny: true });
}

// Filnamnet jämförs med hela poolen — songs innehåller bara det aktiva häftets låtar.
function filenameTaken(filename) {
  return state.pool.includes(filename) || getSongList().some(s => s._filename === filename);
}

export function saveVariantSong() {
  const title = document.getElementById('variantSaveTitle')?.value.trim();
  const artist = document.getElementById('variantSaveArtist')?.value.trim();
  let key = document.getElementById('variantSaveKey')?.value.trim();

  // Validation
  if (!title) {
    alert('Du måste ange en titel.');
    return;
  }

  if (!state.variantEditorSong) {
    alert('Ingen variant att spara.');
    return;
  }

  // Validate key
  if (key && !lookupChord(key)) {
    key = 'C';
  }

  const filename = filenameFromTitle(title);

  if (filenameTaken(filename)) {
    alert(`Det finns redan en låt med filnamnet ${filename}. Byt titel.`);
    return;
  }

  // Prepare the new song object
  const newSong = {
    title: title,
    artist: artist || 'Okänd',
    key: key || state.variantEditorSong.key || 'C',
    timeSignature: state.variantEditorSong.timeSignature || '4/4',
    difficulty: state.variantEditorSong.difficulty || 'Lätt',
    sections: state.variantEditorSong.sections || [],
    chordTemplates: state.variantEditorSong.chordTemplates || {},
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
  const saknade = state.pool.filter(f => !state.poolMeta[f]);
  if (saknade.length === 0) return;
  await Promise.all(saknade.map(async (filename) => {
    try {
      const resp = await fetch(`songs/${filename}`);
      if (!resp.ok) return;
      const song = await resp.json();
      state.poolMeta[filename] = { title: song.title, artist: song.artist };
    } catch (e) {
      console.warn(`Could not load songs/${filename}:`, e);
    }
  }));
}

export function poolSongMeta(filename) {
  const m = state.poolMeta[filename] || {};
  return { filename, title: m.title || filename, artist: m.artist || '' };
}

export function redigerbaraHaften() {
  return state.haften.filter(h => h.id !== ALL_SONGS_ID);
}

function haftManagerLoad(id) {
  const h = redigerbaraHaften().find(x => x.id === id);
  if (!h) {
    state.haftManager = null;
    return;
  }
  const filenames = [...(state.haftLists[h.id] || [])];
  state.haftManager = { id: h.id, namn: h.namn, filenames, sparatNamn: h.namn, sparadeFiler: [...filenames] };
}

function haftManagerDirty() {
  if (!state.haftManager) return false;
  return state.haftManager.namn.trim() !== state.haftManager.sparatNamn
    || !sameFileList(state.haftManager.filenames, state.haftManager.sparadeFiler);
}

export async function openHaftManagerDialog() {
  // Kräver backend (POST /save-haft) och finns bara lokalt.
  if (!isLocalHost()) return;
  destroyHaftManagerDialog();   // stapla inte dialoger om knappen trycks två gånger

  const valbara = redigerbaraHaften();
  haftManagerLoad(valbara.some(h => h.id === state.currentHaftId) ? state.currentHaftId : valbara[0]?.id);
  state.haftDragIndex = null;
  state.haftPoolQuery = '';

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
  document.getElementById(state.haftManager ? 'haftManagerName' : 'haftManagerNewName')?.focus();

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

export function closeHaftManagerDialog() {
  if (haftManagerDirty() && !confirm('Häftet har osparade ändringar som går förlorade. Stänga ändå?')) return;
  destroyHaftManagerDialog();
}

function destroyHaftManagerDialog() {
  const backdrop = document.getElementById('haftManagerBackdrop');
  if (backdrop) {
    if (backdrop._escapeListener) document.removeEventListener('keydown', backdrop._escapeListener);
    backdrop.remove();
  }
  state.haftManager = null;
  state.haftDragIndex = null;
  state.haftPoolQuery = '';
  scheduleSwReload();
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
export function refreshHaftManager() {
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

export function syncHaftManagerPoolChecks() {
  if (!state.haftManager) return;
  document.querySelectorAll('#haftManagerPool .haft-manager-pool-item').forEach(row => {
    const ingår = state.haftManager.filenames.includes(row.dataset.file);
    row.classList.toggle('is-in', ingår);
    row.querySelector('input').checked = ingår;
  });
}

export function toggleHaftSong(filename, skaIngå) {
  if (!state.haftManager) return;
  state.haftManager.filenames = toggleInHaft(state.haftManager.filenames, filename, skaIngå);
  refreshHaftManager();
}

export function moveHaftSong(index, delta) {
  if (!state.haftManager) return;
  state.haftManager.filenames = moveInList(state.haftManager.filenames, index, index + delta);
  refreshHaftManager();
}

export function removeHaftSong(index) {
  if (!state.haftManager) return;
  state.haftManager.filenames = state.haftManager.filenames.filter((_, i) => i !== index);
  refreshHaftManager();
}

export function haftManagerRename(namn) {
  if (!state.haftManager) return;
  state.haftManager.namn = namn;
  updateHaftManagerDirty();
}

export function filterHaftPool(query) {
  state.haftPoolQuery = query;
  renderHaftManagerPool();
}

export function selectHaftInManager(id) {
  if (!state.haftManager || id === state.haftManager.id) return;
  if (haftManagerDirty() && !confirm(`"${state.haftManager.sparatNamn}" har osparade ändringar som går förlorade. Byta häfte ändå?`)) {
    const sel = document.getElementById('haftManagerSelect');
    if (sel) sel.value = state.haftManager.id;
    return;
  }
  haftManagerLoad(id);
  state.haftPoolQuery = '';
  redrawHaftManager();
}

export async function createHaft() {
  const namn = document.getElementById('haftManagerNewName')?.value.trim();
  if (!namn) {
    alert('Ge häftet ett namn.');
    return;
  }
  if (haftManagerDirty() && !confirm(`"${state.haftManager.sparatNamn}" har osparade ändringar som går förlorade. Skapa det nya häftet ändå?`)) return;

  const id = uniqueHaftId(slugifyHaftId(namn), state.haften.map(h => h.id));
  try {
    await saveHaftToBackend(id, namn, []);
    // Nya häften hamnar sist i songs/haften/index.json — men före pseudo-häftet __alla.
    const allaIdx = state.haften.findIndex(h => h.id === ALL_SONGS_ID);
    state.haften.splice(allaIdx === -1 ? state.haften.length : allaIdx, 0, { id, namn });
    state.haftLists[id] = [];
    renderHaftSelect();
    haftManagerLoad(id);
    state.haftPoolQuery = '';
    redrawHaftManager();
  } catch (err) {
    console.error('Kunde inte skapa häfte:', err);
    alert(`Fel vid sparning: ${err.message}`);
  }
}

export async function deleteHaft() {
  if (!state.haftManager) return;
  const { id, sparatNamn, sparadeFiler } = state.haftManager;
  const antal = sparadeFiler.length;
  const medLatar = antal === 1 ? 'med 1 låt' : `med ${antal} låtar`;
  if (!confirm(`Radera häftet "${sparatNamn}" ${medLatar}? Låtarna ligger kvar i låtpoolen.`)) return;

  try {
    await postJson('/delete-haft', { id });

    // loadSongs() bygger om haften och haftLists från disk och låter
    // resolveHaftId() peka ut ett nytt aktivt häfte när det raderade var det.
    if (state.currentHaftId === id) state.currentHaftId = null;
    await loadSongs(true);
    updateMobileEditorBtn();
    renderSongList();
    renderSong();
    saveState();

    haftManagerLoad(redigerbaraHaften()[0]?.id);
    state.haftPoolQuery = '';
    redrawHaftManager();
    await refreshHaftManagerPoolMeta();
  } catch (err) {
    console.error('Kunde inte radera häftet:', err);
    alert(`Fel vid radering: ${err.message}`);
  }
}

export async function saveHaftManager() {
  if (!state.haftManager) return;
  const namn = state.haftManager.namn.trim();
  if (!namn) {
    alert('Häftet måste ha ett namn.');
    return;
  }
  const btn = document.getElementById('haftManagerSaveBtn');
  if (btn) btn.disabled = true;
  const sparatId = state.haftManager.id;
  try {
    await saveHaftToBackend(sparatId, namn, state.haftManager.filenames);

    state.haftLists[sparatId] = [...state.haftManager.filenames];
    const post = state.haften.find(h => h.id === sparatId);
    if (post) post.namn = namn;
    Object.assign(state.haftManager, { namn, sparatNamn: namn, sparadeFiler: [...state.haftManager.filenames] });
    renderHaftSelect();
    redrawHaftManager();

    if (sparatId === state.currentHaftId) {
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

export function openUgImportDialog() {
  // Importen kräver backend (POST /save-song) och finns bara lokalt.
  if (!isLocalHost()) return;

  state.ugImportParsed = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'variant-save-dialog-backdrop ug-import-dialog-backdrop';
  backdrop.id = 'ugImportDialogBackdrop';

  const dialog = document.createElement('div');
  dialog.className = 'variant-save-dialog ug-import-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-label', 'Importera låt från urklipp');

  const haftVal = state.haften.filter(h => h.id !== ALL_SONGS_ID).map(h =>
    `<label class="sed-haft-check"><input type="checkbox" class="ug-haft-check" value="${escHtml(h.id)}"${h.id === state.currentHaftId ? ' checked' : ''}> ${escHtml(h.namn)}</label>`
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

export function closeUgImportDialog() {
  const backdrop = document.getElementById('ugImportDialogBackdrop');
  if (backdrop) {
    if (backdrop._escapeListener) document.removeEventListener('keydown', backdrop._escapeListener);
    backdrop.remove();
  }
  state.ugImportParsed = null;
  scheduleSwReload();
}

export function parseUgImportPreview() {
  const textEl = document.getElementById('ugImportText');
  const previewEl = document.getElementById('ugImportPreview');
  if (!textEl || !previewEl) return;

  const parsed = parseUgImportText(textEl.value);
  state.ugImportParsed = parsed;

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
  if (!state.ugImportParsed || !state.ugImportParsed.sections.length) {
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
    sections: state.ugImportParsed.sections.map(s => ({ label: s.label, lines: s.lines.map(l => ({ c: l.c, l: l.l })) })),
  };
}

export async function saveUgImportSong() {
  if (!isLocalHost()) {
    alert('Importen fungerar bara på localhost.');
    return;
  }
  const song = buildUgImportSong();
  if (!song) return;

  const filename = filenameFromTitle(song.title);
  if (filenameTaken(filename)) {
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

export function addMeasureToTemplate(tplName, afterIndex) {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates[tplName]) return;

  const measures = state.variantEditorSong.chordTemplates[tplName].split('|');
  measures.splice(afterIndex + 1, 0, '');
  state.variantEditorSong.chordTemplates[tplName] = measures.join('|');

  renderSong();
}

export function removeMeasureFromTemplate(tplName, index) {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates[tplName]) return;

  const measures = state.variantEditorSong.chordTemplates[tplName].split('|');
  if (measures.length > 1) {
    measures.splice(index, 1);
    state.variantEditorSong.chordTemplates[tplName] = measures.join('|');
  }

  renderSong();
}

export function updateTemplateMeasure(tplName, index, newChord) {
  if (!state.variantEditorSong || !state.variantEditorSong.chordTemplates[tplName]) return;

  const measures = state.variantEditorSong.chordTemplates[tplName].split('|');
  measures[index] = newChord;
  state.variantEditorSong.chordTemplates[tplName] = measures.join('|');

  renderSong();
}

export function transposeSongData(semitones) {
  const s = getCurrentSong();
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
  if ((line.l || '').split('|').length === cCount) return false;
  line.l = fitLyricMeasures(line.l, cCount);
  return true;
}

export function validateSong(s) {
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

export function validateChordString(chordStr) {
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

export async function deleteSong() {
  const s = getCurrentSong();
  if (!s || !s._filename) return;
  const filename = s._filename;

  const ingårI = haftenForSong(state.haftLists, filename)
    .map(id => state.haften.find(h => h.id === id)?.namn || id);
  const häftesrad = ingårI.length === 0
    ? 'Den ingår inte i något häfte.'
    : `Den tas bort ur ${ingårI.length === 1 ? '1 häfte' : `${ingårI.length} häften`}: ${ingårI.join(', ')}.`;

  if (!confirm(`Radera låten "${s.title || filename}"?\n\n${häftesrad}\nFilen songs/${filename} raderas och det går inte att ångra i appen.`)) return;

  try {
    await postJson('/delete-song', { filename });

    state.songEditorMode = false;
    state.currentSongFile = null;
    await loadSongs(true);
    updateMobileEditorBtn();
    renderSongList();
    renderSong();
    saveState();
  } catch (err) {
    console.error('Kunde inte radera låten:', err);
    alert(`Fel vid radering: ${err.message}`);
  }
}

export async function setSongHaften() {
  const s = getCurrentSong();
  if (!s || !s._filename) return;
  const valda = [...document.querySelectorAll('.sed-save-bar .sed-haft-check input:checked')].map(i => i.value);
  try {
    const resp = await fetch('/set-song-haften', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: s._filename, haften: valda }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    state.haftLists = withSongInHaften(state.haftLists, s._filename, valda);
  } catch (e) {
    alert('Kunde inte uppdatera häften: ' + e.message);
  }
}

export function attachVariantEditorHandlers() {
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

// Tomt fält tar bort nyckeln ur låtfilen. En länk som inte känns igen behålls
// som den skrevs, så att den kan rättas, men flaggas.
function setSpotifyUrl(s, el) {
  const raw = el.value.trim();
  const url = normalizeSpotifyUrl(raw);
  if (raw) s.spotifyUrl = url || raw;
  else delete s.spotifyUrl;
  el.value = s.spotifyUrl || '';
  document.getElementById('sed-spotify-warn').hidden = !raw || !!url;
}

export function attachEditorHandlers() {
  const s = getCurrentSong();

  // Metadata
  document.querySelectorAll('.sed-input[data-prop]').forEach(el => {
    el.addEventListener('change', () => {
      if (el.dataset.prop === 'spotifyUrl') setSpotifyUrl(s, el);
      else s[el.dataset.prop] = el.value;
    });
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
        line.l = fitLyricMeasures(line.l, tplCount);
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
    cloneBtn.addEventListener('click', () => toggleVariantEditor(getCurrentSong()));
  }

  // Save
  document.querySelector('.sed-save-btn')?.addEventListener('click', saveSongEditorToFile);
}

async function saveSongEditorToFile() {
  if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  const s = getCurrentSong();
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
