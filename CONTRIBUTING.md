# Contributing

Thank you. Reports from real halls are worth as much as code.

## Report what happened

Use the forms under [Issues](../../issues/new/choose). The page `/details` can make an error report. Names,
clubs and categories are taken out of it, but **the network addresses in the hall are left**. Read it
before you attach it. Never attach a `.shi` file: it holds real people's names and years of birth.

## Send a change

1. Open an issue first if it is more than a small fix.
2. Keep to one thing for each pull request, with a test. `npm test` must pass.
3. Sign off your commits (`git commit -s`). It says that you have the right to give us the code
   ([Developer Certificate of Origin](https://developercertificate.org)). You keep your copyright, and the
   change is under GPL-3.0-or-later.

Rules we do not bend:

- In the listening mode nothing may be sent to a timer, and only questions that read may be sent to
  JudoShiai. Its `.shi` file is never opened while it runs.
- No new package without a very good reason. A hall computer must be able to run this for years.
- Only made-up names in tests, pictures and examples.
- Words on the page are in five languages. Give the ones you know, and say which are missing.

## Work on the code

```bash
npm test
```

Node 24 and nothing else: no packages and no build step. `docs/follow.md` describes the listening mode,
`docs/how-it-works.md` the paired one.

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

These need an image called `judoshiai-442` with the real programs in it, which we do not hand out: build
one from JudoShiai's own source or release. `e2e/run.mjs`, `followCloud.mjs` and `guide.mjs` also need
CompDesk's cloud, which is not open. We run them for you before a change is merged.
