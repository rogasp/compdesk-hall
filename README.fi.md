# CompDesk Hall

[English](README.md) · [Svenska](README.sv.md) · **Suomi**

Näytä [JudoShiailla](https://judoshiai.sourceforge.io) järjestettävän judokilpailun tilanne suorana
muuttamatta mitään tatamien laidalla. Käynnistä ohjelma hallin tietokoneella. Se löytää JudoShiain ja
jokaisen JudoTimerin itse ja antaa kullekin tatamille läpinäkyvän tulospalkin, jonka voi lisätä OBS:ään. Se
toimii ilman internetiä ja ilman tunnuksia.

![Yhden tatamin tulospalkki](docs/images/strip.png)

**Alfa.** Ohjelmaa on kokeiltu JudoShiai 4.4.2:lla Windowsissa ja Linuxissa enintään kahdella tatamilla. Sitä
ei ole kokeiltu oikeassa kilpailuhallissa. Kokeile ensin harjoituksissa ja
[kerro, miten kävi](../../issues).

> Ohjelma ei ole JudoShiai-projektin tekemä eikä liity siihen. Se ei sisällä eikä muuta projektin ohjelmia.

## Kokeile

Tarvitset [Noden](https://nodejs.org) version 24 tai uudemman ja tietokoneen, joka on samassa verkossa kuin
JudoShiai. JudoShiain versiot 4.3.1-4.4.2 käyvät. Mitään ei tarvitse asentaa.

```bash
git clone https://github.com/rogasp/compdesk-hall.git
cd compdesk-hall
npm run follow
```

1. Avaa <http://localhost:4380>. Sivu kertoo, mitä on löytynyt ja mitä puuttuvalle voi tehdä.
2. Lisää OBS:ään selainlähde jokaiselle tatamille: `http://<tietokone>:4382/mat/1`, 1920 x 1080.
3. Järjestä kilpailu kuten aina.

[Järjestäjän opas](https://competitionapi.com/fi/guide/) näyttää jokaisen vaiheen kuvien kanssa.

Haluatko myös live-sivun yleisölle? Käynnistä pilven osoitteella, niin opas näyttää loput:

```bash
npm run follow -- --cloud https://api.competitionapi.com
```

Live-sivu vaatii tilin. Hyväksymme jokaisen seuran ennen kuin sen ensimmäinen kilpailu julkaistaan.

Eikö kilpailua ole juuri nyt? Avaa testikilpailu JudoShiaissa ja käynnistä JudoTimer samalla koneella.

## Mitä se tekee kilpailullesi

Ei mitään. Ohjelma kuuntelee JudoTimereita ja esittää JudoShiaille kysymyksiä, jotka vain lukevat. Se ei
koskaan avaa `.shi`-tiedostoa eikä lähetä tuloksia. Jos ohjelma pysähtyy, pisteet katoavat palkista ja
kilpailu jatkuu. JudoTimer odottaa kuuntelijaa, joka on lakannut lukemasta, joten ohjelma sulkee itsensä
muutamassa sekunnissa, jos se jumittuu.

Alle 13-vuotiaista ja niistä, joiden ikä ei ole tiedossa, näytetään vain etunimi, ellet valitse toisin. Kuka
tahansa hallin verkossa voi lukea porttia 4382. `docs/follow.md` (englanniksi) kertoo tarkasti, mitä näytetään
ja tallennetaan.

## Miten osat toimivat yhdessä

![JudoShiai ohjaa kolmea tatamia JudoTimerilla. CompDesk Hall kuuntelee vierellä](docs/images/judoshiai-runs.fi.png)

Kaikki yhteydet, portit ja käyttötiheydet: [docs/network.fi.md](docs/network.fi.md).

## Mikä on avointa ja mikä ei vielä

| Osa | Nyt |
| --- | --- |
| Striimin tulospalkki | Valmis kokeiltavaksi |
| Sivu, joka löytää viat, ja vikaraportti ilman nimiä | Valmis kokeiltavaksi |
| Yleisön live-sivu CompDeskin pilven kautta | Avoinna kokeiltavaksi. Vaatii tilin, ja hyväksymme jokaisen seuran ennen kuin sen ensimmäinen kilpailu julkaistaan |
| CompDesk ohjaa kilpailua ja JudoTimer pysyy tatameilla ([docs/paired.md](docs/paired.md)) | Toimii kokeissamme. Ei vielä avoinna |
| Yksi tiedosto Windowsille, ilman Nodea ([docs/windows.md](docs/windows.md)) | Voidaan koota. Ei allekirjoitettu, joten Windows varoittaa |

CompDeskin pilvi on palvelu, eikä sen lähdekoodi ole avointa. Tämän ohjelman on, eikä tulospalkki koskaan
tarvitse pilveä.

## Auta meitä

Eniten hyötyä on siitä, että käytät ohjelmaa oikeassa hallissa ja [kerrot, mitä tapahtui](../../issues/new/choose),
myös silloin kun kaikki toimi. Voit kirjoittaa suomeksi. Jos haluat muuttaa koodia, lue
[CONTRIBUTING.md](CONTRIBUTING.md) (englanniksi).

## Lisenssi

GPL-3.0-or-later (`LICENSE`). `vendor/compdesk` on CompDeskin avointen pakettien muuttamatonta lähdekoodia,
lisenssi MPL-2.0. Kansion `vendor/fonts` kirjasimilla on SIL Open Font Licence. JudoShiai, JudoTimer,
JudoWeight, JudoJudogi ja JudoInfo kuuluvat JudoShiai-projektille.
