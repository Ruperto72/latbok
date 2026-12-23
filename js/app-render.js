// ─── Låtbok — app-render.js ───
// Renderingslogik: låtlista, låtvisning, redigerarna och häftesdialogens listor.

import {
  escHtml, normalizeSpotifyUrl, parseChordLine, renderChordDiagrams, renderChordFlow,
  spotifyAndroidIntent, transposeChordName,
} from './chords.js';
import {
  ALL_SONGS_ID, compareSongs, haftenForSong, matchesSongQuery, moveInList,
} from './haften.js';
import {
  COL_CLASSES, VALID_DIFFICULTIES, getCurrentSong, getSongList, isSongEditorActive, state,
} from './app-state.js';
import { selectSong } from './app-actions.js';
import {
  attachChordDiagramListeners, attachEditorHandlers, attachVariantEditorHandlers,
  poolSongMeta, redigerbaraHaften, refreshHaftManager, syncHaftManagerPoolChecks,
  toggleHaftSong, validateChordString, validateSong,
} from './app-editor.js';
import { alignMeasureColumns, scrollActiveSongIntoView, setSongItemActive } from './app-ui.js';

const IS_ANDROID = /Android/i.test(navigator.userAgent);

// Färgerna sätts i style.css (.sp-disc, .sp-wave, .sp-lens)
const SPOTIFY_MARK = `
  <circle class="sp-disc" cx="12" cy="12" r="11"/>
  <path class="sp-wave" stroke-width="2" d="M6 9.2Q12 7.2 18 10.2"/>
  <path class="sp-wave" stroke-width="1.7" d="M6.8 12.5Q12 11 16.9 13.3"/>
  <path class="sp-wave" stroke-width="1.4" d="M7.6 15.6Q11.8 14.5 15.6 16.4"/>`;
const SPOTIFY_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true">${SPOTIFY_MARK}</svg>`;
const SPOTIFY_SEARCH_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <g transform="scale(.86)">${SPOTIFY_MARK}</g>
  <circle class="sp-badge" cx="18.2" cy="18.2" r="5.6"/>
  <circle class="sp-lens" cx="17.4" cy="17.4" r="2.6"/>
  <path class="sp-lens" d="M19.3 19.3L22 22"/>
</svg>`;

export function renderHaftSelect() {
  const wrap = document.getElementById('haftSelectWrap');
  const sel = document.getElementById('haftSelect');
  if (!wrap || !sel) return;
  if (state.haften.length < 2) {
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = '';
  sel.innerHTML = state.haften.map(h =>
    `<option value="${escHtml(h.id)}"${h.id === state.currentHaftId ? ' selected' : ''}>${escHtml(h.namn)}</option>`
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

export function renderSongList(filter = '') {
  const list = document.getElementById('songList');
  list.innerHTML = '';
  const f = filter.toLowerCase();

  // currentSong och selectSong() är index i songs-arrayen, så den får aldrig
  // sorteras om. Sorteringen sker på en kopia som bär originalindexet med sig.
  const poster = getSongList()
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !f || s.title.toLowerCase().includes(f) || s.artist.toLowerCase().includes(f))
    .sort((a, b) => compareSongs(a.s, b.s, state.sortMode));

  poster.forEach(({ s, i }) => {
    const div = document.createElement('div');
    div.className = 'song-item';
    div.dataset.index = i;
    div.setAttribute('role', 'listitem');
    div.setAttribute('tabindex', '0');
    setSongItemActive(div, i === state.currentSong);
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
    div.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      // Mellanslag på låten som redan visas går vidare till autoscrollen, så att
      // man kan klicka på en låt och starta den direkt.
      if (e.key === ' ' && i === state.currentSong) return;
      e.preventDefault();
      selectSong(i);
    };
    list.appendChild(div);
  });
  scrollActiveSongIntoView();
}

export function renderSong() {
  try {
  const display = document.getElementById('songDisplay');
  // Verktygsraden återställs före den tomma grenen — annars ligger
  // redigerarens läge kvar när sista låten raderas.
  const controls = document.querySelector('.controls');
  if (controls) controls.style.display = isSongEditorActive() ? 'none' : '';

  if (getSongList().length === 0) {
    renderEmptyHaft();
    return;
  }

  if (state.variantEditorMode) {
    if (display) display.innerHTML = renderVariantEditor();
    attachVariantEditorHandlers();
    return;
  }

  if (isSongEditorActive()) {
    display.className = 'song-display song-display--editor';
    display.innerHTML = renderSongEditor();
    attachEditorHandlers();
    return;
  }
  const s = getCurrentSong();
  const transposedKey = state.transposeSemitones !== 0
    ? transposeChordName(s.key, state.transposeSemitones) : s.key;

  let info = `Tonart: ${transposedKey}`;
  if (s.capio) info += ` · Capo: ${s.capio}`;
  if (s.timeSignature) info += ` · ${s.timeSignature}`;
  if (s.bpm) info += ` · ${s.bpm} bpm`;
  info += ` · ${s.difficulty}`;

  // iOS öppnar open.spotify.com i appen själv (universal link); Android behöver en intent
  const spotifyUrl = normalizeSpotifyUrl(s.spotifyUrl);
  const spotifyWebUrl = spotifyUrl
    || `https://open.spotify.com/search/${encodeURIComponent([s.artist, s.title].filter(Boolean).join(' '))}`;
  const spotifyHref = IS_ANDROID ? spotifyAndroidIntent(spotifyWebUrl) : spotifyWebUrl;
  const spotifyTarget = IS_ANDROID ? '' : ' target="_blank" rel="noopener noreferrer"';
  const spotifyLink = spotifyUrl
    ? `<a href="${escHtml(spotifyHref)}"${spotifyTarget} class="spotify-link" aria-label="Öppna på Spotify" title="Öppna på Spotify">${SPOTIFY_ICON}</a>`
    : `<a href="${escHtml(spotifyHref)}"${spotifyTarget} class="spotify-link spotify-link--search" aria-label="Sök på Spotify" title="Sök på Spotify">${SPOTIFY_SEARCH_ICON}</a>`;

  let html = `
    <div class="header">
      <div class="header-top">
        <h2>${escHtml(s.title)}</h2>
        ${spotifyLink}
      </div>
      <div class="artist">${escHtml(s.artist)}</div>
      <div class="info">${escHtml(info)}</div>
    </div>
  `;

  html += renderChordDiagrams(s, state.transposeSemitones);

  html += `<div class="song-body" style="font-size:${state.fontSize}px">`;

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

      if (isMultiMeasure && state.hideChords) {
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
              const name = state.transposeSemitones !== 0
                ? transposeChordName(ch.name, state.transposeSemitones) : ch.name;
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
            html += `<div class="cl-flow">${renderChordFlow(lyric, chords, state.transposeSemitones)}</div>`;
          } else {
            // Ackordrad utan text (intro, mellanspel) — inget flöde att haka i,
            // så här behålls den teckenpositionerade ackordraden.
            html += `<div class="cl-abs-chord-row">`;
            chords.forEach(ch => {
              const name = state.transposeSemitones !== 0
                ? transposeChordName(ch.name, state.transposeSemitones) : ch.name;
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
  const colClass = COL_CLASSES[state.columnsMode] || '';
  display.className = 'song-display' + colClass + (state.scrollActive ? ' autoscrolling' : '');
  if (state.hideChords) display.classList.add('hide-chords');
  alignMeasureColumns();
  attachChordDiagramListeners();
  } catch (e) {
    console.error('renderSong crash:', e);
    document.getElementById('songDisplay').innerHTML =
      `<div style="padding:40px;color:#f66;font-family:monospace">FEL: ${escHtml(e.message)}</div>`;
  }
}

export function haftManagerHtml() {
  const valbara = redigerbaraHaften();
  const options = valbara.map(h =>
    `<option value="${escHtml(h.id)}"${h.id === state.haftManager?.id ? ' selected' : ''}>${escHtml(h.namn)}</option>`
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
    ${state.haftManager ? `
    <div class="haft-manager-field">
      <label class="variant-save-dialog-label" for="haftManagerName">Namn</label>
      <input type="text" class="variant-save-dialog-input" id="haftManagerName" value="${escHtml(state.haftManager.namn)}" oninput="haftManagerRename(this.value)">
    </div>
    <div class="haft-manager-cols">
      <div class="haft-manager-col">
        <div class="haft-manager-col__head">
          <span class="variant-save-dialog-label">Låtpool <span id="haftManagerPoolCount"></span></span>
          <input type="search" class="variant-save-dialog-input haft-manager-search" id="haftManagerSearch" placeholder="Sök titel eller artist…" value="${escHtml(state.haftPoolQuery)}" oninput="filterHaftPool(this.value)">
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
      ${state.haftManager ? `<button class="variant-save-dialog-btn variant-save-dialog-btn--danger" onclick="deleteHaft()">🗑 Radera häftet</button>` : ''}
      <span class="haft-manager-dirty" id="haftManagerDirty" aria-live="polite"></span>
      <button class="variant-save-dialog-btn" onclick="closeHaftManagerDialog()">Stäng</button>
      ${state.haftManager ? `<button class="variant-save-dialog-btn variant-save-dialog-btn--primary" id="haftManagerSaveBtn" onclick="saveHaftManager()">💾 Spara häftet</button>` : ''}
    </div>
  `;
}

export function renderHaftManagerPool() {
  const box = document.getElementById('haftManagerPool');
  if (!box || !state.haftManager) return;

  const träffar = state.pool.map(poolSongMeta)
    .filter(m => matchesSongQuery(m, state.haftPoolQuery))
    .sort((a, b) => a.title.localeCompare(b.title, 'sv'));

  const count = document.getElementById('haftManagerPoolCount');
  if (count) count.textContent = träffar.length === state.pool.length ? `(${state.pool.length})` : `(${träffar.length}/${state.pool.length})`;

  if (träffar.length === 0) {
    box.innerHTML = `<p class="haft-manager-empty">${state.pool.length === 0 ? 'Låtpoolen är tom.' : 'Ingen låt matchar sökningen.'}</p>`;
    return;
  }

  box.innerHTML = träffar.map(m => {
    const andra = haftenForSong(state.haftLists, m.filename).filter(id => id !== state.haftManager.id).length;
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

export function renderHaftManagerList() {
  const list = document.getElementById('haftManagerList');
  if (!list || !state.haftManager) return;

  const filer = state.haftManager.filenames;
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
    el.addEventListener('dragstart', () => { state.haftDragIndex = Number(el.dataset.index); });
    el.addEventListener('dragend', () => {
      state.haftDragIndex = null;
      list.querySelectorAll('.haft-manager-item').forEach(r => r.classList.remove('drag-over'));
    });
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      el.classList.remove('drag-over');
      if (state.haftDragIndex === null) return;
      state.haftManager.filenames = moveInList(state.haftManager.filenames, state.haftDragIndex, Number(el.dataset.index));
      state.haftDragIndex = null;
      refreshHaftManager();
    });
  });
}

function renderSongEditor() {
  const s = getCurrentSong();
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
      <label class="sed-field sed-field--wide">Spotify-länk<input class="sed-input sed-input--wide" data-prop="spotifyUrl" value="${escHtml(s.spotifyUrl || '')}" placeholder="https://open.spotify.com/track/..."></label>
    </div>
    <div class="sed-validation-warn" id="sed-spotify-warn"${s.spotifyUrl && !normalizeSpotifyUrl(s.spotifyUrl) ? '' : ' hidden'}>Spotify-länken känns inte igen — låten visar en söklänk i stället</div>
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

  const ingårI = haftenForSong(state.haftLists, s._filename);
  const haftCheckboxes = isLocal
    ? state.haften.filter(h => h.id !== ALL_SONGS_ID).map(h =>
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
  const s = state.variantEditorSong;
  if (!s) return '';

  let html = `<div class="variant-editor">`;

  // Header
  html += `<div class="variant-editor-header">
    <h2>Variant av ${escHtml(s._originalFilename ? getSongList().find(song => song._filename === s._originalFilename)?.title || 'låt' : 'låt')}</h2>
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
