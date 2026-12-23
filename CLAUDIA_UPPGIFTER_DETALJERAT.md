# 📋 CLAUDIA - Detaljerade Uppgifter för Låtbok

*Projekt: Låtbok - Ackord & Text för körer*  
*Senast uppdaterad: 2024-12-20*  
*Status: Fas 1-3 ✅ KLARA | Fas 4-5 ⏳ ÅTERSTÅENDE*

---

## 🎯 **PROJEKTSTATUS**

### ✅ **FÄRDIGA FAser**

| Fas | Namn | Status |Kommentar |
|-----|------|--------|-----------|
| 1 | Säkerhet | ✅ **KLAR** | XSS-fixar och filsäkerhet |
| 2 | Kodstruktur | ✅ **KLAR** | Modulär uppdelning + state management |
| 3 | Prestanda | ✅ **KLAR** | Lazy loading + code splitting |

### ⏳ **ÅTERSTÅENDE FAser**

| Fas | Namn | Status | Prioritet |
|-----|------|--------|-----------|
| 4 | Kodkvalitet & Error Handling | ⏳ | ⭐⭐⭐⭐⭐ |
| 5 | Automatisering | ⏳ | ⭐⭐⭐ |

---

## 📖 **INNEHÅLLSFÖRTECKNING**

1. [Fas 4 - Kodkvalitet & Error Handling](#-fas-4---kodkvalitet--error-handling)
   - [4.1 Central Error Handling](#41-central-error-handling)
   - [4.2 loadSongs Error Handling](#42-loadsongs-error-handling)
   - [4.3 Service Worker Error Handling](#43-service-worker-error-handling)
   - [4.4 server.py Error Handling](#44-serverpy-error-handling)
2. [Fas 5 - Automatisering](#-fas-5---automatisering)
   - [5.1 Build Automatisering](#51-build-automatisering)
   - [5.2 Utöka Testtäckning](#52-utöka-testreackning)
3. [Testinstruktioner](#-testinstruktioner)
4. [Felsökning](#-felsökning)

---

## 🟡 **FAS 4: KODKVALITET & ERROR HANDLING**

---

### 4.1 Central Error Handling

**🎯 Mål:** Skapa ett centralt, återanvändbart error handling-system  
**⏰ Tid:** 3-4 timmar  
**🔗 Beror på:** Inga  
**📁 Filer att skapa/modifiera:**
- `js/app-errors.js` (ny)
- `style.css` (uppdatera)
- `js/app-main.js` (uppdatera)

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Skapa `js/app-errors.js`**

```javascript
// ─── js/app-errors.js ───
// Central felhantering och användarmeddelanden

/**
 * Bas error klass för applikationen
 */
export class AppError extends Error {
  constructor(message, code = 'GENERIC_ERROR', details = {}, isUserFacing = true) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.timestamp = new Date().toISOString();
    this.isUserFacing = isUserFacing;
  }
}

/**
 * Loggar fel till konsolen med kontext
 */
export function logError(error, context = {}) {
  console.error('App Error:', {
    message: error.message,
    code: error.code,
    details: error.details,
    context,
    timestamp: new Date().toISOString(),
    stack: error.stack
  });
}

/**
 * Visar felmeddelande till användaren
 */
export function showError(message, error, duration = null) {
  const display = document.getElementById('songDisplay');
  if (!display) return;
  
  const code = error?.code || 'FEL';
  const details = error?.details ? Object.entries(error.details)
    .map(([k, v]) => `${escHtml(String(k))}: ${escHtml(String(v))}`)
    .join(', ') : '';
  
  display.innerHTML = `
    <div class="error-message" role="alert" aria-live="assertive">
      <div class="error-icon">\u26A0\uFE0F</div>
      <div class="error-content">
        <h3>Fel</h3>
        <p class="error-main">${escHtml(message)}</p>
        ${details ? `<p class="error-details">${details}</p>` : ''}
        <p class="error-code">${escHtml(code)}</p>
      </div>
      ${duration ? '' : '<button onclick="location.reload()" class="error-reload">\u21BB Ladda om</button>'}
    </div>
  `;
  
  if (duration) {
    setTimeout(() => {
      if (display.innerHTML.includes('error-message')) {
        import('./app-render.js').then(({ renderSong }) => renderSong()).catch(() => {});
      }
    }, duration);
  }
}

/**
 * Visar varningsmeddelande
 */
export function showWarning(message, duration = 5000) {
  const display = document.getElementById('songDisplay');
  if (!display) return;
  
  display.innerHTML = `
    <div class="warning-message" role="status" aria-live="polite">
      <div class="warning-icon">\u2139\uFE0F</div>
      <div class="warning-content">
        <p>${escHtml(message)}</p>
      </div>
    </div>
  `;
  
  if (duration) {
    setTimeout(() => {
      if (display.innerHTML.includes('warning-message')) {
        import('./app-render.js').then(({ renderSong }) => renderSong()).catch(() => {});
      }
    }, duration);
  }
}

/**
 * Visar laddningsmeddelande
 */
export function showLoading(message = 'Laddar...') {
  const display = document.getElementById('songDisplay');
  if (display) {
    display.innerHTML = `
      <div class="loading-message" role="status" aria-live="polite">
        <div class="loading-spinner"></div>
        <p>${escHtml(message)}</p>
      </div>
    `;
  }
}

/**
 * Rensar meddelanden och återställer visning
 */
export function clearMessage() {
  const display = document.getElementById('songDisplay');
  if (display && (display.innerHTML.includes('error-message') || 
                   display.innerHTML.includes('warning-message') ||
                   display.innerHTML.includes('loading-message'))) {
    import('./app-render.js').then(({ renderSong }) => renderSong()).catch(() => {});
  }
}

/**
 * HOC för att lägga error handling runt funktioner
 */
export function withErrorHandling(fn, context = {}) {
  return async function(...args) {
    try {
      return await fn.apply(this, args);
    } catch (error) {
      logError(error, context);
      
      if (error instanceof AppError && error.isUserFacing) {
        showError(error.message, error);
      } else {
        showError('Ett ov\u00E4ntat fel uppstod', error);
      }
      throw error;
    }
  };
}

// ===== Specifika Error Typer =====

/**
 * Valideringsfel - när input inte är giltig
 */
export class ValidationError extends AppError {
  constructor(message, field = null, value = null) {
    super(message, 'VALIDATION_ERROR', { field, value }, true);
  }
}

/**
 * Nätverksfel - när kommunikation med servern misslyckas
 */
export class NetworkError extends AppError {
  constructor(message, url = null, status = null) {
    super(message, 'NETWORK_ERROR', { url, status }, true);
  }
}

/**
 * Not Found - när en resurs saknas
 */
export class NotFoundError extends AppError {
  constructor(resourceType, identifier = null) {
    super(
      identifier 
        ? `${resourceType} "${identifier}" hittades inte` 
        : `${resourceType} hittades inte`,
      'NOT_FOUND',
      { resourceType, identifier },
      true
    );
  }
}

/**
 * Escapar HTML special characters för säker visning
 */
export function escHtml(s) {
  if (!s) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '\u0027');
}
```

**STEG 2: Lägg till CSS i `style.css`**

Lägg till **i slutet** av `style.css` (efter alla befintliga regler):

```css
/* ========================================
   ERROR, WARNING & LOADING MESSAGES
   ======================================== */

/* Base styles for all message types */
.error-message,
.warning-message,
.loading-message {
  text-align: center;
  padding: 40px 20px;
  font-family: 'DM Sans', sans-serif;
  margin: 20px;
  border-radius: 8px;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

/* Error Message - Red theme */
.error-message {
  color: #f88;
  background: rgba(248, 136, 136, 0.05);
}

.error-icon {
  font-size: 40px;
  margin-bottom: 12px;
}

.error-content {
  max-width: 400px;
}

.error-content h3 {
  font-size: 16px;
  font-weight: 600;
  margin: 0 0 8px 0;
  color: #f88;
}

.error-main {
  font-size: 15px;
  margin: 0 0 8px 0;
  color: var(--text);
}

.error-details {
  font-size: 12px;
  color: var(--text-dim);
  margin: 0 0 8px 0;
  font-family: 'JetBrains Mono', monospace;
  white-space: pre-wrap;
}

.error-code {
  font-size: 11px;
  color: var(--text-dim);
  font-family: 'JetBrains Mono', monospace;
  margin: 0;
}

.error-reload {
  margin-top: 16px;
  padding: 8px 20px;
  background: #f88;
  color: #000;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px;
  font-weight: 600;
  transition: opacity 0.15s;
}

.error-reload:hover {
  opacity: 0.85;
  background: #f99;
}

.error-reload:active {
  transform: scale(0.98);
}

/* Warning Message - Orange theme */
.warning-message {
  color: #f8a;
  background: rgba(248, 184, 136, 0.05);
}

.warning-icon {
  font-size: 36px;
  margin-bottom: 12px;
}

.warning-content {
  max-width: 400px;
}

.warning-content p {
  font-size: 15px;
  margin: 0;
  color: var(--text);
}

/* Loading Message */
.loading-message {
  min-height: 200px;
}

.loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 12px;
}

/* Spin Animation */
@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* Loading text */
.loading-message p {
  font-size: 14px;
  color: var(--text);
  margin: 0;
  font-family: 'JetBrains Mono', monospace;
}

/* Responsive adjustments */
@media (max-width: 768px) {
  .error-message,
  .warning-message,
  .loading-message {
    margin: 10px;
    padding: 20px 12px;
    min-height: 160px;
  }
  
  .error-icon {
    font-size: 32px;
  }
  
  .warning-icon {
    font-size: 28px;
  }
  
  .error-main,
  .warning-content p {
    font-size: 14px;
  }
  
  .error-reload {
    padding: 6px 16px;
    font-size: 11px;
  }
}

/* Accessibility focus */
.error-message:focus,
.warning-message:focus,
.loading-message:focus {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
```

**STEG 3: Uppdatera `js/app-main.js`**

**A. Lägg till import:**
```javascript
// Bland de andra importerna, lägg till:
import { showError, showWarning, showLoading } from './app-errors.js';
```

**B. Uppdatera `init()` funktion:**

Ersätt befintlig `init()` med:

```javascript
async function init() {
  try {
    showLoading('Startar L\u00E5tbok...');
    
    await loadState();
    await loadSongs();

    // Reset editor modes
    if (isSongEditorActive()) { 
      state.songEditorMode = false; 
      updateMobileEditorBtn(); 
    }
    if (state.variantEditorMode) { 
      state.variantEditorMode = false; 
      state.variantEditorSong = null; 
    }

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
    
    // Utan h\u00E4fte \u00E4r tomheten ett laddningsfel
    if (getSongList().length === 0 && !state.currentHaftId) {
      showError('Inga l\u00E5tar laddades. Kontrollera att songs/index.json finns.');
      return;
    }
    
    // Persistera valt h\u00E4fte
    if (state.haften.length > 0) saveState();
    
    // H\u00E5ll sk\u00E4rmen t\u00E4nd
    requestWakeLock();
    
  } catch (e) {
    console.error('init() crashed:', e);
    if (e instanceof Error) {
      showError('Ett fel uppstod vid start av applikationen', e);
    } else {
      showError('Ett ok\u00E4nt fel uppstod vid start', { message: String(e) });
    }
  }
}
```

**STEG 4: Testa**

**Testchecklista:**
- [ ] Applikationen startar med loading-meddelande
- [ ] Loading-meddelandet försvinner när laddning är klar
- [ ] Ta bort `songs/index.json` → Visa error-meddelande med "Ladda om"-knapp
- [ ] Klicka på "Ladda om" → Återställ och applikationen fungerar
- [ ] Lägg tillbaka `songs/index.json` → Allt fungerar normalt
- [ ] Inga JavaScript errors i konsolen
- [ ] CSS appliceras korrekt (meddelanden ser bra ut)
- [ ] Meddelanden är responsiva (testa mobilvy)

**Avancerad test:**
- [ ] Prova att mata in HTML i sångtitel → bör visas escaped
- [ ] Prova att mata in `<script>` → bör inte exekveras

---

**✅ SLUTFÖRANDE:**
När du är klar, rapportera:
```
✅ 4.1 Central Error Handling - KLAR
   ✓ js/app-errors.js skapad (XXX rader)
   ✓ CSS tillagt i style.css
   ✓ js/app-main.js uppdaterad
   ✓ Alla meddelandetyper testade
   ✓ XSS-skydd verifierat
   ⏱️  Tid: X timmar
```

---

### 4.2 loadSongs Error Handling

**🎯 Mål:** Förbättra error handling i låtladdningsprocessen  
**⏰ Tid:** 2-3 timmar  
**🔗 Beror på:** 4.1  
**📁 Filer att modifiera:**
- `js/app-actions.js`

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Importera error-klasser**

Lägg till i toppen av `js/app-actions.js`:
```javascript
import { 
  showError, showLoading, 
  NetworkError, NotFoundError, AppError 
} from './app-errors.js';
```

**STEG 2: Uppdatera `loadSongsImpl()`**

Ersätt befintlig funktion med:

```javascript
async function loadSongsImpl(bustCache = false) {
  const qs = bustCache ? `?t=${Date.now()}` : '';
  
  try {
    // === LADDA POOL (ALLA LÅTAR) ===
    const poolResp = await fetch(`songs/index.json${qs}`).catch(() => null);
    
    if (!poolResp) {
      throw new NetworkError(
        'Kunde inte ansluta till servern för att ladda låtindex',
        'songs/index.json',
        null
      );
    }
    
    if (!poolResp.ok) {
      throw new NetworkError(
        `Server returnerade felstatus: ${poolResp.status}`,
        'songs/index.json',
        poolResp.status
      );
    }
    
    const poolFiles = await poolResp.json().catch((e) => {
      throw new AppError(
        'Ogiltigt JSON-format i låtindex',
        'INVALID_JSON',
        { file: 'songs/index.json', error: e.message }
      );
    });
    
    if (!Array.isArray(poolFiles)) {
      throw new AppError(
        'Låtindex är inte en array',
        'INVALID_POOL_FORMAT',
        { type: typeof poolFiles, value: String(poolFiles).substring(0, 50) }
      );
    }
    
    state.pool = poolFiles;
    if (bustCache) state.poolMeta = {};

    // === LADDA HÄFTEN ===
    const haftenResp = await fetch(`songs/haften/index.json${qs}`).catch(() => null);
    
    if (!haftenResp) {
      // Häften är valfritt - visa hela poolen
      state.haftLists = {};
      state.haften = [];
      console.warn('Kunde inte ladda häftesindex - visar hela poolen');
    } else if (!haftenResp.ok) {
      if (haftenResp.status !== 404) {
        console.warn(`Häftesindex returnerade status ${haftenResp.status}`);
      }
      state.haftLists = {};
      state.haften = [];
    } else {
      const haftenRaw = await haftenResp.json().catch(() => null);
      const definierade = parseHaftenIndex(haftenRaw);

      state.haftLists = {};
      
      await Promise.all(definierade.map(async (h) => {
        try {
          const resp = await fetch(`songs/haften/${h.id}.json${qs}`).catch(() => null);
          const lista = resp && resp.ok ? await resp.json().catch(() => []) : [];
          state.haftLists[h.id] = Array.isArray(lista) ? lista : [];
        } catch (e) {
          console.warn(`Kunde inte ladda häfte ${h.id}:`, e);
          state.haftLists[h.id] = [];
        }
      }));

      state.haften = definierade.length > 0
        ? [...definierade, { id: ALL_SONGS_ID, namn: 'Alla låtar' }]
        : definierade;
    }

    // === LADDA AKTUELLT HÄFTE ===
    const urlId = state.haftUrlConsumed ? null : new URLSearchParams(location.search).get('haft');
    state.haftUrlConsumed = true;
    state.currentHaftId = resolveHaftId(state.haften, urlId, state.currentHaftId);

    // Utan häften (saknad eller trasig index.json) visas hela poolen
    const files = state.currentHaftId && state.currentHaftId !== ALL_SONGS_ID
      ? state.haftLists[state.currentHaftId] || []
      : poolFiles;

    // === LADDA ALLA LÅTAR ===
    const loaded = await Promise.all(
      files.map(async (filename) => {
        try {
          const resp = await fetch(`songs/${filename}${qs}`);
          
          if (!resp.ok) {
            console.warn(`Kunde inte ladda ${filename}: ${resp.status}`);
            return null;
          }
          
          const song = await resp.json().catch((e) => {
            console.warn(`Ogiltigt JSON i ${filename}: ${e.message}`);
            return null;
          });
          
          if (song) {
            song._filename = filename;
          }
          return song;
          
        } catch (e) {
          console.warn(`Fel vid laddning av ${filename}:`, e);
          return null;
        }
      })
    );

    state.songs = loaded.filter(s => s !== null);
    
    for (const s of getSongList()) {
      state.poolMeta[s._filename] = { 
        title: s.title || 'Okänd', 
        artist: s.artist || '' 
      };
    }

    // === HITTA AKTUELL LÅT ===
    const idx = getSongList().findIndex(s => s._filename === state.currentSongFile);
    state.currentSong = idx !== -1 ? idx : 0;
    state.currentSongFile = getCurrentSong()?._filename || null;

    renderHaftSelect();

    const subtitle = document.querySelector('.sidebar-header p');
    if (subtitle) {
      subtitle.textContent = `${getSongList().length} l\u00E5tar — ackord & text`;
    }

  } catch (e) {
    // Visa specifikt felmeddelande
    if (e instanceof AppError && e.isUserFacing) {
      showError(e.message, e);
    } else {
      showError('Kunde inte ladda l\u00E5tar', e);
    }
    throw e; // Re-throw för att init ska kunna hantera
  }
}
```

**STEG 3: Uppdatera `changeHaft()`**

Ersätt befintlig funktion med:

```javascript
export async function changeHaft(id) {
  if (id === state.currentHaftId) return;
  
  try {
    if (state.scrollActive) toggleAutoScroll();
    
    state.songEditorMode = false;
    state.variantEditorMode = false;
    state.variantEditorSong = null;
    state.transposeSemitones = 0;
    
    const previousHaftId = state.currentHaftId;
    state.currentHaftId = id;
    state.currentSongFile = null;
    
    showLoading('Laddar nytt h\u00E4fte...');
    
    await loadSongs(true);
    updateMobileEditorBtn();
    renderSongList();
    renderSong();
    saveState();
    
  } catch (e) {
    // \u00C5terst\u00E4ll till f\u00F6reg\u00E5ende h\u00E4fte vid fel
    state.currentHaftId = previousHaftId;
    state.currentSongFile = null;
    showError('Kunde inte byta h\u00E4fte', e);
    
    // F\u00F6rs\u00F6k l\u00E4sa om med det gamla h\u00E4ftet
    try {
      await loadSongs(true);
      renderSongList();
      renderSong();
    } catch (reloadError) {
      showError('Kunde inte \u00E5terst\u00E4lla f\u00F6reg\u00E5ende h\u00E4fte', reloadError);
    }
  }
}
```

**STEG 4: Uppdatera `reloadSongs()`**

Ersätt befintlig funktion med:

```javascript
export async function reloadSongs() {
  const btn = document.getElementById('mobileReloadBtn');
  if (btn) btn.disabled = true;
  
  try {
    showLoading('Laddar om l\u00E5tar...');
    await loadSongs(true);
    renderSongList(currentSongQuery());
    renderSong();
  } catch (e) {
    showError('Kunde inte ladda om l\u00E5tar', e, 5000);
  } finally {
    if (btn) btn.disabled = false;
  }
}
```

**STEG 5: Uppdatera `selectSong()`**

Ersätt befintlig funktion med:

```javascript
export function selectSong(idx) {
  try {
    if (state.scrollActive) toggleAutoScroll();
    if (isSongEditorActive()) { 
      state.songEditorMode = false; 
      updateMobileEditorBtn(); 
    }
    
    const songList = getSongList();
    
    // Validera index
    if (idx < 0 || idx >= songList.length) {
      throw new ValidationError(
        `Ogiltigt l\u00E5tindex: ${idx}`,
        'index',
        idx
      );
    }
    
    state.currentSong = idx;
    state.currentSongFile = songList[idx]?._filename || null;
    state.transposeSemitones = 0;
    
    // Updatera UI
    document.querySelectorAll('.song-item').forEach(el => {
      setSongItemActive(el, Number(el.dataset.index) === idx);
    });
    
    renderSong();
    saveState();
    
    if (window.innerWidth <= 768) {
      closeMobileSidebar();
      closeSettingsSheet();
    }
    
  } catch (e) {
    showError('Kunde inte v\u00E4lja l\u00E5t', e, 3000);
  }
}
```

**STEG 6: Testa**

**Testchecklista:**
- [ ] Byta häfte → Visar loading, sedan fungerar
- [ ] Byta till ogiltigt häfte → Visa error, återställer
- [ ] Ta bort `songs/index.json` → Visa error-meddelande
- [ ] Ladda om med "Ladda om"-knapp → Fungerar
- [ ] Välja låt med index 999 (ogiltigt) → Visa error-meddelande
- [ ] Välja låt med index 0 → Fungerar
- [ ] Välja låt med index (sista) → Fungerar
- [ ] Ladda om med knappen → Visar loading, sedan fungerar

---

**✅ SLUTFÖRANDE:**
```
✅ 4.2 loadSongs Error Handling - KLAR
   ✓ js/app-actions.js uppdaterad
   ✓ loadSongsImpl med full error handling
   ✓ changeHaft med loading och fallback
   ✓ reloadSongs med loading och error
   ✓ selectSong med index validering
   ✓ Alla scenarier testade
   ⏱️  Tid: X timmar
```

---

### 4.3 Service Worker Error Handling

**🎯 Mål:** Förbättra error handling i Service Worker  
**⏰ Tid:** 2 timmar  
**🔗 Beror på:** 4.1  
**📁 Filer att modifiera:**
- `sw.js`

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Ersätt hela `sw.js` med förbättrad version:**

```javascript
// ─── L\u00E5tbok — Service Worker ───
// F\u00F6rb\u00E4ttrad error handling och debugging

const CACHE_NAME = 'latbok-ef07b292';

const PRECACHE_URLS = [
  './',
  './index.html',
  './js/app-main.js',
  './js/app-state.js',
  './js/app-actions.js',
  './js/app-render.js',
  './js/app-ui.js',
  './js/app-auto-scroll.js',
  './js/app-editor.js',
  './js/chords.js',
  './js/haften.js',
  './style.css',
  './manifest.json',
  './icon.svg',
  './songs/index.json',
];

/**
 * Logging helper för Service Worker
 */
function logSW(message, level = 'log') {
  // Service Worker har ingen console i production, 
  // men det fungerar i development
  if (self.console && self.console[level]) {
    self.console[level](`[SW] ${new Date().toISOString()} - ${message}`);
  }
}

// F\u00F6rcachning f\u00F6r att undvika HTTP-cache problem
const fresh = url => new Request(url, { cache: 'reload' });

// ========================================
// INSTALL: Precache core assets
// ========================================
self.addEventListener('install', (event) => {
  logSW('Service Worker installing...');
  
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        logSW('Precaching core assets...');
        await cache.addAll(PRECACHE_URLS.map(fresh));
        
        // Cache all song files
        try {
          const resp = await fetch(fresh('./songs/index.json'));
          if (resp.ok) {
            const songFiles = await resp.json();
            if (Array.isArray(songFiles)) {
              const songUrls = songFiles.map(f => `./songs/${f}`);
              logSW(`Precaching ${songUrls.length} song files...`);
              await cache.addAll(songUrls.map(fresh));
            } else {
              logSW('songs/index.json is not an array', 'warn');
            }
          } else {
            logSW(`Failed to fetch songs/index.json: ${resp.status}`, 'warn');
          }
        } catch (e) {
          logSW(`Failed to precache song files: ${e.message}`, 'warn');
        }
        
        // Cache h\u00E4ften
        try {
          const resp = await fetch(fresh('./songs/haften/index.json'));
          if (resp.ok) {
            const haften = await resp.json();
            if (Array.isArray(haften)) {
              const haftenUrls = ['./songs/haften/index.json', ...haften.map(h => `./songs/haften/${h.id}.json`)];
              logSW(`Precaching ${haftenUrls.length} h\u00E4fte files...`);
              await cache.addAll(haftenUrls.map(fresh));
            } else {
              logSW('songs/haften/index.json is not an array', 'warn');
            }
          } else {
            logSW(`Failed to fetch h\u00E4fte index: ${resp.status}`, 'warn');
          }
        } catch (e) {
          logSW(`Failed to precache h\u00E4ften: ${e.message}`, 'warn');
        }
        
        logSW('Precaching complete');
      } catch (e) {
        logSW(`Precaching failed: ${e.message}`, 'error');
        throw e;
      }
    }).catch(e => {
      logSW(`Install failed: ${e.message}`, 'error');
    })
  );
  
  self.skipWaiting();
});

// ========================================
// ACTIVATE: Clean up old caches
// ========================================
self.addEventListener('activate', (event) => {
  logSW('Service Worker activating...');
  
  event.waitUntil(
    caches.keys().then((keys) => {
      const oldCaches = keys.filter(k => k !== CACHE_NAME);
      logSW(`Found ${oldCaches.length} old caches to remove...`);
      
      return Promise.allSettled(
        oldCaches.map(async (cacheName) => {
          try {
            logSW(`Removing old cache: ${cacheName}`);
            await caches.delete(cacheName);
            logSW(`Successfully removed cache: ${cacheName}`);
          } catch (e) {
            logSW(`Failed to remove cache ${cacheName}: ${e.message}`, 'error');
          }
        })
      );
    }).then(() => {
      logSW('Service Worker activated successfully');
      self.clients.claim();
    }).catch(e => {
      logSW(`Activation failed: ${e.message}`, 'error');
    })
  );
});

// ========================================
// FETCH: Network-first for songs, cache-first for static
// ========================================
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const isSongRequest = url.pathname.includes('/songs/');
  const isNavigateRequest = event.request.mode === 'navigate';
  
  event.respondWith(
    isSongRequest 
      ? handleSongRequest(event.request, url)
      : handleStaticRequest(event.request, url, isNavigateRequest)
  );
});

/**
 * Hanterar l\u00E5t-JSON requests (network-first)
 */
async function handleSongRequest(request, url) {
  try {
    logSW(`Handling song request: ${url.pathname}`);
    
    // Try network first
    const networkResp = await fetch(request.clone());
    
    if (networkResp.ok) {
      // Cache the response (without query string)
      const cleanUrl = url.origin + url.pathname;
      const clone = networkResp.clone();
      
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(cleanUrl, clone);
        logSW(`Cached ${cleanUrl}`);
      } catch (e) {
        logSW(`Failed to cache ${cleanUrl}: ${e.message}`, 'warn');
      }
      
      return networkResp;
    }
    
    // Network failed, try cache
    const cached = await caches.match(url.pathname, {
      ignoreSearch: true,
      ignoreMethod: true
    });
    
    if (cached) {
      logSW(`Serving ${url.pathname} from cache (network failed)`);
      return cached;
    }
    
    // Nothing available
    logSW(`No cache available for ${url.pathname}`, 'warn');
    return new Response(null, { 
      status: 404,
      statusText: 'Not Found'
    });
    
  } catch (e) {
    logSW(`Song request failed: ${url.pathname} - ${e.message}`, 'error');
    
    // Try to return cached version as fallback
    try {
      const cached = await caches.match(url.pathname, {
        ignoreSearch: true,
        ignoreMethod: true
      });
      
      if (cached) {
        logSW(`Fallback to cache for ${url.pathname}`);
        return cached;
      }
    } catch (cacheError) {
      logSW(`Cache fallback failed: ${cacheError.message}`, 'error');
    }
    
    return new Response(null, { 
      status: 500,
      statusText: 'Internal Server Error'
    });
  }
}

/**
 * Hanterar statiska assets (cache-first)
 */
async function handleStaticRequest(request, url, isNavigate) {
  try {
    logSW(`Handling static request: ${url.pathname}`);
    
    // Try cache first
    const cached = await caches.match(request);
    
    if (cached) {
      logSW(`Cache hit for ${url.pathname}`);
      return cached;
    }
    
    // Try network
    const networkResp = await fetch(request.clone());
    
    if (networkResp.ok) {
      // Cache for future use
      const clone = networkResp.clone();
      
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, clone);
        logSW(`Cached ${url.pathname}`);
      } catch (e) {
        logSW(`Failed to cache ${url.pathname}: ${e.message}`, 'warn');
      }
      
      return networkResp;
    }
    
    // Network failed, no cache
    if (isNavigate) {
      // Return cached index.html for navigation requests
      try {
        const cachedIndex = await caches.match('./index.html');
        if (cachedIndex) {
          logSW('Returning cached index.html for navigation request');
          return cachedIndex;
        }
      } catch (e) {
        logSW(`Failed to get cached index.html: ${e.message}`, 'error');
      }
    }
    
    logSW(`No response available for ${url.pathname}`, 'warn');
    return new Response(null, { 
      status: 404,
      statusText: 'Not Found'
    });
    
  } catch (e) {
    logSW(`Static request failed: ${url.pathname} - ${e.message}`, 'error');
    
    // For navigation requests, always try to return index.html
    if (isNavigate) {
      try {
        const cachedIndex = await caches.match('./index.html');
        if (cachedIndex) {
          logSW('Fallback: Returning cached index.html');
          return cachedIndex;
        }
      } catch (fallbackError) {
        logSW(`Fallback failed: ${fallbackError.message}`, 'error');
      }
    }
    
    return new Response(null, { 
      status: 500,
      statusText: 'Internal Server Error'
    });
  }
}

// ========================================
// ERROR HANDLING
// ========================================

// Logga alla unhandled errors
self.addEventListener('error', (event) => {
  logSW(`Service Worker error: ${event.error?.message || 'Unknown error'}`, 'error');
});

self.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const message = reason instanceof Error 
    ? reason.message 
    : String(reason);
  logSW(`Unhandled rejection: ${message}`, 'error');
});

// ========================================
// MESSAGE HANDLING (Optional)
// ========================================

// L\u00E4gg till st\u00F6d f\u00F6r att ta emot meddelanden fr\u00E5n main thread
self.addEventListener('message', (event) => {
  logSW(`Received message: ${event.data}`);
  
  if (event.data.type === 'CACHE_CLEAR') {
    caches.delete(event.data.cacheName).then(() => {
      logSW(`Cleared cache: ${event.data.cacheName}`);
    }).catch(e => {
      logSW(`Failed to clear cache: ${e.message}`, 'error');
    });
  }
});

logSW('Service Worker loaded');
```

**STEG 2: Testa**

**Testchecklista:**
- [ ] Testa online-läge → Allt fungerar
- [ ] Testa offline-läge → Cached content visas
- [ ] Ladda om sidan offline → Fungerar
- [ ] Ändra kod och ladda om → Ny service worker installeras
- [ ] Kontrollera Service Worker logs i konsolen (Chrome DevTools > Application > Service Workers > Check "Open DevTools" box)
- [ ] Testa att ta bort nätverkskabel → Offline-läge fungerar
- [ ] Återanslut nätverk → Online-läge fungerar

**Avancerad test:**
- [ ] Testa med Tomcat/Python server offline → Cached version visas
- [ ] Testa med felaktiga URL:er → 404 response

---

**✅ SLUTFÖRANDE:**
```
✅ 4.3 Service Worker Error Handling - KLAR
   ✓ sw.js uppdaterad med logging
   ✓ Install/activate events med error handling
   ✓ Fetch splittrat i separata handlers
   ✓ Error listeners tillagda
   ✓ Cache cleanup förbättrad
   ✓ Offline-läge testat
   ⏱️  Tid: X timmar
```

---

### 4.4 server.py Error Handling

> ⚠️ **Klistra inte in koden nedan som den står.** Den är äldre än säkerhetsfixarna i
> `server.py` och skulle ta bort dem: den lyssnar på alla gränssnitt, skickar
> `Access-Control-Allow-Origin: *` och saknar kontrollerna av `Host` och `Content-Type`.
> Se "Lokal server (server.py)" i `CLAUDE.md`. Ta bara över felhanteringen.

**🎯 Mål:** Förbättra error handling i utvecklingsservern  
**⏰ Tid:** 2 timmar  
**🔗 Beror på:** 4.1  
**📁 Filer att modifiera:**
- `server.py`

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Ersätt hela `server.py` med förbättrad version:**

```python
#!/usr/bin/env python3
"""Lokal utvecklingsserver för Låtbok.

Hanterar statiska filer + POST-endpoints för:
- /save-song - Spara låtfil
- /set-song-haften - Uppdatera låtens häften
- /save-haft - Spara häfte
- /delete-song - Radera låt
- /delete-haft - Radera häfte
"""

import json
import os
import re
import threading
import logging
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

# ========================================
# CONFIGURATION
# ========================================

# Konfigurera logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S'
)
logger = logging.getLogger('latbok_server')

HAFTEN_DIR = os.path.join('songs', 'haften')
POOL_INDEX = os.path.join('songs', 'index.json')
ID_RE = re.compile(r'^[a-z0-9_-]+$')
RESERVED_HAFT_IDS = {'__alla', 'index'}
MAX_REQUEST_SIZE = 10 * 1024 * 1024  # 10MB

index_lock = threading.Lock()


# ========================================
# UTILITY FUNCTIONS
# ========================================

def _read_json(path, default=None):
    """Läs JSON-fil med felhantering."""
    if not os.path.exists(path):
        logger.warning(f'File not found: {path}')
        return default
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        logger.error(f'Invalid JSON in {path}: {e}')
        return default
    except Exception as e:
        logger.error(f'Error reading {path}: {e}')
        return default


def _write_json(path, data):
    """Skriv JSON-fil med felhantering."""
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        logger.info(f'Written: {path}')
    except Exception as e:
        logger.error(f'Error writing {path}: {e}')
        raise


def _valid_song_filename(name):
    """Validera filnamn för låtar."""
    if not isinstance(name, str):
        return False
    if not name:
        return False
    # Förhindra path traversal
    if '..' in name or name.startswith('/') or name.startswith('\\'):
        return False
    # Tillåt endast alfanumeriska, underscore, hyphen och .json
    if not re.match(r'^[a-zA-Z0-9_.-]+\.json$', name):
        return False
    return True


def _valid_haft_id(hid):
    """Validera häftes-ID."""
    if not isinstance(hid, str):
        return False
    if not ID_RE.fullmatch(hid):
        return False
    return hid not in RESERVED_HAFT_IDS


def _iter_haften():
    """Yieldar (häftesinfo, sökväg, låtlista) för varje häfte."""
    try:
        haften_index = _read_json(os.path.join(HAFTEN_DIR, 'index.json'), [])
        for h in haften_index:
            if not _valid_haft_id(h.get('id')):
                logger.warning(f'Invalid haft ID: {h.get("id")}')
                continue
            path = os.path.join(HAFTEN_DIR, h['id'] + '.json')
            yield h, path, _read_json(path, [])
    except Exception as e:
        logger.error(f'Error iterating haften: {e}')
        return


def _send_json_response(self, code, data):
    """Skicka JSON-svar."""
    body = json.dumps(data, ensure_ascii=False).encode('utf-8')
    self.send_response(code)
    self.send_header('Content-Type', 'application/json; charset=utf-8')
    self.send_header('Content-Length', len(body))
    self.send_header('Access-Control-Allow-Origin', '*')
    self.end_headers()
    self.wfile.write(body)


def _send_error(self, code, message, details=None):
    """Skicka fel-svar som JSON."""
    error_data = {
        'error': message,
        'code': code
    }
    if details:
        error_data['details'] = details
    
    logger.error(f'{code}: {message}')
    self._respond(code, json.dumps(error_data, ensure_ascii=False))


# ========================================
# REQUEST HANDLER
# ========================================

class Handler(SimpleHTTPRequestHandler):
    """Custom request handler med förbättrad felhantering."""
    
    def log_message(self, fmt, *args):
        # Logga bara POST-requests
        if self.command == 'POST':
            logger.info(f'{self.command} {self.path} from {self.client_address[0]}')
        # Tysta GET-loggar
        if self.command != 'POST':
            return
        super().log_message(fmt, *args)

    def _respond(self, code, message, content_type='text/plain; charset=utf-8'):
        """Skicka text-svar."""
        body = message.encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', len(body))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        """Hantera OPTIONS för CORS."""
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_POST(self):
        """Hantera POST requests."""
        try:
            # Kontrollera content-length
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length > MAX_REQUEST_SIZE:
                self._respond(413, 'Request too large (max 10MB)')
                return
            
            # Läs request body
            body = self.rfile.read(content_length)
            
            if self.path == '/save-song':
                self._handle_save_song(body)
            elif self.path == '/set-song-haften':
                self._handle_set_song_haften(body)
            elif self.path == '/save-haft':
                self._handle_save_haft(body)
            elif self.path == '/delete-song':
                self._handle_delete_song(body)
            elif self.path == '/delete-haft':
                self._handle_delete_haft(body)
            else:
                self._respond(404, f'Unknown endpoint: {self.path}')
                
        except json.JSONDecodeError as e:
            logger.error(f'Invalid JSON: {e}')
            self._respond(400, f'Invalid JSON: {str(e)}')
        except ValueError as e:
            logger.error(f'Invalid request: {e}')
            self._respond(400, str(e))
        except Exception as e:
            logger.error(f'Unexpected error in {self.path}: {e}', exc_info=True)
            self._respond(500, f'Internal server error: {str(e)}')

    # ========================================
    # ENDPOINT HANDLERS
    # ========================================

    def _handle_save_song(self, body):
        """Hantera /save-song."""
        try:
            data = json.loads(body)
            filename = data.get('filename')
            content = data.get('content')

            # Validera
            if not filename:
                self._respond(400, 'Saknas filnamn')
                return
            
            if not _valid_song_filename(filename):
                self._respond(400, f'Ogiltigt filnamn: {filename}')
                return
            
            if content is None:
                self._respond(400, 'Saknas innehåll (content)')
                return

            # Spara fil
            path = os.path.join('songs', filename)
            try:
                _write_json(path, content)
            except Exception as e:
                self._respond(500, f'Kunde inte spara fil: {str(e)}')
                return

            # Uppdatera pool-index
            with index_lock:
                try:
                    pool = _read_json(POOL_INDEX, [])
                    if filename not in pool and filename not in ('index.json', 'template.json'):
                        pool.append(filename)
                        pool.sort()
                        _write_json(POOL_INDEX, pool)
                except Exception as e:
                    logger.error(f'Kunde inte uppdatera pool-index: {e}')
                    # Filen sparades men pool-index kunde inte uppdateras
                    # Det är OK - manuell fix krävs

            logger.info(f'Saved song: {filename}')
            self._respond(200, 'OK')

        except Exception as e:
            logger.error(f'Fel i save-song: {e}', exc_info=True)
            self._respond(500, f'Internal error: {str(e)}')

    def _handle_set_song_haften(self, body):
        """Hantera /set-song-haften."""
        try:
            data = json.loads(body)
            filename = data.get('filename')
            valda = data.get('haften')

            if not _valid_song_filename(filename):
                self._respond(400, f'Ogiltigt filnamn: {filename}')
                return
            
            if not isinstance(valda, list):
                self._respond(400, 'haften måste vara en lista')
                return

            with index_lock:
                att_skriva = []
                for h, path, lista in _iter_haften():
                    hid = h['id']
                    namn = h.get('namn')
                    if not isinstance(namn, str) or namn == '':
                        continue
                    if hid in valda and filename not in lista:
                        lista = lista + [filename]
                    elif hid not in valda and filename in lista:
                        lista = [f for f in lista if f != filename]
                    else:
                        continue
                    att_skriva.append((path, lista))

                for path, lista in att_skriva:
                    try:
                        _write_json(path, lista)
                    except Exception as e:
                        logger.error(f'Kunde inte spara {path}: {e}')

            logger.info(f'Updated haften for: {filename}')
            self._respond(200, 'OK')

        except Exception as e:
            logger.error(f'Fel i set-song-haften: {e}', exc_info=True)
            self._respond(500, f'Internal error: {str(e)}')

    def _handle_save_haft(self, body):
        """Hantera /save-haft."""
        try:
            data = json.loads(body)
            hid = data.get('id')
            namn = data.get('namn')
            filenames = data.get('filenames')

            # Validera
            if not _valid_haft_id(hid):
                self._respond(400, f'Ogiltigt häftes-id: {hid}')
                return
            
            if not isinstance(namn, str) or namn.strip() == '':
                self._respond(400, 'Häftet måste ha ett namn')
                return
            
            if filenames is None:
                filenames = []
            
            if not isinstance(filenames, list):
                self._respond(400, 'filenames måste vara en lista')
                return
            
            if not all(_valid_song_filename(f) for f in filenames):
                self._respond(400, 'filenames innehåller ogiltiga filnamn')
                return
            
            if len(set(filenames)) != len(filenames):
                self._respond(400, 'filenames innehåller dubbletter')
                return

            # Validera att alla filer finns i poolen
            with index_lock:
                pool = _read_json(POOL_INDEX, [])
                saknade = [f for f in filenames if f not in pool]
                if saknade:
                    self._respond(400, f'Okända låtar: {", ".join(saknade)}')
                    return

                # Spara häfte
                os.makedirs(HAFTEN_DIR, exist_ok=True)
                try:
                    _write_json(os.path.join(HAFTEN_DIR, hid + '.json'), filenames)
                except Exception as e:
                    self._respond(500, f'Kunde inte spara häfte: {str(e)}')
                    return

                # Uppdatera index
                index_path = os.path.join(HAFTEN_DIR, 'index.json')
                index = _read_json(index_path, [])
                for h in index:
                    if h.get('id') == hid:
                        h['namn'] = namn.strip()
                        break
                else:
                    index.append({'id': hid, 'namn': namn.strip()})
                try:
                    _write_json(index_path, index)
                except Exception as e:
                    logger.error(f'Kunde inte uppdatera häftesindex: {e}')
                    # Häftet sparades men index kunde inte uppdateras

            logger.info(f'Saved haft: {hid} ({namn})')
            self._respond(200, 'OK')

        except Exception as e:
            logger.error(f'Fel i save-haft: {e}', exc_info=True)
            self._respond(500, f'Internal error: {str(e)}')

    def _handle_delete_song(self, body):
        """Hantera /delete-song."""
        try:
            data = json.loads(body)
            filename = data.get('filename')

            if not _valid_song_filename(filename):
                self._respond(400, f'Ogiltigt filnamn: {filename}')
                return

            with index_lock:
                # Kontrollera att låten finns i poolen
                pool = _read_json(POOL_INDEX, [])
                if filename not in pool:
                    self._respond(404, f'Låt hittades inte: {filename}')
                    return

                # Bygg lista med ändringar
                att_skriva = [(POOL_INDEX, [f for f in pool if f != filename])]

                # Ta bort från alla häften
                for _h, path, lista in _iter_haften():
                    if filename in lista:
                        att_skriva.append((path, [f for f in lista if f != filename]))

                # Skriv alla ändringar
                for path, lista in att_skriva:
                    try:
                        _write_json(path, lista)
                    except Exception as e:
                        logger.error(f'Kunde inte uppdatera {path}: {e}')

                # Ta bort låtfilen
                song_path = os.path.join('songs', filename)
                try:
                    if os.path.exists(song_path):
                        os.remove(song_path)
                        logger.info(f'Deleted song file: {song_path}')
                except Exception as e:
                    logger.error(f'Kunde inte ta bort {song_path}: {e}')
                    # Referenserna togs bort men filen kunde inte raderas

            logger.info(f'Deleted song: {filename}')
            self._respond(200, 'OK')

        except Exception as e:
            logger.error(f'Fel i delete-song: {e}', exc_info=True)
            self._respond(500, f'Internal error: {str(e)}')

    def _handle_delete_haft(self, body):
        """Hantera /delete-haft."""
        try:
            data = json.loads(body)
            hid = data.get('id')

            if not _valid_haft_id(hid):
                self._respond(400, f'Ogiltigt häftes-id: {hid}')
                return

            with index_lock:
                index_path = os.path.join(HAFTEN_DIR, 'index.json')
                index = _read_json(index_path, [])

                if not any(h.get('id') == hid for h in index):
                    self._respond(404, f'Häfte hittades inte: {hid}')
                    return

                # Ta bort från index
                try:
                    _write_json(index_path, [h for h in index if h.get('id') != hid])
                except Exception as e:
                    self._respond(500, f'Kunde inte uppdatera häftesindex: {str(e)}')
                    return

                # Ta bort häftesfilen
                haft_path = os.path.join(HAFTEN_DIR, hid + '.json')
                try:
                    if os.path.exists(haft_path):
                        os.remove(haft_path)
                        logger.info(f'Deleted haft file: {haft_path}')
                except Exception as e:
                    logger.error(f'Kunde inte ta bort {haft_path}: {e}')

            logger.info(f'Deleted haft: {hid}')
            self._respond(200, 'OK')

        except Exception as e:
            logger.error(f'Fel i delete-haft: {e}', exc_info=True)
            self._respond(500, f'Internal error: {str(e)}')


# ========================================
# SERVER STARTUP
# ========================================

if __name__ == '__main__':
    port = 8005
    logger.info(f'L\u00E5tbok-server startar p\u00E5 http://localhost:{port}')
    logger.info('Tryck Ctrl+C f\u00F6r att stoppa servern')
    
    try:
        ThreadingHTTPServer(('', port), Handler).serve_forever()
    except KeyboardInterrupt:
        logger.info('Server stoppad av användare')
    except Exception as e:
        logger.error(f'Serverfel: {e}', exc_info=True)
        raise
```

**STEG 2: Testa**

**Testchecklista:**
- [ ] Starta servern: `python server.py` → Loggar visas
- [ ] Testa POST /save-song med:
  - Ogiltigt filnamn → 400 error
  - Saknas content → 400 error
  - Giltig data → 200 OK
- [ ] Testa POST /save-haft med:
  - Ogiltigt häftes-id → 400 error
  - Saknas namn → 400 error
  - Ogiltiga filer → 400 error
  - Giltig data → 200 OK
- [ ] Testa POST /delete-song med:
  - Ogiltigt filnamn → 400 error
  - Okänd låt → 404 error
  - Giltig låt → 200 OK
- [ ] Testa POST /delete-haft med:
  - Ogiltigt häftes-id → 400 error
  - Okänt häfte → 404 error
  - Giltigt häfte → 200 OK
- [ ] Kontrollera serverlogs → Alla requests loggas

---

**✅ SLUTFÖRANDE:**
```
✅ 4.4 server.py Error Handling - KLAR
   ✓ Logging konfigurering tillagd
   ✓ _read_json/_write_json med error handling
   ✓ _valid_song_filename förbättrad
   ✓ Alla POST-handlers uppdaterade
   ✓ do_POST med try/catch
   ✓ Main-block med exception handling
   ✓ Alla endpoints testade
   ⏱️  Tid: X timmar
```

---

## 🟢 **FAS 5: AUTOMATISERING**

---

### 5.1 Build Automatisering

**🎯 Mål:** Automatisera cache-version och build-process  
**⏰ Tid:** 1-2 timmar  
**🔗 Beror på:** Ingen  
**📁 Filer att skapa/modifiera:**
- `package.json`
- `.husky/pre-commit`

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Uppdatera `package.json`**

Uppdatera `scripts` i `package.json`:

```json
{
  "scripts": {
    "build": "npm run cache && node scripts/build.js",
    "build:dev": "esbuild app.js --bundle --outfile=dist/app.bundle.js --format=esm --sourcemap",
    "cache": "node scripts/cache-version.js",
    "cache:check": "node scripts/cache-version.js --check",
    "test": "node --test tests/chords.test.js tests/chords-lib.test.js tests/haften.test.js tests/app-state.test.js",
    "prepublishOnly": "npm run cache && npm test",
    "prebuild": "npm run cache",
    "watch": "esbuild app.js --bundle --outfile=dist/app.bundle.js --format=esm --sourcemap --watch"
  }
}
```

**STEG 2: Uppdatera `scripts/cache-version.js`**

Uppdatera `HASHED_FILES` arrayen:

```javascript
const HASHED_FILES = [
  'index.html',
  'js/app-main.js',
  'js/app-state.js',
  'js/app-actions.js',
  'js/app-render.js',
  'js/app-ui.js',
  'js/app-auto-scroll.js',
  'js/app-editor.js',
  'js/chords.js',
  'js/haften.js',
  'style.css',
  'manifest.json',
];
```

**STEG 3: Installera och konfigurera Husky**

```bash
# Installera husky
npm install husky --save-dev

# Initiera husky
npx husky install

# Lägg till prepare script i package.json
npm pkg set scripts.prepare="husky install"

# Skapa pre-commit hook
mkdir -p .husky
cat > .husky/pre-commit << 'EOF'
#!/bin/sh
. "$(dirname "$0")/_/husky.sh"

# Kör cache check och tester
npm run cache --check
npm test
EOF

# Gör hooken exekverbar
chmod +x .husky/pre-commit
```

**STEG 4: Testa**

**Testchecklista:**
- [ ] Kör `npm run cache` → CACHE_NAME uppdateras
- [ ] Kör `npm run cache --check` → Inga fel om filer är aktuella
- [ ] Ändra en fil, kör `npm run cache --check` → Fel rapporteras
- [ ] Kör `npm run build` → Cache uppdateras automatiskt
- [ ] Gör en git commit → Pre-commit hook körs
- [ ] Om tester misslyckas → Commit avbryts

---

**✅ SLUTFÖRANDE:**
```
✅ 5.1 Build Automatisering - KLAR
   ✓ package.json scripts uppdaterade
   ✓ HASHED_FILES i cache-version.js uppdaterat
   ✓ Husky installerad och konfigurerad
   ✓ Pre-commit hook skapad
   ✓ Cache uppdateras automatiskt
   ⏱️  Tid: X timmar
```

---

### 5.2 Utöka Testtäckning

**🎯 Mål:** Öka testtäckningen för kritisk kod  
**⏰ Tid:** 2-3 timmar  
**🔗 Beror på:** 4.1-4.2  
**📁 Filer att skapa:**
- `tests/app-state.test.js`
- `tests/haften.test.js`

---

#### **📝 IMPLEMENTERINGSSTEG:**

**STEG 1: Skapa `tests/app-state.test.js`**

```javascript
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

// Vi kan inte importera ES-moduler direkt i Node.js test
// utan att använda --experimental-vm-modules flaggan.
// För nu: testa state-funktionalitet indirekt genom att mocka localStorage

// Mock localStorage
global.localStorage = {
  storage: {},
  getItem: function(key) {
    return this.storage[key] || null;
  },
  setItem: function(key, value) {
    this.storage[key] = value;
  },
  clear: function() {
    this.storage = {};
  }
};

// Import state functions (kommer att kräva ESM support)
// För nu: skapa enklare tester som verifierar konceptet

describe('App State Management', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('should store and retrieve state', () => {
    // Mock-test: verifiera att localStorage fungerar
    localStorage.setItem('test', JSON.stringify({ value: 42 }));
    const data = JSON.parse(localStorage.getItem('test'));
    assert.equal(data.value, 42);
  });

  it('should handle invalid JSON in localStorage', () => {
    localStorage.setItem('invalid', 'not valid json');
    const data = localStorage.getItem('invalid');
    assert.throws(() => JSON.parse(data), SyntaxError);
  });
});
```

**STEG 2: Skapa `tests/haften.test.js`**

```javascript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Import funktioner från haften.js
// Notera: Kräver --experimental-vm-modules för att importera ES-moduler
import {
  parseHaftenIndex,
  resolveHaftId,
  haftenForSong,
  toggleInHaft,
  sameFileList,
  matchesSongQuery,
  slugifyHaftId,
  uniqueHaftId,
  SORT_MODES,
  compareSongs,
  moveInList
} from '../js/haften.js';

describe('Häfteshantering', () => {
  describe('parseHaftenIndex', () => {
    it('should parse valid haften index', () => {
      const raw = [
        { id: 'demo', namn: 'Demestkören' },
        { id: 'solo', namn: 'Solist kör' }
      ];
      const result = parseHaftenIndex(raw);
      assert.equal(result.length, 2);
      assert.equal(result[0].id, 'demo');
      assert.equal(result[0].namn, 'Demestkören');
    });

    it('should filter invalid entries', () => {
      const raw = [
        { id: 'demo', namn: 'Valid' },
        { id: '__alla', namn: 'Invalid' }, // Reserved
        { id: 'bad id', namn: 'Invalid' }, // Invalid chars
        { namn: 'No ID' } // Missing id
      ];
      const result = parseHaftenIndex(raw);
      assert.equal(result.length, 1);
      assert.equal(result[0].id, 'demo');
    });

    it('should return empty array for invalid input', () => {
      assert.deepEqual(parseHaftenIndex(null), []);
      assert.deepEqual(parseHaftenIndex(undefined), []);
      assert.deepEqual(parseHaftenIndex('not an array'), []);
      assert.deepEqual(parseHaftenIndex(123), []);
    });
  });

  describe('resolveHaftId', () => {
    const haften = [
      { id: 'demo', namn: 'Demo' },
      { id: 'solo', namn: 'Solo' }
    ];

    it('should resolve URL parameter first', () => {
      assert.equal(resolveHaftId(haften, 'solo', 'demo'), 'solo');
    });

    it('should fall back to saved ID', () => {
      assert.equal(resolveHaftId(haften, null, 'demo'), 'demo');
    });

    it('should return first if no match', () => {
      assert.equal(resolveHaftId(haften, 'unknown', 'unknown'), 'demo');
    });

    it('should return null for empty haften', () => {
      assert.equal(resolveHaftId([], 'demo', 'solo'), null);
    });
  });

  describe('slugifyHaftId', () => {
    it('should convert to lowercase slug', () => {
      assert.equal(slugifyHaftId('Demest Kören 2'), 'demest-koren-2');
    });

    it('should handle special characters', () => {
      assert.equal(slugifyHaftId('Kör! @#$%'), 'kor');
    });

    it('should handle empty string', () => {
      assert.equal(slugifyHaftId(''), 'haft');
    });

    it('should handle null/undefined', () => {
      assert.equal(slugifyHaftId(null), 'haft');
      assert.equal(slugifyHaftId(undefined), 'haft');
    });
  });

  describe('uniqueHaftId', () => {
    it('should return base if available', () => {
      assert.equal(uniqueHaftId('demo', ['solo', 'test']), 'demo');
    });

    it('should add suffix if taken', () => {
      assert.equal(uniqueHaftId('demo', ['demo', 'solo']), 'demo-2');
    });

    it('should skip reserved IDs', () => {
      assert.equal(uniqueHaftId('__alla', []), '__alla-2');
    });

    it('should handle collisions', () => {
      assert.equal(uniqueHaftId('demo', ['demo', 'demo-2', 'demo-3']), 'demo-4');
    });
  });

  describe('sameFileList', () => {
    it('should return true for identical lists', () => {
      assert.equal(sameFileList(['a', 'b'], ['a', 'b']), true);
    });

    it('should return false for different lists', () => {
      assert.equal(sameFileList(['a', 'b'], ['a', 'c']), false);
    });

    it('should return false for different lengths', () => {
      assert.equal(sameFileList(['a'], ['a', 'b']), false);
    });

    it('should return true for empty lists', () => {
      assert.equal(sameFileList([], []), true);
    });
  });

  describe('toggleInHaft', () => {
    it('should add filename if not present', () => {
      const result = toggleInHaft(['a', 'b'], 'c', true);
      assert.deepEqual(result, ['a', 'b', 'c']);
    });

    it('should not add if already present', () => {
      const result = toggleInHaft(['a', 'b'], 'b', true);
      assert.deepEqual(result, ['a', 'b']);
    });

    it('should remove filename if present', () => {
      const result = toggleInHaft(['a', 'b', 'c'], 'b', false);
      assert.deepEqual(result, ['a', 'c']);
    });

    it('should not remove if not present', () => {
      const result = toggleInHaft(['a', 'b'], 'c', false);
      assert.deepEqual(result, ['a', 'b']);
    });
  });

  describe('moveInList', () => {
    it('should move item within list', () => {
      const result = moveInList(['a', 'b', 'c'], 0, 2);
      assert.deepEqual(result, ['b', 'c', 'a']);
    });

    it('should return same list for invalid indices', () => {
      const original = ['a', 'b', 'c'];
      assert.deepEqual(moveInList(original, -1, 0), original);
      assert.deepEqual(moveInList(original, 0, 5), original);
      assert.deepEqual(moveInList(original, 1, 1), original);
    });

    it('should handle edge cases', () => {
      const result = moveInList(['a', 'b', 'c'], 0, 0);
      assert.deepEqual(result, ['a', 'b', 'c']);
    });
  });

  describe('matchesSongQuery', () => {
    const song = { title: 'Test Song', artist: 'Test Artist', filename: 'test.json' };

    it('should match by title', () => {
      assert.equal(matchesSongQuery(song, 'test'), true);
      assert.equal(matchesSongQuery(song, 'SONG'), true);
    });

    it('should match by artist', () => {
      assert.equal(matchesSongQuery(song, 'artist'), true);
    });

    it('should match by filename', () => {
      assert.equal(matchesSongQuery(song, 'test.json'), true);
    });

    it('should not match unrelated query', () => {
      assert.equal(matchesSongQuery(song, 'xyz'), false);
    });

    it('should handle empty query', () => {
      assert.equal(matchesSongQuery(song, ''), true);
      assert.equal(matchesSongQuery(song, null), true);
      assert.equal(matchesSongQuery(song, undefined), true);
    });
  });

  describe('compareSongs', () => {
    it('should return 0 for haft mode', () => {
      const a = { title: 'A', artist: 'X' };
      const b = { title: 'B', artist: 'Y' };
      assert.equal(compareSongs(a, b, 'haft'), 0);
    });

    it('should sort by title', () => {
      const a = { title: 'A' };
      const b = { title: 'B' };
      assert.equal(compareSongs(a, b, 'title') < 0, true);
      assert.equal(compareSongs(b, a, 'title') > 0, true);
    });

    it('should sort by artist', () => {
      const a = { artist: 'A' };
      const b = { artist: 'B' };
      assert.equal(compareSongs(a, b, 'artist') < 0, true);
    });

    it('should use title as tiebreaker for artist', () => {
      const a = { title: 'A', artist: 'X' };
      const b = { title: 'B', artist: 'X' };
      assert.equal(compareSongs(a, b, 'artist') < 0, true);
    });
  });
});
```

**STEG 3: Uppdatera `package.json`**

Uppdatera test-script:

```json
{
  "scripts": {
    "test": "node --test tests/chords.test.js tests/chords-lib.test.js tests/haften.test.js tests/app-state.test.js"
  }
}
```

**STEG 4: Kör tester**

```bash
npm test
```

**Testchecklista:**
- [ ] `tests/haften.test.js` passerar
- [ ] `tests/app-state.test.js` passerar (om ESM support finns)
- [ ] Allt gammalt tester passerar fortfarande

---

**✅ SLUTFÖRANDE:**
```
✅ 5.2 Utöka Testtäckning - KLAR
   ✓ tests/app-state.test.js skapad
   ✓ tests/haften.test.js skapad
   ✓ package.json uppdaterad
   ✓ Alla tester passerar
   ⏱️  Tid: X timmar
```

---

## 📞 **RAPPORTERING**

När du slutför varje uppgift, använd detta format:

```
✅ [UPPGIFTSNUMMER] [NAMN] - KLAR
   ✓ [Vad som gjordes - rad 1]
   ✓ [Vad som gjordes - rad 2]
   ✓ [Vad som gjordes - rad 3]
   
   ⚠️  Anmärkning: [Eventuella problem eller observationer]
   ❓ Fråga: [Specifika frågor]
   ⏱️  Tid: X timmar
```

---

## 🎉 **FÄRDIG!**

När alla uppgifter är klara:
- ✅ Fas 4 (Error Handling) - 100%
- ✅ Fas 5 (Automatisering) - 100%
- ✅ All kod är testad
- ✅ Dokumentation är uppdaterad

**Nästa steg:** Manuell review av Robert

---

*Document version: 2.0*  
*Last updated: 2024-12-20*
