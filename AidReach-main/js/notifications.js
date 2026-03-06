// ============================================================
// AidReach — Notifications Module (Supabase Realtime)
// Subscribes to database changes and shows in-app toasts
// ============================================================

import { supabase } from './supabaseClient.js';

let channels = [];
let notificationCallback = null;

// ── INIT REALTIME ─────────────────────────────────────────
/**
 * Start all Supabase Realtime subscriptions.
 * @param {string} userId - current user's ID
 * @param {Function} onUpdate - callback(type, payload) for UI updates
 */
export function initRealtime(userId, onUpdate) {
    notificationCallback = onUpdate;

    // 1. Listen for new aid_requests (notify volunteers/admins)
    const requestsChannel = supabase.channel('aid_requests_channel')
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'aid_requests'
        }, (payload) => {
            showToast('🆘 New Aid Request', `${payload.new.description} · ${payload.new.urgency_level?.toUpperCase()}`, 'alert');
            onUpdate?.('new_request', payload.new);
        })
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'aid_requests'
        }, (payload) => {
            onUpdate?.('request_updated', payload.new);
        })
        .subscribe();

    // 2. Listen for task assignments (notify this volunteer)
    const tasksChannel = supabase.channel('tasks_channel')
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'tasks',
            filter: `volunteer_id=eq.${userId}`
        }, (payload) => {
            showToast('✅ Task Assigned', 'You have been assigned a new task.', 'success');
            onUpdate?.('task_assigned', payload.new);
        })
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'tasks',
            filter: `volunteer_id=eq.${userId}`
        }, (payload) => {
            onUpdate?.('task_updated', payload.new);
        })
        .subscribe();

    // 3. Listen for personal notifications
    const notifChannel = supabase.channel('notifications_channel')
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${userId}`
        }, (payload) => {
            showToast(payload.new.title, payload.new.message, payload.new.type || 'info');
            onUpdate?.('notification', payload.new);
        })
        .subscribe();

    channels = [requestsChannel, tasksChannel, notifChannel];
    console.log('[Realtime] Subscriptions active for user:', userId);
}

// ── CLEANUP ───────────────────────────────────────────────
export function stopRealtime() {
    channels.forEach(ch => supabase.removeChannel(ch));
    channels = [];
}

// ── SEND NOTIFICATION ─────────────────────────────────────
/**
 * Insert a notification record for a user (server-side trigger alternative).
 */
export async function sendNotification(userId, { title, message, type = 'info', related_request_id = null }) {
    const { error } = await supabase
        .from('notifications')
        .insert([{ user_id: userId, title, message, type, related_request_id }]);

    return error ? { ok: false, msg: error.message } : { ok: true };
}

// ── GET NOTIFICATIONS ─────────────────────────────────────
export async function getNotifications(userId, limit = 20) {
    const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

    return error ? [] : data;
}

// ── MARK AS READ ──────────────────────────────────────────
export async function markNotificationsRead(userId) {
    await supabase
        .from('notifications')
        .update({ read: true })
        .eq('user_id', userId)
        .eq('read', false);
}

// ── TOAST UI ──────────────────────────────────────────────
let toastTimeout = null;

/**
 * Show a floating toast notification.
 * Uses the existing .voice-toast styles from main.css for consistency.
 */
export function showToast(title, message, type = 'info') {
    // Remove existing toast if any
    const existing = document.getElementById('realtime-toast');
    if (existing) existing.remove();

    const colors = {
        info: '#1E88E5',
        alert: '#E53935',
        success: '#43A047',
        warning: '#FFB300'
    };

    const toast = document.createElement('div');
    toast.id = 'realtime-toast';
    toast.style.cssText = `
        position: fixed;
        top: 20px; left: 50%; transform: translateX(-50%);
        background: #1e1e1e;
        border: 1px solid ${colors[type] || colors.info};
        border-radius: 12px;
        padding: 12px 20px;
        color: #fff;
        font-family: 'Inter', sans-serif;
        font-size: 14px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.5);
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 260px;
        max-width: 90vw;
        animation: slideDown 0.3s ease;
    `;
    toast.innerHTML = `
        <div style="font-weight:700;color:${colors[type]}">${title}</div>
        <div style="font-size:13px;color:#bdbdbd">${message}</div>
    `;

    // Inject animation if not already present
    if (!document.getElementById('toast-style')) {
        const style = document.createElement('style');
        style.id = 'toast-style';
        style.textContent = `@keyframes slideDown { from { opacity:0; top:0 } to { opacity:1; top:20px } }`;
        document.head.appendChild(style);
    }

    document.body.appendChild(toast);

    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.remove(), 5000);
}
