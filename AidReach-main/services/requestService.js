// ============================================================
// AidReach — Request Service
// CRUD for public.aid_requests + Supabase Storage image upload
// ============================================================

import { supabase } from '../js/supabaseClient.js';
import { APP_CONFIG } from '../config/config.js';

// ── CREATE REQUEST ────────────────────────────────────────
/**
 * Create a new aid request. Optionally uploads an image first.
 * @param {string} userId - auth user ID
 * @param {Object} requestData - { description, urgency_level, latitude, longitude, address, people_count, category }
 * @param {File|null} imageFile - optional image file to upload
 * @returns {Promise<{ok: boolean, request?: Object, msg?: string}>}
 */
export async function createRequest(userId, requestData, imageFile = null) {
    let image_url = null;

    // Upload image if provided
    if (imageFile) {
        const uploadResult = await uploadRequestImage(userId, imageFile);
        if (uploadResult.ok) {
            image_url = uploadResult.url;
        } else {
            console.warn('[RequestService] Image upload failed:', uploadResult.msg);
        }
    }

    const payload = {
        user_id: userId,
        description: requestData.description,
        urgency_level: requestData.urgency_level || 'medium',
        latitude: requestData.latitude || null,
        longitude: requestData.longitude || null,
        address: requestData.address || null,
        image_url,
        status: 'pending',
        people_count: requestData.people_count || 1,
        category: requestData.category || 'general'
    };

    const { data, error } = await supabase
        .from('aid_requests')
        .insert([payload])
        .select()
        .single();

    if (error) return { ok: false, msg: error.message };
    return { ok: true, request: data };
}

// ── UPLOAD IMAGE ──────────────────────────────────────────
/**
 * Upload a request image to Supabase Storage.
 * @returns {Promise<{ok: boolean, url?: string, msg?: string}>}
 */
export async function uploadRequestImage(userId, file) {
    const ext = file.name.split('.').pop();
    const fileName = `${userId}/${Date.now()}.${ext}`;
    const bucket = APP_CONFIG.buckets.requestImages;

    const { error } = await supabase.storage
        .from(bucket)
        .upload(fileName, file, { cacheControl: '3600', upsert: false });

    if (error) return { ok: false, msg: error.message };

    const { data: urlData } = supabase.storage
        .from(bucket)
        .getPublicUrl(fileName);

    return { ok: true, url: urlData.publicUrl };
}

// ── GET ALL REQUESTS ──────────────────────────────────────
/**
 * Fetch aid requests with optional filters.
 * @param {Object} filters - { status, urgency_level, limit }
 */
export async function getRequests({ status, urgency_level, limit = 50 } = {}) {
    let query = supabase
        .from('aid_requests')
        .select(`
            *,
            users:user_id (name, phone)
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

    if (status) query = query.eq('status', status);
    if (urgency_level) query = query.eq('urgency_level', urgency_level);

    const { data, error } = await query;
    if (error) return [];
    return data;
}

// ── GET NEARBY REQUESTS ───────────────────────────────────
/**
 * Fetch open requests within a radius (km) using client-side haversine.
 * @param {number} lat - user latitude
 * @param {number} lng - user longitude
 * @param {number} radiusKm - search radius in km
 */
export async function getNearbyRequests(lat, lng, radiusKm = APP_CONFIG.nearbyRadiusKm) {
    const { data, error } = await supabase
        .from('aid_requests')
        .select(`*, users:user_id (name, phone)`)
        .in('status', ['pending', 'accepted'])
        .not('latitude', 'is', null)
        .order('created_at', { ascending: false });

    if (error) return [];

    // Client-side haversine distance filter
    return data.filter(req => {
        const dist = haversineKm(lat, lng, req.latitude, req.longitude);
        req._distanceKm = dist;
        return dist <= radiusKm;
    }).sort((a, b) => {
        // Sort by urgency first, then distance
        const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
        const uDiff = urgencyOrder[a.urgency_level] - urgencyOrder[b.urgency_level];
        return uDiff !== 0 ? uDiff : a._distanceKm - b._distanceKm;
    });
}

// ── GET USER'S OWN REQUESTS ───────────────────────────────
export async function getUserRequests(userId) {
    const { data, error } = await supabase
        .from('aid_requests')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

    if (error) return [];
    return data;
}

// ── UPDATE STATUS ─────────────────────────────────────────
export async function updateRequestStatus(requestId, status) {
    const { error } = await supabase
        .from('aid_requests')
        .update({ status })
        .eq('id', requestId);

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── DELETE REQUEST ────────────────────────────────────────
export async function deleteRequest(requestId) {
    const { error } = await supabase
        .from('aid_requests')
        .delete()
        .eq('id', requestId);

    if (error) return { ok: false, msg: error.message };
    return { ok: true };
}

// ── HAVERSINE HELPER ──────────────────────────────────────
function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function toRad(deg) { return deg * Math.PI / 180; }
