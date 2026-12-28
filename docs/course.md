# The course of a match

Since S2.55 the hall program writes down how each match went, for the results page of
the live page: when it was started and stopped, each score, penalty and hold, golden
score and the end (`src/course.ts`). It is read from what JudoTimer tells its second
displays. Nothing is asked for and nothing is said to it.

- **JudoShiai decides.** A course is kept only when JudoShiai has the result of the
  match, and is tied to that match by both athletes. If the result is corrected
  afterwards, the course says that it was corrected.
- **Whole or not at all.** If the hall program was started in the middle of a match, or
  the contact with the timer was lost, the match has no course.
- **A score that the table took back** was never given, so it is not there.
- **Times** are match time counted up, golden score included. JudoShiai's own time of
  the match can differ by a second.
- **Drawn again:** a course belongs to its two athletes, not only to the number.
- **On this computer:** `follow-courses.json` in the data folder, with numbers and no
  names. A course is removed after 60 days.
- **Sent to CompDesk** with the category, as its matches are, together with JudoShiai's
  time of the match. Without internet it is sent later. The cloud must know about it
  first: an older cloud refuses the whole category.

## The proof

`node e2e/course.mjs` plays matches with the real keys in real JudoTimers and compares
with what was pressed and with JudoShiai's own time: a score taken back, three shido,
golden score, a hold, and our program stopped in the middle of a match.
