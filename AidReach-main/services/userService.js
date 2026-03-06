// ============================================================
// AidReach — User Service
// CRUD operations for the public.users table
// ============================================================

import { supabase } from '../js/supabaseClient.js';

// ── CREATE / UPSERT PROFILE ───────────────────────────────
/**
 * Create or update a user profile in public.users.
 * Called right after signup on the client.
 */
export async function createUserProfile(userId, { name, email, phone, role = 'user' }) {
    const { error } = await supabase
        .from('users')
        .upsert({
            id: userId,
            name,
            email,
            phone: phone || null,
            role
        }, { onConflict: 'id' });

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── GET PROFILE ───────────────────────────────────────────
/**
 * Fetch a full user profile row from public.users.
 */
export async function getUserProfile(userId) {
    const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .single();

    if (error) return null;
    return data;
}

// ── UPDATE PROFILE ────────────────────────────────────────
/**
 * Update editable profile fields.
 * Allowed fields: name, phone, blood_group, allergies, emergency_contact, latitude, longitude
 */
export async function updateUserProfile(userId, updates) {
    const allowed = ['name', 'phone', 'blood_group', 'allergies', 'emergency_contact', 'latitude', 'longitude', 'avatar_url'];
    const safe = {};
    allowed.forEach(k => { if (updates[k] !== undefined) safe[k] = updates[k]; });

    const { error } = await supabase
        .from('users')
        .update(safe)
        .eq('id', userId);

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── UPDATE ROLE ───────────────────────────────────────────
/**
 * Update a user's role. Admin function.
 */
export async function updateUserRole(userId, role) {
    const validRoles = ['user', 'volunteer', 'organization', 'admin'];
    if (!validRoles.includes(role)) return { ok: false, msg: 'Invalid role.' };

    const { error } = await supabase
        .from('users')
        .update({ role })
        .eq('id', userId);

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── UPDATE LOCATION ───────────────────────────────────────
/**
 * Update user's last known GPS coordinates.
 */
export async function updateUserLocation(userId, latitude, longitude) {
    const { error } = await supabase
        .from('users')
        .update({ latitude, longitude })
        .eq('id', userId);

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── GET VOLUNTEERS NEAR LOCATION ─────────────────────────
/**
 * Fetches all users with role='volunteer' for map display.
 * Filtering by radius is done client-side (Supabase doesn't have native geo queries in free tier).
 */
export async function getNearbyVolunteers() {
    const { data, error } = await supabase
        .from('users')
        .select('id, name, latitude, longitude, phone')
        .eq('role', 'volunteer')
        .not('latitude', 'is', null);

    if (error) return [];
    return data;
}
