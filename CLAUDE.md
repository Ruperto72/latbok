# CLAUDE.md — Låtbok

## Projektöversikt

PWA för körsånger, hostad på GitHub Pages. Ingen backend i produktion — `POST /save-song`
och `POST /set-song-haften` fungerar bara lokalt via `python server.py`.

## Byggsystem

Appens JS-moduler ligger i `js/` (`app-*.js`, `chords.js`, `haften.js`); `index.html`, `style.css` och `sw.js` ligger i roten — `sw.js` måste ligga där för att kontrollera hela appen. Node-skripten för bygget ligger i `scripts/` och laddas aldrig av webbläsaren. GitHub Pages serverar direkt från roten — `dist/` är gitignorerad och används bara som lokal byggd kopia:

```bash
npm run dist   # stämplar sw.js + bygger dist/ med esbuild + kopierar assets
npm test       # enhetstester för chords.js, haften.js och ackordbiblioteket
python -m unittest discover -s tests   # tester för server.py
```

`.github/workflows/test.yml` kör `npm test`, servertesterna och `npm run cache:check` på varje push
och pull request.

När du ändrar en fil i roten ska motsvarande fil i `dist/` uppdateras också, antingen via `npm run dist` eller manuellt.

## Versionsnummer

`version` i `package.json` (och `package-lock.json`) bumpas för varje commit som ändrar
appens kod eller beteende — den håller inte synk med git-historiken automatiskt, så det
måste göras för hand vid varje sådan commit:

- **Buggfix** (rättar felaktigt beteende utan att lägga till något nytt): +0.0.1
- **Ny funktion**: +0.1.0 (nollställ patch-siffran)

Rena data-/dokumentationsändringar (nya låtar, README, kommentarer) kräver ingen bump.

Versionen visas överst i inställningsbladet (`#appVersion` i `index.html`). `npm run cache`
stämplar in den från `package.json` före cache-hashningen, och `npm run cache:check` felar
om den inte stämmer — kör alltså `npm run dist` efter en bump.

## Service Worker & mobilcache

`sw.js` (och `dist/sw.js`) cachar statiska filer med **cache-first**. Mobila enheter fastnar i gammal cache om `CACHE_NAME` inte byts.

`CACHE_NAME` stämplas automatiskt med en hash av de cachade källfilerna
(`index.html`, alla moduler i `js/`, `style.css`, `manifest.json`):

```bash
npm run cache         # stämplar sw.js — körs automatiskt av npm run dist
npm run cache:check   # felar om sw.js inte matchar källfilerna (körs i CI)
```

**Regel: kör `npm run dist` (eller `npm run cache`) innan du committar en ändring i
någon av de filerna, och ta med `sw.js` i commiten.** CI kör `npm run cache:check`
och felar annars. `dist/sw.js` skrivs av bygget och behöver inte röras för hand.

**Ny JS-modul:** lägg den i `js/` och lägg till den i `HASHED_FILES`
(`scripts/cache-version.js`), `PRECACHE_URLS` (`sw.js`) och som `modulepreload` i
`index.html`. `cache:check` följer importerna från `js/app-main.js` och felar om en modul
saknas i någon av listorna.

## Moduler

`js/app-main.js` är startpunkten (`init()`, globala händelser, `window`-exporterna som
`onclick`-attributen i HTML:en anropar, service workern). Resten:

- `app-state.js` — konstanter och `state`, allt tillstånd som ändras under körning.
  Importerade variabler kan inte tilldelas om, så skriv alltid `state.songs = …`.
  Läs via selektorerna `getCurrentSong()`, `getSongList()` och `isSongEditorActive()`.
  `loadState()`/`saveState()` sparar bara inställningarna (nyckeln `latbok-preferences`) —
  aldrig låtdata, som hämtas network-first så att ändringar når mobilerna
- `app-actions.js` — låtladdning, häftesbyte, val av låt, visningsinställningar
  och omladdningen vid ny version (`scheduleSwReload()`)
- `app-render.js` — all HTML-generering: låtlista, låtvisning, redigerarna, häftesdialogens listor
- `app-ui.js` — mobilbladet, sidopanelen, ackordpopupen, kolumnjustering, wake lock
- `app-auto-scroll.js` — autoscroll
- `app-editor.js` — låtredigeraren, varianteditorn, häfteshanteraren och importen

En ny funktion som anropas från ett `onclick`-attribut måste också läggas i
`Object.assign(window, …)` i `app-main.js`.

## Ackordbiblioteket

`CHORD_LIB` i `chords.js` ska ha alla 12 grundtoner i varje kategori (dur, moll, 7, m7,
6, m6, maj7, maj9, sus4, 7sus4, sus2, add9, dim, dim7, aug, 9, m7b5, 7+). En stavning per grundton räcker —
`lookupChord()` slår upp enharmoniska namn (`Ebm` → `D#m`).

**Appen stavar alltid med #.** Biblioteket har bara `C# D# F# G# A#` som nycklar,
`transposeChordName()` svarar alltid med `NOTES_SHARP`, och `preferSharpSpelling()` byter
b mot # vid import (anropas i `parseUgImportText()` på varje ackordrad och på tonarten).
`NOTES_FLAT` och `toEnharmonic()` finns kvar för att *tolka* b-stavad indata — aldrig för
utdata. Alla fem bytena är två tecken mot två tecken, så kolumnpositionerna i en ackordrad
överlever normaliseringen; `Cb`/`Fb` lämnas därför orörda.

`tests/chords-lib.test.js` räknar ut tonerna ur `frets` (stämning E A D G B E) och jämför
med ackordformeln, kollar att grundtonen ligger i basen och att alla greppade band ryms i
diagramfönstret `baseFret`…`baseFret+3`. Lägg aldrig till ett grepp utan att köra `npm test`.

## Låtdata

- `songs/index.json` — hela poolen: filnamnen för alla låtar, i alfabetisk ordning. Styr inte menyordningen — det gör häftesfilen (se nedan)
- `songs/*.json` — en fil per låt
- `songs/template.json` — mall för nya låtar
- Song-filer hämtas **network-first** av service workern, så de uppdateras utan cache-bump.
  `loadSongs()` hämtar dem med `fetchFresh()` (`cache: 'no-cache'`) — annars svarar
  webbläsarens HTTP-cache med gammal data i upp till 10 min (GitHub Pages `max-age=600`),
  även genom service workern
- En PWA som öppnas från hemskärmen väcks oftast ur bakgrunden, så `init()` körs inte.
  `refreshSongsInBackground()` (`app-actions.js`) körs därför vid `visibilitychange` →
  synlig: högst en gång per minut, inte offline eller i redigerarna, och ritar bara om
  när låtar eller häften faktiskt ändrats — och inte låtvyn under autoscroll
- `loadSongs()` hämtar poolen (`songs/index.json`) och häftesregistret med alla häftens
  listor **parallellt**. Låtfilerna hämtas sedan parallellt. Lägg inte in nya `await` i följd där; varje
  sådan kostar en nätverksrunda
- Allt tillstånd sätts på en gång sist i `loadSongsImpl()`, utan `await` emellan, och bara
  om ingen nyare laddning startat (`state.loadSeq`). `loadSongs()` svarar `'ok'`, `'fel'`
  (tillståndet orört) eller `'inaktuell'`. 404 betyder att filen inte finns; andra fel
  behåller det som redan är laddat

**Se [SONGS_GUIDE.md](SONGS_GUIDE.md) för steg-för-steg instruktioner när du lägger till nya låtar.**

## Häften

Ett häfte är ett urval ur låtpoolen — varje kör ser sitt eget.

- `songs/index.json` — hela poolen, alla låtfiler (alfabetisk ordning)
- `songs/haften/index.json` — `[{ "id": "demestkoren", "namn": "Demestkören" }]`
- `songs/haften/<id>.json` — filnamnen som ingår, i menyordning (sortera aldrig om)

Aktivt häfte väljs via `?haft=<id>` → `localStorage` → första häftet. Pseudo-häftet
`__alla` ("Alla låtar") visar hela poolen och läggs till så snart minst ett häfte är
definierat — även i produktion, så det går att välja från mobilen.

**Reserverade id:n:** `RESERVED_HAFT_IDS` i `haften.js` (`__alla` och `index`) speglas av
`RESERVED_HAFT_IDS` i `server.py`, och båda måste hållas i synk. `index` är reserverat för
att `songs/haften/<id>.json` annars pekar ut häftesregistret självt — ett häfte som heter
"Index" får därför id `index-2` via `uniqueHaftId()`.

Häften administreras i dialogen "Hantera häften" (`openHaftManagerDialog()`, under
⚙ Inställningar) — häftesväljare, namnfält, **+ Skapa**, och två kolumner: hela
låtpoolen med kryssruta per låt till vänster, häftets låtar i menyordning till höger.
Bara lokalt; raden `#mobileHaftRow` döljs annars av `isLocal`-checken i `init()`.

- Ändringar hålls i `haftManager` tills **💾 Spara häftet** → ett `POST /save-haft`
  `{ id, namn, filenames }`. `haftManagerDirty()` jämför mot `sparatNamn`/`sparadeFiler`
  och varnar innan man byter häfte eller stänger
- Id:t räknas ut från namnet med `slugifyHaftId()` + `uniqueHaftId()`; ordningen ändras
  med `moveInList()`, medlemskap med `toggleInHaft()` (nya låtar hamnar sist)
- `renderHaftManagerPool()` ritar bara om vid sökning eller häftesbyte —
  `syncHaftManagerPoolChecks()` uppdaterar kryssrutorna på plats så scrollpositionen
  överlever ett klick

`songs` innehåller bara **aktivt häftes** låtar, så poolkolumnen kan inte hämta titlar
därifrån. `state.pool` + `state.poolMeta` (`app-state.js`) håller hela poolen; `ensurePoolMeta()`
fyller på titlar för resten och måste köras om efter `loadSongs(true)`, som nollställer
`poolMeta`.

Kryssrutorna i låtredigeraren finns kvar som genväg för enstaka låtar och anropar
`POST /set-song-haften`. Se [SONGS_GUIDE.md](SONGS_GUIDE.md) för handredigering.

## Radering

Två endpoints i `server.py`, båda bara lokalt och båda bakom en `confirm()` som visar
konsekvensen:

- `POST /delete-haft { id }` — tar bort posten ur `songs/haften/index.json` och raderar
  `songs/haften/<id>.json`. Låtfilerna rörs inte. Knappen 🗑 Radera häftet i häftesvyn
- `POST /delete-song { filename }` — plockar låten ur `songs/index.json`, ur varje häfte
  som innehåller den, och raderar `songs/<filnamn>`. Knappen 🗑 Radera låt i låtredigeraren

`/delete-song` kräver att filnamnet finns i `songs/index.json`. **Referenserna skrivs före filen tas
bort** — ett avbrott mitt i ska lämna en föräldralös fil, inte ett häfte som pekar på
något som saknas.

Efter en radering kör klienten `loadSongs(true)`, som bygger om `pool`, `poolMeta`,
`haften` och `haftLists` från disk. Raderas det aktiva häftet nollställs `currentHaftId`
först så att `resolveHaftId()` väljer ett nytt.

## HTML-rendering

Allt som kommer från låtfiler, häften eller användarinmatning och skrivs in i
`innerHTML` — även i attribut som `value="…"` och `data-file="…"` — går genom
`escHtml()` (`js/chords.js`). Den tål tal, `null` och `undefined`, så den kan läggas
runt vilket fält som helst. Bygg aldrig HTML med ett oescapat låtfält, inte ens
siffror som `bpm`. `onclick`-attribut får bara innehålla fasta funktionsnamn och index,
aldrig låtdata.

## Spotify-länkar

`renderSong()` visar en ikonlänk bredvid titeln: grön Spotify-ikon (`SPOTIFY_ICON`) om låten
har ett giltigt `spotifyUrl`, annars grå med förstoringsglas (`SPOTIFY_SEARCH_ICON`) — en
söklänk som byggs av artist och titel vid varje rendering. Ikonerna är inbäddad SVG i
`app-render.js` med färgerna i `style.css`; länken har bara `aria-label`/`title`, ingen text.
Spara aldrig sök-URL:er i låtfilerna; fältet är bara för verifierade direktlänkar.
LLM-gissade track-id:n ser rimliga men leder ingenstans — slå upp dem innan de committas.

- `normalizeSpotifyUrl()` (`js/chords.js`) är den enda vägen in: trimmar, gör `http` till
  `https` och `spotify:track:…` till en webblänk, och svarar `''` för allt som inte går
  till `open.spotify.com`. Värdet hamnar i `href`, där `escHtml()` inte stoppar
  `javascript:` — rendera aldrig `s.spotifyUrl` direkt
- Redigeraren (`setSpotifyUrl()` i `app-editor.js`) sparar den normaliserade länken,
  tar bort nyckeln när fältet töms och visar `#sed-spotify-warn` om länken inte känns igen
- **Android** får `spotifyAndroidIntent()` som `href` — en Chrome-intent mot
  `com.spotify.music` med webblänken som `browser_fallback_url`, eftersom en vanlig
  https-länk från en installerad PWA öppnas i en Chrome-flik. **iOS** får webblänken,
  som är en universal link och öppnar appen själv. Ingen av dem är verifierad på enhet

## Lokal server (server.py)

Servern skriver och raderar filer utan inloggning och är därför låst till den egna datorn:

- **Lyssnar bara på `127.0.0.1:8005`** — inte på LAN. Redigering från mobilen fungerar inte
- **`Host` måste vara `localhost:8005` eller `127.0.0.1:8005`** (403 annars) — skydd mot
  DNS-rebinding
- **`Content-Type: application/json` krävs** (415 annars). Det tvingar fram en
  CORS-preflight som servern aldrig godkänner, så en främmande webbsida kan inte skriva
  via webbläsaren. Lägg **aldrig** tillbaka `Access-Control-Allow-Origin`
- **Max 10 MB** per request (413). Ogiltig JSON eller annat än ett JSON-objekt ger 400
- **Låtfilnamn måste matcha `^[a-z0-9_-]+\.json$`** i alla endpoints (`_valid_song_filename()`).
  Regeln speglas av `isValidSongFilename()` i `js/haften.js`, som `saveNewSongToBackend()`
  kontrollerar före anropet — **håll dem i synk**, precis som `RESERVED_HAFT_IDS`.
  `index.json` och `template.json` är reserverade (`RESERVED_SONG_FILENAMES`)
- **Nya låtar sparas med `ny: true`** i `POST /save-song` och får 409 om filen redan finns
- Alla 4xx-svar loggas som `WARNING` via `_reject()` med metod, sökväg, IP och det
  avvisade värdet (loggat med `%r`, så radbrytningar i indata inte kan förfalska loggrader)

Med curl: `curl -X POST localhost:8005/… -H 'Content-Type: application/json' -d '{…}'`.

## Import från urklipp

Importdialogen (`openUgImportDialog()`) sparar via `POST /save-song` och är därför
**bara tillgänglig lokalt**, precis som låtredigeraren. Raden "Importera" i mobilbladet
(`#mobileImportRow`) döljs via `isLocal`-checken i `init()`, och `openUgImportDialog()`
returnerar direkt om appen inte körs på localhost. Koden använder fortfarande
`ug`-prefix internt (`ugImport*`, `.ug-import-*`) sedan funktionen var Ultimate
Guitar-specifik — texten i gränssnittet är källoberoende.
