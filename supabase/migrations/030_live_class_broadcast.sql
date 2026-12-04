-- =============================================================================
-- RUANG SOSMED 2.0 LMS — MIGRATION 030: LIVE CLASS BROADCAST SPOTLIGHT
-- Idempotent: aman dijalankan berulang kali di Supabase SQL Editor.
-- Tujuan:
--   1. Seed baris sistem `__SYSTEM_LIVE_CLASSES__` di `public.contents`.
--   2. Memperbarui RLS `contents_select_authenticated_and_staff` agar Learner
--      dapat membaca jadwal & status broadcast Live Class.
--   3. Memperbarui RPC `get_workspace_sync_watermark()` agar perubahan broadcast
--      Live Class dari Admin langsung tersinkron ke semua Learner.
-- =============================================================================

-- 1) Seed baris konfigurasi default (tidak menimpa data yang sudah ada)
INSERT INTO public.contents (
  id,
  title,
  type,
  status,
  description,
  urgency,
  estimated_minutes,
  points_reward,
  settings_json
)
SELECT
  gen_random_uuid(),
  '__SYSTEM_LIVE_CLASSES__',
  'page',
  'published',
  'System storage for Live Class Broadcasts',
  'not_urgent',
  0,
  0,
  jsonb_build_object(
    'liveClasses',
    '[]'::jsonb,
    'updatedAt',
    now()
  )
WHERE NOT EXISTS (
  SELECT 1 FROM public.contents WHERE title = '__SYSTEM_LIVE_CLASSES__'
);

-- 2) Perbarui RLS `contents_select_authenticated_and_staff` agar Learner dapat membaca `__SYSTEM_LIVE_CLASSES__`
DROP POLICY IF EXISTS "contents_select_authenticated_and_staff" ON public.contents;
CREATE POLICY "contents_select_authenticated_and_staff"
  ON public.contents FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role::text IN ('admin', 'mentor')
    )
    OR title IN (
      '__SYSTEM_MAINTENANCE_CONFIG__',
      '__SYSTEM_COHORT_PROJECTS__',
      '__SYSTEM_EXPLORER_FOLDERS__',
      '__SYSTEM_REWARDS_CATALOG__',
      '__SYSTEM_CERTIFICATE_CONFIG__',
      '__SYSTEM_LEARNER_PRO_CONFIG__',
      '__SYSTEM_LEARNER_NOTIFICATIONS__',
      '__SYSTEM_USER_AVATARS__',
      '__SYSTEM_USER_POINTS__',
      '__SYSTEM_LEARNER_PAGES_CONFIG__',
      '__SYSTEM_LIVE_CLASSES__'
    )
    OR EXISTS (
      SELECT 1
      FROM public.enrollments e
      WHERE e.content_id = contents.id
        AND e.learner_id = auth.uid()
    )
  );

-- 3) Perbarui RPC `get_workspace_sync_watermark()` agar menyertakan `__SYSTEM_LIVE_CLASSES__`
CREATE OR REPLACE FUNCTION public.get_workspace_sync_watermark()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_staff boolean := false;
  v_contents_ts timestamptz;
  v_contents_count bigint := 0;
  v_catalog_ts timestamptz;
  v_catalog_count bigint := 0;
  v_sys_ts timestamptz;
  v_own_profile_role text;
  v_own_profile_tier text;
  v_own_profile_points integer := 0;
  v_own_avatar text;
  v_user_profile_ts timestamptz;
  v_inbox_ts timestamptz;
  v_issues_ts timestamptz;
  v_pro_settings_ts timestamptz;
  v_all_profiles_count bigint := 0;
  v_pro_requests_pending bigint := 0;
  v_admin_notifs_ts timestamptz;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT
      role::text,
      subscription_tier,
      total_points,
      avatar_url
    INTO
      v_own_profile_role,
      v_own_profile_tier,
      v_own_profile_points,
      v_own_avatar
    FROM public.profiles
    WHERE id = v_uid;

    v_is_staff := COALESCE(v_own_profile_role, '') IN ('admin', 'mentor');

    IF to_regclass('public.user_profiles') IS NOT NULL THEN
      SELECT MAX(updated_at)
      INTO v_user_profile_ts
      FROM public.user_profiles
      WHERE user_id = v_uid
         OR lower(email) = lower(COALESCE(auth.jwt()->>'email', ''));
    END IF;
  END IF;

  IF v_is_staff THEN
    SELECT MAX(updated_at), COUNT(*)
    INTO v_contents_ts, v_contents_count
    FROM public.contents;

    SELECT MAX(updated_at), COUNT(*)
    INTO v_catalog_ts, v_catalog_count
    FROM public.contents
    WHERE title NOT LIKE '__SYSTEM_%';

    SELECT MAX(updated_at)
    INTO v_sys_ts
    FROM public.contents
    WHERE title LIKE '__SYSTEM_%';
  ELSE
    SELECT MAX(updated_at), COUNT(*)
    INTO v_catalog_ts, v_catalog_count
    FROM public.contents
    WHERE status = 'published'::public.content_status
      AND title NOT LIKE '__SYSTEM_%';

    SELECT MAX(updated_at)
    INTO v_sys_ts
    FROM public.contents
    WHERE title IN (
      '__SYSTEM_MAINTENANCE_CONFIG__',
      '__SYSTEM_COHORT_PROJECTS__',
      '__SYSTEM_EXPLORER_FOLDERS__',
      '__SYSTEM_REWARDS_CATALOG__',
      '__SYSTEM_CERTIFICATE_CONFIG__',
      '__SYSTEM_LEARNER_PRO_CONFIG__',
      '__SYSTEM_USER_AVATARS__',
      '__SYSTEM_USER_POINTS__',
      '__SYSTEM_LEARNER_NOTIFICATIONS__',
      '__SYSTEM_LEARNER_PAGES_CONFIG__',
      '__SYSTEM_LIVE_CLASSES__'
    );

    v_contents_ts := GREATEST(COALESCE(v_catalog_ts, 'epoch'::timestamptz), COALESCE(v_sys_ts, 'epoch'::timestamptz));
    v_contents_count := v_catalog_count;
  END IF;

  IF v_uid IS NOT NULL THEN
    IF to_regclass('public.mentor_inbox_threads') IS NOT NULL THEN
      SELECT MAX(updated_at) INTO v_inbox_ts FROM public.mentor_inbox_threads;
    END IF;
    IF v_is_staff AND to_regclass('public.mentor_reported_issues') IS NOT NULL THEN
      SELECT MAX(created_at) INTO v_issues_ts FROM public.mentor_reported_issues;
    END IF;
    IF to_regclass('public.learner_pro_settings') IS NOT NULL THEN
      SELECT updated_at INTO v_pro_settings_ts FROM public.learner_pro_settings WHERE id = 'default' LIMIT 1;
    END IF;
  END IF;

  IF v_is_staff THEN
    SELECT COUNT(*) INTO v_all_profiles_count FROM public.profiles;
    IF to_regclass('public.pro_upgrade_requests') IS NOT NULL THEN
      SELECT COUNT(*) INTO v_pro_requests_pending
      FROM public.pro_upgrade_requests
      WHERE status = 'pending';
    END IF;
    SELECT MAX(updated_at)
    INTO v_admin_notifs_ts
    FROM public.contents
    WHERE title = '__SYSTEM_ADMIN_NOTIFICATIONS__';
  END IF;

  RETURN jsonb_build_object(
    'uid', v_uid,
    'staff', v_is_staff,
    'contents_ts', v_contents_ts,
    'contents_count', v_contents_count,
    'catalog_ts', v_catalog_ts,
    'catalog_count', v_catalog_count,
    'sys_ts', v_sys_ts,
    'own_role', v_own_profile_role,
    'own_tier', v_own_profile_tier,
    'own_points', v_own_profile_points,
    'own_avatar', v_own_avatar,
    'up_ts', v_user_profile_ts,
    'inbox_ts', v_inbox_ts,
    'issues_ts', v_issues_ts,
    'pro_cfg_ts', v_pro_settings_ts,
    'staff_profiles_count', v_all_profiles_count,
    'pro_req_pending', v_pro_requests_pending,
    'admin_notifs_ts', v_admin_notifs_ts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_workspace_sync_watermark() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_workspace_sync_watermark() TO authenticated;
