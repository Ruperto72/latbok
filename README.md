# Låtbok — Ackord & Text

En modern webbapp för körsånger med ackord, byggd som en PWA för GitHub Pages. ES-moduler, offline-stöd via Service Worker och valfritt byggsystem med esbuild.

![Låtboken på desktop — häftesväljare, låtlista, taktbaserad layout och ackorddiagram](docs/screenshots/desktop-huvudvy.png)

## Funktioner

### Visning
- **Taktbaserad layout** — varje rad visas som lika breda taktkolumner; ackord och text hålls ihop per takt
- **Ackorddiagram** — SVG-genererade gitarrgrepp visas automatiskt för varje låts unika ackord
- **Responsiv layout** — på mobil wrappas 4-taktsrader om till 2+2 utan att text pressas ihop
- **2-kolumnläge** — komprimera långa låtar med balanserade kolumner (desktop)
- **Justerbar textstorlek** — versrubriker och avstånd skalas proportionellt
- **Spotify-länk** — en ikon bredvid låttiteln. Den gröna Spotify-ikonen går direkt till låten när låtfilen har en `spotifyUrl`; den grå med förstoringsglas söker på artist och titel. På mobilen öppnas länken i Spotify-appen om den är installerad, annars på webben

Klicka på ett ackorddiagram för att se alternativa grepp för samma ackord:

![Greppvarianter för F-ackordet](docs/screenshots/ackordgrepp.png)

### Gränssnitt
En fast **bottenrad** används på alla enheter med tre knappar:
- **☰** — öppnar/stänger låtlistan
- **▶ Scrolla / ■ Stopp** — startar och stoppar autoscroll
- **⚙** — öppnar ett inställningsblad underifrån med: teckenstorlek, ackord av/på, transponering och scrollhastighet

På **desktop** finns även i inställningsbladet:
- **Kolumner** — växla 2-kolumnläge
- **Redigera låt** — öppna låtredaktören

Alla inställningar sparas lokalt på enheten.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/mobil-huvudvy.png" alt="Mobilvy med ackord över text"></td>
<td width="50%"><img src="docs/screenshots/installningar.png" alt="Inställningsbladet"></td>
</tr>
<tr>
<td><em>Mobilvy — en 4-taktersrad ombruten till 2+2</em></td>
<td><em>Inställningsbladet (⚙)</em></td>
</tr>
</table>

### Transponering
- **Tonartsbyte** med ♭/♯-knappar
- Ackorddiagrammen uppdateras automatiskt vid transponering

### Autoscroll
- **Jämnt flöde** — scrolla sidan automatiskt med ▶ Scrolla-knappen
- **Hastighetskontroll** — skala 1–9 justerar scrollhastigheten

### Häften per kör
- **Välj häfte** — väljaren högst upp i sidopanelen (visas när det finns mer än ett häfte)
- **Dela en länk** — `?haft=demestkoren` öppnar appen direkt i rätt häfte
- **Delad låtpool** — samma låt kan ingå i flera häften; en rättning slår igenom för alla
- **Alla låtar** — extra val som visar hela poolen, bara när appen körs lokalt
- **Hantera häften (lokalt)** — knappen **✎ Hantera häften** under ⚙ Inställningar öppnar en administrationsvy med hela låtpoolen till vänster och häftets menyordning till höger: kryssa i låtar, sök på titel/artist, byt namn, skapa nya häften och dra raderna (eller ▲▼) för att ordna om. Allt sparas med **💾 Spara häftet**; **🗑 Radera häftet** tar bort urvalet utan att röra låtfilerna

### Import från urklipp (lokalt)
Knappen **⭳ Från urklipp** (under ⚙ Inställningar) visas bara när appen körs lokalt, precis som låtredaktören. Den öppnar en dialog där du klistrar in ackord/text kopierad från valfri ackordsida (t.ex. Ultimate Guitar):
- **Tolkar automatiskt** — både ackordrader ovanför textrader och ackord inline i hakparenteser (`[G]text`), samt `[Vers]`/`[Refräng]`-headers, byggs om till Låtboks format med bibehållen kolumnjustering
- **Gissar titel/artist/tonart** — från en "Låt by Artist"-rad samt `Key:`/`Capo:`-rader om de finns med i den inklistrade texten (annars fyller du i själv)
- **Förhandsvisning** — se hur låten tolkats innan du sparar
- **Spara till fil** — skriver en ny låtfil via den lokala servern (`python server.py`), precis som låtredaktören

![Importdialogen med tolkad förhandsvisning](docs/screenshots/import.png)

### Låtredaktör (desktop)
Knappen **✎ Redigera låt** öppnar ett strukturerat redigeringsläge direkt i webbläsaren:
- **Metadata** — titel, artist, tonart, taktart, svårighet, capo och Spotify-länk. Spotify-länken kan klistras in direkt från Spotifys delningsmeny (även `spotify:track:…`); en länk som inte känns igen flaggas, och ett tomt fält tar bort länken
- **Ackordmallar** — skapa, byt namn på och ta bort mallar; alla rader som refererar till en mall uppdateras automatiskt
- **Delar & rader** — lägg till/ta bort delar och rader; välj ackordmall per rad eller skriv ackord fritt
- **Texteditering** — redigera lyrics direkt; använd `|` för att markera taktgränser
- **Spara till fil** — skriver ändringarna tillbaka till JSON-filen via en lokal server (fungerar på localhost)
- **Radera låt** — **🗑 Radera låt** tar bort låtfilen och städar bort låten ur alla häften den ingår i; bekräftelserutan visar vilka häften som berörs
- **Validering** — visar varningar för saknade fält, ogiltig taktart och okända ackord i realtid

### Tillgänglighet
- **Skip-link** — hoppa direkt till innehåll med tangentbordet
- **ARIA-attribut** — roller, etiketter och live-regioner för skärmläsare
- **Tangentbordsnavigering** — alla kontroller och låtlistan nåbara via Tab/Enter
- **Focus-visible** — tydlig fokusindikator

### Offline & PWA
- **Service Worker** — cache-first för statiska filer, network-first för låtdata
- **Installerbar** — lägg till på hemskärmen via webbläsaren
- **Fungerar utan nät** — alla låtar cachas vid första besöket

### Övrigt
- **Döljbar sidopanel** — fungerar på både mobil och desktop
- **Utskriftsvänlig** — skriv ut direkt från webbläsaren
- **Mörkt tema** med guldiga ackord

## Projektstruktur

```
latbok/
├── index.html          ← Huvudsida (HTML-skelett)
├── style.css           ← All styling
├── js/                 ← Appens ES-moduler
│   ├── app-main.js     ← Startpunkt: init, globala händelser, service worker
│   ├── app-state.js    ← Delat tillstånd, konstanter, inställningar
│   ├── app-actions.js  ← Låtladdning, häftesbyte, visningsinställningar
│   ├── app-render.js   ← HTML-generering (låtvisning, lista, redigerare)
│   ├── app-ui.js       ← Mobilblad, sidopanel, ackordpopup
│   ├── app-auto-scroll.js ← Autoscroll
│   ├── app-editor.js   ← Låtredigerare, varianteditor, häftesdialog, import
│   ├── haften.js       ← Häfteslogik (rena funktioner)
│   └── chords.js       ← Ackordbibliotek, transponering, SVG-diagram
├── sw.js               ← Service Worker (offline-caching)
├── package.json        ← npm-skript och devDependencies
├── scripts/
│   └── build.js        ← Fullständigt dist-bygge (esbuild + kopiera assets)
├── tests/
│   └── chords.test.js  ← Enhetstester (Node.js test runner)
├── README.md
└── songs/              ← Låtfiler (en JSON-fil per låt)
    ├── index.json      ← Lista med alla låtfiler (styr menyn)
    └── *.json          ← En fil per låt
```

## Lägga till en ny låt

### 1. Skapa en JSON-fil i `songs/`

#### Med ackordmallar (rekommenderat)

Definiera återkommande ackordföljder i `chordTemplates` och referera till dem med `@mallnamn` i `"c"`-fältet. Separera takter med `|` i både ackord och text.

```json
{
  "title": "Låtens namn",
  "artist": "Artist / Kompositör",
  "key": "Am",
  "timeSignature": "4/4",
  "difficulty": "Medel",
  "chordTemplates": {
    "vers": "Am|F|G|Am",
    "refr": "F|G|C|Am"
  },
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        { "c": "@vers", "l": "Här skrivs |texten uppdelad |i fyra |takter." },
        { "c": "@vers", "l": "Andra raden |med samma |ackord|följd." }
      ]
    },
    {
      "label": "Refräng",
      "lines": [
        { "c": "@refr", "l": "Refrängen |kan ha en |annan |ackordföljd." }
      ]
    }
  ]
}
```

Varje rad har två fält:
- `"c"` — ackordrad: antingen `@mallnamn` eller ackord separerade med `|`
- `"l"` — textrad separerad med `|` (ett segment per takt)

Giltiga värden för `difficulty`: `Lätt`, `Medel`, `Svår`

**Obs:** Om ett ord delas av ett taktstreck hanterar appen detta automatiskt — hela ordet visas i rätt takt.

### Förslag (anakrus) — text som börjar före första takten

Många visor börjar med en eller några stavelser innan första taktslaget. Markera detta med `.` (punkt) som första takt i ackordmallen — cellen renderas då kursivt med streckad taktlinje och utan ackordnamn.

**Tumregler:**

| | Förklaring |
|---|---|
| `.` som första takt | Förslag — texten visas kursivt med streckad kant |
| Antal `\|` i `c` och `l` | Måste vara lika — varje takt matchar ett lyrikavsnitt |
| `chordTemplates` | Återanvänd ackordföljder med `@mallnamn` |
| Avslutande `\|` | Ok att ha — sista cellen lämnas tom |

---

#### Exempel 1 — 4/4 utan förslag

```json
{
  "title": "En enkel visa",
  "artist": "Trad.",
  "key": "G",
  "timeSignature": "4/4",
  "difficulty": "Lätt",
  "chordTemplates": {
    "vers":    "G|D|Em|C",
    "refräng": "C|G|D|G"
  },
  "sections": [
    {
      "label": "Vers",
      "lines": [
        { "c": "@vers",    "l": "Solen skiner |över skog och |mark i dag |och det är |" },
        { "c": "@refräng", "l": "skönt att |vara här till |sist nu |äntligen." }
      ]
    }
  ]
}
```

---

#### Exempel 2 — 4/4 med förslag

```json
{
  "title": "Sommarpsalm",
  "artist": "Trad.",
  "key": "C",
  "timeSignature": "4/4",
  "difficulty": "Lätt",
  "chordTemplates": {
    "vers_a": ".|C|Am|F|G",
    "vers_b": ".|F|G|C|C"
  },
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        { "c": "@vers_a", "l": "Nu är det |dags att |sjunga vår |sommarvisa |" },
        { "c": "@vers_b", "l": "för dig och |mig och |alla vi |känner. |" }
      ]
    }
  ]
}
```

---

#### Exempel 3 — 3/4 (valstakt) med förslag

```json
{
  "title": "Vallvisa",
  "artist": "Trad.",
  "key": "Am",
  "timeSignature": "3/4",
  "difficulty": "Lätt",
  "chordTemplates": {
    "vers_a": ".|Am|Am|E7|E7",
    "vers_b": ".|Am|E7|Am|Am"
  },
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        { "c": "@vers_a", "l": "Långt i |skogen |bortom |stigen |" },
        { "c": "@vers_b", "l": "hördes |klockor |klinga |sakta. |" }
      ]
    }
  ]
}
```

---

#### Utan ackordmallar (fritt format)

```json
{
  "title": "Låtens namn",
  "artist": "Artist / Kompositör",
  "key": "Am",
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        { "c": "Am        F     G", "l": "Här skrivs texten med ackord ovanför." },
        { "c": "C              Am", "l": "Ackorden placeras med mellanslag." }
      ]
    }
  ]
}
```

### 2. Lägg till filnamnet i `songs/index.json`

```json
[
  "amazing_grace.json",
  "bella_ciao.json",
  "din_nya_lat.json"
]
```

Ordningen i listan styr ordningen i menyn.

### 3. Pusha till GitHub — klart!

Appen läser `songs/index.json` vid laddning och hämtar varje låtfil dynamiskt.

## Ackordbibliotek

Filen `js/chords.js` innehåller ~200 gitarrackord med fingersättningar plus ~120 alternativa
grepp. **Samtliga kategorier täcker alla 12 grundtoner:**

| Kategori | Täckning |
|---|---|
| Dur | Alla 12 grundtoner |
| Moll | Alla 12 grundtoner |
| 7 (dominant) | Alla 12 grundtoner |
| m7 (moll 7) | Alla 12 grundtoner |
| m6 (moll 6) | Alla 12 grundtoner |
| maj7 | Alla 12 grundtoner |
| sus4 | Alla 12 grundtoner |
| sus2 | Alla 12 grundtoner |
| add9 | Alla 12 grundtoner |
| dim | Alla 12 grundtoner |
| dim7 | Alla 12 grundtoner |
| aug | Alla 12 grundtoner |
| 9 (dominant) | Alla 12 grundtoner |
| m7b5 (halvförminskad) | Alla 12 grundtoner |
| 7+ (dominant #5) | Alla 12 grundtoner |
| Slash-ackord | C/G, C/B, C/E, G/B, Am/E, Dm/F, E7/G#, E7/B, A7/C# m.fl. |

Enharmoniska namn slås upp automatiskt (`D#7` hittar `Eb7`), så en grundton per kategori
räcker med en stavning. Diagram genereras som SVG direkt i webbläsaren. Ackord som saknas
i biblioteket hoppas över (och visas som varning i redaktören).

`tests/chords-lib.test.js` räknar ut vilka toner varje grepp faktiskt ger och jämför med
ackordnamnet — nya grepp med fel band eller kategorier som tappar en grundton fastnar i CI.

För att lägga till ett nytt ackord, utöka `CHORD_LIB` i `js/chords.js`:

```javascript
'Cadd9': { frets: [-1,3,2,0,3,0], fingers: [0,2,1,0,3,0] },
```

Format: `frets` = greppet per sträng (E A D G B e), där -1 = dämpad, 0 = öppen.

## Lokal låtserver

Låtredaktören, importen och häftesdialogen sparar via en lokal server. Starta med:

```bash
python server.py
```

och öppna `http://localhost:8005`. På GitHub Pages (produktion) är sparknappen
inaktiverad — redigera lokalt och pusha.

Servern skriver och raderar filer utan inloggning och är därför låst till den egna datorn:

- Den lyssnar bara på `127.0.0.1` — den går inte att nå från mobilen eller andra datorer
- POST-anrop måste ha `Content-Type: application/json` och `Host` `localhost:8005` eller
  `127.0.0.1:8005`, så att andra webbsidor inte kan skriva via webbläsaren
- Låtfilnamn måste vara gemener, siffror, `_` och `-` följt av `.json` (t.ex. `bella_ciao.json`)
- Max 10 MB per anrop. Avvisade anrop loggas i terminalen

## Publicering

Sidan hostas gratis via GitHub Pages:

1. Skapa ett repo på GitHub
2. Ladda upp alla filer
3. Gå till **Settings → Pages → Branch: main → Save**
4. Sidan blir tillgänglig på `https://ditt-användarnamn.github.io/reponamn/`

## Webbläsarstöd

| Funktion | Chrome/Edge | Safari | Firefox |
|---|---|---|---|
| Grundfunktioner | ✅ | ✅ | ✅ |
| Ackorddiagram | ✅ | ✅ | ✅ |
| Taktbaserad layout | ✅ | ✅ | ✅ |
| Autoscroll | ✅ | ✅ | ✅ |
| Låtredaktör | ✅ | ✅ | ✅ |
