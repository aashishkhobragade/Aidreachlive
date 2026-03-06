// ============================================================
// AidReach — Supabase Client (Singleton)
// All modules import supabase from here to avoid multiple instances
// ============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config/config.js';

// Supabase is loaded via CDN in index.html:
// <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
