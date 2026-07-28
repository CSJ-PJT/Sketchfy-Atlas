# Sketchfy 1,000-word expansion

The first 1,000-entry game catalog uses Korean nouns only. Each word has Korean,
English, Japanese, Simplified Chinese, and Spanish rows. The initial translation
pass is machine-assisted and is intentionally followed by the automated catalog
audit plus native-speaker review before GA.

The live random-round pool is stricter than the catalog. A conservative automated
curation pass removes grammar-like, abstract, event and machine-suspect terms
from random drawing while retaining their localized catalog records for review.

The candidate discovery source is recorded in the generated audit report. The
repository stores only the selected game terms and generated localization rows,
not a copy of the upstream corpus.

## Review queue

- Check homonyms (for example words whose English meaning changes by context).
- Check Japanese reading and Chinese character choices.
- Check Spanish regional vocabulary and gender/article choices.
- Replace machine wording for Korean cultural concepts with editorial wording.
- Keep only drawable, beginner-friendly nouns enabled for random rounds.
