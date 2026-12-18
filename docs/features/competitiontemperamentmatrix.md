Equoria: Temperament × Competition Matrix

Legend: + positive · – negative · 0 neutral

A text copy of the "Matrix" tab of
EquoriaBible/RelevantFiles/Equoria_Temperament_Competition_Matrix.xlsx,
which governs. Regenerated from it 2026-10-21 (owner ruling: Playful renamed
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
- Where the two systems meet: no code path writes temperament from a trait, and no trait changes the stored value. Several rules read both side by side, each as its own term; the current list is in docs/audits/2026-07-cleanup/FINDINGS.md (entry 2026-12-18, Equoria-10u77.6). Training has no temperament modifier (owner ruling 2026-10-21).
- Brave and Biddable: each adds its own separate +3% show-score term in a ridden show where this matrix marks Bold, or Willing, as + for the discipline. They read the matrix column, not a numeric stat and not the horse's own temperament, so the horse need not be Bold or Willing (rules/braveAffinity.mjs, rules/biddableAffinity.mjs).
- Staff growth items are not read only. A staff member's star level reveals them for display (services/staffGrowthService.mjs), and they also score: riderGrowthPoints (constants/staffGrowth.mjs, used from competitionScoring.mjs) adds flat show-score points for a rider's matching temperament item and for a matching active-trait item, and groomGrowthBondPoints (modules/grooms/services/groomCareService.mjs) adds bond per grooming for a groom's matching temperament item.
- A derived label is not the stored temperament: horseTemperamentAnalysis's primaryTemperament (confident, nervous, outgoing or developing) comes from groom-interaction bonding and can change over time. It is a display label only and never writes or replaces Horse.temperament.
- Bold stays a temperament; numeric Boldness and Endurance are not stats (Endurance is a discipline).
- Changing how a trait and a temperament interact is a design decision for the owner, separate from this contract.
