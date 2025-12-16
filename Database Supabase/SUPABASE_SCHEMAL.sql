-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.activity_calendar (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  day_of_week text NOT NULL,
  activity_name text NOT NULL,
  duration_mins integer NOT NULL,
  intensity text,
  created_date timestamp with time zone DEFAULT now(),
  user_id_new uuid NOT NULL,
  activity_level text DEFAULT calculate_activity_level(intensity, duration_mins),
  activity_factor_new real DEFAULT calculate_activity_factor(intensity, duration_mins),
  CONSTRAINT activity_calendar_pkey PRIMARY KEY (id),
  CONSTRAINT activity_calendar_user_id_new_fkey FOREIGN KEY (user_id_new) REFERENCES auth.users(id)
);
CREATE TABLE public.chat_messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  session_id uuid,
  role text NOT NULL CHECK (role = ANY (ARRAY['user'::text, 'assistant'::text, 'system'::text])),
  content text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT chat_messages_pkey PRIMARY KEY (id),
  CONSTRAINT chat_messages_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.chat_sessions(id)
);
CREATE TABLE public.chat_sessions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid,
  title text DEFAULT 'New Chat'::text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT chat_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT chat_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);
CREATE TABLE public.daily_nutrition_summary (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  day_of_week text NOT NULL,
  target_calories integer,
  target_protein real,
  actual_calories integer,
  actual_protein real,
  variance_calories integer,
  variance_protein real,
  created_date timestamp with time zone DEFAULT now(),
  target_carbs_new real,
  target_fat_new real,
  actual_carbs_new real,
  actual_fat_new real,
  variance_carbs_new real,
  variance_fat_new real,
  user_id_new uuid NOT NULL,
  week_new date,
  CONSTRAINT daily_nutrition_summary_pkey PRIMARY KEY (id),
  CONSTRAINT daily_nutrition_summary_user_id_new_fkey FOREIGN KEY (user_id_new) REFERENCES auth.users(id)
);
CREATE TABLE public.food_preferences (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  food_name text NOT NULL,
  preference_type text NOT NULL CHECK (preference_type = ANY (ARRAY['like'::text, 'dislike'::text])),
  created_at timestamp with time zone DEFAULT now(),
  user_id_new uuid NOT NULL,
  fdc_id integer,
  calories real,
  protein_g real,
  fat_g real,
  carbs_g real,
  CONSTRAINT food_preferences_pkey PRIMARY KEY (id),
  CONSTRAINT food_preferences_user_id_new_fkey FOREIGN KEY (user_id_new) REFERENCES auth.users(id),
  CONSTRAINT food_preferences_fdc_id_fkey FOREIGN KEY (fdc_id) REFERENCES public.usda_food_cache(fdc_id)
);
CREATE TABLE public.meal_plan (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  day_of_week text NOT NULL,
  meal_type text NOT NULL,
  food_item text NOT NULL,
  calories integer,
  protein_grams real,
  carbs_grams real,
  fat_grams real,
  serving_size text,
  created_date timestamp with time zone DEFAULT now(),
  user_id_new uuid NOT NULL,
  week_new date,
  CONSTRAINT meal_plan_pkey PRIMARY KEY (id),
  CONSTRAINT meal_plan_user_id_new_fkey FOREIGN KEY (user_id_new) REFERENCES auth.users(id)
);
CREATE TABLE public.usda_food_cache (
  fdc_id integer NOT NULL CHECK (fdc_id > 0),
  description text NOT NULL,
  data_type text,
  calories real,
  protein_g real,
  fat_g real,
  carbs_g real,
  fiber_g real,
  search_term text,
  fetched_at timestamp with time zone DEFAULT now(),
  CONSTRAINT usda_food_cache_pkey PRIMARY KEY (fdc_id)
);
CREATE TABLE public.user_profile (
  age integer,
  weight_lbs real,
  height_inches real,
  sex text CHECK (sex = ANY (ARRAY['homme'::text, 'femme'::text])),
  goal text CHECK (goal = ANY (ARRAY['perte_de_poids'::text, 'maintien'::text, 'prise_de_masse'::text, 'performance_sportive'::text])),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  user_id uuid NOT NULL,
  is_admin boolean NOT NULL DEFAULT false,
  display_name text,
  CONSTRAINT user_profile_pkey PRIMARY KEY (user_id),
  CONSTRAINT user_profile_user_id_new_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);