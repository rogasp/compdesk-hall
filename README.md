# CompDesk Hall

**English** · [Svenska](README.sv.md) · [Suomi](README.fi.md)

Live scores from a judo competition that runs in [JudoShiai](https://judoshiai.sourceforge.io),
without changing anything at the mats. Start the program on a computer in the hall. It finds JudoShiai
and every JudoTimer by itself, and gives you a transparent scoreboard strip for each mat to put in OBS.
It works without internet and without an account.

![The strip for one mat](docs/images/strip.png)

**Alpha.** It has been tried with JudoShiai 4.4.2 on Windows and Linux, with up to two mats. It has
not been tried in a full competition hall. Try it at a training first, and
[tell us how it went](../../issues).

> It is not made by, or connected to, the JudoShiai project. It ships and changes none of their
> programs.

## Try it

You need [Node](https://nodejs.org) 24 or later, and a computer on the same network as JudoShiai. Any
of JudoShiai 4.3.1 to 4.4.2 will do. There is nothing to install.

```bash
git clone https://github.com/rogasp/compdesk-hall.git
cd compdesk-hall
npm run follow
```

1. Open <http://localhost:4380>. It shows what it has found, and what to do about what it has not.
2. In OBS, add a browser source for each mat: `http://<this computer>:4382/mat/1`, 1920 x 1080.
3. Run the competition as usual.

The [guide for organisers](https://competitionapi.com/guide/) shows each step with pictures.

Do you want the live page for the audience too? Start with the cloud's address, and a guide shows you the
rest:

```bash
npm run follow -- --cloud https://api.competitionapi.com
```

The live page needs an account. We approve each club before its first competition is published.

No competition at hand? Open a test competition in JudoShiai and start JudoTimer on the same computer.

## What it does to your competition

Nothing. It only listens to the timers, and asks JudoShiai questions that read. It never opens the
`.shi` file and never sends a result. If it stops, the strip loses the score and the competition goes
on. A timer waits for a listener that has stopped reading, so the program ends itself within seconds if
it ever hangs.

Athletes under 13, and those whose age is not known, are shown by first name only unless you choose
otherwise. Port 4382 can be read by anyone on the hall's network. `docs/follow.md` says exactly what it
shows, and what is stored.

## How it fits together

![JudoShiai runs three mats with JudoTimer. CompDesk Hall listens beside it](docs/images/judoshiai-runs.en.png)

Every connection, with its port and how often it is used, is in [docs/network.md](docs/network.md).

## What is open, and what is not yet

| Part | Now |
| --- | --- |
| The strip for the stream | Ready to try |
| The page that finds faults, and the error report without names | Ready to try |
| A live page for the audience, through CompDesk's cloud | Open to try. Needs an account, and we approve each club before its first competition is published |
| CompDesk runs the competition and JudoTimer stays at the mats ([docs/paired.md](docs/paired.md)) | Works in our tests. Not open yet |
| One file for Windows, without Node ([docs/windows.md](docs/windows.md)) | Can be built. Not signed, so Windows warns |

CompDesk's cloud is a service and is not open source. This program is, and the strip will never need
the cloud.

## Help us

The most useful thing is to run it in a real hall and [say what happened](../../issues/new/choose), also
when all went well. Translations, other versions of JudoShiai and real networks are next. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

GPL-3.0-or-later (`LICENSE`). `vendor/compdesk` holds unchanged source of CompDesk's open packages under
MPL-2.0; see the README there. `vendor/flags` holds flags from flag-icons under MIT. `vendor/fonts` holds Barlow Condensed, Inter, Archivo, Anton, Oswald and Big Shoulders Display under the SIL Open Font
Licence. JudoShiai, JudoTimer, JudoWeight, JudoJudogi and JudoInfo belong to the JudoShiai project.
