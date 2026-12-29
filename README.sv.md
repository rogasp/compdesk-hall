# CompDesk Hall

[English](README.md) · **Svenska** · [Suomi](README.fi.md)

Visa ställningen direkt från en judotävling som körs i [JudoShiai](https://judoshiai.sourceforge.io), utan
att ändra något vid mattorna. Starta programmet på en dator i hallen. Det hittar JudoShiai och varje
JudoTimer själv, och ger er en genomskinlig poängremsa för varje matta att lägga in i OBS. Det fungerar utan
internet och utan konto.

![Remsan för en matta](docs/images/strip.png)

**Alfa.** Programmet är provat med JudoShiai 4.4.2 på Windows och Linux, med upp till två mattor. Det är inte
provat i en riktig tävlingshall. Prova på en träning först, och [berätta hur det gick](../../issues).

> Programmet är inte gjort av JudoShiai-projektet och har ingen koppling till det. Det innehåller och
> ändrar inget av deras program.

## Prova

Ni behöver [Node](https://nodejs.org) 24 eller senare, och en dator på samma nätverk som JudoShiai. JudoShiai
4.3.1 till 4.4.2 går bra. Inget behöver installeras.

```bash
git clone https://github.com/rogasp/compdesk-hall.git
cd compdesk-hall
npm run follow
```

1. Öppna <http://localhost:4380>. Där står vad programmet har hittat, och vad ni gör åt det som saknas.
2. Lägg till en webbläsarkälla för varje matta i OBS: `http://<datorn>:4382/mat/1`, 1920 x 1080.
3. Kör tävlingen som vanligt.

[Guiden för arrangörer](https://competitionapi.com/sv/guide/) visar varje steg med bilder.

Vill ni också ha livesidan för publiken? Starta med molnets adress, så visar en guide resten:

```bash
npm run follow -- --cloud https://api.competitionapi.com
```

Livesidan kräver ett konto. Vi godkänner varje klubb innan den första tävlingen publiceras.

Ingen tävling just nu? Öppna en testtävling i JudoShiai och starta JudoTimer på samma dator.

## Vad det gör med er tävling

Ingenting. Programmet lyssnar på JudoTimer, och ställer frågor till JudoShiai som bara läser. Det öppnar
aldrig `.shi`-filen och skickar aldrig ett resultat. Om det stannar försvinner poängen från remsan och
tävlingen går vidare. JudoTimer väntar på en lyssnare som slutat läsa, så programmet stänger av sig självt
inom några sekunder om det skulle hänga sig.

Tävlande under 13 år, och de vars ålder är okänd, visas bara med förnamn om ni inte väljer något annat. Port
4382 kan läsas av alla på hallens nätverk. `docs/follow.md` (på engelska) säger exakt vad som visas och sparas.

## Så hänger det ihop

![JudoShiai styr tre mattor med JudoTimer. CompDesk Hall lyssnar bredvid](docs/images/judoshiai-runs.sv.png)

Alla förbindelser, med port och hur ofta de används, finns i [docs/network.sv.md](docs/network.sv.md).

## Vad som är öppet, och vad som inte är det än

| Del | Nu |
| --- | --- |
| Remsan till strömmen | Klar att prova |
| Sidan som hittar fel, och felrapporten utan namn | Klar att prova |
| En livesida för publiken, genom CompDesks moln | Öppen för prov. Kräver ett konto, och vi godkänner varje klubb innan den första tävlingen publiceras |
| CompDesk styr tävlingen och JudoTimer är kvar vid mattorna ([docs/paired.md](docs/paired.md)) | Fungerar i våra prov. Inte öppet än |
| En enda fil för Windows, utan Node ([docs/windows.md](docs/windows.md)) | Går att bygga. Inte signerad, så Windows varnar |

CompDesks moln är en tjänst och har inte öppen källkod. Det har det här programmet, och remsan kommer aldrig
att behöva molnet.

## Hjälp oss

Det mest värdefulla är att köra programmet i en riktig hall och [berätta vad som hände](../../issues/new/choose),
även när allt gick bra. Skriv gärna på svenska. Den som vill ändra i koden läser
[CONTRIBUTING.md](CONTRIBUTING.md) (på engelska).

## Licens

GPL-3.0-or-later (`LICENSE`). `vendor/compdesk` är oförändrad källkod från CompDesks öppna paket under MPL-2.0.
Typsnitten i `vendor/fonts` har SIL Open Font Licence. JudoShiai, JudoTimer, JudoWeight, JudoJudogi och
JudoInfo hör till JudoShiai-projektet.
