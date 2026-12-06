REVOKE ALL ON public.playbook_folder_share_links FROM anon;
CREATE OR REPLACE FUNCTION public.manage_playbook_folder_share(_folder uuid, _action text, _confirm_coaches boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.team_playbook_folders; result text;
BEGIN
  SELECT * INTO f FROM public.team_playbook_folders WHERE id = _folder FOR UPDATE;
  IF f.id IS NULL OR auth.uid() IS NULL OR NOT public.is_team_coach(f.team_id) THEN RAISE EXCEPTION 'Folder access denied'; END IF;
  IF _action = 'get' THEN
    SELECT token INTO result FROM public.playbook_folder_share_links WHERE folder_id = _folder AND enabled AND (f.visibility <> 'coaches_only' OR coaches_confirmed);
    RETURN result;
  END IF;
  IF _action = 'revoke' THEN
    UPDATE public.playbook_folder_share_links SET enabled = false, updated_at = now() WHERE folder_id = _folder;
    RETURN NULL;
  END IF;
  IF _action IS NULL OR _action NOT IN ('create', 'rotate') THEN RAISE EXCEPTION 'Invalid folder sharing action'; END IF;
  IF EXISTS (SELECT 1 FROM public.teams WHERE id = f.team_id AND season_status = 'archived') THEN RAISE EXCEPTION 'Reactivate this season before creating a folder link'; END IF;
  IF f.visibility = 'coaches_only' AND _confirm_coaches IS NOT TRUE THEN RAISE EXCEPTION 'Confirm external sharing of this coaches-only folder'; END IF;
  IF _action = 'create' THEN
    SELECT token INTO result FROM public.playbook_folder_share_links WHERE folder_id = _folder AND enabled AND (f.visibility <> 'coaches_only' OR coaches_confirmed);
    IF result IS NOT NULL THEN RETURN result; END IF;
  END IF;
  result := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.playbook_folder_share_links(folder_id, token, enabled, coaches_confirmed, created_by)
  VALUES (_folder, result, true, f.visibility = 'coaches_only', auth.uid())
  ON CONFLICT (folder_id) DO UPDATE SET token = excluded.token, enabled = true, coaches_confirmed = excluded.coaches_confirmed, created_by = excluded.created_by, updated_at = now();
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.manage_playbook_folder_share(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manage_playbook_folder_share(uuid, text, boolean) TO authenticated;
