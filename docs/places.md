# The same places as JudoShiai

The live page shows the places JudoShiai shows. In a bracket they follow from the
matches. In a pool they also depend on the competition's settings, so the hall
program reads those and works the order out in the same way as JudoShiai 4.3.1 to
4.4.2 (`src/places.ts`, which follows its `matches.c`; both are under the GPL).

- **When:** a pool, best of three, and the last pool of Double Pool 2. Nothing is
  said before every match in it has a result.
- **In order:** wins, then points, then their own match. Three who are equal and
  have beaten each other in a ring are parted by points, time and weight, each only
  if it is switched on.
- **A loser's points** count when `KeepLosersPoints` is on.
- **Still equal:** JudoShiai lists such athletes in an order anyway, and we show the
  same one. It expects the organiser to decide, for example by new matches.
- **No place:** hansoku-make with exclusion, and no win at all when
  `WinNeededForMedal` is on.
- **Settings of a class** (`CatOpts`) go before those of the competition.
- **Cannot tell:** a setting that is missing, or a team event. Then no places are
  sent, never a guess.
- Of this only athlete and place leave the hall computer: no weight and no setting.
  The time of a match is sent since S2.55, for the results page (`docs/course.md`).

## Checked when a pool is finished

When the last match of a pool has its result, and again if one is corrected, the
places are compared with JudoShiai's own sheet of the class. If they differ, nothing
is shown for that class and JS-9 says so. If the sheet cannot be read, our order is
kept and the sheet is asked for again. A bracket has no such check: its places
follow from the matches alone.

## A new competition

JudoShiai 4.4.2 works with other values than it writes in the file until the
competition is opened again or its settings are saved: ippon 20, waza-ari 2 and
yuko 0 instead of 200, 20 and 2, the rules of 2018 as if switched on, and a
loser's points not counted. Nothing outside says which it does. So every order
that is possible is worked out (`poolOrders`). Nearly always they are the same. If
not, JudoShiai's own sheet of the class decides (`src/pools.ts`, `src/sheet.ts`):
the place of each athlete is read off its picture, and it must agree with one of
the orders. Otherwise no places are sent, and JS-9 says so.

## The proof

JudoShiai itself says who came where only through Results > Print All.
`tools/formats/places.mjs` compares with that, on pools played in the real program.
