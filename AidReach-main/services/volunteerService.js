// ============================================================
// AidReach — Volunteer Service
// Task acceptance, status updates, and volunteer queries
// ============================================================

import { supabase } from '../js/supabaseClient.js';

// ── ACCEPT TASK ───────────────────────────────────────────
/**
 * Volunteer accepts an aid request. Creates a task row and
 * updates the request status to 'accepted'.
 * @param {string} requestId
 * @param {string} volunteerId
 * @returns {Promise<{ok: boolean, task?: Object, msg?: string}>}
 */
export async function acceptTask(requestId, volunteerId) {
    // 1. Insert task
    const { data: task, error: taskError } = await supabase
        .from('tasks')
        .insert([{
            request_id: requestId,
            volunteer_id: volunteerId,
            status: 'assigned'
        }])
        .select()
        .single();

    if (taskError) {
        // Handle unique constraint (already accepted by this volunteer)
        if (taskError.code === '23505') {
            return { ok: false, msg: 'You have already accepted this request.' };
        }
        return { ok: false, msg: taskError.message };
    }

    // 2. Update aid_request status to 'accepted'
    const { error: reqError } = await supabase
        .from('aid_requests')
        .update({ status: 'accepted' })
        .eq('id', requestId)
        .eq('status', 'pending'); // Only update if still pending

    if (reqError) console.warn('[VolunteerService] Request status update failed:', reqError.message);

    return { ok: true, task };
}

// ── UPDATE TASK STATUS ────────────────────────────────────
/**
 * Update the status of a task.
 * Also syncs the related aid_request status.
 * @param {string} taskId
 * @param {'in_progress'|'completed'|'cancelled'} status
 * @param {string} requestId - for syncing aid_request status
 */
export async function updateTaskStatus(taskId, status, requestId = null) {
    const updates = { status };
    if (status === 'completed') updates.completed_at = new Date().toISOString();

    const { error } = await supabase
        .from('tasks')
        .update(updates)
        .eq('id', taskId);

    if (error) return { ok: false, msg: error.message };

    // Sync aid_request status
    if (requestId) {
        const reqStatusMap = {
            in_progress: 'in_progress',
            completed: 'completed',
            cancelled: 'pending' // revert to open
        };
        if (reqStatusMap[status]) {
            await supabase
                .from('aid_requests')
                .update({ status: reqStatusMap[status] })
                .eq('id', requestId);
        }
    }

    return { ok: true };
}

// ── GET VOLUNTEER'S TASKS ─────────────────────────────────
/**
 * Get all tasks assigned to a volunteer with request details.
 */
export async function getVolunteerTasks(volunteerId) {
    const { data, error } = await supabase
        .from('tasks')
        .select(`
            *,
            aid_requests:request_id (
                id, description, urgency_level, latitude, longitude,
                address, image_url, status, category, people_count,
                users:user_id (name, phone)
            )
        `)
        .eq('volunteer_id', volunteerId)
        .order('assigned_at', { ascending: false });

    if (error) return [];
    return data;
}

// ── GET ACTIVE TASK COUNT ─────────────────────────────────
export async function getVolunteerActiveTaskCount(volunteerId) {
    const { count, error } = await supabase
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .eq('volunteer_id', volunteerId)
        .in('status', ['assigned', 'in_progress']);

    if (error) return 0;
    return count;
}

// ── GET TASK FOR REQUEST ──────────────────────────────────
/**
 * Check if a volunteer already has a task for a given request.
 */
export async function getTaskForRequest(requestId, volunteerId) {
    const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('request_id', requestId)
        .eq('volunteer_id', volunteerId)
        .single();

    if (error) return null;
    return data;
}
