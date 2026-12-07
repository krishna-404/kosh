# How Kosh speaks

Every word a person reads in Kosh — labels, captions, buttons, notices,
emails, push messages — follows this page. Read it before writing any; check
new words against the list at the end before calling the work done.

## Who reads it

Someone in the family who looks after the money: careful, busy, often on a
phone, and not necessarily a trader. They should understand every line
without opening the ⓘ. The ⓘ is for *why* and *how*, never for *what*.

## Six rules

1. **Plain words first.** Say what happened to their money: "You lost ₹661
   today", not "Gain −₹661". A finance word only when it is the thing's real
   name and they will meet it elsewhere (XIRR, ex-date, STT, F&O, script,
   NAV), and then with an ⓘ beside it.
2. **Talk to them about theirs.** "Your scripts", "money you put in", "your
   return". Never the system's words for things: selection, scope, flow,
   batch, instrument, grant, tenant.
3. **Direction in words, size in figures.** A comparison says *ahead* or
   *behind* in words: "1.7 pts behind NIFTY 50". A bare minus sign or a
   colour never carries it alone. (A change in rupees or a price can keep its
   sign: "−₹410", "−0.9%".)
4. **Every comparison says with what and since when.** "This month, compared
   with the close on 30 Nov 2026". The baseline's name comes from
   `useBaseline()`, never typed in. On a page that shows the header, the
   header says since when and stays in sight (pinned on a computer, one line
   on a phone), so a label or caption there names only the baseline
   ("Against NIFTY 50"): no "on the same money", no period repeated. Say a
   date only when it differs from the header's, such as a script first bought
   inside the period.
5. **Short.** A label is one to three words. A caption is one sentence of
   about fifteen words. One idea per line; no chains of brackets.
6. **Honest and calm.** Say what is not known ("No price yet") rather than
   showing a zero. No hype, no blame, no exclamation marks, no "oops".

## Kinds of words

- **Buttons** say what will happen: "Add 3 lines", "Skip this file", "Hand
  over". Never OK, Submit, Yes.
- **Errors** say what failed and what to do: "Couldn’t load your scripts.
  Try again."
- **Empty states** say why it is empty and the next step: "No statements yet.
  Upload a tradebook to see your holdings."
- **Figures** go through `<Money>` and `<Percent>`; dates through
  `formatDate` ("30 Nov 2026"). Never format by hand.

## Mechanics

Sentence case everywhere. Titles and labels take no full stop; sentences do.
Curly apostrophes and quotes (’ “ ”). Counts through a plural helper ("1
script", "3 scripts"). All words live in `apps/frontend/src/copy/*.copy.ts`;
one that takes arguments carries a comment with an example of what it reads.

## Say, not

| Say | Not |
|---|---|
| money you put in, money you took out | inflow, outflow, deposit, external flow |
| you made, you lost, gain | P&L, PnL, delta, change (alone) |
| your return | yours, performance |
| ahead of / behind NIFTY 50 | vs NIFTY, outperform, underperform, alpha |
| 1.7 pts behind (percentage points, with its ⓘ) | −1.7 pts, bps |
| script, share, fund | instrument, security, ticker |
| price, price change | close (alone), bar, LTP |
| statement, file | import, batch, payload |
| person, Can view / Can edit / Owner | user, role, grant, tenant, revoke |
| not counted, left out | excluded, ignored, left aside |

## Before / after

The first "Lately" card, rewritten by these rules:

| Before | After |
|---|---|
| Lately | Recent moves |
| Gain −₹661 | You lost ₹661 |
| Yours −0.3% | Your return −0.3% |
| vs NIFTY −1.1 pts | Against NIFTY 50: 1.1 pts behind |
| money put in or taken out left aside | Money you put in or took out isn’t counted as made or lost. |
| Each script’s own price, weakest against NIFTY first | Your scripts, weakest first |
| 5 of 5 behind NIFTY | All 5 did worse than NIFTY 50 |
| On what you hold | On your shares |

## Checklist

- Read it aloud as if to a parent. Would they ask what it means? Rewrite.
- Does each comparison say with what and since when?
- Is ahead or behind in words?
- Any system word from the table? Replace it.
- Labels three words at most, captions one sentence.

Screens written before this page are brought in line when they are next
touched.
