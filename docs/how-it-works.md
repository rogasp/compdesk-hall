# How it works

Decisions are in CompDesk's own repository: ADR-0029 (results from an outside
timer) and ADR-0030 (this program). This file describes how they are built.

## The parts

| File             | Does                                                                         |
| ---------------- | ---------------------------------------------------------------------------- |
| `src/wire.ts`    | The JudoShiai programs' message format. Nothing else knows it                 |
| `src/timers.ts`  | The hall's network: being found, one timer per mat, matches out, results in   |
| `src/hall.ts`    | What each mat fights next. No network                                         |
| `src/store.ts`   | The data folder                                                               |
| `src/cloud.ts`   | CompDesk's device API: pairing, packages, the outbox                          |
| `src/status.ts`  | The page on this computer                                                     |
| `vendor/compdesk`| CompDesk's open packages: the match map and who won. Same code as the cloud   |

## What must not be lost

`journal.jsonl` only grows. Each line is forced to disk before anything is said
to a timer or to the cloud:

1. `slot`: our own number for a match, before a timer hears of it. A number is
   never used for another match, or for the same match with other athletes. A
   result that comes late, after a new schedule or a restart, still finds its
   match.
2. `result`: before the receipt. If the disk is full there is no receipt, and
   the timer keeps the result and sends it again.
3. `answer`: what the cloud said. A result without one is sent again.
4. `stray`: a result for a match this folder never gave out.

A line cut short by a power cut was never confirmed to anyone, and is taken away
at the next start.

A result keeps the same id each time it is sent. If the cloud took it and the
answer was lost, the cloud says `already`.

`mode-off` is the one refusal that is not final: the result waits until the mat
is in JudoShiai mode again.

## Which match a mat gets

The first in the queue whose two athletes are known. A match that a timer has
been given stays there also when the order is changed in CompDesk, because the
timer would throw away a score that has begun.

## Limits

- **Offline, a match that waits for another mat's result stays waiting.** So do
  matches made from a pool's results (semi-finals after two pools). Both come
  with the next package when the internet is back.
- The program knows only results that came through it. A mat that changes to
  JudoShiai mode in the middle of the day is offered its finished matches again.
  CompDesk keeps the first result if one of them is fought twice.
- The match time is the one in the event's rule package.
- The country is not sent to the timer.
- JudoInfo and JudoWeight can connect but get nothing yet (S2.32).
- Anyone on the hall's network can connect as a timer, as with JudoShiai itself.

## JudoTimer, as tried (4.4.2 and the unreleased 4.5)

- Our white, the athlete called first, is its first row. That row is white on the
  screen, though the message calls it "blue".
- It sends a result when the table confirms "Start New Match?", and keeps it in
  memory only.
- It sends an unconfirmed result again only while it hears the same match, so the
  match is repeated every five seconds.
- It takes no new match while its clock is running.
- The setting that puts blue first (`whitefirst`) has no effect: the program keeps white
  first. "Switch sides" in its menu works for one match, and the program turns the score
  back before it sends the result, so nothing is needed here.
- **Two methods are lost in it.** Two waza-ari become one ippon in its own score. A
  hansoku-make given from its menu is forgotten again before the result is sent, and
  only the other side's ippon is left. Hansoku-make by three shido can be told by the
  shido. The winner is right in all three.
