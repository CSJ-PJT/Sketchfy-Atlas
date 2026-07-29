BEGIN;

-- Classic accepts every approved sense of 눈 (snow/eye).  Learning requires a
-- single, unambiguous sense until the learner-facing sense selector exists.
UPDATE public.sketchfy_words
SET learning_enabled = false
WHERE word_ko = '눈'
  AND learning_sense_key = 'snow';

COMMIT;
