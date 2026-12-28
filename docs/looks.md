# The strip's look

The page **The strip's look** (under **Stream** in the menu, or `http://localhost:4380/look`)
decides how the score looks in the stream. It opens only on this computer.

- **Templates.** Five come with the program: Standard, Final night, Small corner, Club colours,
  and TV in the hall. Saving one of them makes a copy of your own.
- **Objects.** Plate, text, scrolling text, picture, slideshow, shido, confetti. Each one has its
  own colour, opacity, border, shadow, corners, lean, turn, when it is shown and how it comes in.
- **Scenes.** Match, next match (also rest time), winner and pause.
- **Which mat has which template** is chosen at the bottom, and so is the pause. The stream changes
  at once and the address in OBS stays the same.

A mat without a choice has the strip as it always was. So has a mat whose template cannot be read,
fetched or drawn: a template can never leave the stream without a score.

## Fields

A text can hold fields in braces, and they are filled in while the match goes on:

| Field | Is |
| --- | --- |
| `{white.name}` `{white.club}` `{white.country}`, the same for `blue` | The athlete, the way the organiser has chosen to show names |
| `{white.ippon}` `{white.waza}` `{white.yuko}`, the same for `blue` | The score |
| `{clock}` `{hold}` | Match time, and the seconds of osaekomi |
| `{category}` `{mat}` `{next}` `{now}` | The class, the mat's number, next match or rest time, the time of day |
| `{winner.name}` `{winner.club}` `{how}` | In the winner scene |
| `{word.mat}` `{word.now}` `{word.soon}` `{word.winner}` | The program's own words, in the strip's language |

When the timer is not heard, score, shido and osaekomi are empty and `{clock}` says "In progress".
This holds for every template: none can show an old score.

## The file

**Save as a file** gives one JSON file with the pictures in it, for another computer or another
club. It is at most 4 MB. A file from someone else can only say how things look: the program builds
a new template from what it knows (`src/page/template.js`) and drops the rest. Pictures are PNG,
JPEG, WebP or GIF. SVG is not read, since it can hold code. No address is ever fetched.

The club's own are kept in the data folder, `looks/<id>.json`, and the choice of each mat in
`looks.json`. The pause is not kept: after a new start the score is shown.

## Trial

`PLAYWRIGHT=/folder/with/node_modules/ node e2e/look.mjs` draws every template and scene in a real
browser, breaks the connection and a template, and makes a template on the page.
OBS itself has not been tried yet.
