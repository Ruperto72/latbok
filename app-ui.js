// ─── Låtbok — app-ui.js ───
// Gränssnittsdetaljer: mobilbladet, sidopanelen, ackordpopupen, kolumnjustering och wake lock.

import { chordSVG, escHtml, getAllVoicings } from './chords.js';
import { COL, MOBILE_BREAKPOINT, state } from './app-state.js';
import { savePrefs } from './app-actions.js';

export function setSongItemActive(el, active) {
  el.classList.toggle('active', active);
  el.setAttribute('aria-current', active ? 'true' : 'false');
}

export function currentSongQuery() {
  return document.getElementById('songSearch')?.value || '';
}

export function alignMeasureColumns() {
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

export async function requestWakeLock() {
  if (state.wakeLock || !('wakeLock' in navigator)) return;
  try {
    state.wakeLock = await navigator.wakeLock.request('screen');
    // Webbläsaren släpper låset själv när fliken göms eller skärmen låses —
    // nolla variabeln så nästa visibilitychange kan ta ett nytt.
    state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
  } catch (err) {
    console.warn('Screen Wake Lock kunde inte aktiveras:', err);
  }
}

export function updateMobileScrollBtn() {
  const btn = document.getElementById('mobileScrollBtn');
  if (!btn) return;
  btn.textContent = state.scrollActive ? '■ Stopp' : '▶ Scrolla';
  btn.className = 'mobile-bar__scroll' + (state.scrollActive ? ' active' : '');
  btn.setAttribute('aria-pressed', state.scrollActive);
}

export function updateMobileChordsBtn() {
  const btn = document.getElementById('mobileHideChordsBtn');
  if (!btn) return;
  btn.textContent = state.hideChords ? 'Dold' : 'Visas';
  btn.className = 'mobile-sheet__toggle' + (state.hideChords ? '' : ' mobile-sheet__toggle--on');
  btn.setAttribute('aria-pressed', !state.hideChords);
}

export function updateMobileColBtn() {
  const btn = document.getElementById('mobileColBtn');
  if (!btn) return;
  const is2col = state.columnsMode === COL.TWO;
  btn.textContent = is2col ? '2 kolumner' : '1 kolumn';
  btn.className = 'mobile-sheet__toggle' + (is2col ? ' mobile-sheet__toggle--on' : '');
}

export function updateMobileEditorBtn() {
  const btn = document.getElementById('mobileEditorBtn');
  if (!btn) return;
  btn.textContent = state.songEditorMode ? 'På' : 'Av';
  btn.className = 'mobile-sheet__toggle' + (state.songEditorMode ? ' mobile-sheet__toggle--on' : '');
  btn.setAttribute('aria-pressed', state.songEditorMode);
}

export function closeSettingsSheet() {
  const sheet = document.getElementById('mobileSheet');
  const btn = document.getElementById('mobileSettingsBtn');
  const backdrop = document.getElementById('mobileSheetBackdrop');
  if (!sheet) return;
  sheet.classList.remove('mobile-sheet--open');
  sheet.setAttribute('aria-hidden', 'true');
  if (btn) { btn.classList.remove('active'); btn.setAttribute('aria-expanded', 'false'); }
  if (backdrop) backdrop.classList.remove('mobile-sheet-backdrop--active');
}

export function closeMobileSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.remove('open');
}

export function toggleSettingsSheet() {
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
    if (mfl) mfl.textContent = state.fontSize;
    const msl = document.getElementById('mobileScrollSpeedLabel');
    if (msl) msl.textContent = state.scrollLevel;
    updateMobileChordsBtn();
    updateMobileColBtn();
    updateMobileEditorBtn();
    sheet.classList.add('mobile-sheet--open');
    sheet.setAttribute('aria-hidden', 'false');
    if (btn) { btn.classList.add('active'); btn.setAttribute('aria-expanded', 'true'); }
    if (backdrop) backdrop.classList.add('mobile-sheet-backdrop--active');
  }
}

export function showChordPopup(chordName, anchorEl) {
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

export function isLocalHost() {
  return location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}

export function toggleSidebar() {
  if (window.innerWidth <= 768) {
    const open = document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('overlay').classList.toggle('open');
    if (open) {
      closeSettingsSheet();
      scrollActiveSongIntoView();
    }
  } else {
    state.sidebarHidden = !state.sidebarHidden;
    document.querySelector('.app').classList.toggle('sidebar-hidden', state.sidebarHidden);
    savePrefs();
    if (!state.sidebarHidden) scrollActiveSongIntoView();
  }
}

// Scrollar bara låtlistan (inte sidan) så att aktiv låt hamnar i mitten.
export function scrollActiveSongIntoView() {
  const list = document.getElementById('songList');
  const el = list?.querySelector('.song-item.active');
  if (!el || !list.clientHeight) return;
  const offset = el.getBoundingClientRect().top - list.getBoundingClientRect().top;
  list.scrollTop += offset - (list.clientHeight - el.offsetHeight) / 2;
}
