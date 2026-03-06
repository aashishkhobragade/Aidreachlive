// ============================================================
// AidReach — Aid Requests Module (UI Logic)
// Handles the "Request Help" form: location capture +
// image upload + Supabase insert + realtime trigger
// ============================================================

import { createRequest } from '../services/requestService.js';
import { showToast } from './notifications.js';

let currentUserId = null;
let userLocation = { lat: null, lng: null };

// ── INIT ──────────────────────────────────────────────────
export function initRequests(userId) {
    currentUserId = userId;
}

// ── CAPTURE LOCATION ──────────────────────────────────────
/**
 * Get browser geolocation. Returns { lat, lng } or null.
 */
export async function captureLocation() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) { resolve(null); return; }
        navigator.geolocation.getCurrentPosition(
            pos => {
                userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                resolve(userLocation);
            },
            () => resolve(null),
            { timeout: 8000, maximumAge: 60000 }
        );
    });
}

// ── SUBMIT REQUEST FORM ────────────────────────────────────
/**
 * Handle the request help form submission.
 * Called from app.js when user submits the request form.
 * @param {HTMLFormElement} form
 * @returns {Promise<{ok: boolean, request?: Object, msg?: string}>}
 */
export async function submitHelpRequest(form) {
    if (!currentUserId) return { ok: false, msg: 'Not logged in.' };

    const description = form.querySelector('[name="req-description"]')?.value?.trim();
    const urgency_level = form.querySelector('[name="req-urgency"]')?.value || 'medium';
    const category = form.querySelector('[name="req-category"]')?.value || 'general';
    const people_count = parseInt(form.querySelector('[name="req-people"]')?.value || '1', 10);
    const imageInput = form.querySelector('[name="req-image"]');
    const imageFile = imageInput?.files?.[0] || null;

    if (!description) return { ok: false, msg: 'Please describe the emergency.' };

    // Capture location
    const loc = await captureLocation();

    const requestData = {
        description,
        urgency_level,
        category,
        people_count,
        latitude: loc?.lat || null,
        longitude: loc?.lng || null
    };

    const result = await createRequest(currentUserId, requestData, imageFile);

    if (result.ok) {
        showToast('✅ Request Sent', 'Help is on the way. Volunteers have been notified.', 'success');
    }

    return result;
}

// ── BUILD REQUEST CARD HTML ───────────────────────────────
/**
 * Generate an HTML card for an aid request.
 * Uses existing CSS card patterns from main.css.
 */
export function buildRequestCard(request, isVolunteer = false) {
    const urgencyColors = {
        critical: '#E53935', high: '#FF5722', medium: '#FF9800', low: '#4CAF50'
    };
    const statusLabels = {
        pending: '⏳ Pending', accepted: '✅ Accepted',
        in_progress: '🔄 In Progress', completed: '✔ Completed'
    };
    const color = urgencyColors[request.urgency_level] || '#E53935';
    const dist = request._distanceKm ? `${request._distanceKm.toFixed(1)} km away` : '';
    const imgHtml = request.image_url
        ? `<img src="${request.image_url}" style="width:100%;height:120px;object-fit:cover;border-radius:8px;margin-bottom:8px;" alt="Request image" />`
        : '';

    return `
        <div class="feature-card" style="margin-bottom:12px;padding:16px;" data-request-id="${request.id}">
            ${imgHtml}
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
                <div>
                    <div style="font-size:11px;font-weight:700;color:${color};letter-spacing:1px;text-transform:uppercase;margin-bottom:4px">
                        ⚡ ${request.urgency_level} · ${request.category}
                    </div>
                    <div style="font-size:15px;font-weight:700;color:#fff">${request.description}</div>
                </div>
                <div style="font-size:10px;font-weight:700;background:rgba(229,57,53,0.1);border:1px solid rgba(229,57,53,0.3);color:${color};padding:3px 8px;border-radius:20px;white-space:nowrap;flex-shrink:0;margin-left:8px">
                    ${statusLabels[request.status] || request.status}
                </div>
            </div>
            <div style="font-size:12px;color:#757575;margin-bottom:12px">
                ${dist ? `📍 ${dist} · ` : ''}👥 ${request.people_count || 1} people · ${formatTime(request.created_at)}
                ${request.users?.name ? `<br>👤 ${request.users.name}${request.users?.phone ? ` · 📞 ${request.users.phone}` : ''}` : ''}
            </div>
            ${isVolunteer && request.status === 'pending' ? `
                <button class="btn-primary" style="width:100%;padding:10px;"
                    data-action="volunteer-accept" data-request-id="${request.id}"
                    data-urgency="${request.urgency_level}">
                    🙋 Accept Request
                </button>
            ` : ''}
            ${isVolunteer && (request.status === 'accepted' || request.status === 'in_progress') ? `
                <div style="display:flex;gap:8px">
                    <button class="btn-primary" style="flex:1;padding:10px;font-size:13px;"
                        data-action="task-in-progress" data-request-id="${request.id}">
                        🔄 Mark In Progress
                    </button>
                    <button class="btn-primary" style="flex:1;padding:10px;font-size:13px;background:rgba(67,160,71,0.15);border:1px solid #43A047;color:#43A047;"
                        data-action="task-complete" data-request-id="${request.id}">
                        ✔ Complete
                    </button>
                </div>
            ` : ''}
        </div>
    `;
}

// ── FORMAT RELATIVE TIME ──────────────────────────────────
function formatTime(iso) {
    const diff = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (diff < 1) return 'just now';
    if (diff < 60) return `${diff}m ago`;
    if (diff < 1440) return `${Math.round(diff / 60)}h ago`;
    return `${Math.round(diff / 1440)}d ago`;
}

// ── URGENCY BADGE COLOR ───────────────────────────────────
export function urgencyColor(level) {
    return { critical: '#E53935', high: '#FF5722', medium: '#FF9800', low: '#4CAF50' }[level] || '#E53935';
}
