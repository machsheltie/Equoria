/**
 * newPlayerGuide content integrity (Equoria-kd2dd)
 *
 * The guide is one content module. These tests keep it honest as it is edited:
 * stable unique anchors, every in-guide link landing on a real section, tables
 * that stay rectangular, and an inline parser that never drops words.
 */

import { describe, expect, it } from 'vitest';
import { newPlayerGuide, parseGuideInline, type GuideBlock } from '../newPlayerGuide';

const textOf = (block: GuideBlock): string[] => {
  switch (block.kind) {
    case 'paragraph':
    case 'subheading':
    case 'example':
      return [block.text];
    case 'list':
      return block.items;
    case 'table':
      return block.rows.flat();
    case 'pending':
      return [];
  }
};

describe('newPlayerGuide content', () => {
  it('has unique, url-safe section ids', () => {
    const ids = newPlayerGuide.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('every section has a title, a tagline and at least one block', () => {
    for (const section of newPlayerGuide) {
      expect(section.title.trim()).not.toBe('');
      expect(section.tagline.trim()).not.toBe('');
      expect(section.blocks.length).toBeGreaterThan(0);
    }
  });

  it('every in-guide link points at a real section', () => {
    const ids = new Set(newPlayerGuide.map((section) => section.id));
    const dangling: string[] = [];
    for (const section of newPlayerGuide) {
      for (const block of section.blocks) {
        for (const text of textOf(block)) {
          for (const part of parseGuideInline(text)) {
            if (part.kind === 'link' && !ids.has(part.sectionId)) {
              dangling.push(`${section.id}: ${part.sectionId}`);
            }
          }
        }
      }
    }
    expect(dangling).toEqual([]);
  });

  it('tables are rectangular', () => {
    for (const section of newPlayerGuide) {
      for (const block of section.blocks) {
        if (block.kind !== 'table') continue;
        for (const row of block.rows) expect(row).toHaveLength(block.columns.length);
      }
    }
  });

  it('every undecided rule carries a player-safe topic and the full owner question', () => {
    const pending = newPlayerGuide
      .flatMap((section) => section.blocks)
      .filter(
        (block): block is Extract<GuideBlock, { kind: 'pending' }> => block.kind === 'pending'
      );
    // Old contract: at least one rule was undecided. Stacey's ruling Q-DESK-1115 A
    // removed the last note; any added later must still meet these rules.
    for (const block of pending) {
      expect(block.topic.trim()).not.toBe('');
      expect(block.ownerQuestion.trim()).not.toBe('');
      // Topics are shown to players: no ticket ids, no internal markers.
      expect(block.topic).not.toMatch(/Equoria-|PENDING|owner/i);
    }
  });

  it('player-facing text carries no leftover draft markers', () => {
    for (const section of newPlayerGuide) {
      for (const block of section.blocks) {
        for (const text of textOf(block)) {
          expect(text).not.toMatch(/PENDING OWNER|DRAFT/);
        }
      }
    }
  });
});

describe('NEW_PLAYER_GUIDE owner rulings of 2026-10-23', () => {
  const blocksOf = (id: string) =>
    newPlayerGuide.find((section) => section.id === id)?.blocks ?? [];
  const tableCaptioned = (caption: string) =>
    newPlayerGuide
      .flatMap((section) => section.blocks)
      .find(
        (block): block is Extract<GuideBlock, { kind: 'table' }> =>
          block.kind === 'table' && block.caption === caption
      );
  const allText = newPlayerGuide.flatMap((section) => section.blocks.flatMap(textOf));

  it('tells the player where to come back to the guide', () => {
    expect(blocksOf('welcome').flatMap(textOf)).toContain(
      'You can come back to this guide at any time from the **Guide** link.'
    );
  });

  // Equoria-ze3i7: the Training tab calls this number the training score.
  it('calls what training raises the training score, as the Training tab does', () => {
    const rule = blocksOf('training')
      .flatMap(textOf)
      .find((text) => text.startsWith('**What training does:**'));
    expect(rule).toContain("+5 to the horse's training score in that discipline.");
    expect(rule).toContain('adds at least +25 to its Hunter training score.');
  });

  it('explains the feed stat chance plainly, tier by tier', () => {
    const table = tableCaptioned('Chance of +1 to a random stat on each feeding');
    expect(table?.rows).toEqual([
      ['Basic', 'None'],
      ['Performance', '10%'],
      ['Performance Plus', '15%'],
      ['High Performance', '20%'],
      ['Elite', '25%'],
    ]);
  });

  it('shows the whole temperament chart: every one of the 24 disciplines, each of the 12 temperaments once', () => {
    const table = tableCaptioned('How each temperament fares in each discipline');
    expect(table?.rows).toHaveLength(24);
    const twelve = [
      'Spirited',
      'Nervous',
      'Calm',
      'Bold',
      'Steady',
      'Willing',
      'Independent',
      'Reactive',
      'Stubborn',
      'Driven',
      'Lazy',
      'Aggressive',
    ].sort();
    for (const [discipline, suits, neutral, poor] of table?.rows ?? []) {
      const named = [suits, neutral, poor]
        .flatMap((cell) => (cell === '—' ? [] : cell.split(', ')))
        .sort();
      expect(named, discipline).toEqual(twelve);
    }
  });

  it('shows the competition percentages: health, temperament and luck', () => {
    const joined = allText.join(' ');
    expect(joined).toContain('Excellent +5%, Very Good +3%, Good no change, Fair −3%');
    expect(joined).toContain('(+5%)');
    expect(joined).toContain('(−5%)');
    expect(joined).toContain('between +1% and +10%');
  });

  // Old contract: "Parades are coming soon". Bead Equoria-6y89o acceptance: the
  // coming-soon copy goes once a Parade can be entered end to end.
  it('presents parades as open, entered from the Arena, with their 40/30/20/10 weights', () => {
    const joined = allText.join(' ');
    expect(joined).not.toMatch(/parades are coming soon/i);
    expect(joined).toContain('Enter from the Parades tab of the Competition Arena');
    expect(tableCaptioned('How a parade is judged')?.rows).toEqual([
      ['Presentation and grooming', '40%'],
      ['Movement or gait', '30%'],
      ['Temperament', '20%'],
      ['Conformation', '10%'],
    ]);
  });

  // Old contract: "one open class". Stacey's rulings Q-DESK-880 and Q-DESK-991 set four.
  it('names the four age classes, judged by the age on show night', () => {
    const joined = allText.join(' ');
    expect(joined).toContain(
      'Horses are judged with others their own age: **Foals and Yearlings**, **Youngstock** (2), **Adults** (3 to 14) and **Veterans** (15 to 20).'
    );
    expect(joined).toContain("What counts is the horse's age on show night");
    expect(joined).not.toMatch(/one open class/i);
  });

  it('says a conformation show pays its entry fees back out 50/30/20 (Q-DESK-1054)', () => {
    const joined = allText.join(' ');
    expect(joined).toContain(
      'All the entry fees go back out as prizes. Each class shares out the fees of its own horses: half to first, 30% to second and 20% to third.'
    );
    expect(joined).not.toMatch(/no prize money/i);
    expect(joined).toContain(
      'With only two horses in a class, first gets 62.5% and second 37.5%, and a horse alone in its class gets its entry fee back.'
    );
  });

  // Old contract: "Right now traits don't change a show score". Trait effects have
  // since landed: ridden shows score some revealed traits (Stacey's rulings
  // Q-DESK-444, 513, 599), Conformation Shows and Parades none (Q-DESK-450, 595).
  it('says which shows revealed traits count in', () => {
    const joined = allText.join(' ');
    expect(joined).toContain(
      "Some revealed traits change a ridden show score a little, up or down, often only in certain disciplines or with certain riders. Conformation Shows and Parades don't score a horse's traits, though in a Conformation Show a groom's likes and dislikes about traits still count."
    );
    expect(joined).not.toContain("traits don't change a show score");
  });

  it('names the three Premium levels, and neither jobs nor saved searches (Equoria-hoawb.3)', () => {
    expect(allText).toContain(
      '**Premium** has three levels: Lantern, Moonlight and Starlight. Members can host **15, 20 or 25 shows a week**, receive **2, 4 or 6 Premium Tokens a month** and collect **10,000 EQ** of pay from the Bank every week. Premium is not on sale yet.'
    );
    expect(allText.join(' ')).not.toMatch(/saved (show )?search|player job/i);
  });

  it('promises no premium trainers', () => {
    expect(allText.join(' ')).not.toMatch(/premium trainer/i);
  });

  it('describes the two live leaderboards and only hints that more are coming', () => {
    const boards = blocksOf('leaderboards').flatMap(textOf);
    expect(boards).toContain('More boards are coming.');
    expect(boards.join(' ')).toContain('**Win percentage:**');
    expect(boards.join(' ')).toContain('**Wins:**');
  });

  it('leaves exactly the owner-queued questions undecided', () => {
    const topics = newPlayerGuide
      .flatMap((section) => section.blocks)
      .filter(
        (block): block is Extract<GuideBlock, { kind: 'pending' }> => block.kind === 'pending'
      )
      .map((block) => block.topic);
    // Old contract: 'What each trait does' stayed open (q117). Stacey's ruling
    // Q-DESK-1115 A: the box goes, and the game describes each trait as it comes to light.
    expect(topics).toEqual([]);
    expect(allText.join(' ')).toContain('The game describes each trait when it comes to light.');
  });

  it('no longer lists the settled questions as undecided', () => {
    const topics = newPlayerGuide
      .flatMap((section) => section.blocks)
      .filter(
        (block): block is Extract<GuideBlock, { kind: 'pending' }> => block.kind === 'pending'
      )
      .map((block) => block.topic);
    for (const settled of [
      'Where the Guide link lives',
      'What the better feeds add',
      'How much of the temperament chart players see',
      'Parades',
      'Conformation classes',
      'Other leaderboards',
      'More about trainers',
      'How Very Good health is earned',
      'Hosting limits and where entry fees go',
      'What trainer fit changes',
      'The event shop',
    ]) {
      expect(topics).not.toContain(settled);
    }
  });
});

describe('NEW_PLAYER_GUIDE owner rulings of 2026-10-23 to 2026-10-28', () => {
  const tableCaptioned = (caption: string) =>
    newPlayerGuide
      .flatMap((section) => section.blocks)
      .find(
        (block): block is Extract<GuideBlock, { kind: 'table' }> =>
          block.kind === 'table' && block.caption === caption
      );
  const joined = newPlayerGuide.flatMap((section) => section.blocks.flatMap(textOf)).join(' ');

  it('shows the live health and hunger bands (Equoria-qwz60, built 2026-10-24)', () => {
    expect(
      tableCaptioned(
        'Health by days since the last vet visit, and hunger by days since the last feeding'
      )?.rows
    ).toEqual([
      ['Excellent', '0–7', '0–2'],
      ['Very Good', '8–14', '3–4'],
      ['Good', '15–21', '5–6'],
      ['Fair', '22–28', '7–8'],
      ['Bad', '29 or more', '9 or more'],
    ]);
    expect(joined).toContain('Hunger at Fair lowers the horse');
  });

  it('prices the vet health check by level and says it restores Excellent (2026-10-27)', () => {
    expect(joined).toContain('Very Good 100 EQ, Good 200 EQ, Fair 300 EQ and Bad 400 EQ');
    expect(joined).toContain('back to Excellent');
  });

  it('names EQ beside every star level price range (Q-DESK-919 B)', () => {
    const ranges: string[] = joined.match(/100 to 500( EQ)?/g) ?? [];
    expect(ranges.length).toBeGreaterThan(0);
    expect(ranges.filter((range) => !range.endsWith(' EQ'))).toEqual([]);
  });

  it('lists the 20-trait roster and never a rarity (2026-10-27)', () => {
    for (const trait of ['Outgoing', 'Aloof', 'Heart', 'Biddable', 'Competitive']) {
      expect(joined).toContain(trait);
    }
    expect(joined).toContain('There are 20:');
    expect(joined).not.toMatch(/Show Calm|Crowd Ready|Legendary|Ultra Rare|Uncommon|rarity/i);
  });

  it('describes the show hosting rules (2026-10-23 q60)', () => {
    expect(joined).toContain('**10 shows a week**');
    expect(joined).toContain('**10 times the entry fee**');
  });

  // Old contract (2026-10-27, q133): the guide promised an automatic Monday payday; then
  // (2026-10-28) a neutral "Staff are paid each week" while the due window was open.
  // Owner ruling 2026-10-29 (q268, Equoria-hc96y): players press Pay Groom / Pay Rider any
  // time during the week; the week ends Sunday midnight Eastern.
  // Owner ruling Q-DESK-1077 A (2026-12-23, Equoria-q1tr2): same moment, worded so it
  // has one reading. Old contract: 'Sunday midnight (Eastern)'. New: 'Saturday night at
  // midnight (Eastern)'.
  it('names the Pay Groom / Pay Rider buttons and the Saturday-night week end (q268)', () => {
    expect(joined).toContain('**Pay Groom**');
    expect(joined).toContain('**Press Pay Rider on the Staff page once a week**');
    expect(joined.match(/week ends on Saturday night at midnight \(Eastern\)/g)).toHaveLength(2);
    expect(joined).not.toMatch(/Sunday midnight/i);
    expect(joined).toContain('every owed week');
    expect(joined).not.toMatch(/Monday|payday/i);
  });

  it('never mentions removed features: stress, burnout, weather, forecasts, the Breeding Hall', () => {
    expect(joined).not.toMatch(
      /stress|burnout|weather|forecast|predict|genetic odds|lethal white|Breeding Hall|reputation/i
    );
  });
});

describe('NEW_PLAYER_GUIDE owner rulings landed later on 2026-10-28', () => {
  const blocksOf = (id: string) =>
    newPlayerGuide.find((section) => section.id === id)?.blocks ?? [];
  const joined = newPlayerGuide.flatMap((section) => section.blocks.flatMap(textOf)).join(' ');

  it('walks the five-group menu by its real names (Equoria-m5ml8)', () => {
    const start = blocksOf('getting-started').flatMap(textOf).join(' ');
    for (const group of [
      '**Home:**',
      '**World:**',
      '**Community:**',
      '**Marketplace:**',
      '**Compete:**',
    ]) {
      expect(start).toContain(group);
    }
    // Retired place names from the older menu.
    expect(joined).not.toMatch(/COMPETE|Veterinarian|Stable Rounds|Ledger/);
  });

  // Q-DESK-1108 A: Home and Stable are one page (Equoria-7ho8q.6.9).
  it('describes the one stable page as it is', () => {
    const stable = blocksOf('your-stable').flatMap(textOf).join(' ');
    for (const part of [
      'name plate',
      'All',
      'Retired',
      "**Tonight's Care**",
      '**Needs Care**',
      'list',
    ]) {
      expect(stable).toContain(part);
    }
    expect(stable).not.toMatch(/yard|My Stable|under Home/);
  });

  it('gives every horse a +5 birth discipline, gaited breeds Gaited (Equoria-tl5l8, n7ph5)', () => {
    expect(joined).toContain('every horse is born with **+5** in one discipline');
    expect(joined).toContain('a gaited breed is always born **Gaited**');
  });
});

describe('NEW_PLAYER_GUIDE staff rulings of 2026-10-28', () => {
  const blocksOf = (id: string) =>
    newPlayerGuide.find((section) => section.id === id)?.blocks ?? [];
  const joined = newPlayerGuide.flatMap((section) => section.blocks.flatMap(textOf)).join(' ');

  it('prices staff by the five star levels (Equoria-nawn5)', () => {
    const table = blocksOf('staff-levels').find(
      (block): block is Extract<GuideBlock, { kind: 'table' }> => block.kind === 'table'
    );
    expect(table?.rows).toEqual([
      ['Rookie', '★', '100'],
      ['Novice', '★★', '200'],
      ['Intermediate', '★★★', '300'],
      ['Advanced', '★★★★', '400'],
      ['Expert', '★★★★★', '500'],
    ]);
  });

  it('says riders and grooms grow by shows and reveal hidden items; trainers do not (Equoria-xlw03)', () => {
    const staff = blocksOf('staff-levels').flatMap(textOf).join(' ');
    expect(staff).toContain('**Riders and grooms grow with every show.**');
    expect(staff).toContain('A Rookie shows you only their personality.');
    expect(staff).toContain("**Trainers don't grow.**");
    // The old fixed-NPC wording is gone.
    expect(joined).not.toMatch(/don't level up|keeps the skill they came with/);
  });

  it('says what a star level and hidden likes do for each kind of staff (Equoria-iok8g)', () => {
    const staff = blocksOf('staff-levels').flatMap(textOf).join(' ');
    expect(staff).toContain(
      "A rider's stars set the weekly price, and more stars help a little in ridden shows."
    );
    expect(staff).toContain("A groom's stars set the weekly price.");
    expect(staff).toContain("A trainer's stars set the session fee.");
    expect(staff).toContain(
      "Likes and dislikes count even before you have seen them. A rider's count in ridden shows. A groom's temperaments and favorite breeds count in the horse's bond and in Conformation Shows, their traits count only in Conformation Shows, and their skills don't count."
    );
    expect(staff).toContain(
      'certain horse traits and temperaments, and a couple of favorite breeds. Riders also like or dislike certain disciplines, and grooms are strong or weak in their skills.'
    );
    expect(staff).not.toMatch(/only sets the price|don't change a score/);
  });

  it('states the trainer limit, the rider horse limit and the one weekly groom fee', () => {
    expect(joined).toContain(
      '2 at player level 1, and one more for each level after that, up to 10'
    );
    // Owner ruling Q-DESK-973 (A, Equoria-14r6q): grooms follow the trainer rule.
    expect(joined).toContain(
      '**How many grooms:** 2 at player level 1, and one more for each level after that, up to 10.'
    );
    expect(joined).toContain('**Each rider can ride up to 20 horses.**');
    expect(joined).toContain('Each groom costs one weekly fee at their star level');
    expect(joined).not.toMatch(/Grooms for Hire|Trainers for Hire/);
  });
});

describe('NEW_PLAYER_GUIDE horse rulings of 2026-10-28', () => {
  const blocksOf = (id: string) =>
    newPlayerGuide.find((section) => section.id === id)?.blocks ?? [];
  const joined = newPlayerGuide.flatMap((section) => section.blocks.flatMap(textOf)).join(' ');

  it('says horses retire only at 21 and players never retire them (Equoria-s9brd)', () => {
    const retirement = blocksOf('retirement').flatMap(textOf).join(' ');
    expect(retirement).toContain(
      "Horses retire on their 21st birthday, and only then. You can't retire a horse early."
    );
  });

  it('describes the Hall of Fame as weekly nominate-and-vote, once per horse (Equoria-vb1n0)', () => {
    const hall = blocksOf('hall-of-fame').flatMap(textOf).join(' ');
    expect(hall).toContain("retiring doesn't put a horse in it");
    expect(hall).toContain('**Nominate horse to the Hall of Fame**');
    expect(hall).toContain('**once, ever**');
    expect(hall).toContain('Hall of Fame weeks start on Sunday, Eastern.');
    expect(hall).toContain('**one vote** per round');
    expect(hall).toContain('one-day run-off');
  });

  it("gives foals their parents' average stats, give or take 10%, plus the lineage bonus (Equoria-fq9ob)", () => {
    const breeding = blocksOf('breeding').flatMap(textOf).join(' ');
    expect(breeding).toContain(
      "starts at the average of its sire's and dam's, give or take up to 10%"
    );
    expect(breeding).toContain("2% of its parents' average on each of its 10 stats");
    expect(breeding).toContain('A foal of a gaited breed is always born **Gaited**.');
  });

  // Old contract: "Each missed day adds a small chance of a negative trait."
  // Owner rulings BF-13 / BF-13-FINAL (2026-12-04) and 2026-10-29 (no odds):
  // missed pregnancy feeding days never cause a negative trait (Fragile comes
  // from inbreeding only); a missed day counts for nothing toward inheriting
  // positive traits and loses the extra birth stats for feeding all 7 days.
  // A mare in Fair or Bad health at foaling scales negative-trait rolls from
  // parents or inbreeding.
  it('describes pregnancy feeding, missed days and mare health accurately without odds (Equoria-0covc)', () => {
    const pregnancy = blocksOf('breeding')
      .flatMap(textOf)
      .find((text) => text.startsWith('**Pregnancy lasts 7 days.**'));

    expect(pregnancy).toBeDefined();
    expect(joined).not.toMatch(/missed day adds a small chance of a negative trait/i);
    expect(joined).not.toMatch(/missed day.*adds.*negative trait/i);
    expect(pregnancy).toContain("inherit its parents' positive traits");
    expect(pregnancy).toContain('all 7 days also earns extra birth stats');
    expect(pregnancy).toContain('A missed day never causes a negative trait');
    expect(pregnancy).toContain('counts for nothing toward positive traits');
    expect(pregnancy).toContain('loses those extra birth stats');
    expect(pregnancy).toContain(
      'A mare in Fair or Bad health when she foals makes a negative trait from the parents or inbreeding more likely.'
    );
    expect(pregnancy).not.toContain('also makes a negative trait more likely');
    // Owner ruling 2026-10-29: no odds or percentage figures in the pregnancy copy.
    expect(pregnancy).not.toMatch(/%|×|\d+\.\d+|\bodds\b/i);
  });

  it('says Horse Trader horses arrive Excellent and fed with one to five hidden traits (Equoria-fd3f2, i366a)', () => {
    expect(joined).toContain('They arrive in Excellent health and fully fed');
    expect(joined).toContain('between one and five hidden traits');
  });

  it('points players to the show Level filter (Equoria-i33ow)', () => {
    expect(blocksOf('competitions').flatMap(textOf).join(' ')).toContain('**Level**');
  });

  it('says a club has a president and members, and no officers (Equoria-82i2l)', () => {
    const clubs = blocksOf('clubs-and-elections').flatMap(textOf).join(' ');
    expect(clubs).toContain('Every club has a **president** and **members**.');
    expect(clubs).not.toMatch(/call elections/i);
    expect(joined).not.toMatch(/officer/i);
  });

  it('explains the monthly President vote (Equoria-eg6wa.2)', () => {
    expect(joined).toContain(
      '**A vote every month.** On the 1st, each club opens a vote for president. It stays open for **7 days**, and any member can stand and vote, the president included. The winner becomes president.'
    );
    expect(joined).toContain(
      'If nobody votes, the president stays. A new club holds its first vote on the 1st of the next month.'
    );
  });

  it('keeps US spelling for Color and favorite (Equoria-at90e)', () => {
    expect(joined).not.toMatch(/colour|favourite|grey/i);
  });
});

describe('parseGuideInline', () => {
  it('returns plain text as one part', () => {
    expect(parseGuideInline('Just words.')).toEqual([{ kind: 'text', text: 'Just words.' }]);
  });

  it('splits bold, italic and section links in order', () => {
    expect(parseGuideInline('A **bold** and *italic* and [Breeding](#breeding) end')).toEqual([
      { kind: 'text', text: 'A ' },
      { kind: 'bold', text: 'bold' },
      { kind: 'text', text: ' and ' },
      { kind: 'italic', text: 'italic' },
      { kind: 'text', text: ' and ' },
      { kind: 'link', text: 'Breeding', sectionId: 'breeding' },
      { kind: 'text', text: ' end' },
    ]);
  });

  it('keeps an unmatched asterisk as text instead of dropping it', () => {
    const joined = parseGuideInline('5 * 3 = 15')
      .map((part) => part.text)
      .join('');
    expect(joined).toBe('5 * 3 = 15');
  });
});
