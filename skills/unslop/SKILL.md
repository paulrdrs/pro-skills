---
name: unslop
description: "Edit prose that sounds like AI or needs tightening. Use for requests to unslop, de-AI, cut filler or clean up a draft while preserving its meaning and tone."
---

# Unslop

Give me the revised text in the author's voice. Keep the facts, uncertainty, exceptions and intended tone.
Preserve quotations, code, commands and terms the author defines or repeats on purpose.

Cut openings that delay the point, generic praise and conclusions that repeat it. State the action or
consequence in words the reader would use. Name the actor when the source identifies one and it matters.
If a claim lacks support, keep its attribution or uncertainty. Never supply a source, cause or measurement
to make it sound precise.

Use these examples to judge the edit.

- "It is important to note that the import could potentially take up to an hour" becomes "The import
  may take up to an hour." The upper bound and uncertainty both matter.
- "The new API offers a seamless way to check the SQL that will be sent" becomes "You can inspect the
  SQL before the API sends it." Keep the method name if the draft gives one.
- "The parser rejects bad dates → exit 2, no write" becomes "The parser rejects bad dates, exits with
  code 2 and writes nothing." A shorter sentence can take longer to read.
- Keep "The vector index stores embeddings." Replacing a technical term because it sounds fashionable
  would change the meaning.

Prefer sentence case, straight quotes and ordinary punctuation. Skip decorative headings, staged contrasts,
forced lists of three and dash-heavy asides. Use one name for each thing. Let sentence length vary.

Compare the revision with the original. Check names, numbers, negation, conditions and who does what.
If a sentence has two plausible meanings, preserve the ambiguity and edit the rest.
Leave clear prose alone. Return just the edit unless I ask for commentary.
