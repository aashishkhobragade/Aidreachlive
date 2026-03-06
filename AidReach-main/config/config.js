// ============================================================
// AidReach — Configuration
// ============================================================

// ── Supabase ──────────────────────────────────────────────
export const SUPABASE_URL = 'https://uchklndupngxboccppgp.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVjaGtsbmR1cG5neGJvY2NwcGdwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2OTA3MjksImV4cCI6MjA4ODI2NjcyOX0._b4i1pEzR7Rv_tbJNmDn4Ir-61ZikoW5v7LHR4cueGQ';

// ── Google Maps ───────────────────────────────────────────
// Get your key at: https://console.cloud.google.com/
// Enable: Maps JavaScript API + Geocoding API
export const GOOGLE_MAPS_API_KEY = 'YOUR_GOOGLE_MAPS_API_KEY';

// ── Google Gemini ──────────────────────────────────────────
// Get your key at: https://aistudio.google.com/app/apikey
export const GEMINI_API_KEY = 'YOUR_GEMINI_API_KEY';

// ── App Configuration ──────────────────────────────────────
export const APP_CONFIG = {
    version: '3.0',
    name: 'AidReach',
    // Radius in km for fetching nearby aid requests
    nearbyRadiusKm: 25,
    // Supabase Storage bucket names
    buckets: {
        requestImages: 'request-images',
        orgDocuments: 'org-documents'
    }
};
