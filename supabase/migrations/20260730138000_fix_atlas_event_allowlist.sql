begin;

alter table public.sketchfy_product_events
  drop constraint if exists sketchfy_product_events_event_name_check;

alter table public.sketchfy_product_events
  add constraint sketchfy_product_events_event_name_check check (event_name in (
    'landing_view', 'signup_started', 'signup_completed', 'profile_completed',
    'home_view', 'play_view', 'learn_view', 'atlas_view', 'mode_selected',
    'room_created', 'room_joined', 'game_started', 'game_completed',
    'initial_quiz_started', 'initial_quiz_completed',
    'learning_started', 'learning_completed', 'review_completed',
    'atlas_mission_started', 'atlas_mission_completed', 'passport_stamp_unlocked', 'daily_goal_completed'
  ));

commit;
