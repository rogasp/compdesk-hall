# The paired mode: CompDesk runs the competition

![CompDesk runs three mats, two with JudoTimer and one with CompDesk's own board](images/compdesk-runs.en.png)

The club keeps the JudoTimer it has. This program takes the place of the main JudoShiai program on
the hall's network: JudoTimer finds it by itself, gets its mat's matches from CompDesk and gives the
results back. **CompDesk is not open to everyone yet, so this mode is only for invited trials.**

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
volume at `/data`. Tried on
emulated ARM with JudoShiai and JudoTimer 4.4.2, not on a real Raspberry Pi. With
`restart: unless-stopped` it also comes back after it has ended itself.

## Start it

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
