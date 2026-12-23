// ─── Låtbok — app-main.js ───
// Startpunkt: init(), globala händelser, window-exporter för onclick och service workern.

import { escHtml } from './chords.js';
import { getSongList, isSongEditorActive, loadState, saveState, state } from './app-state.js';
import {
  changeFontSize, changeHaft, changeSort, closeVariantEditor, loadSongs,
  refreshSongsInBackground, reloadIfSwPending, reloadSongs, selectSong, toggleColumns, toggleHideChords, toggleSongEditor,
  toggleVariantEditor, transpose,
} from './app-actions.js';
import { changeScrollSpeed, toggleAutoScroll, userToggleAutoScroll } from './app-auto-scroll.js';
import {
  addMeasureToTemplate, closeHaftManagerDialog, closeUgImportDialog,
  closeVariantSaveDialog, createHaft, deleteHaft, deleteSong, extendAllMeasures,
  filterHaftPool, haftManagerRename, moveHaftSong, openHaftManagerDialog,
  openUgImportDialog, openVariantSaveDialog, parseUgImportPreview, removeHaftSong,
  removeMeasureFromTemplate, saveHaftManager, saveUgImportSong, saveVariantSong,
  selectHaftInManager, setSongHaften, shortenAllMeasures, transposeAllChords,
  transposeSongData, updateTemplateMeasure,
} from './app-editor.js';
import { renderSong, renderSongList } from './app-render.js';
import {
  alignMeasureColumns, closeSettingsSheet, requestWakeLock, toggleSettingsSheet,
  toggleSidebar, updateMobileChordsBtn, updateMobileColBtn, updateMobileEditorBtn,
} from './app-ui.js';

async function init() {
  try {
    await loadState();
    await loadSongs();

    // Reset editor modes
    if (isSongEditorActive()) { state.songEditorMode = false; updateMobileEditorBtn(); }
    if (state.variantEditorMode) { state.variantEditorMode = false; state.variantEditorSong = null; }

    renderSongList();
    setupGlobalEvents();

    // Sync initial state to mobile elements
    const sortSel = document.getElementById('sortSelect');
    if (sortSel) sortSel.value = state.sortMode;
    const mfl = document.getElementById('mobileFontLabel');
    if (mfl) mfl.textContent = state.fontSize;
    const msl = document.getElementById('mobileScrollSpeedLabel');
    if (msl) msl.textContent = state.scrollLevel;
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
    if (state.sidebarHidden && window.innerWidth > 768) {
      document.querySelector('.app').classList.add('sidebar-hidden');
    }
    renderSong();
    // Utan häften, eller om laddningen misslyckades, är tomheten ett laddningsfel och
    // inte ett tomt häfte — skrivs efter renderSong() som annars ritar "Häftet är
    // tomt" över meddelandet.
    if (getSongList().length === 0 && (state.haften.length === 0 || !state.songsLoadedAt)) {
      document.getElementById('songDisplay').innerHTML =
        `<div style="padding:40px;color:#f66;font-family:monospace">Inga låtar laddades. Kontrollera konsolen.</div>`;
    }
    // Persistera valt häfte (t.ex. från ?haft=) redan vid start. Hoppas över när
    // inga häften kunde laddas, så ett misslyckat anrop inte nollar sparat val.
    if (state.haften.length > 0) saveState();
    // Håll skärmen tänd så länge låten visas — telefonens skärmsläckare slår
    // annars till mitt i en sång.
    requestWakeLock();
  } catch (e) {
    console.error('init() kraschade:', e);
    document.getElementById('songDisplay').innerHTML =
      `<div style="padding:40px;color:#f66;font-family:monospace">Startfel: ${escHtml(e.message)}<br><pre style="font-size:11px;margin-top:8px;opacity:.7">${escHtml(e.stack)}</pre></div>`;
  }
}

function setupGlobalEvents() {
  // Tangentbordsgenvägar
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    if (e.defaultPrevented) return;   // redan hanterad, t.ex. av låtlistan

    if (e.code === 'Space') {
      // Mellanslag aktiverar en fokuserad knapp eller länk
      if (e.target.closest('button, a, [role="button"]')) return;
      e.preventDefault();
      userToggleAutoScroll();
    } else if (e.key === '+' || e.key === '=') {
      changeFontSize(1);
    } else if (e.key === '-') {
      changeFontSize(-1);
    } else if (e.code === 'ArrowUp') {
      if (state.scrollActive) changeScrollSpeed(1);
    } else if (e.code === 'ArrowDown') {
      if (state.scrollActive) changeScrollSpeed(-1);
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

  // Återaktivera Wake Lock och hämta ändrade låtar varje gång fliken blir synlig igen
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') {
      refreshSongsInBackground();
      await requestWakeLock();
    }
  });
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
    state.swReloadPending = true;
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
