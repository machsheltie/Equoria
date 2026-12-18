Equoria: Temperament × Competition Matrix

Legend: + positive · – negative · 0 neutral

A text copy of the "Matrix" tab of
EquoriaBible/RelevantFiles/Equoria_Temperament_Competition_Matrix.xlsx,
which governs. Re-copied from it 2026-10-21 (owner ruling: Playful renamed
Driven, Willing added). The game's copy is
backend/modules/competition/rules/disciplineRules.mjs TEMPERAMENT_MATRIX.

Competition	Spirited	Nervous	Calm	Bold	Steady	Willing	Independent	Reactive	Stubborn	Driven	Lazy	Aggressive
Western Pleasure	0	–	+	0	+	+	–	–	–	–	+	–
Reining	+	–	0	+	+	+	0	0	–	0	–	–
Cutting	+	–	+	+	0	0	+	+	–	0	–	0
Barrel Racing	+	–	0	+	0	+	+	0	–	+	–	–
Roping	0	–	+	+	+	+	+	0	–	0	–	–
Team Penning	+	–	0	+	0	0	+	0	–	0	–	–
Rodeo	+	–	0	+	+	0	0	–	–	+	–	–
Hunter	–	–	+	0	+	+	0	–	–	–	0	–
Saddleseat	+	–	0	+	0	+	–	0	–	0	–	–
Endurance	0	–	+	+	+	0	+	–	–	+	–	–
Eventing	+	–	+	+	0	+	+	–	–	0	–	–
Dressage	0	–	+	0	+	+	–	–	–	–	0	–
Show Jumping	+	–	0	+	0	+	0	0	–	0	–	–
Vaulting	–	–	+	0	+	+	0	–	–	–	0	–
Polo	+	–	0	+	0	0	+	0	–	+	–	0
Cross Country	+	–	0	+	0	+	+	–	–	+	–	–
Combined Driving	0	–	+	+	+	+	–	–	–	–	–	–
Fine Harness	+	–	0	+	0	+	–	–	–	–	–	–
Gaited	+	–	+	+	0	+	0	–	–	0	–	–
Gymkhana	+	–	+	+	0	+	0	0	–	+	–	–
Steeplechase	+	–	0	+	0	0	+	–	–	+	–	0
Harness Racing	+	–	0	0	+	0	0	–	–	+	–	0
Racing	+	–	0	+	0	0	0	0	–	+	–	0
Pleasure Driving	+	–	+	+	+	+	0	–	–	–	0	–

Key judgment calls:

Western Pleasure: Lazy + (low-energy, slow jog/lope is what's judged).
Cutting: Independent + (horse works the cow on a loose rein); Reactive + (instant response to cow movement); Aggressive 0 (cowy intimidation helps, aggression toward people/horses doesn't).
Reining/Dressage/Driving/Fine Harness/Saddleseat: Independent – (anticipating or overriding cues is penalized).
Saddleseat/Fine Harness: Spirited + and Bold + (judged on animation, brilliance, presence); Calm 0 (too quiet reads as flat).
Endurance/Eventing/XC/Steeplechase/Polo/Roping: Independent + (horse must self-rate, read terrain/fences/cattle/ball).
Show Jumping: Nervous 0 (anxious horses are often the most careful about rails).
Racing/Harness/Steeplechase/Polo: Aggressive 0 (competitive drive vs. gate/barn problems roughly cancel).
Harness Racing: Steady + (breaking stride is penalized).
Gymkhana: Driven + and Willing + (keen ponies thrive); Calm + (tolerates flags, mounting/dismounting at speed).
Rodeo interpreted as all-around rodeo/ranch performance, not rough stock. If it means bucking stock, Spirited/Aggressive/Stubborn flip toward +.
Nervous and Stubborn are negative nearly everywhere; that's true to life.

---

## Temperament and traits: the permanence contract

This section is not part of the spreadsheet copy above. It is hand-written. Nothing generates this file (no script reads the xlsx), so when the matrix is re-copied from the spreadsheet, keep this section. Owner ruling CHAT-1208-TEN-STAT, 2026-12-08; Equoria-10u77.6.

- Temperament is fixed once the horse's breed is final. A foal gets it at birth from its breed's temperament weights; a bought or generated horse gets it at creation. The free starter horse gets a placeholder at registration, and onboarding step 0 replaces it once with a roll from the breed the player picked (onboardingController.mjs); that is its first and only assignment, and onboarding runs once per player. After that, nothing changes it: grooming, training, bonding, age, the farrier, the vet and traits never write it, and no player route accepts it. The horse's page and the show scorer read the stored value; the scorer reads this matrix for it.
- Developmental (epigenetic) traits are a different system with their own development and discovery: they are hidden until the nightly reveal pass shows them, and a hidden trait has no effect until revealed. A trait never changes the stored temperament.
- Where the two systems meet (audit of Equoria-10u77.6; every place code reads both, none writes temperament):
  - Show scoring (competition/services/competitionScoring.mjs): the matrix gives a temperament term. Brave and Biddable each add their own separate +3% term in a ridden show where this matrix marks Bold, or Willing, as + for the discipline; they read the matrix column, not a numeric stat and not the horse's own temperament, so the horse need not be Bold or Willing (rules/braveAffinity.mjs, rules/biddableAffinity.mjs). Confident adds no term of its own: it replaces a Nervous horse's negative temperament term with 0 in a ridden show (rules/confidentComposure.mjs). Fearful adds its own separate negative term. Resilient cancels a negative trait term, never the temperament term.
  - Daily staff familiarity (horses/services/staffFamiliarityRules.mjs, staffFamiliarityService.mjs): the groom or trainer personality fit reads the horse's temperament; an active Brave horse earns +1 more with an Energetic groom or a Daring rider; an active Confident horse takes one point off a personality clash.
  - Staff growth (services/staffGrowthService.mjs): a temperament item is one of the things a staff member's star level reveals about the horse (read only).
  - Horse temperament analysis (horses/services/horseTemperamentAnalysis.mjs): reads the temperament and the revealed traits side by side for display (read only).
  - Training has no temperament modifier (owner ruling 2026-10-21).
- Bold stays a temperament; numeric Boldness and Endurance are not stats (Endurance is a discipline).
- Changing how a trait and a temperament interact is a design decision for the owner, separate from this contract.
