// ─── Låtbok — app-state.js ───
// Delat tillstånd. Andra moduler kan inte tilldela om en importerad variabel,
// så allt som ändras under körning ligger som egenskaper på state.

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
  swBusy: 0, // pågående loadSongs() — se där
};

export function getState() { return { ...state }; }
export function updateState(newState) { Object.assign(state, newState); }
