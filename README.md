# CompDesk hall program

Lets a club run a competition in [CompDesk](https://compdesk.app) while it keeps
the JudoTimer it already has installed. The program takes the place of the main
JudoShiai program on the hall's network. JudoTimer finds it by itself, gets its
mat's matches from CompDesk and gives the results back.

**Status: first part, for local trials only (CompDesk slice S2.30).** Not tried on
Windows or in a real hall.

It has a second, separate mode: **listening** (`npm run follow`, CompDesk slices S2.37
and S2.41). There JudoShiai runs the competition as always, and this program only
shows the score of each mat as a strip for the stream. It works without internet
and without CompDesk. See `docs/follow.md`, also for what it exposes on the hall's
network. The rest of this page is about the first mode.

It is not made by, or connected to, the JudoShiai project. It ships and changes
none of their programs.

## What it does

- Is **paired once** with a code from CompDesk, for all the mats of one event.
- Keeps every mat's matches **on disk**, and follows them without the internet:
  the winner goes to the right next match.
- Gives JudoTimer a **receipt only when the result is on disk**.
- Sends each result to CompDesk, again and again until it is answered. CompDesk
  works out the winner itself and takes each result once.
- One timer per mat. A second computer for the same mat waits until the first
  has gone.
- Says which programs it cannot work with, by name, by the message format they
  speak.
- Shows it all on a simple page that only this computer can open. On a computer
  without a screen, set `HALL_CODE` (at least 8 characters): then others on the
  network can open it too, with that code.
- `HALL_NET` (such as `192.168.1.0/24`) keeps it to the organiser's own network when
  the computer is on another one as well.

## With Docker

`docker build -t compdesk-hall .` makes an image for ordinary computers and 64-bit
ARM, such as a Raspberry Pi 4 or 5. It needs `--network host`, `HALL_CODE` and a
volume at `/data`. CompDesk's `open/box` starts it together with the boards. Tried on
emulated ARM with JudoShiai and JudoTimer 4.4.2, not on a real Raspberry Pi. With
`restart: unless-stopped` it also comes back after it has ended itself.

## Which JudoShiai

| Version                                                | Message format | Tried with the real JudoTimer |
| ------------------------------------------------------ | -------------- | ----------------------------- |
| 4.3.1, 4.4, 4.4.1, 4.4.2 (newest release, 2026-12-21)  | 5              | 4.4.2                         |
| 4.5, not released                                      | 7              | Yes                           |

Other formats are refused with a clear message.

## Start

Needs Node 24 or later, and nothing else.

```bash
npm start -- --cloud https://compdesk.app
```

Open <http://localhost:4380> and type the pairing code. Then start JudoTimer on
each mat's computer, with its mat number set. The mat must be in JudoShiai mode
in CompDesk.

| Option                 | Meaning                                                             |
| ---------------------- | ------------------------------------------------------------------- |
| `--cloud <address>`    | CompDesk's address. Only `https`, except on this computer           |
| `--data <folder>`      | Where everything is kept (`data`). One folder per competition       |
| `--code <code>`        | Pair at the start, instead of on the page                           |
| `--status-port <port>` | The page's port (4380)                                              |
| `--allow-http`         | For closed tests only: a cloud without `https` on another computer  |

Turn off the main JudoShiai program first: only one program per computer can
have its network port (TCP 2310), and the timers would find two.

**Do not delete the data folder during a competition.** It holds the results
that have not been sent, and which matches are done.

## When a result needs a person

The page lists it under "Look at this":

- **The score gives no winner** under the event's rules, for example a lead when
  the match time was not up. The match leaves the mat's queue and nobody moves
  on. CompDesk gets the score too, and refuses it with the same reason.
- **conflict**: CompDesk already has another result for the match. The first one
  stands.

## Develop

```bash
npm test
```

`docs/how-it-works.md` describes the parts. `node e2e/run.mjs` runs the whole chain
with the real JudoTimer in about seven minutes: two mats, the internet gone, the
program killed and started again. It needs Docker, `../compdesk` and an image with
the real programs (`IMAGE`, `judoshiai-442` unless given). All ok on 2026-12-26 with
4.4.2 and with 4.5.

The listening mode, with the real JudoShiai and two real JudoTimers in containers
and made-up names:

```bash
node e2e/follow.mjs demo      # look at it: the matches play by themselves until Ctrl-C
node e2e/follow.mjs compare   # the same competition with and without this program
node e2e/faults.mjs           # causes the faults of docs/faults.md
PLAYWRIGHT=<folder with playwright>/ node e2e/strip.mjs   # delay and pictures
node e2e/more.mjs big         # or format7, or hang
```

`faults`, `strip` and `hang` need the image `hall-follow-tools`, which is
`judoshiai-442` with `iptables`: `docker build -t hall-follow-tools - < e2e/Dockerfile.tools`.

## Licence

GPL-3.0-or-later (`LICENSE`). `vendor/compdesk` holds unchanged source of
CompDesk's open packages under MPL-2.0; see the README
there. `vendor/fonts` holds Barlow Condensed and Inter under the SIL Open Font Licence.
