CREATE TABLE public.playbook_folder_share_links (
  folder_id uuid PRIMARY KEY REFERENCES public.team_playbook_folders(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true,
  coaches_confirmed boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.playbook_folder_share_links TO authenticated;
GRANT ALL ON public.playbook_folder_share_links TO service_role;
ALTER TABLE public.playbook_folder_share_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Coaches read own team folder links" ON public.playbook_folder_share_links FOR SELECT TO authenticated USING (folder_id IN (SELECT f.id FROM public.team_playbook_folders f WHERE public.is_team_coach(f.team_id)));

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
  IF _action NOT IN ('create', 'rotate') THEN RAISE EXCEPTION 'Invalid folder sharing action'; END IF;
  IF EXISTS (SELECT 1 FROM public.teams WHERE id = f.team_id AND season_status = 'archived') THEN RAISE EXCEPTION 'Reactivate this season before creating a folder link'; END IF;
  IF f.visibility = 'coaches_only' AND NOT _confirm_coaches THEN RAISE EXCEPTION 'Confirm external sharing of this coaches-only folder'; END IF;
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

CREATE OR REPLACE FUNCTION public.revoke_folder_link_on_visibility_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.visibility = 'coaches_only' AND OLD.visibility IS DISTINCT FROM NEW.visibility THEN
    UPDATE public.playbook_folder_share_links SET enabled = false, coaches_confirmed = false, updated_at = now() WHERE folder_id = NEW.id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.revoke_folder_link_on_visibility_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER revoke_external_folder_link AFTER UPDATE OF visibility ON public.team_playbook_folders FOR EACH ROW EXECUTE FUNCTION public.revoke_folder_link_on_visibility_change();

CREATE OR REPLACE FUNCTION public.folder_public_frame(_idx integer, _tokens jsonb, _actions jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT jsonb_build_object('id', 'frame-' || _idx, 'play_id', '', 'idx', _idx, 'note', NULL,
    'tokens', COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', t->'id', 'label', t->'label', 'x', t->'x', 'y', t->'y', 'ball', t->'ball', 'team', t->'team'))) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_tokens) = 'array' THEN _tokens ELSE '[]'::jsonb END) t), '[]'::jsonb),
    'actions', COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a->'id', 'type', a->'type', 'seq', a->'seq', 'points', (SELECT jsonb_agg(jsonb_build_object('x', p->'x', 'y', p->'y')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a->'points') = 'array' THEN a->'points' ELSE '[]'::jsonb END) p), 'actor', a->'actor', 'target', a->'target', 'transfersBall', a->'transfersBall', 'passTo', a->'passTo', 'durationMs', a->'durationMs', 'label', a->'label', 'option', CASE WHEN jsonb_typeof(a->'option') = 'object' THEN jsonb_strip_nulls(jsonb_build_object('group', a->'option'->'group', 'key', a->'option'->'key', 'label', a->'option'->'label', 'condition', a->'option'->'condition', 'branchSeq', a->'option'->'branchSeq')) ELSE NULL END))) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_actions) = 'array' THEN _actions ELSE '[]'::jsonb END) a), '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.folder_public_frame(integer, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.public_playbook_folder(_token text, _item uuid DEFAULT NULL, _offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.team_playbook_folders; total integer; items jsonb;
BEGIN
  IF _token IS NULL OR _token !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
  SELECT folder.* INTO f FROM public.playbook_folder_share_links l JOIN public.team_playbook_folders folder ON folder.id = l.folder_id
  WHERE l.token = _token AND l.enabled AND (folder.visibility <> 'coaches_only' OR l.coaches_confirmed);
  IF f.id IS NULL THEN RETURN NULL; END IF;
  SELECT count(*) INTO total FROM public.play_folder_memberships m JOIN public.plays p ON p.id = m.play_id
  WHERE m.folder_id = f.id AND m.team_id = f.team_id AND (p.team_id = f.team_id OR EXISTS (SELECT 1 FROM public.play_team_assignments a WHERE a.play_id = p.id AND a.team_id = f.team_id));
  SELECT COALESCE(jsonb_agg(v.item ORDER BY v.name, v.member_id), '[]'::jsonb) INTO items FROM (
    SELECT p.name, m.id AS member_id, jsonb_build_object('key', m.id, 'play', jsonb_build_object('name', p.name, 'category', p.category, 'attack_basket', p.attack_basket, 'preferred_court_view', p.preferred_court_view),
      'frames', COALESCE((SELECT jsonb_agg(public.folder_public_frame(fr.idx, fr.tokens, fr.actions) ORDER BY fr.idx) FROM (SELECT pf.idx, pf.tokens, pf.actions FROM public.play_frames pf WHERE pf.play_id = p.id ORDER BY pf.idx LIMIT CASE WHEN _item IS NULL THEN 1 ELSE 1000 END) fr), '[]'::jsonb)) AS item
    FROM public.play_folder_memberships m JOIN public.plays p ON p.id = m.play_id
    WHERE m.folder_id = f.id AND m.team_id = f.team_id AND (_item IS NULL OR m.id = _item)
      AND (p.team_id = f.team_id OR EXISTS (SELECT 1 FROM public.play_team_assignments a WHERE a.play_id = p.id AND a.team_id = f.team_id))
    ORDER BY p.name, m.id LIMIT 24 OFFSET CASE WHEN _item IS NULL THEN greatest(0, least(_offset, 1000000)) ELSE 0 END
  ) v;
  IF _item IS NOT NULL AND jsonb_array_length(items) = 0 THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('name', f.name, 'count', total, 'items', items);
END $$;
REVOKE ALL ON FUNCTION public.public_playbook_folder(text, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_playbook_folder(text, uuid, integer) TO anon, authenticated;
