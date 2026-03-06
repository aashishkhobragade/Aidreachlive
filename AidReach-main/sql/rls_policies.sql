-- ============================================================
-- AidReach — Row Level Security Policies
-- Run this AFTER schema.sql in Supabase SQL Editor
-- ============================================================

-- ── ENABLE RLS ON ALL TABLES ──────────────────────────────
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aid_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.donations ENABLE ROW LEVEL SECURITY;

-- ── HELPER FUNCTION: is_admin() ──────────────────────────
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = auth.uid() AND role = 'admin'
    );
$$ LANGUAGE sql SECURITY DEFINER;

-- ── HELPER FUNCTION: is_volunteer_or_admin() ─────────────
CREATE OR REPLACE FUNCTION public.is_volunteer_or_admin()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = auth.uid() AND role IN ('volunteer', 'admin')
    );
$$ LANGUAGE sql SECURITY DEFINER;

-- ═══════════════════════════════════════════════════════
-- USERS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Users can read their own profile; admin can read all
CREATE POLICY "users_select_own"
    ON public.users FOR SELECT
    USING (auth.uid() = id OR public.is_admin());

-- Users can insert only their own profile row
CREATE POLICY "users_insert_own"
    ON public.users FOR INSERT
    WITH CHECK (auth.uid() = id);

-- Users can update their own profile; admin can update all
CREATE POLICY "users_update_own"
    ON public.users FOR UPDATE
    USING (auth.uid() = id OR public.is_admin());

-- Only admin can delete a user profile
CREATE POLICY "users_delete_admin"
    ON public.users FOR DELETE
    USING (public.is_admin());

-- ═══════════════════════════════════════════════════════
-- ORGANIZATIONS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Anyone can read organizations (for map display)
CREATE POLICY "orgs_select_all"
    ON public.organizations FOR SELECT
    USING (TRUE);

-- Organization owners can insert
CREATE POLICY "orgs_insert_own"
    ON public.organizations FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- Org owners and admins can update
CREATE POLICY "orgs_update_own"
    ON public.organizations FOR UPDATE
    USING (auth.uid() = user_id OR public.is_admin());

-- Only admin can delete orgs
CREATE POLICY "orgs_delete_admin"
    ON public.organizations FOR DELETE
    USING (public.is_admin());

-- ═══════════════════════════════════════════════════════
-- AID REQUESTS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Anyone authenticated can see all requests (for volunteer view and map)
CREATE POLICY "requests_select_all"
    ON public.aid_requests FOR SELECT
    USING (auth.role() = 'authenticated');

-- Authenticated users can create requests for themselves
CREATE POLICY "requests_insert_own"
    ON public.aid_requests FOR INSERT
    WITH CHECK (auth.uid() = user_id);

-- Request creators, volunteers, and admins can update status
CREATE POLICY "requests_update_own_or_volunteer"
    ON public.aid_requests FOR UPDATE
    USING (
        auth.uid() = user_id
        OR public.is_volunteer_or_admin()
    );

-- Only creator or admin can delete
CREATE POLICY "requests_delete_own"
    ON public.aid_requests FOR DELETE
    USING (auth.uid() = user_id OR public.is_admin());

-- ═══════════════════════════════════════════════════════
-- TASKS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Volunteers can see their own tasks; admins see all
CREATE POLICY "tasks_select"
    ON public.tasks FOR SELECT
    USING (auth.uid() = volunteer_id OR public.is_admin());

-- Only volunteers and admins can create tasks (accept requests)
CREATE POLICY "tasks_insert_volunteer"
    ON public.tasks FOR INSERT
    WITH CHECK (
        auth.uid() = volunteer_id
        AND public.is_volunteer_or_admin()
    );

-- Assigned volunteer or admin can update task status
CREATE POLICY "tasks_update_assigned"
    ON public.tasks FOR UPDATE
    USING (auth.uid() = volunteer_id OR public.is_admin());

-- Admin can delete tasks
CREATE POLICY "tasks_delete_admin"
    ON public.tasks FOR DELETE
    USING (public.is_admin());

-- ═══════════════════════════════════════════════════════
-- NOTIFICATIONS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Users can only see their own notifications
CREATE POLICY "notif_select_own"
    ON public.notifications FOR SELECT
    USING (auth.uid() = user_id);

-- System/server can insert notifications for any user
-- (via service_role key from backend; anon can also for now)
CREATE POLICY "notif_insert_any"
    ON public.notifications FOR INSERT
    WITH CHECK (TRUE);

-- Users can update their own (mark as read)
CREATE POLICY "notif_update_own"
    ON public.notifications FOR UPDATE
    USING (auth.uid() = user_id);

-- Users can delete their own notifications
CREATE POLICY "notif_delete_own"
    ON public.notifications FOR DELETE
    USING (auth.uid() = user_id OR public.is_admin());

-- ═══════════════════════════════════════════════════════
-- DONATIONS TABLE POLICIES
-- ═══════════════════════════════════════════════════════

-- Donors see their own; admins see all
CREATE POLICY "donations_select"
    ON public.donations FOR SELECT
    USING (auth.uid() = donor_id OR public.is_admin());

-- Authenticated users can donate
CREATE POLICY "donations_insert"
    ON public.donations FOR INSERT
    WITH CHECK (auth.uid() = donor_id OR donor_id IS NULL);

-- Only admin can update/delete donations
CREATE POLICY "donations_admin"
    ON public.donations FOR ALL
    USING (public.is_admin());

-- ═══════════════════════════════════════════════════════
-- STORAGE POLICIES (set via Supabase Dashboard → Storage)
-- ═══════════════════════════════════════════════════════
-- Bucket: request-images (PUBLIC)
--   INSERT: authenticated users
--   SELECT: public (no auth required)
--   DELETE: owner or admin
--
-- Bucket: org-documents (PRIVATE)
--   INSERT: authenticated users with role = 'organization'
--   SELECT: document owner or admin
--   DELETE: document owner or admin
