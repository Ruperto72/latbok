# 🎯 CLAUDE TODO - Låtbok

*Senast uppdaterad: 2024-12-20*  
*Fokus: Fas 4 - Error Handling*

---

## 🚨 **AKTUELLT FOKUS**

### **Fas 4: Kodkvalitet & Error Handling** *(Högsta prioritet)*

---

## 📌 **NÄSTA UPPGIFT: 4.1 Central Error Handling**

**⏰ Tid:** 3-4 timmar  
**🎯 Mål:** Skapa ett centralt error handling-system

### **📝 STEG-FÖR-STEG**

#### STEG 1: Skapa `js/app-errors.js`
```bash
# Skapa filen
# (i VS Code: Ctrl+N, spara som js/app-errors.js)
```

**Innehåll:**
- `AppError` class
- `ValidationError`, `NetworkError`, `NotFoundError` subklasser
- `logError()` funktion
- `showError(message, error, duration)` funktion
- `showWarning(message, duration)` funktion
- `showLoading(message)` funktion
- `withErrorHandling(fn)` HOC
- `escHtml(s)` helper

**Template:**
```javascript
// ─── js/app-errors.js ───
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

export function showError(message, error, duration = null) {
  const display = document.getElementById('songDisplay');
  if (!display) return;
  
  const code = error?.code || 'FEL';
  const details = error?.details ? Object.entries(error.details)
    .map(([k, v]) => `${k}: ${v}`).join(', ') : '';
  
  display.innerHTML = `
    <div class="error-message" role="alert" aria-live="assertive">
      <div class="error-icon">\u26A0\uFE0F</div>
      <div class="error-content">
        <h3>Fel</h3>
        <p class="error-main">${escHtml(message)}</p>
        ${details ? `<p class="error-details">${escHtml(details)}</p>` : ''}
        <p class="error-code">${escHtml(code)}</p>
      </div>
      ${duration ? '' : '<button onclick="location.reload()" class="error-reload">Ladda om</button>'}
    </div>
  `;
  
  if (duration) {
    setTimeout(() => {
      if (display.innerHTML.includes('error-message')) {
        import('./app-render.js').then(({ renderSong }) => renderSong());
      }
    }, duration);
  }
}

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
        import('./app-render.js').then(({ renderSong }) => renderSong());
      }
    }, duration);
  }
}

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

export function clearMessage() {
  const display = document.getElementById('songDisplay');
  if (display && display.innerHTML.includes('error-message')) {
    import('./app-render.js').then(({ renderSong }) => renderSong());
  }
}

export function withErrorHandling(fn, context = {}) {
  return async function(...args) {
    try {
      return await fn.apply(this, args);
    } catch (error) {
      console.error('App Error:', {
        message: error.message,
        code: error.code,
        details: error.details,
        context,
        timestamp: new Date().toISOString(),
        stack: error.stack
      });
      
      if (error.isUserFacing) {
        showError(error.message, error);
      } else {
        showError('Ett ov\u00E4ntat fel uppstod', error);
      }
      throw error;
    }
  };
}

// Validation Error
export class ValidationError extends AppError {
  constructor(message, field, value) {
    super(message, 'VALIDATION_ERROR', { field, value }, true);
  }
}

// Network Error
export class NetworkError extends AppError {
  constructor(message, url, status) {
    super(message, 'NETWORK_ERROR', { url, status }, true);
  }
}

// Not Found Error
export class NotFoundError extends AppError {
  constructor(resourceType, identifier) {
    super(`${resourceType} hittades inte`, 'NOT_FOUND', { resourceType, identifier }, true);
  }
}

// HTML escape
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

#### STEG 2: Lägg till CSS i `style.css`

Lägg till **i slutet** av `style.css`:
```css
/* ========================================
   Error/Warning/Loading Messages
   ======================================== */

.error-message,
.warning-message,
.loading-message {
  text-align: center;
  padding: 40px 20px;
  font-family: 'DM Sans', sans-serif;
  margin: 20px;
  border-radius: 8px;
}

.error-message {
  color: #f88;
  background: rgba(248, 136, 136, 0.05);
}

.warning-message {
  color: #f8a;
  background: rgba(248, 184, 136, 0.05);
}

.error-icon,
.warning-icon {
  font-size: 40px;
  margin-bottom: 12px;
}

.error-content h3,
.error-main {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 8px;
}

.error-details {
  font-size: 12px;
  color: var(--text-dim);
  margin-bottom: 8px;
  font-family: 'JetBrains Mono', monospace;
}

.error-code {
  font-size: 11px;
  color: var(--text-dim);
  font-family: 'JetBrains Mono', monospace;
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
}

.error-reload:hover {
  opacity: 0.85;
  background: #f99;
}

.loading-message {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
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

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 768px) {
  .error-message,
  .warning-message {
    margin: 10px;
    padding: 20px 12px;
  }
  
  .error-icon {
    font-size: 32px;
  }
}
```

#### STEG 3: Uppdatera `js/app-main.js`

1. **Lägg till import i toppen:**
```javascript
// Lägg till bland de andra importerna
import { showError, showWarning, showLoading } from './app-errors.js';
```

2. **Uppdatera `init()` funktion:**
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
    showError('Ett fel uppstod vid start', e);
  }
}
```

#### STEG 4: Testa

**Kontrollera i webbläsaren:**
- [ ] Starta applikationen → Visa loading-meddelande
- [ ] Ta bort `songs/index.json` temporärt → Visa error-meddelande
- [ ] Klicka på "Ladda om" → Återställ och fungerar
- [ ] Lägg tillbaka `songs/index.json` → Allt fungerar

**Konsoll:**
- [ ] Inga errors i konsolen
- [ ] Loading-meddelandet försvinner när laddning är klar

---

## 📋 **KOMPLETT ÅTERSTÅENDE CHECKLISTA**

### 🟡 **FAS 4: Error Handling** *(Prioritet 1)*

#### 4.1 Central Error Handling
- [ ] Skapa `js/app-errors.js` (se template ovan)
- [ ] Lägg till CSS i `style.css` (se CSS ovan)
- [ ] Uppdatera `js/app-main.js` (import + init)
- [ ] Testa alla meddelandetyper
- [ ] ➜ **Rapportera: "✅ 4.1 KLAR"**

#### 4.2 Uppdatera loadSongs med Error Handling
- [ ] Importera error-klasser i `js/app-actions.js`
- [ ] Uppdatera `loadSongsImpl()` med validering för:
  - `poolResp` (network error)
  - `poolFiles` (måste vara array)
  - `haftenResp` (network error)
  - Varje låt-fetch (error handling)
- [ ] Uppdatera `changeHaft()` med:
  - `showLoading()`
  - Error handling
  - Återställning vid fel
- [ ] Uppdatera `reloadSongs()` med:
  - `showLoading()`
  - Error handling
- [ ] Uppdatera `selectSong()` med:
  - Index validering
  - Error handling
- [ ] Testa alla scenarier
- [ ] ➜ **Rapportera: "✅ 4.2 KLAR"**

#### 4.3 Service Worker Error Handling
- [ ] Lägg till `logSW()` funktion i `sw.js`
- [ ] Uppdatera `install` event med error handling
- [ ] Uppdatera `activate` event med error handling
- [ ] Dela upp `fetch` i:
  - `handleSongRequest()`
  - `handleStaticRequest()`
- [ ] Lägg till error listeners:
  - `self.addEventListener('error', ...)`
  - `self.addEventListener('unhandledrejection', ...)`
- [ ] Testa offline-läge
- [ ] ➜ **Rapportera: "✅ 4.3 KLAR"**

#### 4.4 server.py Error Handling
- [ ] Lägg till logging konfigurering
- [ ] Uppdatera `_read_json()` med error handling
- [ ] Uppdatera `_write_json()` med error handling
- [ ] Förbättra `_valid_song_filename()` validering
- [ ] Uppdatera alla POST-handlers med:
  - Size limits (10MB)
  - JSON validation
  - Specifika error responses
- [ ] Uppdatera `do_POST()` med try/catch
- [ ] Uppdatera main-block med exception handling
- [ ] Testa alla endpoints
- [ ] ➜ **Rapportera: "✅ 4.4 KLAR"**

---

### 🟢 **FAS 5: Automatisering** *(Prioritet 2)*

#### 5.1 Build Automatisering
- [ ] Uppdatera `package.json` scripts:
  ```json
  "prebuild": "npm run cache",
  "build": "npm run cache && esbuild ..."
  ```
- [ ] Uppdatera `HASHED_FILES` i `scripts/cache-version.js`
- [ ] Installera husky: `npm install husky --save-dev`
- [ ] Kör: `npx husky install`
- [ ] Uppdatera `package.json`: `"prepare": "husky install"`
- [ ] Skapa `.husky/pre-commit`:
  ```bash
  #!/bin/sh
  npm run cache --check
  npm test
  ```
- [ ] Testa build-process
- [ ] ➜ **Rapportera: "✅ 5.1 KLAR"**

#### 5.2 Utöka Testtäckning
- [ ] Skapa `tests/app-state.test.js`
- [ ] Skapa `tests/haften.test.js`
- [ ] Uppdatera `package.json` test script
- [ ] Kör `npm test` - alla tester ska passera
- [ ] ➜ **Rapportera: "✅ 5.2 KLAR"**

---

## 🎯 **PRIORITETSORDNING**

| # | Uppgift | Prioritet | Tid | Status |
|---|---------|-----------|-----|--------|
| 1 | **4.1 Central Error Handling** | ⭐⭐⭐⭐⭐ | 3-4h | ⏳ |
| 2 | **4.2 loadSongs Error Handling** | ⭐⭐⭐⭐ | 2-3h | ⏳ |
| 3 | **4.3 Service Worker** | ⭐⭐⭐ | 2h | ⏳ |
| 4 | **4.4 server.py** | ⭐⭐⭐ | 2h | ⏳ |
| 5 | **5.1 Build Automatisering** | ⭐⭐ | 2h | ⏳ |
| 6 | **5.2 Testtäckning** | ⭐⭐ | 3h | ⏳ |

---

## 📞 **RAPPORTSMALL**

När du slutför en uppgift, rapportera enligt detta format:

```
✅ 4.1 Central Error Handling - KLAR
   ✓ js/app-errors.js skapad (XXX rader)
   ✓ CSS tillagt i style.css
   ✓ js/app-main.js uppdaterad
   ✓ Alla meddelandetyper testade och fungerar
   
   ⚠️  Anmärkning: [om det finns några problem/observationer]
   
   ❓ Fråga: [om du har specifika frågor]
   
   ⏱️  Tid: 3.5 timmar
```

---

## 🚀 **SNABBSTART - BÖRJA HÄR**

### Kommandon för att komma igång:
```bash
# 1. Skapa app-errors.js
code js/app-errors.js

# 2. Öppna style.css och lägg till CSS
code style.css

# 3. Uppdatera app-main.js
code js/app-main.js

# 4. Starta dev server och testa
npm run watch
```

---

## 🔍 **FELSÖKNINGSGUIDE**

### ❌ **Problem: Import fungerar inte**
**Orsak:** Fel filnamn eller path  
**Lösning:**
- Kontrollera att filen existerar: `ls js/app-errors.js`
- Kontrollera path: ska vara `./app-errors.js` (relativ från js/)
- Kontrollera att exporten är korrekt

### ❌ **Problem: CSS appliceras inte**
**Orsak:** Fel klassnamn eller syntax  
**Lösning:**
- Öppna DevTools (F12) → Elements
- Kontrollera att CSS-filen laddas (Network-tab)
- Kontrollera att klassnamnen stämmer
- Kontrollera syntax (ingen missing semicolon/parentes)

### ❌ **Problem: Function not found**
**Orsak:** Fel import/export  
**Lösning:**
- Kontrollera att funktionen exporteras: `export function namn()`
- Kontrollera att funktionen importeras: `import { namn } from './fil.js'`
- Kontrollera filnamn (case-sensitive!)

### ❌ **Problem: Unicode-karaktärer visas fel**
**Orsak:** Teckenkodningsproblem  
**Lösning:** Använd Unicode-escape i JS-strängar:
- `⚠️` → `\u26A0\uFE0F`
- `ℹ️` → `\u2139\uFE0F`
- `Å` → `\u00C5`
- `å` → `\u00E5`

---

## 📚 **RESOURSER**

- **Dokumentation:** [MDN Web Docs](https://developer.mozilla.org/)
- **ES Modules:** [Guide](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
- **Service Worker:** [Google Guide](https://developers.google.com/web/fundamentals/primers/service-workers)
- **Node.js Test:** [Node:test](https://nodejs.org/api/test.html)

---

## ✨ **TIPS**

1. **Arbeta i små steg** - Testa varje ändring
2. **Använd DevTools** - Konsol och Network-tab är dina vänner
3. **Git commit ofta** - Gör små, atomära commits
4. **Testa på flera browsers** - Chrome, Firefox, Safari
5. **Mobile-first** - Testa mobilvy med Device Toolbar (F12 → Toggle Device Toolbar)

---

*Document version: 2.0*  
*Last updated: 2024-12-20*
