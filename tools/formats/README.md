# What the formats look like, learned by playing

Plays categories with made-up athletes in the unchanged JudoShiai 4.4.2 (image `judoshiai-442`) and
writes down what happened: who met whom, and which places the program gave. Nothing here is read from
the program's own tables or templates. Compdesk's package gets the facts as a data file.

```bash
D=/some/folder; PKG=~/dev/compdesk/closed/packages/followed/src
node plan.mjs learn > $D/learn.json && node queue.mjs 4 $D/obs $D/learn.json   # plays, 4 programs at a time
node learn.mjs $D/obs $D/brackets.json        # says OPEN while two explanations still fit: play more seeds
node learn-pools.mjs $D/obs $D/pools.json
node write.mjs $D/brackets.json $D/pools.json $PKG/seen.ts
node plan.mjs proof > $D/proof.json && node queue.mjs 4 $D/obs $D/proof.json   # new plays, for the proof
node check.mjs $PKG/formats.ts $D/obs '^proof'                                 # must say no WRONG
```

- Containers are called `fmt-main<n>`, on 127.0.0.1:4500-4519, and are removed after each job.
- A job that failed is played once more; a job whose file is there is skipped, so the queue can be
  stopped and started.
- A competition with more than about 120 categories does not start, and one gets slow long before.
- The places come from the program's own Results > Print All, clicked in its window: nothing else
  says them.
- For another version of JudoShiai: build its image, change the name in `lab.mjs`, and do it all again.
