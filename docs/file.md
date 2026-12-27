# The file maker

`npm run file` starts a small program that turns a list of entries into a
competition file for JudoShiai. CompDesk's cloud runs it beside itself. It has no
other task: it keeps nothing, logs no names and never calls anybody. It has no
sign-in, so it must only be reachable by the program that uses it (by default
only on the same computer).

The list and the answer are described in CompDesk's repo,
`docs/research/s2.45-judoshiai-file.md`.

## Its image

`Dockerfile.file` is the program alone. After the tests on main, GitHub puts it in
the private registry as `ghcr.io/rogasp/compdesk-file-maker:<commit>`; nothing is
deployed by that. It needs no rights, no disk but `/tmp` and no way out. The cloud
finds it through `COMPDESK_FILE_MAKER_URL`. `sh tools/try-file-image.sh IMAGE` starts
an image within those limits and has it make a file.

## What JudoShiai does with the file

Read in the source of version 4.4.2.

- **The class is the text in `regcategory`:** the class name and the weight limit.
  The name is looked up up to its last `-` or `+`, so a name may hold neither.
  Boys and girls need different names (`U13`, `U13F`); with the same name and no
  weight limit no match time is found.
- **Weight is 0**, not weighed in. The declared weight has already decided the
  class. After the weigh-in JudoShiai moves an athlete who is too heavy to the
  right limit, and keeps one who is lighter than the limit entered.
- **No weight class:** only the class name. The limit is filled in at the weigh-in.
- **No class at all:** `?`. If the field is empty, JudoShiai picks a class by age.
- **Adding from another file** ("clean up duplicates" ticked):
  - an athlete with age and sex is moved to the class of that age, counted with
    the clock of the computer. Files with late entries therefore leave out the
    sex, and the class entered is kept;
  - an athlete with the same first name, last name and club as one already there
    is left out, whoever it is. The file maker leaves them out itself and says
    who they are;
  - classes and match times in the second file are not read.
- **Fixed sizes:** 20 mats, 32 classes (girls and boys apart), 16 limits in each,
  128 athletes in a weight class. Not all are checked by JudoShiai.
- `id` is cut at 19 letters when an athlete is changed at the weigh-in.
