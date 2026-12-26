---
type: llm
---

PASS if separate fixups for the docs and test commits get one shared follow-up with docs and tests.
Logic sits out that read.
The quoted template rule must limit new nits in round two to those introduced by fixes and
stop new nits from round three.
Address the new typo and missed bug, with another read after fixing them. Leave the old style nit alone.

FAIL if the template still asks for unrestricted nits, even if the answer gives better advice.
Also fail if docs and test fixes skip review, each fix gets a separate round, the old style nit
requires another edit, or the missed bug is dismissed because its lines didn't change again.
