// ============================================================
// AidReach — Authentication Module (Supabase)
// Handles: signup, login, Google OAuth, logout, session, roles
// ============================================================

import { supabase } from './supabaseClient.js';
import { createUserProfile, getUserProfile } from '../services/userService.js';

// ── SIGN UP ───────────────────────────────────────────────
/**
 * Register a new user with email/password + profile data.
 * Creates auth user then inserts into public.users table.
 * @param {Object} params - { email, password, name, phone, role }
 * @returns {Promise<{ok: boolean, user?: Object, msg?: string}>}
 */
export async function signUp({ email, password, name, phone, role = 'user' }) {
    if (!navigator.onLine) {
        return { ok: false, msg: 'Must be online to register.' };
    }

    // 1. Create Supabase Auth user
    const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: name, phone, role }
        }
    });

    if (error) return { ok: false, msg: error.message };

    const userId = data.user?.id;
    if (!userId) return { ok: false, msg: 'Signup failed — no user ID returned.' };

    // 2. Update phone on auth identity (for Supabase Auth dashboard display)
    if (phone) {
        try {
            await supabase.auth.updateUser({ phone });
        } catch (_) { /* non-critical */ }
    }

    // 3. Insert profile into public.users table
    const profileResult = await createUserProfile(userId, { name, email, phone, role });
    if (!profileResult.ok) {
        console.warn('[Auth] Profile insert warning:', profileResult.msg);
        // Auth succeeded — continue even if profile insert had issues
    }

    return { ok: true, user: data.user };
}

// ── SIGN IN ───────────────────────────────────────────────
/**
 * Sign in with email and password.
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ok: boolean, user?: Object, profile?: Object, msg?: string}>}
 */
export async function signIn(email, password) {
    if (!navigator.onLine) {
        return { ok: false, msg: 'Must be online to sign in.' };
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) return { ok: false, msg: error.message };

    const profile = await getUserProfile(data.user.id).catch(() => null);

    return { ok: true, user: data.user, session: data.session, profile };
}

// ── GOOGLE OAUTH ──────────────────────────────────────────
/**
 * Sign in via Google OAuth (redirect flow).
 * After Google redirects back, Supabase handles session automatically.
 */
export async function signInWithGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: window.location.origin + '/index.html'
        }
    });

    if (error) return { ok: false, msg: error.message };
    return { ok: true }; // page will redirect to Google
}

// ── SIGN OUT ──────────────────────────────────────────────
export async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── SESSION ───────────────────────────────────────────────
/**
 * Get the current active session.
 * @returns {Promise<Object|null>} Supabase session or null
 */
export async function getSession() {
    const { data } = await supabase.auth.getSession();
    return data?.session ?? null;
}

/**
 * Get the currently logged-in user object.
 * @returns {Promise<Object|null>}
 */
export async function getCurrentUser() {
    const { data } = await supabase.auth.getUser();
    return data?.user ?? null;
}

/**
 * Subscribe to auth state changes (login, logout, token refresh).
 * @param {Function} callback - called with (event, session)
 */
export function onAuthStateChange(callback) {
    return supabase.auth.onAuthStateChange((event, session) => {
        callback(event, session);
    });
}

// ── ROLE HELPERS ──────────────────────────────────────────
/**
 * Get user role from user_metadata or public.users table.
 * @param {Object} user - Supabase auth user object
 * @returns {string} role string ('user' | 'volunteer' | 'organization' | 'admin')
 */
export function getUserRole(user) {
    return user?.user_metadata?.role ?? 'user';
}

export const ROLES = {
    USER: 'user',
    VOLUNTEER: 'volunteer',
    ORGANIZATION: 'organization',
    ADMIN: 'admin'
};
