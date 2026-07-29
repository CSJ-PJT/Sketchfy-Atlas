export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      sketchfy_profiles: {
        Row: {
          id: string;
          nickname: string;
          nickname_normalized: string;
          avatar_seed: string | null;
          country_code: string | null;
          preferred_language: string | null;
          timezone: string | null;
          games_played: number;
          wins: number;
          total_score: number;
          native_language: string;
          learning_language: string | null;
          korean_level: string | null;
          daily_learning_goal: number;
          show_romanization: boolean;
          show_english_translation: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          nickname: string;
          nickname_normalized: string;
          avatar_seed?: string | null;
          country_code?: string | null;
          preferred_language?: string | null;
          timezone?: string | null;
          native_language?: string;
          learning_language?: string | null;
          korean_level?: string | null;
          daily_learning_goal?: number;
          show_romanization?: boolean;
          show_english_translation?: boolean;
        };
        Update: {
          nickname?: string;
          avatar_seed?: string | null;
          country_code?: string | null;
          preferred_language?: string | null;
          timezone?: string | null;
          native_language?: string;
          learning_language?: string | null;
          korean_level?: string | null;
          daily_learning_goal?: number;
          show_romanization?: boolean;
          show_english_translation?: boolean;
          games_played?: number;
          wins?: number;
          total_score?: number;
          updated_at?: string;
        };
      };
      sketchfy_rooms: {
        Row: {
          id: string;
          code: string;
          name: string;
          host_id: string;
          status: "waiting" | "playing" | "finished" | "closed";
          visibility: "public" | "private";
          password_hash: string | null;
          max_players: number;
          rounds_total: number;
          round_seconds: number;
          category: string;
          language: "ko" | "en" | "global";
          region: "asia" | "america" | "europe" | "global";
          quick_match: boolean;
          game_mode: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          learning_level: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          allow_translation_answer: boolean;
          hint_mode: "progressive" | "immediate" | "minimal";
          current_round: number;
          current_drawer_id: string | null;
          current_round_id: string | null;
          started_at: string | null;
          finished_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code?: string;
          name: string;
          visibility: "public" | "private";
          password_hash?: string | null;
          max_players?: number;
          rounds_total?: number;
          round_seconds?: number;
          category?: string;
          language?: "ko" | "en" | "global";
          region?: "asia" | "america" | "europe" | "global";
          quick_match?: boolean;
          game_mode?: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          learning_level?: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          allow_translation_answer?: boolean;
          hint_mode?: "progressive" | "immediate" | "minimal";
          status?: "waiting" | "playing" | "finished" | "closed";
          host_id?: string;
        };
        Update: {
          status?: "waiting" | "playing" | "finished" | "closed";
          game_mode?: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          learning_level?: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          allow_translation_answer?: boolean;
          hint_mode?: "progressive" | "immediate" | "minimal";
          language?: "ko" | "en" | "global";
          region?: "asia" | "america" | "europe" | "global";
          quick_match?: boolean;
          max_players?: number;
          rounds_total?: number;
          round_seconds?: number;
          current_round?: number;
          current_drawer_id?: string | null;
          current_round_id?: string | null;
          started_at?: string | null;
          finished_at?: string | null;
          updated_at?: string;
        };
      };
      sketchfy_room_members: {
        Row: {
          room_id: string;
          user_id: string;
          seat_order: number;
          score: number;
          is_ready: boolean;
          team_key: "red" | "blue" | null;
          joined_at: string;
          last_seen_at: string | null;
          last_guess_at: string | null;
          left_at: string | null;
        };
        Insert: {
          room_id: string;
          user_id: string;
          seat_order?: number;
          score?: number;
          is_ready?: boolean;
          team_key?: "red" | "blue" | null;
          last_guess_at?: string | null;
          joined_at?: string;
          last_seen_at?: string | null;
          left_at?: string | null;
        };
        Update: {
          seat_order?: number;
          score?: number;
          is_ready?: boolean;
          team_key?: "red" | "blue" | null;
          last_seen_at?: string | null;
          last_guess_at?: string | null;
          left_at?: string | null;
        };
      };
      sketchfy_words: {
        Row: {
          id: number;
          word: string;
          normalized_word: string;
          word_ko: string;
          word_en: string;
          normalized_word_ko: string | null;
          normalized_word_en: string | null;
          category: string;
          difficulty: string;
          hint: string | null;
          enabled: boolean;
          learning_enabled: boolean;
          learning_level: "beginner" | "elementary" | "intermediate" | "advanced";
          topik_level: string | null;
          part_of_speech: string | null;
          definition_ko: string | null;
          definition_en: string | null;
          example_ko: string | null;
          example_en: string | null;
          syllable_count: number | null;
          initial_consonants: string | null;
          romanization: string | null;
          pronunciation_audio_url: string | null;
          created_at: string;
        };
        Insert: {
          word: string;
          normalized_word: string;
          word_ko: string;
          word_en: string;
          normalized_word_ko?: string | null;
          normalized_word_en?: string | null;
          category: string;
          difficulty: string;
          hint?: string | null;
          enabled?: boolean;
          learning_enabled?: boolean;
          learning_level?: "beginner" | "elementary" | "intermediate" | "advanced";
          topik_level?: string | null;
          part_of_speech?: string | null;
          definition_ko?: string | null;
          definition_en?: string | null;
          example_ko?: string | null;
          example_en?: string | null;
          syllable_count?: number | null;
          initial_consonants?: string | null;
          romanization?: string | null;
          pronunciation_audio_url?: string | null;
        };
        Update: {
          word?: string;
          normalized_word?: string;
          word_ko?: string;
          word_en?: string;
          normalized_word_ko?: string | null;
          normalized_word_en?: string | null;
          category?: string;
          difficulty?: string;
          hint?: string | null;
          enabled?: boolean;
          learning_enabled?: boolean;
          learning_level?: "beginner" | "elementary" | "intermediate" | "advanced";
          topik_level?: string | null;
          part_of_speech?: string | null;
          definition_ko?: string | null;
          definition_en?: string | null;
          example_ko?: string | null;
          example_en?: string | null;
          syllable_count?: number | null;
          initial_consonants?: string | null;
          romanization?: string | null;
          pronunciation_audio_url?: string | null;
        };
      };
      sketchfy_rounds: {
        Row: {
          id: string;
          room_id: string;
          round_no: number;
          drawer_id: string;
          word_id: number;
          status: "ready" | "drawing" | "finished" | "skipped";
          started_at: string;
          ends_at: string;
          ended_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          room_id: string;
          round_no: number;
          drawer_id: string;
          word_id: number;
          status?: "ready" | "drawing" | "finished" | "skipped";
          started_at?: string;
          ends_at?: string;
          ended_at?: string | null;
        };
        Update: {
          status?: "ready" | "drawing" | "finished" | "skipped";
          ended_at?: string | null;
        };
      };
      sketchfy_messages: {
        Row: {
          id: number;
          room_id: string;
          round_id: string | null;
          user_id: string | null;
          type: "chat" | "guess" | "system" | "correct" | "join" | "leave";
          content: string;
          is_correct: boolean;
          created_at: string;
        };
        Insert: {
          room_id: string;
          round_id?: string | null;
          user_id?: string | null;
          type: "chat" | "guess" | "system" | "correct" | "join" | "leave";
          content: string;
          is_correct?: boolean;
        };
      };
      sketchfy_game_results: {
        Row: {
          id: string;
          room_id: string;
          winner_id: string | null;
          final_scores: Json;
          rounds_played: number;
          started_at: string;
          finished_at: string;
          created_at: string;
        };
        Insert: {
          room_id: string;
          winner_id?: string | null;
          final_scores: Json;
          rounds_played: number;
          started_at: string;
          finished_at: string;
        };
      };
      sketchfy_learning_events: {
        Row: {
          id: string;
          user_id: string;
          room_id: string | null;
          round_id: string | null;
          word_id: number | null;
          event_type:
            | "exposed"
            | "guessed_wrong"
            | "guessed_correct"
            | "round_completed"
            | "viewed_learning_card"
            | "saved_to_vocabulary"
            | "review_completed"
            | "marked_easy"
            | "marked_hard";
          answer_language: string | null;
          response_ms: number | null;
          was_correct: boolean | null;
          hint_stage: number | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          user_id: string;
          room_id: string | null;
          round_id: string | null;
          word_id: number | null;
          event_type: string;
          answer_language?: string | null;
          response_ms?: number | null;
          was_correct?: boolean | null;
          hint_stage?: number | null;
          metadata?: Json;
        };
      };
      sketchfy_word_mastery: {
        Row: {
          user_id: string;
          word_id: number;
          exposure_count: number;
          correct_count: number;
          wrong_count: number;
          consecutive_correct: number;
          mastery_score: number;
          last_seen_at: string | null;
          next_review_at: string | null;
          ease_factor: number;
          review_interval_days: number;
          review_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          word_id: number;
          exposure_count?: number;
          correct_count?: number;
          wrong_count?: number;
          consecutive_correct?: number;
          mastery_score?: number;
          last_seen_at?: string | null;
          next_review_at?: string | null;
          ease_factor?: number;
          review_interval_days?: number;
          review_count?: number;
        };
        Update: {
          exposure_count?: number;
          correct_count?: number;
          wrong_count?: number;
          consecutive_correct?: number;
          mastery_score?: number;
          last_seen_at?: string | null;
          next_review_at?: string | null;
          ease_factor?: number;
          review_interval_days?: number;
          review_count?: number;
        };
      };
      sketchfy_public_rooms: {
        Row: {
          id: string;
          code: string;
          name: string;
          status: "waiting" | "playing" | "finished" | "closed";
          visibility: "public" | "private";
          max_players: number;
          rounds_total: number;
          round_seconds: number;
          category: string;
          current_round: number;
          language: "ko" | "en" | "global";
          region: "asia" | "america" | "europe" | "global";
          quick_match: boolean;
          host_nickname: string | null;
          participant_count: number;
          created_at: string;
          game_mode?: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          learning_level?: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          allow_translation_answer?: boolean;
          hint_mode?: "progressive" | "immediate" | "minimal";
        };
      };
      sketchfy_public_rounds: {
        Row: {
          id: string;
          room_id: string;
          round_no: number;
          drawer_id: string;
          status: "ready" | "drawing" | "finished" | "skipped";
          started_at: string;
          ends_at: string;
          ended_at: string | null;
          hint: string | null;
          difficulty: string | null;
          category: string | null;
        };
      };
    };
    Views: {
      sketchfy_public_rooms: {
        Row: {
          id: string;
          code: string;
          name: string;
          status: "waiting" | "playing" | "finished" | "closed";
          visibility: "public" | "private";
          max_players: number;
          rounds_total: number;
          round_seconds: number;
          category: string;
          current_round: number;
          language: "ko" | "en" | "global";
          region: "asia" | "america" | "europe" | "global";
          quick_match: boolean;
          host_nickname: string | null;
          participant_count: number;
          created_at: string;
          game_mode: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          learning_level: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          allow_translation_answer: boolean;
          hint_mode: "progressive" | "immediate" | "minimal";
        };
      };
      sketchfy_public_rounds: {
        Row: {
          id: string;
          room_id: string;
          round_no: number;
          drawer_id: string;
          status: "ready" | "drawing" | "finished" | "skipped";
          started_at: string;
          ends_at: string;
          ended_at: string | null;
          hint: string | null;
          difficulty: string | null;
          category: string | null;
        };
      };
    };
    Functions: {
      sketchfy_create_profile: {
        Args: {
          p_nickname: string;
          p_avatar_seed: string | null;
          p_country_code?: string | null;
          p_preferred_language?: string | null;
          p_timezone?: string | null;
          p_native_language?: string | null;
          p_learning_language?: string | null;
          p_korean_level?: string | null;
        };
        Returns: string;
      };
      sketchfy_create_room: {
        Args: {
          p_name: string;
          p_visibility: "public" | "private";
          p_password: string | null;
          p_max_players: number;
          p_rounds_total: number;
          p_round_seconds: number;
          p_category: string;
          p_language?: "ko" | "en" | "global";
          p_region?: "asia" | "america" | "europe" | "global";
          p_quick_match?: boolean;
          p_game_mode?: "classic" | "speed" | "team" | "relay" | "limited_draw" | "reverse_canvas" | "phrase" | "korean_learning" | "korean_challenge" | "initial_quiz" | "cooperative" | "daily_challenge";
          p_learning_level?: "beginner" | "elementary" | "intermediate" | "advanced" | null;
          p_allow_translation_answer?: boolean;
          p_hint_mode?: "progressive" | "immediate" | "minimal";
        };
        Returns: string;
      };
      sketchfy_join_room: { Args: { p_code: string; p_password: string | null; p_language?: string | null }; Returns: string };
      sketchfy_leave_room: { Args: { p_room_id: string }; Returns: string };
      sketchfy_set_ready: { Args: { p_room_id: string; p_ready: boolean }; Returns: string };
      sketchfy_start_game: { Args: { p_room_id: string }; Returns: string };
      sketchfy_start_next_round: { Args: { p_room_id: string }; Returns: string };
      sketchfy_get_current_word: {
        Args: { p_room_id: string; p_language?: string | null };
        Returns: {
          word: string | null;
          word_ko: string | null;
          word_en: string | null;
          hidden_length: number | null;
          display_length: number | null;
          hint: string | null;
          category: string;
          remaining: number;
          total: number;
          learning_level: string | null;
          allow_translation_answer: boolean;
          game_mode: string;
        }[];
      };
      sketchfy_submit_guess: {
        Args: { p_room_id: string; p_round_id: string; p_guess: string; p_language?: string | null; p_hint_stage?: number | null };
        Returns: { is_correct: boolean; score_delta: number; message: string }[];
      };
      sketchfy_finish_round: { Args: { p_room_id: string }; Returns: string };
      sketchfy_finish_game: { Args: { p_room_id: string }; Returns: string };
      sketchfy_kick_member: { Args: { p_room_id: string; p_user_id: string }; Returns: string };
      sketchfy_transfer_host: { Args: { p_room_id: string; p_user_id: string }; Returns: string };
      sketchfy_heartbeat: { Args: { p_room_id: string }; Returns: string };
      sketchfy_get_room_active_member_count: { Args: { p_room_id: string }; Returns: number };
      sketchfy_get_learning_hint: {
        Args: { p_room_id: string; p_round_id?: string | null };
        Returns: {
          stage: number;
          category: string | null;
          part_of_speech: string | null;
          syllable_count: number | null;
          initial_consonants: string | null;
          definition: string | null;
          example: string | null;
          romanization: string | null;
          display_text: string | null;
        }[];
      };
      sketchfy_get_round_learning_summary: {
        Args: { p_room_id: string; p_round_id?: string | null };
        Returns: {
          word_id: number;
          word_ko: string;
          word_en: string;
          romanization: string | null;
          part_of_speech: string | null;
          definition_ko: string | null;
          definition_en: string | null;
          example_ko: string | null;
          example_en: string | null;
          learning_level: string | null;
          hint_mode: string;
        }[];
      };
      sketchfy_record_learning_result: {
        Args: {
          p_room_id: string;
          p_round_id: string;
          p_word_id: number;
          p_is_correct: boolean;
          p_answer_language: string;
          p_response_ms: number;
          p_hint_stage: number;
          p_event_type: string;
          p_metadata?: Json;
        };
        Returns: void;
      };
      sketchfy_get_learning_progress: {
        Args: { p_user_id?: string | null };
        Returns: {
          learned_count: number;
          mastered_count: number;
          review_due_count: number;
          recent_accuracy: number;
          current_streak: number;
          total_sessions: number;
        }[];
      };
      sketchfy_get_review_words: {
        Args: { p_limit?: number | null };
        Returns: {
          word_id: number;
          word_ko: string;
          word_en: string;
          learning_level: string | null;
          mastery_score: number;
          next_review_at: string | null;
        }[];
      };
      sketchfy_save_vocabulary: {
        Args: { p_room_id: string; p_round_id: string; p_word_id: number };
        Returns: string;
      };
      sketchfy_mark_word_difficulty: {
        Args: { p_room_id: string; p_round_id: string; p_word_id: number; p_mark: "easy" | "hard" };
        Returns: string;
      };
      sketchfy_learning_dashboard: {
        Args: { p_user_id?: string | null };
        Returns: {
          learned_count: number;
          daily_goal: number;
          today_learned: number;
          consecutive_days: number;
          challenge_accuracy: number;
        }[];
      };
      sketchfy_learning_progress_summary: {
        Args: { p_user_id?: string | null };
        Returns: { label: string; value: string }[];
      };
      sketchfy_learning_category_stats: {
        Args: { p_user_id?: string | null };
        Returns: { category: string; solved: number; total: number }[];
      };
      sketchfy_learning_summary_events: {
        Args: { p_user_id?: string | null };
        Returns: { event_type: string; count: number }[];
      };
      sketchfy_learning_review_queue: {
        Args: { p_limit?: number | null };
        Returns: {
          word_id: number;
          word_ko: string;
          word_en: string;
          learning_level: string | null;
          mastery_score: number;
          next_review_at: string | null;
          category: string;
        }[];
      };
    };
  };
}

