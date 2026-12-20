// ─── Låtbok — app-actions.js ───
// Tillståndsändringar: låtladdning, häftesbyte, val av låt, visningsinställningar och prefs.

import { ALL_SONGS_ID, SORT_MODES, parseHaftenIndex, resolveHaftId } from './haften.js';
import { COL, PREFS_KEY, state } from './app-state.js';
import { toggleAutoScroll } from './app-auto-scroll.js';
import { renderHaftSelect, renderSong, renderSongList } from './app-render.js';
import {
  closeMobileSidebar, closeSettingsSheet, currentSongQuery, setSongItemActive,
  updateMobileChordsBtn, updateMobileColBtn, updateMobileEditorBtn,
} from './app-ui.js';

// Omladdning vid ny version får inte slå till mitt i en låtladdning — anroparen
// (t.ex. changeHaft) har ofta kvar att spara sitt tillstånd efter await.
export async function loadSongs(bustCache = false) {
  state.swBusy++;
  try {
    return await loadSongsImpl(bustCache);
  } finally {
    state.swBusy--;
    scheduleSwReload();
  }
}

async function loadSongsImpl(bustCache = false) {
  const qs = bustCache ? `?t=${Date.now()}` : '';
  try {
    const poolResp = await fetch(`songs/index.json${qs}`).catch(() => null);
    const poolFiles = poolResp && poolResp.ok ? await poolResp.json() : [];
    state.pool = Array.isArray(poolFiles) ? poolFiles : [];
    if (bustCache) state.poolMeta = {};

    const haftenResp = await fetch(`songs/haften/index.json${qs}`).catch(() => null);
    const haftenRaw = haftenResp && haftenResp.ok ? await haftenResp.json().catch(() => null) : null;
    const definierade = parseHaftenIndex(haftenRaw);

    state.haftLists = {};
    await Promise.all(definierade.map(async (h) => {
      const resp = await fetch(`songs/haften/${h.id}.json${qs}`).catch(() => null);
      const lista = resp && resp.ok ? await resp.json().catch(() => null) : null;
      state.haftLists[h.id] = Array.isArray(lista) ? lista : [];
    }));

    state.haften = definierade.length > 0
      ? [...definierade, { id: ALL_SONGS_ID, namn: 'Alla låtar' }]
      : definierade;

    const urlId = state.haftUrlConsumed ? null : new URLSearchParams(location.search).get('haft');
    state.haftUrlConsumed = true;
    state.currentHaftId = resolveHaftId(state.haften, urlId, state.currentHaftId);

    // Utan häften (saknad eller trasig index.json) visas hela poolen.
    const files = state.currentHaftId && state.currentHaftId !== ALL_SONGS_ID
      ? state.haftLists[state.currentHaftId] || []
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

    state.songs = loaded.filter(s => s !== null);
    for (const s of state.songs) state.poolMeta[s._filename] = { title: s.title, artist: s.artist };

    const idx = state.songs.findIndex(s => s._filename === state.currentSongFile);
    state.currentSong = idx !== -1 ? idx : 0;
    state.currentSongFile = state.songs[state.currentSong]?._filename || null;

    renderHaftSelect();

    const subtitle = document.querySelector('.sidebar-header p');
    if (subtitle) subtitle.textContent = `${state.songs.length} låtar — ackord & text`;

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

export async function changeHaft(id) {
  if (id === state.currentHaftId) return;
  if (state.scrollActive) toggleAutoScroll();
  state.songEditorMode = false;
  state.variantEditorMode = false;
  state.variantEditorSong = null;
  state.transposeSemitones = 0;
  state.currentHaftId = id;
  state.currentSongFile = null;
  await loadSongs(true);
  updateMobileEditorBtn();
  renderSongList();
  renderSong();
  savePrefs();
}

export async function loadFromStorage() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p.fontSize) state.fontSize = p.fontSize;
      if (p.columnsMode !== undefined) {
        // Mappa tidigare 4-läges värden (0=1smal,1=1bred,2=2smal,3=2bred) till nya 2-läges
        state.columnsMode = (p.columnsMode >= 2) ? COL.TWO : COL.ONE;
      }
      else if (p.twoColumns !== undefined) state.columnsMode = p.twoColumns ? COL.TWO : COL.ONE;
      if (p.hideChords !== undefined) state.hideChords = p.hideChords;
      if (p.sidebarHidden !== undefined) state.sidebarHidden = p.sidebarHidden;
      if (p.scrollLevel !== undefined) state.scrollLevel = p.scrollLevel;
      if (SORT_MODES.includes(p.sortMode)) state.sortMode = p.sortMode;
      if (p.haftId) state.currentHaftId = p.haftId;
      if (p.currentSongFile) state.currentSongFile = p.currentSongFile;
    }
  } catch (e) {}
  state.storageReady = true;
}

export async function savePrefs() {
  if (!state.storageReady) return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      fontSize: state.fontSize, columnsMode: state.columnsMode, hideChords: state.hideChords, sidebarHidden: state.sidebarHidden, scrollLevel: state.scrollLevel, sortMode: state.sortMode,
      haftId: state.currentHaftId,
      currentSongFile: state.songs[state.currentSong]?._filename || null,
    }));
  } catch (e) {
    console.error('Failed to save prefs:', e);
  }
}

export function changeSort(mode) {
  if (!SORT_MODES.includes(mode)) return;
  state.sortMode = mode;
  savePrefs();
  renderSongList(currentSongQuery());
}

export async function reloadSongs() {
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

export function selectSong(idx) {
  if (state.scrollActive) toggleAutoScroll();
  if (state.songEditorMode) { state.songEditorMode = false; updateMobileEditorBtn(); }
  state.currentSong = idx;
  state.currentSongFile = state.songs[idx]?._filename || null;
  state.transposeSemitones = 0;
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

export function transpose(dir) {
  state.transposeSemitones = ((state.transposeSemitones + dir) + 12) % 12;
  renderSong();
}

export function changeFontSize(dir) {
  state.fontSize = Math.max(9, Math.min(20, state.fontSize + dir));
  const mfl = document.getElementById('mobileFontLabel');
  if (mfl) mfl.textContent = state.fontSize;
  renderSong();
  savePrefs();
}

export function toggleColumns() {
  state.columnsMode = (state.columnsMode + 1) % COL.COUNT;
  updateMobileColBtn();
  renderSong();
  savePrefs();
}

export function toggleHideChords() {
  state.hideChords = !state.hideChords;
  updateMobileChordsBtn();
  renderSong();
  savePrefs();
}

export function toggleSongEditor() {
  state.songEditorMode = !state.songEditorMode;
  if (state.songEditorMode && state.scrollActive) toggleAutoScroll();
  updateMobileEditorBtn();
  renderSong();
  if (!state.songEditorMode) scheduleSwReload();
}

export function toggleVariantEditor(song) {
  if (!song) return;
  state.variantEditorMode = true;
  // Create a deep copy of the song
  state.variantEditorSong = JSON.parse(JSON.stringify(song));
  // Modify title to indicate it's a variant
  state.variantEditorSong.title = (song.title || '') + ' (variant)';
  state.variantEditorSong._originalFilename = song._filename;
  renderSong();
}

export function closeVariantEditor() {
  state.variantEditorMode = false;
  state.variantEditorSong = null;
  renderSong();
  scheduleSwReload();
}

// sw.js gör skipWaiting() + clients.claim(), så en ny version tar över direkt —
// men sidan som redan är öppen kör fortfarande den gamla koden tills den laddas
// om. Utan det här krävdes två omstarter för att se en ny version, och en
// hemskärms-PWA som bara väcks ur bakgrunden letade aldrig efter uppdateringar.
// Ladda aldrig om mitt i en synlig auto-scroll, mitt i en låtladdning eller med
// låtredigeraren, varianteditorn eller en dialog öppen (osparade ändringar).
// Anropas igen när något av det tar slut (scheduleSwReload) och när appen göms.
export function reloadIfSwPending() {
  if (!state.swReloadPending || state.swBusy) return;
  if (state.songEditorMode || state.variantEditorMode ||
      document.querySelector('.variant-save-dialog-backdrop')) return;
  if (state.scrollActive && document.visibilityState === 'visible') return;
  state.swReloadPending = false;
  location.reload();
}

// Uppskjutet ett varv så att anroparen hinner köra klart sin synkrona kod
// (t.ex. sätta igång loadSongs() efter att en dialog stängts).
export function scheduleSwReload() {
  if (state.swReloadPending) setTimeout(reloadIfSwPending, 0);
}
