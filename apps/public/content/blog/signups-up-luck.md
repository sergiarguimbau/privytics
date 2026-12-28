---
slug: signups-up-luck
title: "Signups up 50% this week? On a small site, it may be luck"
description: "With 250 visitors a week, a 3% signup rate and nothing changed, signups still rise 50% or more one week in four. Work out what is normal for you."
date: 2027-01-26
updated: 2026-12-28
tag: Guide
---

Take a site with 250 visitors a week where 3% of them sign up, and change nothing at all. In about one week in four, signups will still be at least 50% higher than the week before. In one week in eight they will be at least 50% lower.

We make an analytics tool, and like many of them it can show the change from the previous period next to a number. On a small site, much of that percentage is noise. On 28 December 2026 we worked out how much, for five sizes of site.

## Eight weeks in which nothing happened

![Simulated signups over eight weeks for a site where nothing changed: 12, 12, 9, 7, 7, 4, 9 and 11. Week six is 43% down and week seven is 125% up.](/images/blog/signups-up-luck.svg)

These are the first eight weeks out of our simulation. Every visitor had the same 3% chance of signing up, from start to finish. Yet the chart shows a slow decline, one terrible week and a strong recovery. If you had changed the headline in week six, you would now be sure that it worked.

Small numbers do this. The site gets 7.5 signups in an average week. Four is a little unlucky, nine is a little lucky, and the step from one to the other is +125%.

## How big a swing is normal

This is how often signups move that much against the week before, at a 3% signup rate, when nothing has changed:

| Visitors a week | Signups in an average week | 30% or more, up or down | 50% or more, up or down | Doubled or more |
| --- | --- | --- | --- | --- |
| 250 | 7.5 | 56% of weeks | 36% | 12% |
| 1,000 | 30 | 24% | 7% | 0.5% |
| 2,500 | 75 | 7% | 0.7% | under 0.1% |
| 4,000 | 120 | 2% | 0.1% | under 0.1% |
| 10,000 | 300 | 0.1% | under 0.1% | under 0.1% |

These are exact probabilities. A simulation of 500,000 pairs of weeks per row agreed to within 0.2 percentage points. Both weeks have the same number of visitors, and a rise of exactly 30% counts as "30% or more". We left out pairs where the first week had no signups, because a change from zero has no percentage. The [script and its output](https://github.com/sergiarguimbau/privytics/tree/privytics/apps/public/research/signups-up-luck) are public.

If your signup rate is not 3%, find your row by the signups column. A site with 1,000 visitors and a rate of 0.75% also averages 7.5 signups, and it jumps about as much as the first row.

At 250 visitors, a rise of 50% or more is also twice as common as a fall of 50% or more. From 4 signups to 6 is +50%, and from 6 back to 4 is only -33%. So a small site shows more exciting weeks than alarming ones, with nothing behind either.

## Work out your own ordinary week

```calculator
signups
```

A week inside that range tells you nothing new, and even with nothing changed a few weeks fall outside it. The range compares with your average, so use a signup rate from several months and not from last week, which had luck of its own.

## Real weeks vary more than this

The table contains chance and nothing else. Real weeks also have holidays, newsletters, a link on a forum or a [date that moved everybody's traffic](/blog/2026-traffic-dates).

To see what that adds, we invented a site whose signup rate changes every week, between 2.4% and 3.6%. At 10,000 visitors, changes of 30% or more went from 0.1% of weeks to 11%. At 250 visitors they only went from 56% to 58%: on the small site, nearly all of it is still chance.

## What to do instead

**Compare four weeks with the four weeks before.** Four weeks of 250 visitors make 1,000, which moves you down one row in the table: changes of 50% or more drop from 36% of the time to 7%. Whole weeks also keep the same number of Mondays and Sundays on both sides, which calendar months do not.

**Write down the count.** "From 4 signups to 9" tells a colleague how much it is worth. "Up 125%" hides it. Below about 30 signups, we would leave the percentage out.

**Decide beforehand what would convince you.** Say your 250-visitor site averages 30 signups in four weeks, and you are about to change the headline. Write this down first: "I will believe it at 40 or more in the next four weeks". If the headline does nothing, luck still gets you to 40 in 4% of cases. If it really lifts the rate from 3% to 4.5%, you will get there 80% of the time. Choose the number after seeing the result and it will always fit.

Reaching 40 says that chance is an unlikely explanation. It does not say that the headline did it, because a newsletter in the same month could have.

**Accept that small improvements stay invisible.** To notice a rise from 3% to 3.6% with the usual limits (1 false alarm in 20, and 4 real rises in 5 noticed), you need about 13,900 visitors before the change and as many after it. At 250 a week that is more than a year on each side. From 3% to 4.5% takes about 2,500 on each side, or ten weeks. So on a small site, test big changes, and spend the rest of the time talking to the people who did sign up.

All of this needs signups counted as an event of their own, with one name that does not change. Our guide to [event naming](/blog/analytics-tracking-plan-event-naming) covers that. If you compare signup rates between tools, check [how each one counts visitors](/blog/cookieless-unique-visitors-too-high) too.

## FAQ

### My signups dropped to zero. Can that be luck?

It depends on your average. With 100 visitors a week and a 3% rate, chance alone gives an empty week about once in 21 weeks. With 250 visitors it is about once in 2,000 weeks, so test your signup form and your tracking first.

### Does this work for sales, leads or clicks?

Yes, for anything that a small share of visitors do. Put that share in the calculator. Revenue swings more than the number of sales, because one large order can make a week.
