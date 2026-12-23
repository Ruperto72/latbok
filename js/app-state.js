// ─── Låtbok — app-state.js ───
// Delat tillstånd. Andra moduler kan inte tilldela om en importerad variabel,
// så allt som ändras under körning ligger som egenskaper på state.

import { SORT_MODES } from './haften.js';

// Column layout modes
export const COL = {
  ONE:   0,  // 1 kolumn
  TWO:   1,  // 2 kolumner
  COUNT: 2,  // antal lägen (för cykling)
};

export const COL_CLASSES = [' columns-1c', ' columns-2c'];

// Speglar brytpunkten i @media (max-width: 768px) i style.css
export const MOBILE_BREAKPOINT = 768;

export const PREFS_KEY = 'latbok-preferences';

export const VALID_TIME_SIGNATURES = ['2/4','3/4','4/4','5/4','6/8','3/8','7/8','12/8'];

export const VALID_DIFFICULTIES = ['Lätt','Medel','Svår'];

export const state = {
  // Songs loaded dynamically from songs/ folder
  songs: [],
  haften: [], // [{ id, namn }] — inklusive __alla lokalt
  haftLists: {}, // { häftes-id: [filnamn] }
  pool: [], // hela låtpoolen (songs/index.json) — inte bara aktivt häfte
  poolMeta: {}, // { filnamn: { title, artist } } — titlar för hela poolen, fylls vid behov
  currentHaftId: null,
  currentSongFile: null,
  haftUrlConsumed: false,
  currentSong: 0,
  transposeSemitones: 0,
  fontSize: 13,
  columnsMode: COL.ONE,
  hideChords: false,
  sidebarHidden: false,
  songEditorMode: false,
  variantEditorMode: false,
  variantEditorSong: null, // Copy of original song being edited
  ugImportParsed: null, // Senaste tolkningsresultatet från UG-importdialogen
  haftManager: null, // { id, namn, filenames } — häftet som redigeras i häftesdialogen
  haftDragIndex: null, // Raden som dras i häftesdialogens låtlista
  haftPoolQuery: '', // Sökfältet i häftesdialogens poolkolumn
  sortMode: 'haft', // 'haft' | 'title' | 'artist' — bara en vy, se haften.js
  storageReady: false,
  scrollLevel: 3, // 1–9, visas i knappen
  scrollActive: false,
  scrollRAF: null,
  scrollLastTime: null,
  scrollPos: 0, // exakt (flyttal) scrollposition
  scrollLastSet: 0, // senast satta värde, för att upptäcka manuell scroll
  wakeLock: null,
  swReloadPending: false,
  loadSeq: 0, // löpnummer för senast startade loadSongs() — äldre svar kastas
  swBusy: 0, // pågående loadSongs() — se där
  songsLoadedAt: 0, // Date.now() vid senaste lyckade loadSongs()
};

// ─── Selektorer ───

export function getCurrentSong() {
  return state.songs[state.currentSong] || null;
}

export function getSongList() {
  return state.songs;
}

export function isSongEditorActive() {
  return state.songEditorMode;
}

// ─── Persistens ───
// Bara inställningar sparas, under samma nyckel som tidigare. Låtdata sparas
// aldrig: låtfilerna hämtas network-first för att ändringar ska nå mobilerna.

export async function loadState() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p.fontSize) state.fontSize = p.fontSize;
      if (p.columnsMode !== undefined) {
        // 2 och 3 är tvåkolumnslägena från den gamla varianten med fyra lägen
        state.columnsMode = (p.columnsMode >= COL.TWO) ? COL.TWO : COL.ONE;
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

export async function saveState() {
  if (!state.storageReady) return;
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({
      fontSize: state.fontSize, columnsMode: state.columnsMode, hideChords: state.hideChords, sidebarHidden: state.sidebarHidden, scrollLevel: state.scrollLevel, sortMode: state.sortMode,
      haftId: state.currentHaftId,
      currentSongFile: getCurrentSong()?._filename || null,
    }));
  } catch (e) {
    console.error('Failed to save prefs:', e);
  }
}

export function getState() { return { ...state }; }
export function updateState(newState) { Object.assign(state, newState); }
