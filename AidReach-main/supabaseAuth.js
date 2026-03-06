// ============================================================
// AidReach - Supabase Authentication
// ============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// Initialize Supabase client
export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ---------- REGISTER (AUTH) ----------
export async function registerUserRemote({ email, password, name, phone }) {
    if (!navigator.onLine) {
        return { ok: false, msg: "Must be online to register." };
    }

    const { data: signupData, error: signupError } = await supabase.auth.signUp({
        email,
        password,
        options: {
            data: { full_name: name, phone: phone }
        }
    });

    if (signupError) {
        return { ok: false, msg: signupError.message };
    }

    // Explicitly update identity phone (as per mentor strict requirements)
    if (phone) {
        await supabase.auth.updateUser({ phone: phone });
    }

    // Insert into remote profiles table immediately after sign up
    const { error: profileError } = await supabase
        .from('profiles')
        .insert([
            { id: signupData.user.id, full_name: name, phone: phone }
        ]);

    if (profileError) {
        console.warn("Could not insert remote profile instantly:", profileError.message);
        // Will still return ok:true since auth succeeded, but log the warning.
    }

    return { ok: true, user: signupData.user };
}

// ---------- LOGIN (AUTH) ----------
export async function loginUserRemote(email, password) {
    if (!navigator.onLine) {
        return { ok: false, msg: "Must be online to login." };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
    });

    if (error) {
        return { ok: false, msg: error.message };
    }

    return { ok: true, user: data.user, session: data.session };
}

// ---------- PROFILE SYNC (SUPABASE) ----------
export async function getRemoteProfile(userId) {
    if (!navigator.onLine) return null;

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

    if (error) {
        console.warn("Could not fetch remote profile:", error.message);
        return null;
    }
    return data;
}

export async function saveRemoteProfile(userId, profileData) {
    if (!navigator.onLine) return { ok: false, msg: "Cannot save profile offline." };

    const { error } = await supabase
        .from('profiles')
        .upsert({ id: userId, ...profileData });

    if (error) {
        return { ok: false, msg: error.message };
    }
    return { ok: true };
}

// ---------- SESSION ----------
export async function getRemoteSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    return data.session;
}

export async function logoutRemote() {
    await supabase.auth.signOut();
}