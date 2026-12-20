# Guide — Lägga till nya låtar

## Importera från urklipp

Har du hittat en låt med ackord på nätet? Klistra in den direkt istället för
att skriva om den för hand. Importen finns bara när appen körs lokalt (localhost) —
knappen är dold på GitHub Pages, precis som låtredaktören:

1. Starta `python server.py` och öppna appen på `http://localhost:8005`
2. Kopiera ackord/text från ackordsidan (ackordvy, inte tabulatur)
3. Klicka **⚙ Inställningar** i bottenbaren och välj **⭳ Från urklipp**
4. Klistra in texten och klicka **Tolka text** — kontrollera förhandsvisningen
5. Fyll i/justera titel, artist, tonart och svårighetsgrad
6. **Spara till fil** — låten skrivs till `songs/` och läggs till i `songs/index.json`
   automatiskt

Importen tolkar `[Vers]`/`[Chorus]`-headers till svenska sektionsnamn och stödjer
båda de vanliga ackordformaten:
- **Ackordrad ovanför textrad** — `G          D` på en egen rad, lyrics under
- **Inline-ackord** — `[G]Amazing [D]grace` med ackorden i hakparenteser mitt i texten

Du kan blanda båda formaten i samma inklistrade text. Fungerar bra som
utgångspunkt — finjustera gärna resultatet i låtredaktören efteråt.

## Häften — skapa och ordna

Häften hanteras i appen när den körs lokalt: **⚙ Inställningar → ✎ Hantera häften**.

Vyn har en väljare för vilket häfte du redigerar och två kolumner: **Låtpool** med hela
låtsamlingen till vänster, **I häftet** med menyordningen till höger.

- **Nytt häfte** — skriv ett namn och klicka **+ Skapa**. Id:t räknas ut från namnet
  ("Vårkonsert 2026" → `varkonsert-2026`).
- **Lägg till låtar** — kryssa i dem i poolen; de hamnar sist i häftet. Sökfältet filtrerar
  på titel och artist. Siffran till höger om en låt visar hur många *andra* häften den
  redan ingår i.
- **Byt namn** — ändra namnfältet.
- **Ordna låtar** — dra raderna eller använd ▲▼. Ordningen är den låtarna får i menyn.
- **✕** — tar bort låten ur häftet. Låtfilen ligger kvar i poolen (`songs/index.json`).

Inget sparas förrän du klickar **💾 Spara häftet** — dessförinnan står det
"● Osparade ändringar" nere till vänster, och du blir varnad om du byter häfte eller
stänger. Ändringarna skrivs till `songs/haften/<id>.json` och `songs/haften/index.json` —
samma filer som du annars kan handredigera.

**🗑 Radera häftet** tar bort häftet helt. Låtarna ligger kvar i låtpoolen — det är bara
urvalet som försvinner. Raderar du det häfte du just tittar på byter appen till det första
kvarvarande.

Kryssrutorna längst ner i låtredigeraren finns kvar som genväg när du står i en enskild
låt — t.ex. direkt efter en import.

## Radera en låt

**✎ Redigera låt → 🗑 Radera låt** (bara lokalt). Bekräftelserutan visar vilka häften
låten ingår i innan du bekräftar.

Låten plockas ur `songs/index.json`, ur alla häften som innehåller den, och `songs/<fil>.json`
raderas från disk. Det går **inte** att ångra i appen — men är låten committad hämtar du
tillbaka den med:

```bash
git checkout -- songs/<fil>.json
```

och lägger tillbaka filnamnet i `songs/index.json` (och i de häften den ska ingå i).

## Snabbstart

1. Kopiera `songs/template.json`
2. Fyll i: `title`, `artist`, `key`, `difficulty`
3. Lägg till `chordTemplates` (ackordsekvenser)
4. Lägg till `sections` (verser/refräng)
5. Lägg till filnamnet i `songs/index.json`

## Struktur

```json
{
  "title": "Låtens namn",
  "artist": "Artist / Traditionell",
  "key": "Am",
  "timeSignature": "4/4",
  "difficulty": "Lätt",
  "chordTemplates": {
    "vers": ".|Am|Am|Dm|Am",
    "refräng": ".|C|F|G|C"
  },
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        {
          "c": "@vers",
          "l": "Primera |línea de la |canción"
        },
        {
          "c": "@refräng",
          "l": "Refräng |línea"
        }
      ]
    }
  ]
}
```

### Fälten

- **title**: Låtens namn
- **artist**: Kompositör eller "Traditionell"
- **key**: Grundtonart (Am, C, G, etc)
- **timeSignature**: Taktart (vanligtvis "4/4")
- **difficulty**: "Lätt", "Medel" eller "Svår"
- **spotifyUrl** (valfritt): Direktlänk till låten, `https://open.spotify.com/track/…`. Kopiera den från Spotify (Dela → Kopiera länk till låt) — hitta aldrig på ett id. Adresser som inte går till `open.spotify.com` ignoreras. Utelämna fältet om du inte har en verifierad länk — då visas en söklänk på artist och titel i stället
- **chordTemplates**: Återanvändbara ackordsekvenser. Skriv `@namn` för att referera till dem
- **sections**: Verser, refräng, bridge etc
  - **label**: Visas i appen ("Vers 1", "Refräng")
  - **lines**: Textrader med ackord
    - **c**: Referens till `@chordTemplate` eller direkt ackordsekvens ("Am|Dm|G|C")
    - **l**: Textraden. Använd `|` för att markera var ackorden startar

## Att märka ackordutsättningar

Använd `|` för att visa var ackordet byts:

```
l": "Det |var en |gång"
```

Med `"c": "@vers"` och `"vers": ".|Am|G|D"` blir det:
```
Det    var en      gång
Am     G           D
```

## Filnamn

Använd `snake_case`: bara gemener `a–z`, siffror, `_` och `-`, följt av `.json`.
Den lokala servern vägrar spara eller radera andra namn, och appen gör om titeln till
ett sådant namn (å/ä → a, ö → o) när den sparar en ny låt:
- `bella_ciao.json` ✓
- `amazing_grace.json` ✓
- `Bella Ciao.json` ✗
- `sång.json` ✗ (å/ä/ö fungerar inte i filnamnet — skriv `sang.json`)

Lägg till filnamnet i `songs/index.json`:

```json
[
  "amazing_grace.json",
  "bella_ciao.json",
  "min_nya_lat.json"
]
```

## Häften

Ett häfte är ett urval ur låtpoolen — en kör ser bara sitt eget häfte. Låtfilerna
ligger alltid platt i `songs/`; häftena pekar bara ut vilka som ingår.

```
songs/index.json               hela poolen: alla låtfiler
songs/haften/index.json        [{ "id": "demestkoren", "namn": "Demestkören" }]
songs/haften/demestkoren.json  ["bella_ciao.json", "parleporten.json", ...]
```

Ordningen i häftesfilen är menyordningen — den sorteras aldrig om automatiskt.
`songs/index.json` hålls alfabetiskt sorterad.

**Lägga till en låt i ett häfte för hand:** lägg filnamnet i
`songs/haften/<id>.json` (och i `songs/index.json` om låten är ny). Kör du
`python server.py` går det snabbare via kryssrutorna längst ned i låtredigeraren.

**Nytt häfte:** lägg till `{ "id": "...", "namn": "..." }` i
`songs/haften/index.json` och skapa `songs/haften/<id>.json` med en tom array.
Id:t måste matcha `[a-z0-9_-]+` — det används i URL:en (`?haft=<id>`) — och
`__alla` är reserverat.

Samma låt kan ingå i flera häften. Redigerar du låten slår ändringen igenom för
alla körer som har den.

## Exempel: Amazing Grace

```json
{
  "title": "Amazing Grace",
  "artist": "John Newton",
  "key": "G",
  "timeSignature": "3/4",
  "difficulty": "Lätt",
  "chordTemplates": {
    "vers": ".|G|G|D|D|G|Em|D|G"
  },
  "sections": [
    {
      "label": "Vers 1",
      "lines": [
        {
          "c": "@vers",
          "l": "Amazing |grace, how |sweet the |sound, That |saved a |wretch like |me! I |once was |lost, but |now am |found, Was |blind, but |now I |see."
        }
      ]
    }
  ]
}
```

## Skapa varianter

Du kan enkelt skapa varianter av befintliga låtar för att testa nya arrangemang:

1. Öppna låten i redigeringsvyn
2. Klicka [Klona]-knappen (visas bara lokalt)
3. Variant Editor öppnas med en kopia av låten
4. Gör ändringar:
   - **Ackord**: Redigera ackordsmallar direkt eller använd macro-knapparna
   - **Makron**: Transponera, förläng/förkorta verser med en klick
5. Förhandsvisa ändringar i real-time
6. Klicka [Spara som ny låt] när du är nöjd
7. Ny låt visas i menyn

Varianterna sparas som helt oberoende låtfiler — ingen länkning till originalet.

## Tips

- **Håll det enkelt**: Du behöver inte alla verser — börja med 1-2
- **Testa i appen**: Lägg filen i `songs/`, kör `npm run dist`, öppna appen och se att det fungerar
- **Kopiera från befintliga**: `bella_ciao.json` är ett bra exempel
- **Svårighetsgrader**: "Lätt", "Medel", "Svår" — använd dessa strikt för konsistens
