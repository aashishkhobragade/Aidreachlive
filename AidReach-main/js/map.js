// ============================================================
// AidReach — Google Maps Module
// Renders an interactive map with aid request, volunteer,
// and NGO markers that update via Supabase Realtime.
// ============================================================

import { GOOGLE_MAPS_API_KEY } from '../config/config.js';

let map = null;
let markers = [];
let mapInitialized = false;

// ── LOAD MAPS API ─────────────────────────────────────────
/**
 * Dynamically load the Google Maps JS API if not already loaded.
 */
function loadMapsAPI() {
    return new Promise((resolve, reject) => {
        if (window.google?.maps) { resolve(); return; }

        if (GOOGLE_MAPS_API_KEY === 'YOUR_GOOGLE_MAPS_API_KEY') {
            reject(new Error('Google Maps API key not configured. Add your key to config/config.js'));
            return;
        }

        const script = document.createElement('script');
        script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places`;
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Failed to load Google Maps API'));
        document.head.appendChild(script);
    });
}

// ── INIT MAP ──────────────────────────────────────────────
/**
 * Initialize the Google Map inside the given container element.
 * @param {string} containerId - ID of the div to render the map in
 * @param {number} lat - center latitude (user's location or default)
 * @param {number} lng - center longitude
 * @returns {Promise<google.maps.Map|null>}
 */
export async function initMap(containerId, lat = 20.5937, lng = 78.9629) {
    const container = document.getElementById(containerId);
    if (!container) return null;

    // Show loading state
    container.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#bdbdbd;font-size:14px;font-family:Inter,sans-serif;">🗺️ Loading map...</div>`;

    try {
        await loadMapsAPI();
    } catch (err) {
        container.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;color:#E53935;font-size:14px;font-family:Inter,sans-serif;padding:16px;text-align:center;">⚠️ ${err.message}</div>`;
        return null;
    }

    map = new window.google.maps.Map(container, {
        center: { lat, lng },
        zoom: 12,
        mapTypeId: 'roadmap',
        styles: DARK_MAP_STYLE,
        disableDefaultUI: false,
        zoomControl: true,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true
    });

    mapInitialized = true;
    return map;
}

// ── ADD REQUEST MARKER ────────────────────────────────────
/**
 * Add a red marker for an aid request.
 */
export function addRequestMarker(request) {
    if (!mapInitialized || !map) return;

    const urgencyColors = {
        critical: '#E53935', high: '#FF5722', medium: '#FF9800', low: '#4CAF50'
    };
    const color = urgencyColors[request.urgency_level] || '#E53935';

    const marker = new window.google.maps.Marker({
        position: { lat: request.latitude, lng: request.longitude },
        map,
        title: request.description,
        icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            fillColor: color,
            fillOpacity: 0.9,
            strokeColor: '#fff',
            strokeWeight: 2,
            scale: 10
        }
    });

    const infoWindow = new window.google.maps.InfoWindow({
        content: `
            <div style="font-family:Inter,sans-serif;color:#111;max-width:200px;">
                <div style="font-weight:700;margin-bottom:4px">${request.category?.toUpperCase() || 'HELP NEEDED'}</div>
                <div style="font-size:13px;margin-bottom:6px">${request.description}</div>
                <div style="font-size:11px;color:#E53935;font-weight:700">⚡ ${request.urgency_level?.toUpperCase()}</div>
                ${request.users?.name ? `<div style="font-size:11px;color:#555;margin-top:4px">By: ${request.users.name}</div>` : ''}
            </div>
        `
    });

    marker.addListener('click', () => infoWindow.open(map, marker));
    markers.push({ marker, id: request.id, type: 'request' });
    return marker;
}

// ── ADD VOLUNTEER MARKER ──────────────────────────────────
export function addVolunteerMarker(volunteer) {
    if (!mapInitialized || !map || !volunteer.latitude) return;

    const marker = new window.google.maps.Marker({
        position: { lat: volunteer.latitude, lng: volunteer.longitude },
        map,
        title: volunteer.name,
        icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            fillColor: '#1E88E5',
            fillOpacity: 0.9,
            strokeColor: '#fff',
            strokeWeight: 2,
            scale: 8
        }
    });

    const infoWindow = new window.google.maps.InfoWindow({
        content: `<div style="font-family:Inter,sans-serif"><strong>🙋 ${volunteer.name}</strong><br><small>Volunteer</small></div>`
    });
    marker.addListener('click', () => infoWindow.open(map, marker));
    markers.push({ marker, id: volunteer.id, type: 'volunteer' });
    return marker;
}

// ── ADD NGO MARKER ────────────────────────────────────────
export function addNGOMarker(org) {
    if (!mapInitialized || !map || !org.latitude) return;

    const marker = new window.google.maps.Marker({
        position: { lat: org.latitude, lng: org.longitude },
        map,
        title: org.name,
        icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            fillColor: '#43A047',
            fillOpacity: 0.9,
            strokeColor: '#fff',
            strokeWeight: 2,
            scale: 9
        }
    });

    const infoWindow = new window.google.maps.InfoWindow({
        content: `<div style="font-family:Inter,sans-serif"><strong>🏢 ${org.name}</strong><br><small>${org.verified ? '✅ Verified NGO' : 'Organization'}</small></div>`
    });
    marker.addListener('click', () => infoWindow.open(map, marker));
    markers.push({ marker, id: org.id, type: 'ngo' });
    return marker;
}

// ── UPDATE ALL MARKERS ────────────────────────────────────
export function updateRequestMarkers(requests) {
    // Remove old request markers
    markers = markers.filter(m => {
        if (m.type === 'request') { m.marker.setMap(null); return false; }
        return true;
    });
    // Add fresh ones
    requests.forEach(r => { if (r.latitude) addRequestMarker(r); });
}

// ── CENTER MAP ────────────────────────────────────────────
export function centerMap(lat, lng, zoom = 13) {
    if (!map) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
}

// ── ADD USER LOCATION MARKER ──────────────────────────────
export function addUserLocationMarker(lat, lng) {
    if (!mapInitialized || !map) return;
    new window.google.maps.Marker({
        position: { lat, lng },
        map,
        title: 'Your Location',
        icon: {
            path: window.google.maps.SymbolPath.CIRCLE,
            fillColor: '#fff',
            fillOpacity: 1,
            strokeColor: '#1E88E5',
            strokeWeight: 3,
            scale: 7
        }
    });
}

// ── CLEAR MARKERS ─────────────────────────────────────────
export function clearAllMarkers() {
    markers.forEach(m => m.marker.setMap(null));
    markers = [];
}

// ── IS INITIALIZED ────────────────────────────────────────
export function isMapInitialized() { return mapInitialized; }

// ── DARK MAP STYLE ────────────────────────────────────────
const DARK_MAP_STYLE = [
    { elementType: 'geometry', stylers: [{ color: '#1a1a2e' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#1a1a2e' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a9a' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#30305a' }] },
    { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#212a37' }] },
    { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca5b3' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3a6a' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0d1d2e' }] },
    { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#515c6d' }] },
    { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#1e273e' }] },
    { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6b6b8a' }] },
    { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#3f4d5c' }] }
];
