# Who talks to whom

**English** · [Svenska](network.sv.md) · [Suomi](network.fi.md)

A competition on three mats, in the two ways it can be run. A competition uses one of them, never both.

## JudoShiai runs the competition, this program listens

![JudoShiai runs three mats with JudoTimer](images/judoshiai-runs.en.png)

|  | Between | What | How |
| --- | --- | --- | --- |
| 1 | Organiser and cloud | Entries, categories, match times, what the audience may see | HTTPS |
| 2 | Organiser to JudoShiai | The competition as a file | Opened by hand, before the competition |
| 3 | JudoWeight and JudoShiai | Finds the athlete, saves the weight | TCP 2310 |
| 4 | JudoJudogi and JudoShiai | Whether the judogi is approved | TCP 2310 |
| 5 | JudoShiai to JudoInfo | Next matches on each mat | TCP 2310 |
| 6 | JudoShiai and each JudoTimer | Next match out, result back when the table confirms "Start New Match?" | TCP 2310 |
| 7 | JudoTimer to its display | The same picture for the audience | TCP 2312 |
| 8 | Each JudoTimer to this program | Clock, score, penalties, holds. Nothing is sent back | TCP 2312. A timer has four places for listeners, shared with its displays |
| 9 | This program asks JudoShiai | Categories, athletes, matches, results | TCP 8088. Next matches each second, the rest every five |
| 10 | This program to OBS | A strip for each mat | HTTP 4382, `/mat/1` |
| 11 | This program to the cloud, if you choose it | What has changed, and the score without names | HTTPS, only outwards. A score at once, a clock each second, otherwise every four seconds |
| 12 | Cloud to the live page | Score, brackets, results | HTTPS, each second |

The programs find each other by announcements on the network, UDP 1900. If the network does not let them
through, type the addresses on the page.

## CompDesk runs the competition

![CompDesk runs three mats](images/compdesk-runs.en.png)

|  | Between | What | How |
| --- | --- | --- | --- |
| 1 | Organiser and cloud | Draw, schedule, decisions | HTTPS |
| 2 | Cloud and this program | Queues down, results up | HTTPS every five seconds. A result is sent again until it is answered |
| 3 | This program and JudoTimer | What JudoShiai otherwise does | TCP 2310. The match is repeated every five seconds |
| 4 | CompDesk board and hall box | The board, its queue and match log | HTTP 4310 |
| 5 | Hall box and cloud | Only the boards' own calls | HTTPS |
| 6 | Hall box to the screens | The match for a TV or OBS | HTTP 4310, at each press and at least every two seconds |

## When something stops (JudoShiai runs)

| What stops | The competition | The strip and the live page |
| --- | --- | --- |
| The internet | Goes on | The strip works. The live page has no score until it is back |
| This program | Goes on. If it hangs it ends itself after five to six seconds, so that no timer waits for it | No score after about three seconds on the strip, ten on the live page |
| One JudoTimer | That mat stops. A result that was not confirmed is only in its memory | That mat shows no score |
| JudoShiai | Matches on the mats can be finished. No new ones come | Scores go on, brackets wait |
| Another competition is opened |  | Nothing of it is shown or sent |

The pictures are made by `tools/pictures/draw.mjs`.
