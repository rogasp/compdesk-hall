# Listening mode

JudoShiai runs the whole competition, as the club always does. This program only
listens, and shows the score of each mat as a strip for the stream.

```bash
npm run follow
```

Open <http://localhost:4380> on the same computer. One menu has everything:

| Choice                    | What it is for                                                                  |
| ------------------------- | ------------------------------------------------------------------------------- |
| **Today** (`/today`)      | Does everything work now? Darken a mat                                            |
| **Participants** (`/people`) | Everyone in JudoShiai, with search, choices and sorting. How each is shown, and whom to hide |
| **Stream** (`/stream`)    | The addresses for OBS, the strip's look, and dark by itself for a hidden person or whole categories |
| **Live page** (`/live`)   | What the audience sees; open and close. Only with `--cloud`: the guide is here     |
| **Help** (`/help`)        | Check the hall, error report, connections, language and settings                  |

A **"?"** beside a thing says in a few words what it is. **Show how** opens the steps in a panel beside
the page, which can be used meanwhile. A fault that takes more than one step has **Show how to fix it**.
All of it is in the program (`src/page/hint.js`, `hintTexts.js`), so it works without internet. **Guide** in
the menu, and the link at the bottom of each panel, open the guide on competitionapi.com in a new tab;
nothing about the competition goes with the link.

The menu can be made small, and on a phone it is at the bottom. With `--cloud` the guide comes by
itself until the competition is paired. It is its own start: JudoShiai
mode (`npm start`) works as before and shares none of its data folder.

| Option                 | Meaning                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `--children <how>`     | Athletes under 13 on the stream and to CompDesk: `first` name only (the default), `full` or `none` |
| `--data <folder>`      | Settings, log and error reports (`data-follow`)                                   |
| `--status-port <port>` | The status page (4380), only on this computer                                     |
| `--strip-port <port>`  | The stream pages (4382), open to the hall                                         |
| `--cloud <address>`    | CompDesk. Without it nothing leaves the hall; with it, nothing before the hall is paired |

JudoShiai's password, if it has one, is typed on the page, or given in the
variable `JUDOSHIAI_PASSWORD`. It is kept as plain text in `settings.json` in the
data folder, readable by the same user only, because JudoShiai asks for it in
plain text each time.

## What it exposes

**Port 4382 is open to everyone on the hall's network.** It also gives the template and pictures a mat uses now, and whether the picture is dark, never why. It has to be: the stream
computer is another computer. There is no login. It gives, for each mat:

- the names of the two athletes, their clubs, the category, the score, the clock
  and the winner. The same as anyone in the hall sees on the timer's display,
  except that athletes under 13, and those whose age is not known, have their
  first name only;
- nothing else: no lists, no birth years, no log, no settings, no status page.

It can only be read. A page from the internet cannot reach it through a browser
in the hall. Do not open the port in a router: the pages are for the hall.

The status page (4380) answers only to this computer, unless `HALL_CODE` is set:
then anyone on the hall's network who has the code can open it. The code goes over
the network without encryption. With `HALL_NET` both ports answer that network only.

## The guide

From a computer with JudoShiai to a published live page, in five languages: find JudoShiai, sign in
with a code by mail (or send in a new club, which can do everything but publish until it is approved), choose what is shown and
how children are named, accept the agreement, test, publish. Until the choices and the agreement are
saved, nothing about the competition or its athletes leaves the hall. The test looks at real things:
that JudoShiai answers, which timers are connected, that CompDesk has every category, and that the
live page has as many matches as JudoShiai. A missing timer does not stop it.

Afterwards the same address shows the day: what works, what does not, the live page's address and
the addresses for the stream. Changing and opening ask for a sign-in, because it is a person who
decides. Closing does not: the page must go at once when something is wrong, and what this computer
closed it can open again. The sign-in is kept in memory only, ends when the page is published and
when the program stops. While somebody is signed in, anyone who can open the page acts as that person:
with `HALL_CODE`, that is everyone who has the code.

What the organiser changes in CompDesk, for example on the phone, reaches this program within
15 seconds. The last choices are kept in `follow-choices.json`, so that they hold also when the
program starts without internet. They go before `--children`.

## Another competition is open

The chosen competition is remembered in `follow-competition.json`: its name, its date, and digests
of its athletes. If JudoShiai has another one open, **nothing of it is sent or shown** (JS-8). The
live page keeps the last from the right one, and all goes on by itself when that one is open again,
also after a restart. A copy of the same file counts as the same competition. Two files with the
same name and date are told apart by their athletes, when both have at least eight and fewer than a
fifth are in both. The page has two ways on: show the open one instead (its own page and its own
agreement), or say that it is the same competition with a new name.

What is on a mat comes straight from the timers, and is stopped when JudoShiai's own answer, asked
for each second, tells the new name. With the same name and date it is stopped when the athletes
have been read, which can take some seconds more.

## What it sends to CompDesk

Only when it was started with `--cloud` and is paired, by the guide or with a pairing code typed
under **Help**, and only while the competition in CompDesk is set to follow. Then:

- each category with its mat, format, athletes and matches (who, winner, points, score), and the
  next matches of each mat;
- of each athlete: first and last name, club and country. Athletes under 13, and those whose age
  is not known, have the first name only, or as the organiser chose; under 13 can be a higher age. **The name is shortened
  here, before it is sent.** Never a year of birth, only that the athlete counts as a child.
  JudoShiai has only the year, so one who turns 13 this year counts as a child until next year;
- this program's version and its fault codes, every 15 seconds;
- the score on each mat while it happens: the category's and the match's number, points, clock and
  hold. Never a name. At once when the score changes, once a second while a clock runs, and
  every four seconds otherwise. A match that is not in JudoShiai's list of the mat is left out.

Nothing is sent twice without need, and nothing waits in a queue: each call lists every category
with a digest, CompDesk says which it lacks, and those are sent. So without internet the hall goes
on, and the newest state is sent when it is back. While JudoShiai is off or has no
competition open, CompDesk keeps what it has.

The pairing is kept in `follow-pairing.json` in the data folder, readable by the same user only.

## Hide a person, and darken the stream

**Hide a person** (**Participants**): the person is shown as "Participant", without name, club and country, on
the strip, the live page, the brackets and in the results. The opponent and the score are as usual. The
list is kept in `hidden.json` in the data folder, readable by the same user only. It is never sent, no
reason is asked for, and neither the log nor an error report has the name. A person is known by name,
and by JudoShiai's number within the same competition. Everyone with the same first and last name is
hidden. With somebody hidden, a name on a timer that is not in JudoShiai's list is not shown either.
If the list cannot be read, nobody's name is shown (HIDE-1).

**Darken the stream**, for each mat, under **Today**: for the rest of the match,
until further notice, or by itself when a hidden person is on the mat. Only the video goes dark. The
score is in front of it as usual. The dark picture is a part of the strip's page, so the strip must be
above the camera in OBS.

- "The rest of the match" ends when a match with other names is loaded in JudoTimer. If the same two meet
  again at once with the same colours, it stays dark until you show it.
- It is kept in `dark.json`, so it stays dark when the signal is lost, when this program stops, and
  when it starts again. If the file cannot be read, every mat is dark until you show it.
- **Whole categories** (**Stream**): choose an age group, or single categories in it. The picture is dark
  from when a match in it is loaded until a match in another category is. JudoShiai's names are free
  text: what has U and a number in it is that age group (two ages are in both), the others are put together by what stands
  before the weight. The choice is kept in `dark-classes.json`, and stays until you change it. When it
  is not certain which category a match is in, one that could be dark counts as dark: the timer has
  room for only the start of the name. What is known to be dark stays so for that match when JudoShiai
  is lost or another competition is opened. If the file
  cannot be read, every match is dark (HIDE-2).
- "Show the picture again" takes away only what was darkened by hand. A dark category is shown by
  unticking it, and a hidden person's match by showing the person again. Both hold at once. A dark
  category goes before everything else: the page then says only that.

This is a help, not full protection, and the organiser is responsible. The screens in the hall,
JudoShiai's lists and the sound are not changed. If the strip is taken away in OBS, or OBS is started
while this program is off, the video is seen. What the live page showed before may have been seen.

## The strip

How it looks can be changed for each mat: see [looks.md](looks.md).

One address per mat, for a browser source in OBS, 1920 × 1080:
`http://<this computer>:4382/mat/1`. Add `?lang=sv` (`en`, `de`, `fr`, `es`) for the
language, and `?preview` for a background when it is looked at in a normal browser.
Fonts are in this repository; no internet is used.

It shows the next match, the score, the winner for 4.5 seconds, and then the next
match again. **It never shows an old score.** When the signal is lost it shows the
names and "In progress"; when the page itself has heard nothing from this program
for 2.5 seconds it does the same.

What the timer does not tell, and what is done instead:

- **Golden score**: seen when the clock counts up after it has reached zero.
- **How a match was won**: worked out from the board when the timer asks if the
  match is over. Two waza-ari are one ippon in the timer.
- **Who holds**: only when the table has chosen a side. Until then the seconds are
  shown without a frame.
- **The round, and flags**: not on the strip. A template can show the country as text, the way JudoShiai has it.

## What it does on the network

| To                        | How                                                                             |
| ------------------------- | ------------------------------------------------------------------------------- |
| Everyone (UDP 1900)       | Asks each third second who is there, as the programs themselves do                |
| JudoShiai (TCP 8088)      | Four fixed questions that only read, and the next matches of each mat. One at a time |
| Each JudoTimer (TCP 2312) | One connection, as a second display. Nothing is ever sent                         |

A program that runs the clocks of several mats on one computer has a port of its
own for each mat after the first, and says so when it says hello. Such a timer
is written with its port under Settings: `2=192.168.1.31:2313`.

It does not take JudoShiai's own port, does not say that it is a JudoShiai, and
never opens the competition file: **a result can be lost when another program holds
that file** (tried on 2026-12-26).

A JudoTimer has **four places** for listeners, shared with its own second displays.
This program uses one.

### If this program hangs

A timer sends to its listeners from the same place that it draws from, so a
listener that has stopped reading could in the end stop the timer. Therefore this
program reads at once, writes nothing to its window after the start, and has a
thread that ends the program if it has been stuck for about six seconds. The
system then closes the connections. Not covered: a program that is put to sleep
from outside, for example paused in a debugger.

## Which match is on

The timer sends the two names, not the match's number. The number comes from
JudoShiai's list of the mat's next matches, by the names. Long names are cut by
the timer; they are matched by what is left. Two athletes in one class with exactly
the same name cannot be told apart.

## Finding faults

`faults.md` lists the codes. The page shows each fault with its cause and what to
do. "Check the hall" tests, in this order, and stops at the first fault: this
computer's network, JudoShiai, each mat's timer, the disk, the internet, CompDesk.
The disk comes before the internet, since many halls have none.

- **The log** is in `log/` in the data folder: one line per event, 14 days, at most
  5 MB a day. A line has room only for codes, numbers and addresses in the hall.
- **The error report** is saved in `reports/`. Nothing is sent. It has the log of the
  last day and the last ten to eleven minutes of what came in. Names, clubs and
  categories are replaced before it is written. The hall's own network addresses
  are left, because they are often the fault.
- **Play a report again**: `npm run replay -- <report.json>`. It says each thing the
  strips and the fault list did, and if it is the same as in the hall.

## What was tried

`node e2e/hint.mjs` tries every "?" and panel, and takes the pictures for the guide on the web.
`node e2e/followCloud.mjs` is the trial with CompDesk: see its own lines for what it does.


On 2026-12-26, on Linux in containers, with JudoShiai and JudoTimer 4.4.2 (format 5)
unless something else is said:

| Tried                                                                           | Outcome                                             |
| ------------------------------------------------------------------------------- | --------------------------------------------------- |
| 21 matches on two mats, one result corrected, this program killed and restarted  | JudoShiai's matches the same as without this program |
| A key pressed on the timer until the strip shows it                               | 10 ms as a rule, 15 ms at most (one computer)        |
| The timer freezes, or its cable is pulled, while the clock runs                   | No score after about 3 s                            |
| This program freezes                                                             | No score after 2.4 to 2.9 s                         |
| Two computers change mats with each other                                         | Followed on the right mat; no score meanwhile       |
| 77 categories, 613 athletes, 846 matches                                         | Answers within 52 ms                                |
| A listener that never reads, with small network buffers                           | **The timer's clock stood still after about 12 s**, and went on when the listener was ended |
| The timer of the unreleased 4.5 (format 7), matches from our JudoShiai mode       | Match, score, clock and winner on the strip          |
| The faults in `faults.md`                                                        | Each caused with the real programs, except CLOUD-1, which has only been caused in the tests, and TIMER-4 and JS-5, caused with stand-ins |

**Not tried:** OBS itself, a real hall's network, versions before 4.4.2, team
competitions, a real golden score, more than two mats.

## The parts

| File                                    | Does                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `src/find.ts`                           | Finds the programs                                                          |
| `src/listen.ts`                         | The connection to one timer                                                 |
| `src/program.ts`                        | The questions to JudoShiai; passes on only what is new                      |
| `src/follow.ts`                         | What we know, what the strip shows, which faults there are. No network       |
| `src/listening.ts`                      | Puts them together; the check                                               |
| `src/followCloud.ts`                    | Sends the competition to CompDesk                                            |
| `src/log.ts`, `src/report.ts`, `src/replay.ts` | Fault finding                                                        |
| `src/strip.ts`, `src/page/`             | The stream pages                                                            |
| `src/followStatus.ts`                   | The page on this computer                                                   |
| `src/watchdog.ts`                       | Ends a program that hangs                                                   |

