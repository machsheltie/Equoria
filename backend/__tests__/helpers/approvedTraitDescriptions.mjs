/**
 * The words players read for each of the twenty traits, typed out here and never
 * read from the roster, so a roster change without approved words fails the
 * tests that use this table. Fifteen lines are Stacey's ruling Q-DESK-1116 A;
 * Confident is Q-DESK-748; the other four are the older lines she kept (q137).
 */
export const approvedTraitDescriptions = Object.freeze({
  brave:
    'Goes forward where others hang back, with an edge in sports that ask for courage and a liking for lively grooms and daring riders.',
  confident:
    'This horse keeps its head in the show ring when nerves would hold it back, shrugs off a poor match with its handlers, and can help settle an insecure young horse.',
  outgoing:
    'Greets every new face like an old friend, so a new groom, rider or trainer gets a warm start.',
  affectionate:
    'Loves its people, and grows close to its groom, rider and trainer sooner than most horses do.',
  resilient: 'Takes challenges in stride.',
  fearful: 'Hesitation or spook-prone behavior under pressure.',
  insecure:
    'Slow to settle with anyone new, and easily unsettled by a daring or hard-driving rider, at home and in the show ring.',
  aloof: "Keeps its own counsel: a handler's personality neither wins it over nor puts it off.",
  fragile: 'A delicate horse that finds the most strenuous sports harder.',
  skittish:
    'Startles easily, and a sudden spook can spoil its turn in the show ring. A patient groom suits it better than a lively groom or a daring rider.',
  eagerLearner: 'Shows enthusiasm for learning new skills and training.',
  peopleTrusting:
    'Gives a new groom, rider or trainer the benefit of the doubt from the very first day.',
  adaptable:
    'Makes the best of a handler who is a poor match, and after a close partnership with one rider, warms more easily to the next.',
  heart:
    'Never gives up. Even when luck is against it, this horse finds something more to give in the show ring.',
  focused:
    'Keeps its mind on the work, and comes away from training stronger in one of the qualities the sport calls for.',
  excitable:
    'Bubbles over in sports that ask for quiet precision, and gets wound up by a lively groom.',
  curious:
    'Wants a closer look at everything, and exploring new places as a youngster can help its other good qualities come to light.',
  playful: "Turns a foal's daily lessons into a game, and grows closer to its groom all the while.",
  biddable:
    'Listens for what its rider asks, and has an edge in sports where cooperation matters most.',
  competitive:
    'Loves to win, and finds something extra in the show ring with a rider who wants it just as badly.',
});

export const negativeTraitIds = Object.freeze([
  'fearful',
  'insecure',
  'aloof',
  'fragile',
  'skittish',
  'excitable',
]);

export const positiveTraitIds = Object.freeze(
  Object.keys(approvedTraitDescriptions).filter(id => !negativeTraitIds.includes(id)),
);
