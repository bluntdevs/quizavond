# Quizavond 🎉

Kahoot-achtige quiz: de laptop is het grote scherm, spelers doen mee via hun gsm (QR-code).
Volledig gratis: statische website + PeerJS (rechtstreekse verbinding laptop ↔ gsm's).

## Online zetten via GitHub Pages (eenmalig, ±5 min)
1. Maak op github.com een nieuwe **public** repository, bv. `quizavond`.
2. Klik **Add file → Upload files** en sleep de *inhoud* van deze map erin
   (index.html, css, js, lib, data, icons, manifest.webmanifest, sw.js). Klik **Commit changes**.
3. Ga naar **Settings → Pages** → Source: *Deploy from a branch* → Branch: `main` / `(root)` → **Save**.
4. Na ±1 minuut staat de quiz op `https://<jouw-gebruikersnaam>.github.io/quizavond/`.

## Spelen
1. Open die link op de laptop (liefst aan de tv via HDMI), kies de taal en klik **Nieuw spel starten**.
2. Spelers scannen de QR-code, geven hun naam in, kiezen taal en exact 5 onderwerpen.
3. Kies het aantal vragen per ronde en de tijd per vraag → **Start de quiz**.
4. Enter of spatie op de laptop = de gele hoofdknop (volgende vraag / ronde).

Spelmodi
- **All Time Quiz**: vragen over van alles en nog wat.
- **This Year Quiz**: enkel vragen over het lopende jaar (tot half januari telt het vorige jaar nog).
  Vragen voor een nieuw jaar moeten eerst toegevoegd worden (`data/src/jaarXXXX.txt` met `@year XXXX`).

Tijdens het spel
- **P** of de knop ⏸ = pauze. Valt een gsm weg, dan pauzeert het spel en kies je: wachten of verder zonder die speler.
- 🔊 rechtsboven zet de geluidseffecten aan of uit.

Tips
- Laat de laptop en de gsm's bij voorkeur op **dezelfde wifi** zitten: dan is de verbinding het stabielst.
- Sluit het laptopvenster niet tijdens het spel (dan stopt het spel).
- Een gsm die even wegvalt of herlaadt, komt automatisch terug in het spel met zijn punten.
- 🚩 *Vraag melden* bewaart foute vragen op de laptop; via het startscherm kun je ze downloaden.

## Vragen aanpassen
Vragen staan in `data/src/vragen.txt` (uitleg bovenaan dat bestand).
Na aanpassen: `python3 tools/build_bank.py` → maakt `data/bank.json` en controleert alles.

Licenties: PeerJS (MIT), qrcode-generator (MIT), foto’s live via Wikipedia/Wikimedia.
