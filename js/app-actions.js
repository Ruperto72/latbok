// ─── Låtbok — app-actions.js ───
// Tillståndsändringar: låtladdning, häftesbyte, val av låt, visningsinställningar och prefs.

import { ALL_SONGS_ID, SORT_MODES, parseHaftenIndex, resolveHaftId } from './haften.js';
import {
  COL, getCurrentSong, getSongList, isSongEditorActive, saveState, state,
} from './app-state.js';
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

// no-cache: fråga alltid servern (ett billigt 304 om filen är oförändrad). Annars
// svarar HTTP-cachen i upp till 10 min (GitHub Pages max-age=600) med gammal data,
// även genom service workerns network-first, som skickar vidare samma cache-läge.
const fetchFresh = url => fetch(url, { cache: 'no-cache' });

async function loadSongsImpl(bustCache = false) {
  const qs = bustCache ? `?t=${Date.now()}` : '';
  try {
    // Poolen och häftesregistret beror inte på varandra — hämtas parallellt så att
    // låtfilerna kan börja laddas en nätverksrunda tidigare. Tillståndet sätts
    // först när båda är klara, så ett trasigt index.json lämnar det orört.
    const poolPromise = (async () => {
      const resp = await fetchFresh(`songs/index.json${qs}`).catch(() => null);
      return resp && resp.ok ? await resp.json() : [];
    })();

    const haftenPromise = (async () => {
      const resp = await fetchFresh(`songs/haften/index.json${qs}`).catch(() => null);
      const raw = resp && resp.ok ? await resp.json().catch(() => null) : null;
      const definierade = parseHaftenIndex(raw);
      const lists = {};
      await Promise.all(definierade.map(async (h) => {
        const r = await fetchFresh(`songs/haften/${h.id}.json${qs}`).catch(() => null);
        const lista = r && r.ok ? await r.json().catch(() => null) : null;
        lists[h.id] = Array.isArray(lista) ? lista : [];
      }));
      return { definierade, lists };
    })();

    const [poolFiles, { definierade, lists }] = await Promise.all([poolPromise, haftenPromise]);

    state.pool = Array.isArray(poolFiles) ? poolFiles : [];
    if (bustCache) state.poolMeta = {};
    state.haftLists = lists;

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
          const resp = await fetchFresh(`songs/${filename}${qs}`);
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
    for (const s of getSongList()) state.poolMeta[s._filename] = { title: s.title, artist: s.artist };

    const idx = getSongList().findIndex(s => s._filename === state.currentSongFile);
    state.currentSong = idx !== -1 ? idx : 0;
    state.currentSongFile = getCurrentSong()?._filename || null;

    state.songsLoadedAt = Date.now();
    renderHaftSelect();

    const subtitle = document.querySelector('.sidebar-header p');
    if (subtitle) subtitle.textContent = `${getSongList().length} låtar — ackord & text`;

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
  saveState();
}

export function changeSort(mode) {
  if (!SORT_MODES.includes(mode)) return;
  state.sortMode = mode;
  saveState();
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

// En PWA som öppnas från hemskärmen väcks oftast ur bakgrunden i stället för att
// starta om, så init() — och därmed loadSongs() — körs inte. Anropas när appen
// blir synlig igen; ritar bara om om något faktiskt ändrats.
const SONG_REFRESH_INTERVAL_MS = 60_000;

export async function refreshSongsInBackground() {
  if (Date.now() - state.songsLoadedAt < SONG_REFRESH_INTERVAL_MS) return;
  if (!navigator.onLine || state.swBusy) return;
  if (isSongEditorActive() || state.variantEditorMode) return;

  const signature = () => JSON.stringify([state.haften, state.songs]);
  const before = signature();
  await loadSongs();
  if (signature() === before) return;

  renderSongList(currentSongQuery());
  if (!state.scrollActive) renderSong();
}

export function selectSong(idx) {
  if (state.scrollActive) toggleAutoScroll();
  if (isSongEditorActive()) { state.songEditorMode = false; updateMobileEditorBtn(); }
  state.currentSong = idx;
  state.currentSongFile = getSongList()[idx]?._filename || null;
  state.transposeSemitones = 0;
  // Listan är sorterad/filtrerad, så DOM-positionen är inte songs-indexet.
  document.querySelectorAll('.song-item').forEach(el => {
    setSongItemActive(el, Number(el.dataset.index) === idx);
  });
  renderSong();
  saveState();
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
  saveState();
}

export function toggleColumns() {
  state.columnsMode = (state.columnsMode + 1) % COL.COUNT;
  updateMobileColBtn();
  renderSong();
  saveState();
}

export function toggleHideChords() {
  state.hideChords = !state.hideChords;
  updateMobileChordsBtn();
  renderSong();
  saveState();
}

export function toggleSongEditor() {
  state.songEditorMode = !isSongEditorActive();
  if (isSongEditorActive() && state.scrollActive) toggleAutoScroll();
  updateMobileEditorBtn();
  renderSong();
  if (!isSongEditorActive()) scheduleSwReload();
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
  if (isSongEditorActive() || state.variantEditorMode ||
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
