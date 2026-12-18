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
Temperament is permanent; traits are a separate system (owner ruling CHAT-1208-TEN-STAT, 2026-12-08; Equoria-10u77.6):

- A horse's temperament is assigned once, at birth or creation, from its breed's temperament weights, and it never changes afterward. Grooming, early training, bonding and age do not rewrite it, and no player action sets it. The horse's page and the show scorer read the stored value; the scorer reads this matrix for it.
- Developmental (epigenetic) traits are a different system with their own development and discovery: they are hidden until the nightly reveal pass shows them, and a hidden trait has no effect until revealed. A trait never changes the stored temperament.
- The two meet only at scoring, and only as separate terms. Brave and Biddable each add their own +3% in a ridden show where this matrix marks Bold, or Willing, as + for the discipline. They read the matrix column, not a numeric stat and not the horse's own temperament, so the horse need not be Bold or Willing. Confident turns a Nervous horse's negative term into 0 and adds nothing of its own. Bold stays a temperament; numeric Boldness and Endurance are not stats (Endurance is a discipline).
- Changing how a trait and a temperament interact is a design decision for the owner, separate from this contract.
