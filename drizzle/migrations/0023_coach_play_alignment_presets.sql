CREATE TABLE public.coach_play_alignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  tokens jsonb NOT NULL CHECK (jsonb_typeof(tokens) = 'array' AND jsonb_array_length(tokens) BETWEEN 1 AND 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coach_play_alignments_user_idx ON public.coach_play_alignments(user_id, updated_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coach_play_alignments TO authenticated;
GRANT ALL ON public.coach_play_alignments TO service_role;
ALTER TABLE public.coach_play_alignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Coaches can read their own play alignments"
ON public.coach_play_alignments FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
CREATE POLICY "Coaches can create their own play alignments"
ON public.coach_play_alignments FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Coaches can update their own play alignments"
ON public.coach_play_alignments FOR UPDATE TO authenticated
USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Coaches can delete their own play alignments"
ON public.coach_play_alignments FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);