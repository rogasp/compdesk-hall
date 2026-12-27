# Kuka puhuu kenelle

[English](network.md) · [Svenska](network.sv.md) · **Suomi**

Kilpailu kolmella tatamilla kahdella eri tavalla. Kilpailussa käytetään niistä yhtä, ei koskaan molempia.

## JudoShiai ohjaa kilpailua, tämä ohjelma kuuntelee

![JudoShiai ohjaa kolmea tatamia JudoTimerilla](images/judoshiai-runs.fi.png)

|  | Välillä | Mitä | Miten |
| --- | --- | --- | --- |
| 1 | Järjestäjä ja pilvi | Ilmoittautumiset, sarjat, otteluajat, mitä yleisö saa nähdä | HTTPS |
| 2 | Järjestäjältä JudoShiaihin | Kilpailu tiedostona | Avataan käsin ennen kilpailua |
| 3 | JudoWeight ja JudoShiai | Etsii kilpailijan, tallentaa painon | TCP 2310 |
| 4 | JudoJudogi ja JudoShiai | Onko judogi hyväksytty | TCP 2310 |
| 5 | JudoShiaista JudoInfoon | Kunkin tatamin seuraavat ottelut | TCP 2310 |
| 6 | JudoShiai ja jokainen JudoTimer | Seuraava ottelu ulos, tulos takaisin, kun toimitsija vahvistaa kysymyksen "Start New Match?" | TCP 2310 |
| 7 | JudoTimerista sen näyttöön | Sama kuva yleisölle | TCP 2312 |
| 8 | Jokaisesta JudoTimerista tähän ohjelmaan | Kello, pisteet, rangaistukset, sidonnat. Mitään ei lähetetä takaisin | TCP 2312. JudoTimerissa on neljä paikkaa kuuntelijoille, yhteiset näyttöjen kanssa |
| 9 | Tämä ohjelma kysyy JudoShiailta | Sarjat, kilpailijat, ottelut, tulokset | TCP 8088. Seuraavat ottelut joka sekunti, muut viiden sekunnin välein |
| 10 | Tästä ohjelmasta OBS:ään | Tulospalkki jokaiselle tatamille | HTTP 4382, `/mat/1` |
| 11 | Tästä ohjelmasta pilveen, jos niin valitset | Muuttuneet tiedot ja tilanne ilman nimiä | HTTPS, vain ulospäin. Pisteet heti, kello joka sekunti, muuten neljän sekunnin välein |
| 12 | Pilvestä live-sivulle | Tilanne, kaaviot, tulokset | HTTPS, joka sekunti |

Ohjelmat löytävät toisensa verkkoon lähetettävillä ilmoituksilla, UDP 1900. Jos verkko ei päästä niitä läpi, kirjoita osoitteet sivulle.

## CompDesk ohjaa kilpailua

![CompDesk ohjaa kolmea tatamia](images/compdesk-runs.fi.png)

|  | Välillä | Mitä | Miten |
| --- | --- | --- | --- |
| 1 | Järjestäjä ja pilvi | Arvonta, aikataulu, päätökset | HTTPS |
| 2 | Pilvi ja tämä ohjelma | Ottelujonot alas, tulokset ylös | HTTPS viiden sekunnin välein. Tulos lähetetään uudelleen, kunnes siihen vastataan |
| 3 | Tämä ohjelma ja JudoTimer | Se, minkä JudoShiai muuten tekee | TCP 2310. Ottelu toistetaan viiden sekunnin välein |
| 4 | CompDeskin taulu ja hallilaite | Taulu, sen jono ja otteluloki | HTTP 4310 |
| 5 | Hallilaite ja pilvi | Vain taulujen omat kutsut | HTTPS |
| 6 | Hallilaitteesta näytöille | Ottelu televisioon tai OBS:ään | HTTP 4310, jokaisella painalluksella ja vähintään kahden sekunnin välein |

## Kun jokin pysähtyy (JudoShiai ohjaa)

| Mikä pysähtyy | Kilpailu | Tulospalkki ja live-sivu |
| --- | --- | --- |
| Internet | Jatkuu | Palkki toimii. Live-sivulla ei ole tilannetta ennen kuin yhteys palaa |
| Tämä ohjelma | Jatkuu. Jos ohjelma jumittuu, se sulkee itsensä 5-6 sekunnissa, jottei mikään kello odota sitä | Ei tilannetta noin kolmen sekunnin jälkeen palkissa, kymmenen jälkeen live-sivulla |
| Yksi JudoTimer | Se tatami pysähtyy. Vahvistamaton tulos on vain sen muistissa | Se tatami ei näytä tilannetta |
| JudoShiai | Käynnissä olevat ottelut voi viedä loppuun. Uusia ei tule | Tilanne päivittyy, kaaviot odottavat |
| Avataan toinen kilpailu |  | Siitä ei näytetä eikä lähetetä mitään |

Kuvat tekee `tools/pictures/draw.mjs`.
