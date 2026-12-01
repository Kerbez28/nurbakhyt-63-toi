-- Supabase (PostgreSQL) кестесін құру SQL скрипті
CREATE TABLE IF NOT EXISTS public.rsvps (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name TEXT NOT NULL,
  attendance TEXT NOT NULL CHECK (attendance IN ('Келемін', 'Келе алмаймын')),
  guest_count INTEGER NOT NULL DEFAULT 1 CHECK (guest_count >= 0 AND guest_count <= 50),
  message TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Қауіпсіздік: Row Level Security (RLS) қосу
-- Тек серверлік SERVICE_ROLE_KEY арқылы оқу/жазу рұқсат етіледі,
-- ал ашық браузер кодынан тікелей оқуға тыйым салынады.
ALTER TABLE public.rsvps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No public read access" ON public.rsvps;
CREATE POLICY "No public read access"
  ON public.rsvps
  FOR SELECT
  TO anon, authenticated
  USING (false);
