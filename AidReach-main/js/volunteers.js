// ============================================================
// AidReach — Volunteers Module (UI Logic)
// Displays nearby requests for volunteers, handles task acceptance
// ============================================================

import { getNearbyRequests } from '../services/requestService.js';
import { acceptTask, updateTaskStatus, getVolunteerTasks, getTaskForRequest } from '../services/volunteerService.js';
import { buildRequestCard } from './requests.js';
import { showToast } from './notifications.js';
import { captureLocation } from './requests.js';
import { updateRequestMarkers } from './map.js';

let currentVolunteerId = null;
let nearbyRequests = [];

// ── INIT ──────────────────────────────────────────────────
export function initVolunteers(userId) {
    currentVolunteerId = userId;
}

// ── LOAD NEARBY REQUESTS ──────────────────────────────────
/**
 * Fetch and display nearby aid requests in the volunteer dashboard.
 * @param {string} containerId - ID of the container to render into
 */
export async function loadNearbyRequests(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '<div style="color:#bdbdbd;font-size:14px;padding:20px;text-align:center">📡 Finding nearby requests...</div>';

    const loc = await captureLocation();

    let lat = loc?.lat ?? 20.5937;
    let lng = loc?.lng ?? 78.9629;

    nearbyRequests = await getNearbyRequests(lat, lng);

    if (nearbyRequests.length === 0) {
        container.innerHTML = `
            <div style="text-align:center;padding:40px;color:#757575">
                <div style="font-size:32px;margin-bottom:12px">🎉</div>
                <div style="font-size:16px;font-weight:700;color:#bdbdbd">No open requests nearby</div>
                <div style="font-size:13px;margin-top:8px">Check back soon or expand your search radius</div>
            </div>
        `;
        return;
    }

    // Update map markers if map is initialized
    try { updateRequestMarkers(nearbyRequests); } catch (_) { }

    container.innerHTML = nearbyRequests
        .map(r => buildRequestCard(r, true))
        .join('');

    return nearbyRequests;
}

// ── LOAD MY TASKS ─────────────────────────────────────────
/**
 * Load this volunteer's assigned tasks.
 */
export async function loadMyTasks(containerId) {
    const container = document.getElementById(containerId);
    if (!container || !currentVolunteerId) return;

    container.innerHTML = '<div style="color:#bdbdbd;font-size:14px;padding:20px;text-align:center">📋 Loading your tasks...</div>';

    const tasks = await getVolunteerTasks(currentVolunteerId);

    if (tasks.length === 0) {
        container.innerHTML = `
            <div style="text-align:center;padding:40px;color:#757575">
                <div style="font-size:13px;color:#bdbdbd">You haven't accepted any tasks yet.</div>
            </div>
        `;
        return;
    }

    container.innerHTML = tasks.map(task => {
        const req = task.aid_requests;
        if (!req) return '';
        return `
            <div class="feature-card" style="margin-bottom:12px;padding:16px;">
                <div style="display:flex;justify-content:space-between;margin-bottom:8px">
                    <div style="font-size:15px;font-weight:700;color:#fff">${req.description}</div>
                    <div style="font-size:10px;padding:3px 8px;border-radius:20px;font-weight:700;
                        background:rgba(67,160,71,0.1);border:1px solid #43A047;color:#43A047;white-space:nowrap;margin-left:8px">
                        ${task.status.replace('_', ' ')}
                    </div>
                </div>
                <div style="font-size:12px;color:#757575;margin-bottom:12px">
                    ⚡ ${req.urgency_level} · 📍 ${req.address || 'Location tracked'} · 👥 ${req.people_count} people
                </div>
                ${task.status !== 'completed' ? `
                    <div style="display:flex;gap:8px">
                        ${task.status === 'assigned' ? `
                            <button class="btn-primary" style="flex:1;padding:10px;font-size:13px;"
                                data-action="task-in-progress"
                                data-task-id="${task.id}"
                                data-request-id="${req.id}">
                                🔄 Start Task
                            </button>
                        ` : ''}
                        <button class="btn-primary" style="flex:1;padding:10px;font-size:13px;
                            background:rgba(67,160,71,0.15);border:1px solid #43A047;color:#43A047;"
                            data-action="task-complete"
                            data-task-id="${task.id}"
                            data-request-id="${req.id}">
                            ✔ Mark Complete
                        </button>
                    </div>
                ` : `<div style="font-size:13px;color:#43A047;font-weight:700">✅ Task completed</div>`}
            </div>
        `;
    }).join('');
}

// ── HANDLE ACCEPT ─────────────────────────────────────────
/**
 * Volunteer accepts a request. Called from the click router in app.js.
 */
export async function handleAcceptRequest(requestId) {
    if (!currentVolunteerId) return { ok: false, msg: 'Not logged in as volunteer.' };

    // Check if already accepted
    const existing = await getTaskForRequest(requestId, currentVolunteerId);
    if (existing) {
        showToast('ℹ️ Already Accepted', 'You have already accepted this request.', 'info');
        return { ok: false, msg: 'Already accepted.' };
    }

    const result = await acceptTask(requestId, currentVolunteerId);

    if (result.ok) {
        showToast('✅ Task Accepted', 'You have accepted this aid request. Get there fast!', 'success');
        // Refresh the request list
        await loadNearbyRequests('volunteer-requests-container');
    } else {
        showToast('❌ Error', result.msg, 'alert');
    }

    return result;
}

// ── HANDLE TASK STATUS UPDATE ─────────────────────────────
export async function handleTaskStatusUpdate(taskId, status, requestId) {
    const result = await updateTaskStatus(taskId, status, requestId);
    if (result.ok) {
        const labels = { in_progress: 'In Progress', completed: 'Completed' };
        showToast('✅ Updated', `Task marked as ${labels[status] || status}`, 'success');
    } else {
        showToast('❌ Error', result.msg, 'alert');
    }
    return result;
}
