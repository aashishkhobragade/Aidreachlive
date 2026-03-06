-- ============================================================
-- AidReach — Supabase PostgreSQL Schema
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- ── USERS ─────────────────────────────────────────────────
-- Extends Supabase auth.users with profile & role data
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL DEFAULT 'user'
        CHECK (role IN ('user', 'volunteer', 'organization', 'admin')),
    phone TEXT,
    latitude FLOAT,
    longitude FLOAT,
    blood_group TEXT,
    allergies TEXT,
    emergency_contact TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ── ORGANIZATIONS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    contact_email TEXT,
    contact_phone TEXT,
    address TEXT,
    latitude FLOAT,
    longitude FLOAT,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    doc_url TEXT,
    logo_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── AID REQUESTS ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.aid_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    urgency_level TEXT NOT NULL DEFAULT 'medium'
        CHECK (urgency_level IN ('low', 'medium', 'high', 'critical')),
    latitude FLOAT,
    longitude FLOAT,
    address TEXT,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'accepted', 'in_progress', 'completed', 'cancelled')),
    people_count INT DEFAULT 1,
    category TEXT DEFAULT 'general'
        CHECK (category IN ('medical', 'food', 'shelter', 'rescue', 'general')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER aid_requests_updated_at
    BEFORE UPDATE ON public.aid_requests
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Index for geolocation queries
CREATE INDEX IF NOT EXISTS idx_aid_requests_location
    ON public.aid_requests (latitude, longitude);

-- Index for status filtering
CREATE INDEX IF NOT EXISTS idx_aid_requests_status
    ON public.aid_requests (status, urgency_level, created_at DESC);

-- ── TASKS (Volunteer Assignments) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id UUID NOT NULL REFERENCES public.aid_requests(id) ON DELETE CASCADE,
    volunteer_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'assigned'
        CHECK (status IN ('assigned', 'in_progress', 'completed', 'cancelled')),
    notes TEXT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    UNIQUE(request_id, volunteer_id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_volunteer
    ON public.tasks (volunteer_id, status);

-- ── NOTIFICATIONS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info'
        CHECK (type IN ('info', 'alert', 'success', 'warning')),
    related_request_id UUID REFERENCES public.aid_requests(id),
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON public.notifications (user_id, read, created_at DESC);

-- ── DONATIONS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.donations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    donor_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    campaign_id UUID REFERENCES public.organizations(id),
    payment_ref TEXT,
    status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── REALTIME ──────────────────────────────────────────────
-- Enable Realtime for aid_requests and notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.aid_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;

-- ── STORAGE BUCKETS ───────────────────────────────────────
-- Run these via Supabase dashboard → Storage, or via API:
-- 1. Create bucket: 'request-images'  (public: true)
-- 2. Create bucket: 'org-documents'   (public: false)
-- Storage policies are set via dashboard or Supabase CLI.
