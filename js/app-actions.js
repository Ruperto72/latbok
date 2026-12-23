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
//
// Svarar 'ok', 'fel' (tillståndet är orört) eller 'inaktuell' (en nyare laddning
// har startat, eller en redigerare öppnats under en bakgrundsladdning).
export async function loadSongs(bustCache = false, { bakgrund = false } = {}) {
  state.swBusy++;
  try {
    return await loadSongsImpl(bustCache, bakgrund);
  } finally {
    state.swBusy--;
    scheduleSwReload();
  }
}

// no-cache: fråga alltid servern (ett billigt 304 om filen är oförändrad). Annars
// svarar HTTP-cachen i upp till 10 min (GitHub Pages max-age=600) med gammal data,
// även genom service workerns network-first, som skickar vidare samma cache-läge.
const fetchFresh = url => fetch(url, { cache: 'no-cache' });

// null om filen inte finns (404). Kastar vid alla andra fel, så att ett tillfälligt
// serverfel inte tas för att filen är borttagen.
async function fetchJson(url) {
  const resp = await fetchFresh(url);
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`HTTP ${resp.status} för ${url}`);
  return resp.json();
}

async function loadSongsImpl(bustCache, bakgrund) {
  const seq = ++state.loadSeq;
  const qs = bustCache ? `?t=${Date.now()}` : '';
  try {
    // Poolen och häftesregistret beror inte på varandra — hämtas parallellt så att
    // låtfilerna kan börja laddas en nätverksrunda tidigare.
    const poolPromise = fetchJson(`songs/index.json${qs}`);

    const haftenPromise = (async () => {
      let definierade;
      try {
        definierade = parseHaftenIndex(await fetchJson(`songs/haften/index.json${qs}`));
      } catch (e) {
        // Behåll häftena vi redan har (inga alls vid första laddningen)
        console.warn('Kunde inte ladda häftesregistret:', e);
        return { haften: state.haften, lists: state.haftLists };
      }
      const lists = {};
      await Promise.all(definierade.map(async (h) => {
        try {
          const lista = await fetchJson(`songs/haften/${h.id}.json${qs}`);
          lists[h.id] = Array.isArray(lista) ? lista : [];
        } catch (e) {
          console.warn(`Kunde inte ladda häftet ${h.id}:`, e);
          lists[h.id] = state.haftLists[h.id] || [];
        }
      }));
      const haften = definierade.length > 0
        ? [...definierade, { id: ALL_SONGS_ID, namn: 'Alla låtar' }]
        : definierade;
      return { haften, lists };
    })();

    const [poolRaw, { haften, lists }] = await Promise.all([poolPromise, haftenPromise]);
    const pool = Array.isArray(poolRaw) ? poolRaw : [];

    // Utan häften visas hela poolen. Ett sparat häftesval behålls ändå, så att det
    // gäller igen när häftesregistret går att läsa.
    const urlId = state.haftUrlConsumed ? null : new URLSearchParams(location.search).get('haft');
    const haftId = haften.length > 0
      ? resolveHaftId(haften, urlId, state.currentHaftId)
      : state.currentHaftId;
    const files = haften.length > 0 && haftId !== ALL_SONGS_ID ? lists[haftId] || [] : pool;

    const loaded = await Promise.all(
      files.map(async (filename) => {
        try {
          const song = await fetchJson(`songs/${filename}${qs}`);
          if (song) song._filename = filename;
          return song;
        } catch (e) {
          console.warn(`Could not load songs/${filename}:`, e);
          return getSongList().find(s => s._filename === filename) || null;
        }
      })
    );

    // Hit men inte längre: allt tillstånd sätts på en gång nedan, utan await emellan.
    // Annars kan en långsam bakgrundsladdning skriva över ett häftesbyte som hunnit
    // före, och då pekar låtlistans index på fel låtar.
    if (seq !== state.loadSeq) return 'inaktuell';
    if (bakgrund && (isSongEditorActive() || state.variantEditorMode)) return 'inaktuell';

    state.pool = pool;
    if (bustCache) state.poolMeta = {};
    state.haften = haften;
    state.haftLists = lists;
    state.haftUrlConsumed = true;
    state.currentHaftId = haftId;

    state.songs = loaded.filter(s => s !== null);
    for (const s of getSongList()) state.poolMeta[s._filename] = { title: s.title, artist: s.artist };

    const idx = getSongList().findIndex(s => s._filename === state.currentSongFile);
    state.currentSong = idx !== -1 ? idx : 0;
    state.currentSongFile = getCurrentSong()?._filename || null;

    state.songsLoadedAt = Date.now();
    renderHaftSelect();

    const subtitle = document.querySelector('.sidebar-header p');
    if (subtitle) subtitle.textContent = `${getSongList().length} låtar — ackord & text`;
    return 'ok';

  } catch (e) {
    console.error('Failed to load song index:', e);
    return seq === state.loadSeq ? 'fel' : 'inaktuell';
  }
}

export async function changeHaft(id) {
  if (id === state.currentHaftId) return;
  if (state.scrollActive) toggleAutoScroll();
  state.songEditorMode = false;
  state.variantEditorMode = false;
  state.variantEditorSong = null;
  state.transposeSemitones = 0;
  const förra = { currentHaftId: state.currentHaftId, currentSongFile: state.currentSongFile };
  state.currentHaftId = id;
  state.currentSongFile = null;
  const resultat = await loadSongs(true);
  if (resultat === 'inaktuell') return;   // den nyare laddningen ritar
  if (resultat === 'fel') {
    Object.assign(state, förra);
    renderHaftSelect();
  }
  updateMobileEditorBtn();
  renderSongList();
  renderSong();
  if (resultat === 'ok') window.scrollTo(0, 0);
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
  if (await loadSongs(false, { bakgrund: true }) !== 'ok') return;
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
  window.scrollTo(0, 0);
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
