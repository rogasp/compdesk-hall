# Vem pratar med vem

[English](network.md) · **Svenska** · [Suomi](network.fi.md)

En tävling på tre mattor, på de två sätt den kan köras. En tävling använder ett av dem, aldrig båda.

## JudoShiai styr tävlingen, det här programmet lyssnar

![JudoShiai styr tre mattor med JudoTimer](images/judoshiai-runs.sv.png)

|  | Mellan | Vad | Hur |
| --- | --- | --- | --- |
| 1 | Arrangören och molnet | Anmälningar, klasser, matchtider, vad publiken får se | HTTPS |
| 2 | Arrangören till JudoShiai | Tävlingen som en fil | Öppnas för hand, före tävlingen |
| 3 | JudoWeight och JudoShiai | Hittar den tävlande, sparar vikten | TCP 2310 |
| 4 | JudoJudogi och JudoShiai | Om dräkten är godkänd | TCP 2310 |
| 5 | JudoShiai till JudoInfo | Nästa matcher på varje matta | TCP 2310 |
| 6 | JudoShiai och varje JudoTimer | Nästa match ut, resultatet tillbaka när bordet svarar ja på "Start New Match?" | TCP 2310 |
| 7 | JudoTimer till sin visning | Samma bild till publiken | TCP 2312 |
| 8 | Varje JudoTimer till det här programmet | Klocka, poäng, straff, fasthållning. Inget skickas tillbaka | TCP 2312. JudoTimer har fyra platser för lyssnare, som delas med visningarna |
| 9 | Det här programmet frågar JudoShiai | Klasser, tävlande, matcher, resultat | TCP 8088. Nästa matcher varje sekund, resten var femte |
| 10 | Det här programmet till OBS | En remsa för varje matta | HTTP 4382, `/mat/1` |
| 11 | Det här programmet till molnet, om ni väljer det | Det som ändrats, och ställningen utan namn | HTTPS, bara utåt. Poäng direkt, klockan varje sekund, annars var fjärde sekund |
| 12 | Molnet till livesidan | Ställning, träd, resultat | HTTPS, varje sekund |

Programmen hittar varandra med rop på nätet, UDP 1900. Släpper nätet inte fram dem skriver ni in adresserna på sidan.

## CompDesk styr tävlingen

![CompDesk styr tre mattor](images/compdesk-runs.sv.png)

|  | Mellan | Vad | Hur |
| --- | --- | --- | --- |
| 1 | Arrangören och molnet | Lottning, schema, beslut | HTTPS |
| 2 | Molnet och det här programmet | Köerna ner, resultaten upp | HTTPS var femte sekund. Ett resultat skickas om tills det har fått svar |
| 3 | Det här programmet och JudoTimer | Det som JudoShiai annars gör | TCP 2310. Matchen upprepas var femte sekund |
| 4 | CompDesks tavla och hallboxen | Tavlan, dess kö och matchlogg | HTTP 4310 |
| 5 | Hallboxen och molnet | Bara tavlornas egna anrop | HTTPS |
| 6 | Hallboxen till skärmarna | Matchen till en tv eller OBS | HTTP 4310, vid varje tryck och minst varannan sekund |

## När något stannar (JudoShiai styr)

| Det som stannar | Tävlingen | Remsan och livesidan |
| --- | --- | --- |
| Internet | Går vidare | Remsan fungerar. Livesidan har ingen ställning förrän nätet är tillbaka |
| Det här programmet | Går vidare. Hänger det sig stänger det av sig självt efter fem till sex sekunder, så att ingen JudoTimer väntar på det | Ingen ställning efter ungefär tre sekunder på remsan, tio på livesidan |
| En JudoTimer | Den mattan stannar. Ett resultat som inte bekräftats finns bara i dess minne | Den mattan visar ingen ställning |
| JudoShiai | Matcherna på mattorna kan avslutas. Inga nya kommer | Ställningen fortsätter, träden väntar |
| En annan tävling öppnas |  | Inget av den visas eller skickas |

Bilderna görs av `tools/pictures/draw.mjs`.
