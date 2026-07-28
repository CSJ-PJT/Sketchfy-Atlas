BEGIN;
REVOKE EXECUTE ON FUNCTION public.sketchfy_learning_review_queue(integer) FROM authenticated;
COMMIT;
