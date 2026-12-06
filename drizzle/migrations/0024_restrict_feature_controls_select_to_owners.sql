DROP POLICY IF EXISTS "Signed-in users can read rollout states" ON public.feature_controls;

CREATE POLICY "Owners can read rollout states"
ON public.feature_controls
FOR SELECT
TO authenticated
USING ((select public.is_app_admin()));