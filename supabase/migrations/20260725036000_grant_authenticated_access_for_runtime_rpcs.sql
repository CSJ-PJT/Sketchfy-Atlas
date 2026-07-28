BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.sketchfy_profiles,
  public.sketchfy_rooms,
  public.sketchfy_room_members,
  public.sketchfy_rounds,
  public.sketchfy_messages,
  public.sketchfy_game_results,
  public.sketchfy_learning_events,
  public.sketchfy_word_mastery,
  public.sketchfy_words
TO authenticated;

GRANT SELECT ON TABLE public.sketchfy_words TO authenticated;

COMMIT;
