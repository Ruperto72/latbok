// ─── Låtbok — app-auto-scroll.js ───

import { saveState, state } from './app-state.js';
import { scheduleSwReload } from './app-actions.js';
import { updateMobileScrollBtn } from './app-ui.js';

// Start/stopp från knappen eller mellanslag. Bara ett stopp användaren själv gör
// får trigga en väntande omladdning — inte stoppet vid låtens slut eller när
// changeHaft/selectSong stänger av scrollen mitt i ett byte.
export function userToggleAutoScroll() {
  toggleAutoScroll();
  if (!state.scrollActive) scheduleSwReload();
}

export function toggleAutoScroll() {
  state.scrollActive = !state.scrollActive;
  updateMobileScrollBtn();
  const display = document.getElementById('songDisplay');
  if (state.scrollActive) {
    state.scrollLastTime = null;
    state.scrollPos = window.scrollY;
    state.scrollLastSet = Math.floor(state.scrollPos);
    if (display) display.classList.add('autoscrolling');
    state.scrollRAF = requestAnimationFrame(autoScrollStep);
  } else {
    cancelAnimationFrame(state.scrollRAF);
    state.scrollRAF = null;
    if (display) {
      display.classList.remove('autoscrolling');
      display.style.transform = '';
    }
  }
}

// Positionen hålls som flyttal och delas i två: heltalsdelen sätts som riktig
// scrollposition, bråkdelen läggs på låttexten som translateY() på GPU:n.
// Sidan rör sig då i exakt rätt takt varje bildruta i stället för att hoppa en
// hel pixel var tredje–fjärde ruta. När heltalsdelen ökar nollställs bråkdelen
// i samma bildruta, så skarven syns inte.
function autoScrollStep(ts) {
  if (!state.scrollActive) return;
  const display = document.getElementById('songDisplay');
  if (state.scrollLastTime !== null) {
    // Användaren har scrollat för hand → fortsätt därifrån
    if (Math.abs(window.scrollY - state.scrollLastSet) > 1) state.scrollPos = window.scrollY;
    // Tak på dt så att en bakgrundsflik eller ett tappat ramfönster inte ger ett ryck
    const dt = Math.min(ts - state.scrollLastTime, 100) / 1000;
    state.scrollPos += state.scrollLevel * 6 * dt;
    const whole = Math.floor(state.scrollPos);
    if (whole !== state.scrollLastSet) {
      window.scrollTo(0, whole);
      state.scrollLastSet = whole;
    }
    // Stanna automatiskt vid sidans slut
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      toggleAutoScroll();
      return;
    }
    // Bråkdelen räknas mot den faktiska scrollpositionen, så att det blir rätt
    // även om webbläsaren avrundar scrollTo() till enhetspixlar
    const frac = Math.max(0, Math.min(1, state.scrollPos - window.scrollY));
    if (display) display.style.transform = `translate3d(0, ${-frac.toFixed(3)}px, 0)`;
  }
  state.scrollLastTime = ts;
  state.scrollRAF = requestAnimationFrame(autoScrollStep);
}

export function changeScrollSpeed(dir) {
  state.scrollLevel = Math.max(1, Math.min(9, state.scrollLevel + dir));
  const msl = document.getElementById('mobileScrollSpeedLabel');
  if (msl) msl.textContent = state.scrollLevel;
  saveState();
}
