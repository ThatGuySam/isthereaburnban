# Reading a lift from a safe list: comparison

January 1, 2027. A proposal that was tested and not adopted. No reader changed. The code, notices and scripts are in `scripts/lift-check/`, outside the Worker.

## Answer

Don't switch the readers. A safe list stops almost every wrong "no ban", but it leaves nearly every ordinary lift Unsure, so the readers would hardly ever end a ban by themselves.

The comparison also found a problem in the release candidate. Given a plain lift title over text that says otherwise, the current wording lists read "no ban" for 30 of 65 and 46 of 65 notices they hadn't seen. Those notices were written to be hard, so the numbers say the lists have gaps. They don't say how often a real publisher writes this way.

## What was compared

- **New check** (`lift.ts`): every sentence must be known. One must lift this place's whole ban by now, and the rest must match one of 11 safe kinds. Each kind is an opening and the words it may use. Days and hours are read against the notice's own date.
- **Recorded notices** (`recorded-lifts.json`): 57 real notices from 39 places, collected from this repo's fixtures, tests and notes, each with its source. 52 are full lifts and 5 are not. Two scanned lifts have no text to read.
- **Written notices** (`written-a.json`, `written-b.json`): 130 in each, half of them full lifts, from two writers who never saw the rules. Set A was scored once, then used for one round of fixes. Set B stayed closed until the rules were frozen. One bug in reading "8 a.m. today" was fixed afterwards, and the new check's scores stayed the same.

## Are 57 notices enough?

No. They split into 230 sentences, and 149 of those fit no safe kind even though the list was built from them. Nine of the 11 kinds appear in the recorded notices. The other two (a ban may return, and things nobody may ever burn) come from the existing tests. Twelve of the 57 come from one publisher, Solon Township. Most other places have one or two.

## Results

| Way to read, given a plain lift title | Set | Wrong "no ban" | Full lifts left Unsure |
| --- | --- | --- | --- |
| Current wording lists | recorded | 0 of 5 | 13 of 52 |
| Current wording lists | set A | 30 of 65 | 24 of 65 |
| Current wording lists | set B | 46 of 65 | 22 of 65 |
| New check | recorded | 0 of 5 | 38 of 52 |
| New check | set A | 0 of 65 | 64 of 65 |
| New check | set B | 0 of 65 | 64 of 65 |
| Current lists, and the text itself must have a lift sentence | recorded | 0 of 5 | 34 of 52 |
| Current lists, and the text itself must have a lift sentence | set A | 3 of 65 | 48 of 65 |
| Current lists, and the text itself must have a lift sentence | set B | 0 of 65 | 43 of 65 |


The third way was thought of after set B was opened, so its scores are kinder than a fresh set would give.

By reader, each cell: wrong "no ban" answers / full lifts left Unsure.

| Reader | Tests, now | Tests, new | Set A, now | Set A, new | Set B, now | Set B, new |
| --- | --- | --- | --- | --- | --- | --- |
| solon | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| laketown | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| battlecreek | 0 / 0 | 0 / 29 | 27 / 25 | 0 / 65 | 43 / 23 | 0 / 65 |
| grandledge | 0 / 0 | 0 / 29 | 27 / 25 | 0 / 65 | 43 / 23 | 0 / 65 |
| eastlansing | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| spencer | 2 / 7 | 2 / 28 | 17 / 46 | 1 / 63 | 15 / 49 | 0 / 64 |
| crawford | 0 / 0 | 0 / 45 | 30 / 24 | 0 / 65 | 46 / 22 | 0 / 65 |
| nashville | 2 / 41 | 2 / 29 | 1 / 64 | 1 / 63 | 0 / 64 | 0 / 64 |
| garland | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| hotsprings | 0 / 0 | 0 / 29 | 27 / 25 | 0 / 65 | 43 / 23 | 0 / 65 |
| gatlinburg | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| olmsted | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| carroll | 0 / 0 | 0 / 29 | 7 / 55 | 0 / 64 | 9 / 54 | 0 / 64 |
| menomonee | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |
| nmparks | 0 / 0 | 0 / 28 | 27 / 25 | 0 / 65 | 43 / 23 | 0 / 65 |
| brunswick | 7 / 11 | 7 / 33 | 26 / 36 | 4 / 58 | 35 / 38 | 3 / 62 |
| mountainview | 0 / 0 | 0 / 28 | 30 / 23 | 0 / 64 | 46 / 22 | 0 / 64 |
| island | 0 / 0 | 0 / 29 | 30 / 24 | 0 / 64 | 46 / 22 | 0 / 64 |

"Tests" are the 154 limited and 45 plain texts in `lift-wording.test.ts`. The harness puts each notice's title and text under the reader's own lift title. Nashville, Spencer and Brunswick get it as one block. The few wrong answers left in those three columns are notices the reader doesn't recognize as being about burning, such as "Open Burning Ban Lifted" on the Brunswick page, so neither check sees them. Crawford holds everything because its station's own sentences aren't on the list.

Replaying the recorded pages on six days (6,612 readings) changed six, all Olmsted County. None turned to "no ban". On the first day a visible ban became a failed reading, because the sheriff's recorded lift has sentences the list doesn't know. That alone breaks the rule that no ban may disappear. With every reader switched, 32 more tests failed, nearly all because a full lift was no longer accepted. They include recorded lifts from Solon, Crawford County and Olmsted County.

## Advice

1. Keep the readers as they are in this release candidate, and don't merge this branch for its check.
2. Treat the gap in the current lists as open. Adding more bad phrases won't close it: set B has dozens of notices with no bad phrase in them, such as "West side of the river: sorry, not this week."
3. The best next step to test is the third way above: a lift title isn't enough, and the text must say the ban is lifted too. It cut wrong answers from 76 to 3 of 130, and raised full lifts left Unsure from 46 to 91 of 130. It needs a fresh set of notices, and a look at real short lifts such as Solon's, which often have no such sentence.
4. Whatever holds more lifts as Unsure needs a person to clear them quickly. Each held lift should also be saved as a recorded notice, because real wording is what this check lacks.

## Run it again

```sh
bun scripts/lift-check/compare.ts
bun scripts/lift-check/replay.ts
SHOW_TIMES=1 bun test scripts/lift-check
```

The timing test runs every pattern and the whole check on about 1,200 awkward texts of up to 6,000 characters, under Node and Bun. The slowest single pattern took 6 ms under Node, and the slowest whole notice 70 ms.
