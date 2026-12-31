/**
 * New player guide content: Breeding and foals, temperaments and traits, retirement, clubs, events, news, economy and leaderboards.
 *
 * DRAFT awaiting owner review (Equoria-kd2dd). Part of constants/newPlayerGuide.ts,
 * which joins these files into the one guide the page renders.
 */

import type { GuideSection } from './guideTypes';

export const guideSectionsWorld: readonly GuideSection[] = [
  {
    id: 'breeding',
    title: 'Breeding',
    tagline: 'Same breed, ages 3 to 20, and 7 days to a foal.',
    blocks: [
      {
        kind: 'list',
        items: [
          '**Same breed only.** A mare and stallion must be the same breed, and the foal is that breed too.',
          '**Ages 3 to 20** for both mare and stallion, and both must be in **Fair health or better**.',
          "**Mares rest 7 days** (one game year) after foaling. Stallions don't need to rest.",
          '**Your own pair is free.** Breeding your mare to your own stallion costs nothing.',
          "**Stud fees are set by players.** If you own a stallion aged 3 or over, you decide whether he stands at stud and what his fee is. Choose **Public Stud**, where bookings go through automatically, or **Private Stud**, where you approve or turn down each request. When a mare is bred to another player's stallion, her owner pays that stallion's fee to his owner. There are no other breeding fees.",
          '**Finding a stallion.** The **Horse Marketplace** search covers every horse. Tick **At stud**, **For sale**, or both, and narrow it down by breed, age, sex, color, sale price, stud fee and Public or Private Stud.',
          "**Breeding is done on the stallion's page.** Open his page and press **Breed to** his name, then pick your mare. At a Public Stud she's bred at once and the fee is paid. At a Private Stud your request waits for his owner to accept or reject it. Your own pair works the same way, free of charge.",
          "**Breeding requests.** The **Breeding requests** button on a horse's page lists the requests waiting for your stallion, and the ones you've sent for your mare.",
        ],
      },
      {
        kind: 'paragraph',
        text: "**Following the line.** A horse's **Progeny** tab lists its foals, oldest first, 24 at a time, and beside each name its Hall of Fame place, Conformation title and best show result, when it has them.",
      },
      {
        kind: 'paragraph',
        text: "**Pregnancy lasts 7 days.** A mare bred on one day foals in the nightly run 7 days later. Feed her every day while she's in foal: better feed helps her foal inherit its parents' positive traits, and feeding her on all 7 days also earns extra birth stats, with better feed counting for more. A missed day never causes a negative trait; it counts for nothing toward positive traits and loses those extra birth stats. A mare in Fair or Bad health when she foals makes a negative trait from the parents or inbreeding more likely.",
      },
      {
        kind: 'paragraph',
        text: '**Traits run in families.** A foal can inherit a trait from either parent that carries it, and a trait both parents carry is more likely to pass on. A trait that showed on a parent can arrive already revealed. One that was still hidden stays hidden on the foal.',
      },
      {
        kind: 'paragraph',
        text: "**A foal's stats come from its parents.** Each of its 10 stats starts at the average of its sire's and dam's, give or take up to 10%.",
      },
      {
        kind: 'paragraph',
        text: "**Bloodlines.** When three ancestors within three generations share the same most-competed discipline, the foal also gets a lineage bonus: 2% of its parents' average on each of its 10 stats. Strong lines are worth building.",
      },
      {
        kind: 'paragraph',
        text: "**A foal's birth discipline.** Every foal is born with **+5** in one discipline, picked from the disciplines its parents trained in. A foal of a gaited breed is always born **Gaited**.",
      },
    ],
  },
  {
    id: 'foals-growing-up',
    title: 'Foals growing up',
    tagline: "From first steps to age 3, at the horse's own pace.",
    blocks: [
      {
        kind: 'list',
        items: [
          "**A foal ages one year every 7 real days.** Nothing hurries it along, and there's no way to skip ahead. The wait is part of raising a horse.",
          "**A foal lives on the same horse page it will have all its life.** It's described by its age, and the activities on the page change as it grows.",
          "**Grooms raise foals.** Each day, press **Groom horse** and choose that day's enrichment activity. Each week brings different activities until the horse turns 3.",
          "**Traits come to light through this care.** When a trait is revealed, it glows on the horse's trait list the first time you look.",
          'At 3 your horse can train, enter ridden shows and breed.',
        ],
      },
    ],
  },
  {
    id: 'temperaments-and-traits',
    title: 'Temperaments and traits',
    tagline: 'Who your horse is, and what you discover along the way.',
    blocks: [
      {
        kind: 'paragraph',
        text: '**Temperament** is set at birth and never changes. There are 12: Spirited, Nervous, Calm, Bold, Steady, Willing, Independent, Reactive, Stubborn, Driven, Lazy and Aggressive. Temperament matters in three places:',
      },
      {
        kind: 'list',
        items: [
          'show scores, where each discipline suits, ignores or dislikes it (±5%);',
          'how well a horse bonds with its groom;',
          'how well it suits a trainer (coming soon).',
        ],
      },
      {
        kind: 'subheading',
        text: 'Which temperaments suit which show',
      },
      {
        kind: 'paragraph',
        text: "In a ridden show, a temperament that **suits** the discipline adds **5%** to the day's score, a **neutral** one adds nothing, and a **poor fit** takes **5%** away. This is the whole chart.",
      },
      {
        kind: 'table',
        caption: 'How each temperament fares in each discipline',
        columns: ['Discipline', 'Suits (+5%)', 'Neutral', 'Poor fit (−5%)'],
        rows: [
          [
            'Barrel Racing',
            'Spirited, Bold, Willing, Independent, Driven',
            'Calm, Steady, Reactive',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Combined Driving',
            'Calm, Bold, Steady, Willing',
            'Spirited',
            'Nervous, Independent, Reactive, Stubborn, Driven, Lazy, Aggressive',
          ],
          [
            'Cross Country',
            'Spirited, Bold, Willing, Independent, Driven',
            'Calm, Steady',
            'Nervous, Reactive, Stubborn, Lazy, Aggressive',
          ],
          [
            'Cutting',
            'Spirited, Calm, Bold, Independent, Reactive',
            'Steady, Willing, Driven, Aggressive',
            'Nervous, Stubborn, Lazy',
          ],
          [
            'Dressage',
            'Calm, Steady, Willing',
            'Spirited, Bold, Lazy',
            'Nervous, Independent, Reactive, Stubborn, Driven, Aggressive',
          ],
          [
            'Endurance',
            'Calm, Bold, Steady, Independent, Driven',
            'Spirited, Willing',
            'Nervous, Reactive, Stubborn, Lazy, Aggressive',
          ],
          [
            'Eventing',
            'Spirited, Calm, Bold, Willing, Independent',
            'Steady, Driven',
            'Nervous, Reactive, Stubborn, Lazy, Aggressive',
          ],
          [
            'Fine Harness',
            'Spirited, Bold, Willing',
            'Calm, Steady',
            'Nervous, Independent, Reactive, Stubborn, Driven, Lazy, Aggressive',
          ],
          [
            'Gaited',
            'Spirited, Calm, Bold, Willing',
            'Steady, Independent, Driven',
            'Nervous, Reactive, Stubborn, Lazy, Aggressive',
          ],
          [
            'Gymkhana',
            'Spirited, Calm, Bold, Willing, Driven',
            'Steady, Independent, Reactive',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Harness Racing',
            'Spirited, Steady, Driven',
            'Calm, Bold, Willing, Independent, Aggressive',
            'Nervous, Reactive, Stubborn, Lazy',
          ],
          [
            'Hunter',
            'Calm, Steady, Willing',
            'Bold, Independent, Lazy',
            'Spirited, Nervous, Reactive, Stubborn, Driven, Aggressive',
          ],
          [
            'Pleasure Driving',
            'Spirited, Calm, Bold, Steady, Willing',
            'Independent, Lazy',
            'Nervous, Reactive, Stubborn, Driven, Aggressive',
          ],
          [
            'Polo',
            'Spirited, Bold, Independent, Driven',
            'Calm, Steady, Willing, Reactive, Aggressive',
            'Nervous, Stubborn, Lazy',
          ],
          [
            'Racing',
            'Spirited, Bold, Driven',
            'Calm, Steady, Willing, Independent, Reactive, Aggressive',
            'Nervous, Stubborn, Lazy',
          ],
          [
            'Reining',
            'Spirited, Bold, Steady, Willing',
            'Calm, Independent, Reactive, Driven',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Rodeo',
            'Spirited, Bold, Steady, Driven',
            'Calm, Willing, Independent',
            'Nervous, Reactive, Stubborn, Lazy, Aggressive',
          ],
          [
            'Roping',
            'Calm, Bold, Steady, Willing, Independent',
            'Spirited, Reactive, Driven',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Saddleseat',
            'Spirited, Bold, Willing',
            'Calm, Steady, Reactive, Driven',
            'Nervous, Independent, Stubborn, Lazy, Aggressive',
          ],
          [
            'Show Jumping',
            'Spirited, Bold, Willing',
            'Calm, Steady, Independent, Reactive, Driven',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Steeplechase',
            'Spirited, Bold, Independent, Driven',
            'Calm, Steady, Willing, Aggressive',
            'Nervous, Reactive, Stubborn, Lazy',
          ],
          [
            'Team Penning',
            'Spirited, Bold, Independent',
            'Calm, Steady, Willing, Reactive, Driven',
            'Nervous, Stubborn, Lazy, Aggressive',
          ],
          [
            'Vaulting',
            'Calm, Steady, Willing',
            'Bold, Independent, Lazy',
            'Spirited, Nervous, Reactive, Stubborn, Driven, Aggressive',
          ],
          [
            'Western Pleasure',
            'Calm, Steady, Willing, Lazy',
            'Spirited, Bold',
            'Nervous, Independent, Reactive, Stubborn, Driven, Aggressive',
          ],
        ],
      },
      {
        kind: 'paragraph',
        text: "**Traits** are hidden at birth, unless a parent passed one on already showing, and are revealed through a young horse's care (see [Grooms](#grooms)). There are 20: Brave, Confident, Outgoing, Affectionate, Resilient, Fearful, Insecure, Aloof, Fragile, Skittish, Eager Learner, People Trusting, Adaptable, Heart, Focused, Excitable, Curious, Playful, Biddable and Competitive. The game describes each trait when it comes to light.",
      },
      {
        kind: 'list',
        items: [
          "**A hidden trait does nothing** until it's revealed.",
          '**No one can see hidden traits**, including you.',
          '**A revealed trait is public forever**, which is what makes an established line worth more than a store horse.',
          'Traits never carry stat numbers.',
        ],
      },
      {
        kind: 'paragraph',
        text: "Some revealed traits change a ridden show score a little, up or down, often only in certain disciplines or with certain riders. Conformation Shows and Parades don't score a horse's traits, though in a Conformation Show a groom's likes and dislikes about traits still count. A show score is built from the stats, training and tack described under [Competitions](#competitions), plus the day's adjustments.",
      },
    ],
  },
  {
    id: 'retirement',
    title: 'Retirement at 21',
    tagline: 'A well-earned rest.',
    blocks: [
      {
        kind: 'paragraph',
        text: "Horses retire on their 21st birthday, and only then. You can't retire a horse early. A retired horse no longer trains, shows or breeds, and it doesn't need feeding. Its staff are released from it.",
      },
      {
        kind: 'paragraph',
        text: '**The one exception: a mare in foal.** A mare bred at 20 stays in foal past her 21st birthday. She keeps her groom, and you can feed and vet her until her foal arrives. After she foals, her staff and feeding stop.',
      },
    ],
  },
  {
    id: 'hall-of-fame',
    title: 'The Hall of Fame',
    tagline: 'A place among the best of the best.',
    blocks: [
      {
        kind: 'paragraph',
        text: "The Hall of Fame is for the best of the best, so retiring doesn't put a horse in it. Players choose who joins, one horse a week:",
      },
      {
        kind: 'list',
        items: [
          '**Nominate.** Once your horse has retired, a **Nominate horse to the Hall of Fame** button appears on its page. Each horse can be nominated **once, ever**.',
          '**Vote.** Hall of Fame weeks start on Sunday, Eastern. Horses nominated one week are voted on the next, and every player has **one vote** per round, even for their own horse.',
          '**Join.** The horse with the most votes joins the Hall of Fame, with the date it joined. A tie for the top goes to a one-day run-off between the tied horses.',
          "The **Hall of Fame** page, under Community, shows this week's **Nominees** and every **Hall of Fame Horse**.",
        ],
      },
    ],
  },
  {
    id: 'clubs-and-elections',
    title: 'Clubs and elections',
    tagline: 'Find your people.',
    blocks: [
      {
        kind: 'list',
        items: [
          'Clubs are built around a **breed** or a **discipline**. Join one, or start your own and become its president.',
          'Every club has a **president** and **members**.',
          '**A vote every month.** On the 1st, each club opens a vote for president. It stays open for **7 days**, and any member can stand and vote, the president included. The winner becomes president.',
          'If nobody votes, the president stays. A new club holds its first vote on the 1st of the next month.',
          '**Ties go to a run-off.** If an election ends in a tie, a **1-day run-off** opens between the tied candidates. If that ties too, another run-off follows, until someone wins.',
          'Club news, such as elections opening and run-off results, appears on the News page.',
        ],
      },
    ],
  },
  {
    id: 'seasonal-events',
    title: 'Seasonal events',
    tagline: 'A new theme every month.',
    blocks: [
      {
        kind: 'paragraph',
        text: 'Each month brings a themed event, announced on the News page on the 1st. An event can include:',
      },
      {
        kind: 'list',
        items: [
          '**special game-run competitions** that pay **double Horse Points**;',
          '**limited-edition tack** to win, or to buy from the premium shop;',
          'special monthly crafts.',
        ],
      },
      {
        kind: 'paragraph',
        text: "**Themed materials.** Every month has a crafting material of its own, such as Snowflake Lace. The top three in each of the month's theme Parades bring some home: **3 pieces** for 1st, **2** for 2nd and **1** for 3rd. A horse that reaches a new Prestige rank brings home Laurel Gold. The pieces never expire, and they are only won, never sold.",
      },
      {
        kind: 'paragraph',
        text: 'Take them to the **Leathersmith** to make themed tack. A themed item is made from one themed material alone: a Halter takes 1 piece, a Blanket 4, a Precision Bridle 5 and a Saddle Pad 7 (your workshop has to grow before it can make those two). It has a name and a finish of its own, costs the same EQ as the ordinary item and scores the same.',
      },
      {
        kind: 'paragraph',
        text: 'The **Premium Shop** in the World is coming soon.',
      },
      {
        kind: 'paragraph',
        text: '**Premium** has three levels: Lantern, Moonlight and Starlight. Members can host **15, 20 or 25 shows a week**, receive **2, 4 or 6 Premium Tokens a month** and collect **10,000 EQ** of pay from the Bank every week. Premium is not on sale yet.',
      },
    ],
  },
  {
    id: 'news',
    title: 'News',
    tagline: "What's happening across Equoria.",
    blocks: [
      {
        kind: 'paragraph',
        text: "The News page is where you land after **While You Were Away**. You'll find:",
      },
      {
        kind: 'list',
        items: [
          "letters **From The Head Admin** and from Equoria's admins;",
          'game **Updates** and **Contests**;',
          "each month's **Seasonal Event**;",
          '**New Items** in the shops;',
          '**Club News**, such as elections and run-off results;',
          'seasonal event competitions opening and closing, and special monthly crafts.',
        ],
      },
      {
        kind: 'paragraph',
        text: "Everyday shows open and close by the hundreds, so they don't appear in the News. Find them under **Compete**.",
      },
    ],
  },
  {
    id: 'economy',
    title: 'Economy basics',
    tagline: 'EQ in, EQ out.',
    blocks: [
      { kind: 'paragraph', text: '**Coming in:**' },
      {
        kind: 'list',
        items: [
          '**10,000 EQ** to start.',
          '**5,000 EQ** of pay from the **Bank** every week. Remember to collect it.',
          'Show prize money, horse sales, and stud fees from other players.',
          'The entry fees from shows you host.',
        ],
      },
      { kind: 'paragraph', text: '**Going out:**' },
      {
        kind: 'table',
        caption: 'What you pay for, and when',
        columns: ['What', 'When you pay'],
        rows: [
          ['Grooms', 'their star level price (100 to 500 EQ), per groom, each week'],
          ['Riders', 'their star level price (100 to 500 EQ), per rider, each week'],
          ['Training', "the trainer's star level price (100 to 500 EQ), once per session"],
          ['Feed', 'when you buy the bag'],
          ['Tack', '500 EQ a piece, when you buy it'],
          ['Vet health check', '100 EQ for each level below Excellent, each visit'],
          ['Genetic Testing', '500 EQ, once per horse'],
          ['Farrier', '50 EQ, once a week per horse'],
          ['Show entry', 'when you enter'],
          ['Hosting a show', 'the prize money, 10 times the entry fee, when you create it'],
        ],
      },
      {
        kind: 'paragraph',
        text: "Hiring a trainer is free, and grooming itself costs nothing beyond the groom's weekly fee.",
      },
      { kind: 'paragraph', text: '**Where to shop:**' },
      {
        kind: 'list',
        items: [
          '**Feed Shop**, **Tack Shop** (saddles, bridles and decorations), **Vet Clinic**, **Farrier**, and the **Leathersmith** for crafting and materials.',
          'The **Leathersmith** sells materials by the piece: leather 20 EQ, metal 20 EQ, cloth 15 EQ, dye 10 EQ and thread 5 EQ.',
          'Your workshop there grows as you use it. After you have made **10** pieces of tack it can make the **Saddle Pad**, and after **30** the **Precision Bridle**. Every piece you have ever made counts, themed ones too.',
          'Players sell crafted tack to each other on the **Made by players** shelf in the **Tack Shop**, each piece at the price its seller names, from 1 to 9,999,999 EQ.',
          "**Horse Trader** sells horses bred by the game. They arrive in Excellent health and fully fed, with no parents and their breed's +5 birth discipline. Their stats total 200, with each stat between 1 and 20, and each carries between one and five hidden traits, none of them revealed.",
          '**Horse Marketplace** is where players sell to each other. The seller sets the price, and there are no listing fees or commissions. Its search covers every horse: tick **For sale**, **At stud**, or both.',
        ],
      },
      { kind: 'paragraph', text: "EQ is for play only. It's never real money." },
    ],
  },
  {
    id: 'leaderboards',
    title: 'Leaderboards',
    tagline: 'See how your horses measure up.',
    blocks: [
      {
        kind: 'list',
        items: [
          '**Win percentage:** wins divided by shows entered. A horse needs at least **100 shows** to qualify.',
          '**Wins:** the horses with the most first places.',
        ],
      },
      {
        kind: 'paragraph',
        text: 'More boards are coming.',
      },
    ],
  },
];
