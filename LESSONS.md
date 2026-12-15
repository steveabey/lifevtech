# Making a new lesson

Each lesson is a folder inside `public/lessons/`:

```
public/lessons/
  index.json              ← the list of lessons on the "Start a lesson" screen
  life-vs-tech/
    lesson.json           ← the slides and activities, in order
    slides/01.webp …      ← slide images
  activity-tour/
    lesson.json
```

The easy way: send Claude your lesson plan and your PowerPoint, and say which bits you want pupils to respond to. Claude will make the folder and the line for `index.json`. Then upload the new folder to GitHub (and replace `index.json`), and Cloudflare will redeploy.

## index.json

One line per lesson, in the order they appear:

```json
{ "id": "life-vs-tech", "title": "Life vs Tech: The Balance Quest", "subject": "PSHE / Computing", "cover": "life-vs-tech/slides/01.webp" }
```

`id` must match the folder name. Use lowercase letters, numbers and hyphens only.

## lesson.json

```json
{
  "id": "life-vs-tech",
  "title": "Life vs Tech: The Balance Quest",
  "objective": "I can explain …",
  "decks": { "life": { "name": "Life", "cards": [{ "t": "Eating a snack", "e": "🍎" }] },
             "tech": { "name": "Tech", "cards": [{ "t": "Streaming music", "e": "🎧" }] } },
  "slides": [ … ]
}
```

`decks` is only needed for the card-deal activity. The two decks can be anything, for example "Need" and "Want".

Any slide can have `"timer": 180`. The Timer button then suggests a 3-minute timer on that slide.

## Slide types

| type | What pupils do | Extra fields |
|---|---|---|
| `title` | Joining screen with QR code and room code | `src` (cover image), `sub` |
| `image` | Teaching slide, shown on every screen | `src` |
| `respond` | Type answers; cards pop up on the board; pairs can ❤️ answers when shown | `hint`, `anon: true` for no names |
| `split` | Type answers into two columns | `left`, `right` |
| `poll` | Vote for one option | `options` |
| `quiz` | Choose an answer; teacher reveals it; pairs score ⭐ | `options`, `answer` (0 = first), `explain` |
| `cloud` | Add short words to a word cloud | `max` (words per pair, default 3) |
| `scale` | Slide to a number | `min`, `max`, `left`, `right` |
| `rank` | Drag items into order | `items` |
| `sort` | Tap cards into groups | `items`, `groups` (up to 4) |
| `tap` | Tap a spot on a picture | `src` |
| `draw` | Draw with a finger, pencil or mouse | `hint` |
| `cases` | Pairs pick (or are given) a case file, rate how serious it is 1–5, and write DO's and DON'Ts; the teacher sees a board for each case | `cases` (list of `{ id, e, name, text }`), optional `prompts`, `scaleLabels` |
| `cards` | Shows the two decks | uses `decks` |
| `deal` | Dealt one card from each deck; decide, explain, build a board | uses `decks` |
| `task` | One positive and one negative pairing with reasons | uses `decks` |

Every slide also takes `id` (optional), `title`, and `hint` or `sub`.

Slide images: export each slide as a picture (around 1400 px wide). WebP or JPG keep the files small.

## Escape rooms (Version 7)

A `room` slide is a timed escape room. Pairs work through its questions at their own pace. Each marked question has a **Check my answer** button and must be right before they can move on; each wrong check costs 10 points. Correct questions lock. Getting the last question right cracks the room; each Snowflake Hint costs 15 (3 hints per pair for the whole lesson). Cracking a room scores 100 + 1 point for every 5 seconds left. Pairs who crack it early get the Elf Arcade until time runs out.

```json
{ "id": "r1", "type": "room", "title": "Room 1: The Tablet Photo", "letter": "N", "group": "ElfNet",
  "timer": 360, "ref": "slides/11.webp", "need": 0,
  "steps": [ ...questions... ] }
```

- `letter` – the letter or number revealed when the room is cracked (shown in the password strip for its `group`).
- `need` – optional: how many marked questions must be right (default: all of them).
- Questions can be `quiz`, `sort`, `rank`, `tap`, `scale`, `respond`, `cloud`, `draw`, `poll` or `lock`.
- Marking: `quiz` uses `answer`; `sort` uses `answers` (a group number per item) and optional `need`; `rank` uses `answer` (item numbers in the right order) and `check` (`all`, `ends`, `first` or `last`); `tap` uses `targets` (circles `{x, y, r, label}` or rectangles `{x, y, w, h, label}`, all as fractions of the picture) and `need`.
- `lock` is a padlock: `tiles` (the scrambled letters), `answer`, `riddle` and `lockHint`.
- Add `explain` to any question to show a short reason when you go through the answers.

## Free play

A slide with `"type": "arcade"` opens the Elf Arcade games for every pair (for example at the end of a lesson). The teacher can close the arcade from that slide.
