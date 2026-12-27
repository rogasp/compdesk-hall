# The hall program as one file (S2.36)

`CompDesk Hall.exe` is for the computer in the hall that runs Windows. Double-click it: a window
with a few lines opens, and then the guide in the browser. Nothing else is installed.

- **The window** stays open during the competition. Closing it stops CompDesk, never JudoShiai.
- **Started twice**, it only opens the guide of the one that already runs.
- **A start that fails** says why in the window and waits for Enter.
- **What it saves** is in `%LOCALAPPDATA%\CompDesk Hall`: `data` (settings, log, reports, pairing) and
  `program` (this repository's source, which is what runs). Delete the folder to remove everything.
- **Windows asks about the network** the first time, because the stream strip and the search for
  JudoTimer use the hall's network. Allow it on private networks.
- **Windows warns about an unknown publisher.** The file is not signed (Q15 in CompDesk's open
  questions). A computer that belongs to an employer or a school may refuse it altogether.

## Building it

```
node tools/exe/build.mjs --platform win-x64 --cloud https://<the cloud's address>
```

The file ends up in `dist/`. It is Node for Windows (the same version as the Node that builds it,
downloaded from nodejs.org and checked against its published checksum) with our files added the way
Node's documentation describes. `postject` 1.0.0-alpha.6 (MIT) does the adding. It is fetched for
the build only and is not part of the program. Node's own signature is taken away, because it is no
longer true once files are added.

`--platform linux-x64` makes the same thing for Linux, which is how the one-file start is tried
without Windows. The licence asks that whoever gets the file can get the source: it is inside.

## Tried 2026-12-26

In Wine 10 (an imitation of Windows, in Docker), with the released JudoShiai 4.4.2 beside it: starts
in about 2 seconds, finds JudoShiai by itself, serves the guide, the technical page and the strip,
saves settings and reports under `%LOCALAPPDATA%`, opens only the page when started twice, starts
again with its settings, and puts back a program file that was changed.

**On Windows Server 2025, 2026-12-27, by the owner,** with JudoShiai 4.4.2, JudoTimer and JudoWeight on
the same computer: started from a shortcut, the guide in the browser, JudoShiai and the timer found by
themselves, sign-in, publishing, matches with the live page and the strip beside, a hold to ippon, a
rest time. The program was stopped and replaced during a rest: the new one went on by itself, without a
new sign-in.

**Not tried:** the warning for a program that is not signed on an ordinary Windows 11, other computers
in a real hall (firewall), more than one JudoTimer on Windows, OBS.
