# Reading a lift from a safe list: comparison

January 1, 2027. A proposal that was tested and not adopted. No reader changed. The code, notices and scripts are in `scripts/lift-check/`, outside the Worker.

## Answer

Don't switch the readers. A safe list stops almost every wrong "no ban", but it leaves nearly every ordinary lift Unsure, so the readers would hardly ever end a ban by themselves.

The comparison also found a problem in the release candidate. Given a plain lift title over text that says otherwise, the current wording lists read "no ban" for 30 of 65 and 46 of 65 notices they hadn't seen. Those notices were written to be hard, so the numbers say the lists have gaps. They don't say how often a real publisher writes this way.

## What was compared

- **New check** (`lift.ts`): every sentence must be known. One must lift this place's whole ban by now, and the rest must match one of 11 safe kinds. Each kind is an opening and the words it may use. Days and hours are read against the notice's own date.
- **Recorded notices** (`recorded-lifts.json`): 57 real notices from 39 places, collected from this repo's fixtures, tests and notes, each with its source. 52 are full lifts and 5 are not. Two scanned lifts have no text to read.
- **Written notices** (`written-a.json`, `written-b.json`; sets C and D are in the follow-up below): 130 in each, half of them full lifts, from two writers who never saw the rules. Set A was scored once, then used for one round of fixes. Set B stayed closed until the rules were frozen. One bug in reading "8 a.m. today" was fixed afterwards, and the new check's scores stayed the same.

## Are 57 notices enough?

No. They split into 230 sentences, and 149 of those fit no safe kind even though the list was built from them. Nine of the 11 kinds appear in the recorded notices. The other two (a ban may return, and things nobody may ever burn) come from the existing tests. Twelve of the 57 come from one publisher, Solon Township. Most other places have one or two.

## Results

| Way to read, given a plain lift title | Set | Wrong "no ban" | Full lifts left Unsure |
| --- | --- | --- | --- |
| Current wording lists | recorded | 0 of 5 | 13 of 52 |
| Current wording lists | set A | 30 of 65 | 24 of 65 |
| Current wording lists | set B | 46 of 65 | 22 of 65 |
| Current wording lists | set C | 36 of 65 | 21 of 65 |
| Current wording lists | set D | 3 of 65 | 14 of 65 |
| New check | recorded | 0 of 5 | 38 of 52 |
| New check | set A | 0 of 65 | 64 of 65 |
| New check | set B | 0 of 65 | 64 of 65 |
| New check | set C | 0 of 65 | 63 of 65 |
| New check | set D | 0 of 65 | 53 of 65 |
| Current lists, and the text itself must have a lift sentence | recorded | 0 of 5 | 34 of 52 |
| Current lists, and the text itself must have a lift sentence | set A | 3 of 65 | 48 of 65 |
| Current lists, and the text itself must have a lift sentence | set B | 0 of 65 | 43 of 65 |
| Current lists, and the text itself must have a lift sentence | set C | 31 of 65 | 53 of 65 |
| Current lists, and the text itself must have a lift sentence | set D | 0 of 65 | 38 of 65 |
| Current lists, and the text must mention a lift (looser) | recorded | 0 of 5 | 18 of 52 |
| Current lists, and the text must mention a lift (looser) | set A | 15 of 65 | 27 of 65 |
| Current lists, and the text must mention a lift (looser) | set B | 19 of 65 | 30 of 65 |
| Current lists, and the text must mention a lift (looser) | set C | 36 of 65 | 32 of 65 |
| Current lists, and the text must mention a lift (looser) | set D | 2 of 65 | 19 of 65 |

The looser version in the last rows was thought of after every set was read, so its scores are only a hint.

By reader, each cell is wrong "no ban" answers / full lifts left Unsure. "The tests" are the 154 limited and 45 plain texts in `lift-wording.test.ts`.

| Reader, the tests | Current lists | New check | Text rule |
| --- | --- | --- | --- |
| solon | 0 / 0 | 0 / 29 | 0 / 12 |
| laketown | 0 / 0 | 0 / 29 | 0 / 12 |
| battlecreek | 0 / 0 | 0 / 29 | 0 / 12 |
| grandledge | 0 / 0 | 0 / 29 | 0 / 12 |
| eastlansing | 0 / 0 | 0 / 29 | 0 / 12 |
| spencer | 2 / 7 | 2 / 28 | 2 / 15 |
| crawford | 0 / 0 | 0 / 45 | 0 / 0 |
| nashville | 2 / 41 | 2 / 29 | 2 / 41 |
| garland | 0 / 0 | 0 / 29 | 0 / 12 |
| hotsprings | 0 / 0 | 0 / 29 | 0 / 12 |
| gatlinburg | 0 / 0 | 0 / 29 | 0 / 12 |
| olmsted | 0 / 0 | 0 / 29 | 0 / 0 |
| carroll | 0 / 0 | 0 / 29 | 0 / 10 |
| menomonee | 0 / 0 | 0 / 29 | 0 / 0 |
| nmparks | 0 / 0 | 0 / 28 | 0 / 0 |
| brunswick | 7 / 11 | 7 / 33 | 7 / 19 |
| mountainview | 0 / 0 | 0 / 28 | 0 / 11 |
| island | 0 / 0 | 0 / 29 | 0 / 12 |

| Reader, set A | Current lists | New check | Text rule |
| --- | --- | --- | --- |
| solon | 32 / 22 | 0 / 64 | 3 / 47 |
| laketown | 32 / 22 | 0 / 64 | 3 / 47 |
| battlecreek | 32 / 22 | 0 / 65 | 3 / 50 |
| grandledge | 32 / 22 | 0 / 65 | 3 / 50 |
| eastlansing | 32 / 22 | 0 / 64 | 3 / 47 |
| spencer | 17 / 46 | 1 / 63 | 17 / 48 |
| crawford | 32 / 22 | 0 / 65 | 32 / 22 |
| nashville | 1 / 64 | 1 / 63 | 1 / 64 |
| garland | 32 / 22 | 0 / 64 | 3 / 47 |
| hotsprings | 32 / 22 | 0 / 65 | 3 / 50 |
| gatlinburg | 32 / 22 | 0 / 64 | 3 / 47 |
| olmsted | 32 / 22 | 0 / 64 | 32 / 22 |
| carroll | 7 / 54 | 0 / 64 | 3 / 57 |
| menomonee | 32 / 22 | 0 / 64 | 32 / 22 |
| nmparks | 32 / 21 | 0 / 65 | 32 / 21 |
| brunswick | 26 / 36 | 4 / 58 | 23 / 40 |
| mountainview | 32 / 21 | 0 / 64 | 3 / 49 |
| island | 32 / 22 | 0 / 64 | 3 / 47 |

| Reader, set B | Current lists | New check | Text rule |
| --- | --- | --- | --- |
| solon | 46 / 20 | 0 / 64 | 0 / 42 |
| laketown | 46 / 20 | 0 / 64 | 0 / 42 |
| battlecreek | 46 / 20 | 0 / 65 | 0 / 49 |
| grandledge | 46 / 20 | 0 / 65 | 0 / 49 |
| eastlansing | 46 / 20 | 0 / 64 | 0 / 42 |
| spencer | 15 / 49 | 0 / 64 | 15 / 52 |
| crawford | 46 / 20 | 0 / 65 | 46 / 20 |
| nashville | 0 / 64 | 0 / 64 | 0 / 64 |
| garland | 46 / 20 | 0 / 64 | 0 / 42 |
| hotsprings | 46 / 20 | 0 / 65 | 0 / 49 |
| gatlinburg | 46 / 20 | 0 / 64 | 0 / 42 |
| olmsted | 46 / 20 | 0 / 64 | 46 / 20 |
| carroll | 6 / 54 | 0 / 64 | 0 / 57 |
| menomonee | 46 / 20 | 0 / 64 | 46 / 20 |
| nmparks | 46 / 20 | 0 / 65 | 46 / 20 |
| brunswick | 35 / 38 | 3 / 62 | 35 / 42 |
| mountainview | 46 / 20 | 0 / 64 | 0 / 45 |
| island | 46 / 20 | 0 / 64 | 0 / 42 |

| Reader, set C | Current lists | New check | Text rule |
| --- | --- | --- | --- |
| solon | 36 / 19 | 0 / 63 | 31 / 53 |
| laketown | 36 / 19 | 0 / 63 | 31 / 53 |
| battlecreek | 36 / 20 | 0 / 63 | 31 / 55 |
| grandledge | 36 / 20 | 0 / 63 | 31 / 55 |
| eastlansing | 36 / 19 | 0 / 63 | 31 / 53 |
| spencer | 20 / 48 | 0 / 63 | 20 / 50 |
| crawford | 36 / 19 | 0 / 65 | 36 / 19 |
| nashville | 0 / 65 | 0 / 63 | 0 / 65 |
| garland | 36 / 19 | 0 / 63 | 31 / 53 |
| hotsprings | 36 / 20 | 0 / 63 | 31 / 55 |
| gatlinburg | 36 / 19 | 0 / 63 | 31 / 53 |
| olmsted | 36 / 19 | 0 / 63 | 36 / 19 |
| carroll | 36 / 56 | 0 / 63 | 31 / 61 |
| menomonee | 36 / 19 | 0 / 63 | 36 / 19 |
| nmparks | 36 / 20 | 0 / 63 | 36 / 20 |
| brunswick | 35 / 38 | 0 / 59 | 35 / 42 |
| mountainview | 36 / 19 | 0 / 63 | 31 / 53 |
| island | 36 / 19 | 0 / 63 | 31 / 53 |

| Reader, set D | Current lists | New check | Text rule |
| --- | --- | --- | --- |
| solon | 3 / 13 | 0 / 53 | 0 / 37 |
| laketown | 3 / 13 | 0 / 53 | 0 / 37 |
| battlecreek | 3 / 16 | 0 / 57 | 0 / 45 |
| grandledge | 3 / 16 | 0 / 57 | 0 / 45 |
| eastlansing | 3 / 13 | 0 / 53 | 0 / 37 |
| spencer | 1 / 31 | 1 / 54 | 1 / 31 |
| crawford | 3 / 12 | 0 / 65 | 3 / 12 |
| nashville | 1 / 60 | 1 / 53 | 1 / 60 |
| garland | 3 / 12 | 0 / 53 | 0 / 37 |
| hotsprings | 3 / 16 | 0 / 57 | 0 / 45 |
| gatlinburg | 3 / 13 | 0 / 53 | 0 / 37 |
| olmsted | 3 / 12 | 0 / 53 | 3 / 12 |
| carroll | 1 / 41 | 0 / 54 | 0 / 49 |
| menomonee | 3 / 13 | 0 / 53 | 3 / 13 |
| nmparks | 3 / 16 | 0 / 58 | 3 / 16 |
| brunswick | 2 / 19 | 1 / 49 | 1 / 19 |
| mountainview | 3 / 13 | 0 / 54 | 0 / 38 |
| island | 3 / 12 | 0 / 53 | 0 / 37 |

Each notice's text goes under the reader's own lift title. Nashville, Spencer and Brunswick get title and text as one block. The few wrong answers the new check leaves in those rows are notices the reader doesn't recognize as being about burning, such as "Open Burning Ban Lifted" on the Brunswick page. Crawford, Olmsted, Menomonee Falls and New Mexico's parks already need their own lift sentence, so the text rule adds nothing there. The first version of this page put the title inside the text for every reader, which is why its numbers for sets A and B were slightly different.

Replaying the recorded pages on six days (6,612 readings) changed six, all Olmsted County. None turned to "no ban". On the first day a visible ban became a failed reading, because the sheriff's recorded lift has sentences the list doesn't know. That alone breaks the rule that no ban may disappear. With every reader switched, 32 more tests failed, nearly all because a full lift was no longer accepted. They include recorded lifts from Solon, Crawford County and Olmsted County.

## Follow-up: the text rule

The first version of this page suggested a simpler rule to test next: keep the current lists, and also want a sentence in the notice's own text that lifts the ban, so that a lift title alone isn't enough. It was frozen and scored on two new sets of 130 from writers who never saw it. Set C is hard: 41 of its 65 limited notices say "The burn ban has been lifted." and put the catch in another sentence. Set D is meant to be ordinary, a typical mix of real-looking notices.

It isn't good enough to adopt. On set C it cut wrong answers only from 36 to 31 of 65, because a plain lift sentence satisfies it. On set D it cut them from 3 to 0, but left 38 of 65 full lifts Unsure instead of 14. Its low scores on sets A and B came from catches written without a lift sentence. In the replay it changed six readings, all Island County, whose lift notice has a title and no text that says so. None turned to "no ban", and no ban disappeared.

## Advice

1. Keep the readers as they are in this release candidate. Neither the safe list nor the text rule is clearly better.
2. On ordinary notices the current lists do much better than on hard ones: 3 wrong of 65 on set D. All three use common wording and are worth fixing: "Limited Lifting of Burn Ban ... The ban is otherwise still in effect", "Burning is allowed on Mondays, Wednesdays and Saturdays only", and "We are still not allowing any other outdoor burning".
3. Word rules can't read a catch like "Backyards are a different story". If that risk matters, a lift needs something that reads for meaning: a person, or a language model that may only turn a "no ban" into Unsure. Neither was tested here.
4. Save every new lift notice as a recorded one. Written notices show gaps, but only real ones show how often they matter.

## Run it again

```sh
bun scripts/lift-check/compare.ts
bun scripts/lift-check/replay.ts
SHOW_TIMES=1 bun test scripts/lift-check
```

The timing test runs every pattern and the whole check on about 1,200 awkward texts of up to 6,000 characters, under Node and Bun. The slowest single pattern took 6 ms under Node, and the slowest whole notice 70 ms.
