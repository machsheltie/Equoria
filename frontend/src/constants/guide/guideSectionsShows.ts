/**
 * New player guide content: Competitions and conformation shows, including how a score is built.
 *
 * DRAFT awaiting owner review (Equoria-kd2dd). Part of constants/newPlayerGuide.ts,
 * which joins these files into the one guide the page renders.
 */

import type { GuideSection } from './guideTypes';

export const guideSectionsShows: readonly GuideSection[] = [
  {
    id: 'competitions',
    title: 'Competitions',
    tagline: 'How shows work, and how a score is built.',
    blocks: [
      { kind: 'subheading', text: 'Entering a show' },
      {
        kind: 'list',
        items: [
          '**Age 3 to 20**, and **health Fair or better**.',
          '**A rider** assigned and on your staff.',
          '**Up to 3 disciplines at a time.** A horse can be entered in shows of up to three different disciplines at once, and in as many shows within those three as you like. It can start a fourth discipline once every show in one of its current three has run.',
          "**No cooldown** between shows, but a horse can't enter the same show twice.",
          '**Gaited shows** are for gaited breeds only.',
          "**Levels.** Each discipline has levels based on the horse's score in it, from Level 1 up to Level 20. Up to a score of 500 each level covers 50 points: Level 1 is 0–49, Level 2 is 50–99 and so on to Level 10 at 450–499. From 500 each level covers 100 points: Level 11 is 500–599, Level 12 is 600–699 and so on, and Level 20 is 1400 and above. A horse can enter a show only at its own level in that discipline; Parades are open to every level. A horse whose score climbs past its level after entering stays in the show, and is judged on its score on show day.",
        ],
      },
      {
        kind: 'list',
        items: [
          '**Finding a show.** Under **Compete**, **Ridden Shows** lists the open shows. Filter by discipline, date, entry fee and **Level** to see only the shows open to a horse at that level.',
          "**Show day.** A show runs **7 days after it's created**, in the nightly run.",
        ],
      },
      {
        kind: 'paragraph',
        text: '**Hosting a show.** Players can host shows too, and a host may enter her own horses. You can host up to **10 shows a week**. The prize money is always **10 times the entry fee**, and you put it up when you create the show. When the show runs, you receive all of its entry fees.',
      },
      { kind: 'subheading', text: 'How a score is built' },
      {
        kind: 'paragraph',
        text: "**Step 1: the stats.** Each discipline counts three of the horse's stats: **50%** of the main stat, **30%** of the second and **20%** of the third.",
      },
      {
        kind: 'table',
        caption: 'The three stats each discipline counts',
        columns: ['Discipline', '50%', '30%', '20%'],
        rows: [
          ['Barrel Racing', 'Speed', 'Agility', 'Flexibility'],
          ['Combined Driving', 'Obedience', 'Strength', 'Stamina'],
          ['Cross Country', 'Stamina', 'Strength', 'Intelligence'],
          ['Cutting', 'Intelligence', 'Focus', 'Agility'],
          ['Dressage', 'Precision', 'Flexibility', 'Obedience'],
          ['Endurance', 'Stamina', 'Intelligence', 'Focus'],
          ['Eventing', 'Focus', 'Stamina', 'Intelligence'],
          ['Fine Harness', 'Flexibility', 'Precision', 'Obedience'],
          ['Gaited', 'Flexibility', 'Balance', 'Obedience'],
          ['Gymkhana', 'Agility', 'Speed', 'Focus'],
          ['Harness Racing', 'Speed', 'Stamina', 'Precision'],
          ['Hunter', 'Balance', 'Precision', 'Focus'],
          ['Pleasure Driving', 'Obedience', 'Focus', 'Balance'],
          ['Polo', 'Agility', 'Intelligence', 'Speed'],
          ['Racing', 'Speed', 'Stamina', 'Strength'],
          ['Reining', 'Agility', 'Flexibility', 'Precision'],
          ['Rodeo', 'Strength', 'Agility', 'Stamina'],
          ['Roping', 'Precision', 'Focus', 'Strength'],
          ['Saddleseat', 'Flexibility', 'Balance', 'Strength'],
          ['Show Jumping', 'Strength', 'Balance', 'Intelligence'],
          ['Steeplechase', 'Stamina', 'Speed', 'Balance'],
          ['Team Penning', 'Intelligence', 'Agility', 'Speed'],
          ['Vaulting', 'Balance', 'Obedience', 'Flexibility'],
          ['Western Pleasure', 'Focus', 'Obedience', 'Precision'],
        ],
      },
      { kind: 'paragraph', text: '**Step 2: training and tack.** Add flat points:' },
      {
        kind: 'list',
        items: [
          '**Training:** +5 for every week the horse has trained in that discipline, and any extra points it earned in training along the way.',
          '**Tack:** a horse wears one saddle and one bridle. A **discipline saddle** or **discipline bridle** (a Hunter Saddle, for example) adds **+5 each, but only in its own discipline**. **All Purpose** tack adds **+2 each** in any discipline.',
          "**Driving:** in Combined Driving, Fine Harness, Harness Racing and Pleasure Driving a **harness** takes the saddle's place, so a saddle adds nothing there. Each driving discipline's own harness adds **+5** in it; the **All Purpose Harness** adds **+2** in all four.",
        ],
      },
      {
        kind: 'example',
        text: "**An example.** Moonflower enters a Hunter show. Her Balance is 80 (half of it counts: 40), her Precision is 60 (30%: 18) and her Focus is 50 (20%: 10). That's **68**. She has trained in Hunter for two weeks (**+10**) and wears a Hunter Saddle and a Hunter Bridle (**+5** and **+5**). Her score going into the ring is **88**.",
      },
      {
        kind: 'paragraph',
        text: 'Halves round up: a score ending in .5 or more rounds up, and .4 or less rounds down.',
      },
      {
        kind: 'paragraph',
        text: '**Step 3: the day itself.** A few small percentage adjustments are added together and applied once, at the end:',
      },
      {
        kind: 'list',
        items: [
          '**Health:** Excellent +5%, Very Good +3%, Good no change, Fair −3%. (A horse that drops to Bad after entering still runs, at −5%.)',
          '**Temperament:** each discipline suits some temperaments (+5%), is neutral to others, and is a poor fit for a few (−5%). The full chart is under [Temperaments and traits](#temperaments-and-traits).',
          '**Rider:** a well-suited rider helps, and a poorly suited one costs a little.',
          '**Luck:** every horse rolls between +1% and +10% at every show.',
        ],
      },
      {
        kind: 'paragraph',
        text: 'Luck adds suspense between close horses, but it never makes up for breeding and training.',
      },
      {
        kind: 'paragraph',
        text: "**What you'll see afterwards.** The horse's **Show Results** tab lists every show it entered, with the date, show name, discipline, placing, Horse Points, winnings and any stat it gained. The judges' cards stay private. You'll see where you placed, but not a breakdown of the score.",
      },
      { kind: 'subheading', text: 'Prizes and rewards' },
      {
        kind: 'list',
        items: [
          '**Prize money:** 1st takes **50%** of the prize pool, 2nd **30%** and 3rd **20%**.',
          '**Horse Points:** **10** for 1st, **5** for 2nd, **3** for 3rd and **1** for every other finisher. Game-run seasonal event competitions pay **double** (20 / 10 / 6 / 2).',
          '**Stat allocations:** every **1,000 Horse Points** earns your horse one stat point to place where you choose. You can save allocations and use them whenever you like.',
          "**A chance at a stat:** after a show, 1st place has a **10%** chance, 2nd **5%** and 3rd **3%** of gaining +1 in one of that discipline's three stats, picked at random.",
          '**Ties:** if two horses finish on the same score, their luck is rolled again until one comes out ahead. Placings are never shared and prizes are never split.',
          "**The gold edge** on a horse's card in your stable marks a show winner until the first Championship is won; after that it marks Champions.",
        ],
      },
    ],
  },
  {
    id: 'conformation-shows',
    title: 'Conformation shows and parades',
    tagline: 'Judged on the horse itself, not on a ridden test.',
    blocks: [
      {
        kind: 'paragraph',
        text: '**Conformation shows** judge how a horse is built and how it presents:',
      },
      {
        kind: 'table',
        caption: 'How a conformation show is judged',
        columns: ['Part', 'Weight'],
        rows: [
          ['Conformation', '50%'],
          ['Gaits', '20%'],
          ['Presentation and groom handling', '15%'],
          ['Temperament', '10%'],
          ['Groom bond', '5%'],
        ],
      },
      {
        kind: 'list',
        items: [
          "They're open to young horses as well as adults, and use the same levels as ridden shows, based on the horse's conformation score.",
          "The horse needs an assigned groom to enter, and you pay the show's entry fee when you enter.",
          "Shows run 7 days after they're created, in the nightly run.",
          "All the entry fees go back out as prizes. Each class shares out the fees of its own horses: half to first, 30% to second and 20% to third. With only two horses in a class, first gets 62.5% and second 37.5%, and a horse alone in its class gets its entry fee back. Ribbons, title points and a boost to the horse's breeding value come with the placings, and the top three earn you experience too.",
          'A **Show Halter** and a **Show Lead Rope** add **+5 each** to a conformation score; a basic halter (Leather, Foal or Handcrafted) adds **+2**. Saddles and bridles add nothing here.',
        ],
      },
      {
        kind: 'paragraph',
        text: "Horses are judged with others their own age: **Foals and Yearlings**, **Youngstock** (2), **Adults** (3 to 14) and **Veterans** (15 to 20). What counts is the horse's age on show night, and every class has its own first, second and third.",
      },
      {
        kind: 'paragraph',
        text: '**Parades** are all about presentation. Enter from the Parades tab of the Competition Arena: the horse needs its rider, and its groom keeps it turned out. This is how a parade is judged:',
      },
      {
        kind: 'table',
        caption: 'How a parade is judged',
        columns: ['Part', 'Weight'],
        rows: [
          ['Presentation and grooming', '40%'],
          ['Movement or gait', '30%'],
          ['Temperament', '20%'],
          ['Conformation', '10%'],
        ],
      },
      {
        kind: 'paragraph',
        text: "Decorations from the Tack Shop's Decorative & Parade range add their own points straight to a parade score, on top of the judging above. They do nothing in other shows. A horse wears up to four different decorations, and Glitter Spray lasts a week and takes one of the four places.",
      },
      {
        kind: 'paragraph',
        text: "The top three in a month's theme Parade also bring home pieces of that month's **themed material**: 3, 2 and 1. See [Seasonal events](#seasonal-events). A club's Parade gives none.",
      },
    ],
  },
];
