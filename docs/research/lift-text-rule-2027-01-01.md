# Must a notice's own text say the ban is lifted? A fair test

January 1, 2027. A proposal, tested and not adopted. No reader changed. Code and notices are in `scripts/lift-text-rule/`, outside the Worker. It follows up point 3 of the advice in `lift-safe-list-2027-01-01.md` (on `claude/lift-safe-list-2027-01-01`).

## Answer

Leave the readers alone. On ordinary notices, posted under their own titles, today's readers gave no wrong "no ban" answer, so the rule had nothing to fix. It would have left 4 of Solon Township's 12 real lifts Unsure, and Island County's only recorded lift.

The rule does help against a notice whose title says "lifted" while its text says otherwise. The only ones we have that fool today's readers are made up. No recorded notice does.

## How it was kept fair

1. The rule, the pass mark and the limits were committed first (`PLAN.md`, `says-lifted.ts`, commit a94e815). The rule has not changed since.
2. A fresh agent wrote 160 ordinary and 50 tricky notices, half of each full lifts. It saw the real notices for style, and neither the rule nor any code. All 210 labels were read before scoring, and none changed.
3. The notices were committed, then scored.

One part of the scoring was replaced after the first run. The table for notices under their own titles counted a post the reader ignores as "no ban", and credited the rule for it. It now posts each notice above an earlier ban and runs the real readers with the rule wired in.

## Results

Each cell: wrong "no ban" answers / full lifts not cleared, meaning Unsure, failed or still shown as a ban. "Worst case" puts every text under a plain "Burn Ban Lifted" title, as the earlier session did. "As posted" keeps the notice's own title, above an earlier ban. Solon's reader stands for the group here because it clears the most lifts.

| Test | Notices | Now | With the rule |
| --- | --- | --- | --- |
| As posted, Solon | ordinary | 0 of 80 / 66 of 80 | 0 of 80 / 68 of 80 |
| As posted, Solon | tricky | 0 of 25 / 25 of 25 | 0 of 25 / 25 of 25 |
| As posted, Solon | recorded | 0 of 5 / 39 of 52 | 0 of 5 / 43 of 52 |
| As posted, Solon | the earlier session's two sets | 37 of 130 / 103 of 130 | 10 of 130 / 103 of 130 |
| Worst case, word lists alone | ordinary | 14 of 80 / 16 of 80 | 0 of 80 / 27 of 80 |
| Worst case, word lists alone | tricky | 4 of 25 / 15 of 25 | 3 of 25 / 17 of 25 |
| Worst case, word lists alone | recorded | 0 of 5 / 13 of 52 | 0 of 5 / 21 of 52 |

- **The pass mark was missed.** It allowed at most one in ten more full lifts left Unsure, or 8 of 80. The worst case gave 11. As posted, wrong answers had to fall by at least three, and there were none.
- **The 14 wrong answers come from the test.** Their real titles are "Burn Ban Extended", "Burn Ban Issued" and the like, or empty. None says "lifted". They went wrong only because the test put them under a lift title.
- **The earlier, stricter sentence** (the one that scored 76 to 3) gives 0 of 80 wrong in the worst case here and leaves 45 of 80 ordinary lifts Unsure.

### Every reader, as posted

Wrong "no ban" / full lifts not cleared. Now, then with the rule.

| Reader | Ordinary (80 and 80) | Tricky (25 and 25) | Recorded (5 and 52) |
| --- | --- | --- | --- |
| solon | 0 / 66, 0 / 68 | 0 / 25, 0 / 25 | 0 / 39, 0 / 43 |
| laketown | 0 / 67, 0 / 68 | 0 / 25, 0 / 25 | 0 / 41, 0 / 43 |
| battlecreek, grandledge | 0 / 71, 0 / 72 | 0 / 25, 0 / 25 | 0 / 43, 0 / 45 |
| eastlansing, garland | 0 / 79, 0 / 79 | 0 / 25, 0 / 25 | 0 / 52, 0 / 52 |
| hotsprings | 0 / 80, 0 / 80 | 0 / 25, 0 / 25 | 0 / 52, 0 / 52 |
| gatlinburg | 0 / 78, 0 / 79 | 0 / 25, 0 / 25 | 0 / 51, 0 / 51 |
| mountainview | 0 / 80, 0 / 80 | 0 / 25, 0 / 25 | 0 / 52, 0 / 52 |
| crawford | 0 / 80, 0 / 80 | 0 / 25, 0 / 25 | 0 / 51, 0 / 51 |
| island | 0 / 80, 0 / 80 | 0 / 25, 0 / 25 | 3 / 31, 3 / 31 |

Island's 3 appear to come from the test: its made-up ban starts November 1, 2026, after the dates on those older notices. Spencer, Nashville, Brunswick, Carroll Valley, Menomonee Falls, Olmsted and New Mexico's parks already look for a lift in the text itself, so the rule was not wired into them. `compare.ts` prints their worst-case scores.

Many of the "not cleared" lifts have titles these readers were never taught, or no title. Clearing more of them takes each publisher's own wording.

## Real lifts the rule would hold

The next check would not clear any of these. It reads the same words again. They end only when the office posts something new.

| Notice | What the text says | Until the next notice |
| --- | --- | --- |
| Solon, "Burn Ban Off", March 22, 2025 | "Burn permits are now being issues." | 23 days |
| Solon, "Burn Ban Lifted", April 15, 2025 | "Please burn with caution" | 2 days |
| Solon, "Burn Ban Lifted", May 13, 2026 | "This means burning is now allowed." | 22 days |
| Solon, "Burning allowed", June 5, 2026 | "burning is once again allowed" | 38 days |
| Island County, "Burn Ban Lift - October 20, 2026" | nothing, the feed has no text | never in the replay |

Solon is checked every six hours. Its reading would fail for the first 7 days: the old ban would stay up for up to 9 hours, then show as unconfirmed. From day 7 the township would be Unsure, for up to a year if nothing new is posted.

**People.** The repo has no population for Solon Township and no visitor numbers by place. For Island County it lists Oak Harbor and Coupeville, 26,098 people together, which leaves out the rest of the county.

**A title says lifted, and the text is only a link, an image or empty.**

- **Town of Clinton, Wisconsin.** Two lifts say only "Click here for the full CANCELLATION (pdf)". That reader matches the sentence and the cancelled notice's date exactly, so the rule wasn't wired in. It would hold both. The first would have stayed Unsure for about 12 days, until the next ban.
- **Island County.** The title says "Ban Lift", which the rule doesn't count as "lifted". That is a flaw in the rule. Where a publisher sends no text, it should step aside.
- **Faulkner and Archer counties.** The recorded titles have no text. The current readers check the signed order itself.
- **Solon.** Some lifts carry a "Burn Ban Lifted" picture with no description. The two checked also have a full sentence, and pass.

## Replay

6,612 readings of recorded pages on six days. Six changed, all Island County, from nothing posted to a failed reading. No ban disappeared and nothing turned to "no ban". On one made-up page for Mountain View, with a ban and a lift both up, the rule turned a visible ban into a failed reading. That reader should not get it.

## Advice

1. Don't add the rule now, to any reader.
2. If a real notice ever has a lift title over text that says otherwise, save it as a recorded notice and reopen this. The rule cut wrong answers on such made-up notices from 37 to 10 of 130 on Solon's reader, and held no more lifts there.
3. In that case, count "burning is now allowed" as a lift sentence, skip publishers that send no text, and leave out Mountain View. That is a new rule and needs new notices.

## Run it again

```sh
SHOW=1 bun scripts/lift-text-rule/compare.ts
bun scripts/lift-text-rule/replay.ts
SHOW_TIMES=1 bun test scripts/lift-text-rule
```

The row for the earlier session's two sets used the same method on the files in its branch. They aren't copied here.

On 899 long, awkward texts, the slowest pattern took 0.5 ms under Node and 1.7 ms under Bun. The whole rule took 0.7 ms and 1.7 ms.
