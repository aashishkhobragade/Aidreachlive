// ============================================================
// AidReach — Main Application v3.0 (Supabase Edition)
// Screen Flow: Splash → Auth (Register/Login) → Blood Group → Dashboard → Modules
// Auth: Supabase only | Role-aware coordination system
// ============================================================

import { openDB, getSetting, saveSetting } from './db.js';
import { t, setLanguage } from './i18n.js';
import { speak, setVoiceEnabled, stopSpeaking } from './voice.js';
import { signUp, signIn, signInWithGoogle, signOut, getSession, getCurrentUser, onAuthStateChange, getUserRole, ROLES } from './js/auth.js';
import { getUserProfile, updateUserProfile, updateUserLocation } from './services/userService.js';
import { initChatbot, stopChatbot } from './chatbot.js';
import { initRequests, submitHelpRequest, captureLocation } from './js/requests.js';
import { initVolunteers, loadNearbyRequests, loadMyTasks, handleAcceptRequest, handleTaskStatusUpdate } from './js/volunteers.js';
import { initRealtime, stopRealtime, showToast } from './js/notifications.js';
import { initMap, addRequestMarker, addVolunteerMarker, addNGOMarker, addUserLocationMarker, centerMap, updateRequestMarkers } from './js/map.js';
import { getNearbyRequests } from './services/requestService.js';
import { getNearbyVolunteers } from './services/userService.js';

// ─── STATE ─────────────────────────────────────────────────
let currentScreen = 'splash';
let user = { name: 'User', email: '', phone: '', bloodGroup: '', allergies: '', contact: '', role: 'user', id: null };
let supabaseUser = null;
let lang = 'en';
let voiceOn = true;

// ─── SIDEBAR ───────────────────────────────────────────────
function setSidebarVisible(visible) {
    const sb = document.getElementById('desktop-sidebar');
    if (!sb) return;
    sb.style.display = visible ? '' : 'none';
    document.body.classList.toggle('onboarding', !visible);
}

// ─── SCREEN NAVIGATION ──────────────────────────────────────
function showScreen(id) {
    if (currentScreen === 'chatbot' && id !== 'chatbot') stopChatbot();

    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById('screen-' + id);
    if (target) target.classList.add('active');
    currentScreen = id;

    const mainScreens = ['dashboard', 'settings', 'chatbot'];
    const bottomNav = document.getElementById('bottom-nav');
    if (bottomNav) bottomNav.style.display = mainScreens.includes(id) ? 'flex' : 'none';

    document.querySelectorAll('.sidebar-nav-item').forEach(b => b.classList.remove('active'));
    const sbMap = { dashboard: 'sb-dashboard', profile: 'sb-profile', settings: 'sb-settings', chatbot: 'sb-chatbot' };
    if (sbMap[id]) document.getElementById(sbMap[id])?.classList.add('active');

    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelector(`.nav-btn[data-screen="${id}"]`)?.classList.add('active');

    if (id === 'chatbot') {
        const badge = document.getElementById('chatbot-online-badge');
        if (badge) {
            badge.textContent = navigator.onLine ? '● Online' : '● Offline';
            badge.style.color = navigator.onLine ? '#4CAF50' : '#FF7043';
        }
    }
}

// ─── SPLASH ─────────────────────────────────────────────────
async function initSplash() {
    showScreen('splash');
    setSidebarVisible(false);

    setTimeout(async () => {
        await openDB();

        lang = await getSetting('lang', 'en');
        setLanguage(lang);
        voiceOn = await getSetting('voice', true);
        setVoiceEnabled(voiceOn);

        // Check for existing Supabase session
        const session = await getSession();
        if (session) {
            supabaseUser = session.user;
            await loadUserData(session.user);
            if (!user.bloodGroup) {
                showBloodGroupStep();
            } else {
                await showDashboard();
            }
        } else {
            showAuthScreen('register');
        }
    }, 2000);
}

// ─── LOAD USER DATA ─────────────────────────────────────────
async function loadUserData(authUser) {
    const meta = authUser.user_metadata || {};
    user.id = authUser.id;
    user.email = authUser.email;
    user.name = meta.full_name || meta.name || 'User';
    user.phone = meta.phone || '';
    user.role = meta.role || 'user';

    // Try fetching full profile from DB
    if (navigator.onLine) {
        try {
            const profile = await getUserProfile(authUser.id);
            if (profile) {
                user.name = profile.name || user.name;
                user.phone = profile.phone || user.phone;
                user.bloodGroup = profile.blood_group || '';
                user.allergies = profile.allergies || '';
                user.contact = profile.emergency_contact || '';
                user.role = profile.role || user.role;
            }
        } catch (e) { console.warn('[App] Profile fetch failed:', e); }
    }

    // Also try localStorage fallback for offline
    try {
        const saved = localStorage.getItem('aidreach_profile');
        if (saved) {
            const p = JSON.parse(saved);
            user.bloodGroup = user.bloodGroup || p.bloodGroup || '';
            user.allergies = user.allergies || p.allergies || '';
            user.contact = user.contact || p.contact || '';
        }
    } catch (_) { }
}

// ─── AUTH SCREEN ─────────────────────────────────────────────
function showAuthScreen(tab = 'register') {
    setSidebarVisible(false);
    showScreen('auth');
    const panelReg = document.getElementById('panel-register');
    const panelLog = document.getElementById('panel-login');
    if (panelReg) panelReg.style.display = tab === 'register' ? 'flex' : 'none';
    if (panelLog) panelLog.style.display = tab === 'login' ? 'flex' : 'none';
    document.querySelectorAll('.auth-tab').forEach(b => b.classList.remove('active'));
    document.getElementById('tab-' + tab)?.classList.add('active');
}

function showAuthError(type, msg) {
    const el = document.getElementById(type + '-error');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
    setTimeout(() => el.classList.remove('visible'), 5000);
}

function clearAuthError(type) {
    const el = document.getElementById(type + '-error');
    if (el) { el.textContent = ''; el.classList.remove('visible'); }
}

// ─── REGISTER ────────────────────────────────────────────────
async function doRegister() {
    clearAuthError('reg');
    const name = document.getElementById('reg-name')?.value.trim();
    const email = document.getElementById('reg-email')?.value.trim();
    const phone = document.getElementById('reg-phone')?.value.trim();
    const password = document.getElementById('reg-password')?.value.trim();
    const roleEl = document.getElementById('reg-role');
    const role = roleEl?.value || 'user';

    if (!name || !email || !password || password.length < 6) {
        return showAuthError('reg', '⚠️ Fill all fields. Password must be 6+ chars.');
    }

    const btn = document.getElementById('btn-register');
    if (btn) { btn.textContent = '⏳ Registering...'; btn.disabled = true; }

    const result = await signUp({ email, password, name, phone, role });

    if (btn) { btn.textContent = '🚀 Create Account & Enter'; btn.disabled = false; }

    if (!result.ok) return showAuthError('reg', '❌ ' + result.msg);

    supabaseUser = result.user;
    user = { ...user, id: result.user.id, name, email, phone, role, bloodGroup: '', allergies: '', contact: phone };
    showBloodGroupStep();
}

// ─── LOGIN ───────────────────────────────────────────────────
async function doLogin() {
    clearAuthError('login');
    const email = document.getElementById('login-email')?.value.trim();
    const password = document.getElementById('login-password')?.value.trim();

    if (!email || !password) return showAuthError('login', '⚠️ Enter email and password.');

    const btn = document.getElementById('btn-login');
    if (btn) { btn.textContent = '⏳ Signing in...'; btn.disabled = true; }

    const result = await signIn(email, password);

    if (btn) { btn.textContent = '🔓 Login Securely'; btn.disabled = false; }

    if (!result.ok) return showAuthError('login', '❌ ' + result.msg);

    supabaseUser = result.user;
    await loadUserData(result.user);

    if (!user.bloodGroup) {
        showBloodGroupStep();
    } else {
        await showDashboard();
    }
}

// ─── GOOGLE OAUTH LOGIN ───────────────────────────────────────
async function doGoogleLogin() {
    const result = await signInWithGoogle();
    if (!result.ok) showToast('❌ Google Login Failed', result.msg, 'alert');
    // On success, the page redirects to Google — session handled by onAuthStateChange
}

// ─── BLOOD GROUP STEP ─────────────────────────────────────────
function showBloodGroupStep() {
    setSidebarVisible(false);
    showScreen('blood-group');
    speak('Please select your blood group.', lang);
}

async function saveBloodGroup() {
    if (!user.bloodGroup) {
        const errEl = document.getElementById('blood-group-error');
        if (errEl) { errEl.style.display = 'block'; errEl.textContent = '⚠️ Please select a blood group.'; }
        return;
    }

    // Save to DB if online
    if (user.id && navigator.onLine) {
        await updateUserProfile(user.id, { blood_group: user.bloodGroup });
    }

    // Save to localStorage as fallback
    try {
        localStorage.setItem('aidreach_profile', JSON.stringify({ ...user }));
    } catch (_) { }

    showMedicalProfile();
}

// ─── MEDICAL PROFILE (onboarding step 2) ──────────────────────
function showMedicalProfile() {
    setSidebarVisible(false);
    showScreen('profile');
    document.getElementById('prof-avatar').textContent = (user.name || 'U').charAt(0).toUpperCase();
    document.getElementById('prof-name').value = user.name || '';
    document.getElementById('prof-email').value = user.email || '';
    document.getElementById('prof-phone').value = user.phone || '';
    document.getElementById('prof-allergies').value = user.allergies || '';
    document.getElementById('prof-contact').value = user.contact || '';
    highlightBlood(user.bloodGroup, '.blood-btn');
    speak('Please fill in your medical profile.', lang);
}

// ─── DASHBOARD ───────────────────────────────────────────────
async function showDashboard(msg) {
    setSidebarVisible(true);
    showScreen('dashboard');
    document.getElementById('dash-user-name').textContent = user.name || 'User';
    speak(msg || `Welcome, ${user.name}. Select an emergency.`, lang);

    // Initialize coordination features if online
    if (navigator.onLine && user.id) {
        initRequests(user.id);

        // Start Realtime subscriptions
        initRealtime(user.id, handleRealtimeUpdate);

        // Update user location in background
        captureLocation().then(loc => {
            if (loc && user.id) updateUserLocation(user.id, loc.lat, loc.lng);
        });

        // For volunteers, inject the nearby requests panel
        if (user.role === ROLES.VOLUNTEER || user.role === ROLES.ADMIN) {
            initVolunteers(user.id);
            injectVolunteerPanel();
        }
    }
}

// ─── REALTIME UPDATE HANDLER ──────────────────────────────────
function handleRealtimeUpdate(type, payload) {
    if (type === 'new_request' && currentScreen === 'map') {
        // If map is open, add the new marker immediately
        if (payload.latitude) addRequestMarker(payload);
    }
    // Volunteer panel auto-refresh
    if (type === 'new_request' && document.getElementById('volunteer-requests-container')) {
        loadNearbyRequests('volunteer-requests-container');
    }
}

// ─── VOLUNTEER PANEL INJECTION ────────────────────────────────
function injectVolunteerPanel() {
    const dashboard = document.getElementById('screen-dashboard');
    if (!dashboard || document.getElementById('volunteer-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'volunteer-panel';
    panel.style.cssText = 'padding: 0 16px 16px;';
    panel.innerHTML = `
        <div class="section-title" style="margin-top:24px;margin-bottom:12px">NEARBY REQUESTS</div>
        <div id="volunteer-requests-container"></div>
        <div class="section-title" style="margin-top:24px;margin-bottom:12px">MY TASKS</div>
        <div id="my-tasks-container"></div>
    `;

    const navSpacer = dashboard.querySelector('.nav-spacer');
    if (navSpacer) {
        dashboard.insertBefore(panel, navSpacer);
    } else {
        dashboard.appendChild(panel);
    }

    loadNearbyRequests('volunteer-requests-container');
    loadMyTasks('my-tasks-container');
}

// ─── MAP SCREEN ───────────────────────────────────────────────
async function showMapScreen() {
    setSidebarVisible(true);
    showScreen('map');

    const loc = await captureLocation();
    const lat = loc?.lat ?? 20.5937;
    const lng = loc?.lng ?? 78.9629;

    await initMap('map-container', lat, lng);

    if (loc) addUserLocationMarker(lat, lng);

    // Load markers
    const [requests, volunteers] = await Promise.all([
        getNearbyRequests(lat, lng, 50),
        getNearbyVolunteers()
    ]);

    requests.forEach(r => { if (r.latitude) addRequestMarker(r); });
    volunteers.forEach(v => { if (v.latitude) addVolunteerMarker(v); });
}

// ─── SHOW PROFILE (from nav) ──────────────────────────────────
function showProfile() {
    setSidebarVisible(true);
    showScreen('profile');
    document.getElementById('prof-avatar').textContent = (user.name || 'U').charAt(0).toUpperCase();
    document.getElementById('prof-name').value = user.name || '';
    document.getElementById('prof-email').value = user.email || '';
    document.getElementById('prof-phone').value = user.phone || '';
    document.getElementById('prof-allergies').value = user.allergies || '';
    document.getElementById('prof-contact').value = user.contact || '';
    highlightBlood(user.bloodGroup, '.blood-btn');
}

function highlightBlood(blood, selector) {
    document.querySelectorAll(selector).forEach(b => {
        const match = b.dataset.blood === blood;
        b.style.background = match ? 'var(--red-light)' : '';
        b.style.color = match ? '#fff' : '';
    });
}

// ─── SAVE PROFILE ─────────────────────────────────────────────
async function saveProfile() {
    const btn = document.querySelector('[data-action="save-profile"]');
    const orig = btn?.textContent;
    if (btn) { btn.textContent = '⏳ Saving...'; btn.disabled = true; }

    user.name = document.getElementById('prof-name')?.value.trim() || user.name;
    user.phone = document.getElementById('prof-phone')?.value.trim() || '';
    user.allergies = document.getElementById('prof-allergies')?.value.trim() || '';
    user.contact = document.getElementById('prof-contact')?.value.trim() || '';

    // Save to localStorage
    try {
        localStorage.setItem('aidreach_profile', JSON.stringify({
            name: user.name, email: user.email, phone: user.phone,
            bloodGroup: user.bloodGroup, allergies: user.allergies, contact: user.contact
        }));
    } catch (_) { }

    // Save to Supabase if online
    if (user.id && navigator.onLine) {
        const result = await updateUserProfile(user.id, {
            name: user.name, phone: user.phone,
            blood_group: user.bloodGroup,
            allergies: user.allergies,
            emergency_contact: user.contact
        });
        if (!result.ok) console.warn('[App] Remote profile save failed:', result.msg);
    }

    if (btn) { btn.textContent = '✅ Saved!'; setTimeout(() => { btn.textContent = orig; btn.disabled = false; }, 1500); }

    document.getElementById('dash-user-name').textContent = user.name;
    speak('Profile saved.', lang);

    // After onboarding save, go to dashboard
    if (currentScreen === 'profile' && !document.getElementById('volunteer-panel')) {
        setTimeout(() => showDashboard('Profile saved. Let\'s get started!'), 1000);
    }
}

// ─── LOGOUT ───────────────────────────────────────────────────
async function logout() {
    stopRealtime();
    stopSpeaking();
    await signOut();
    supabaseUser = null;
    user = { name: 'User', email: '', phone: '', bloodGroup: '', allergies: '', contact: '', role: 'user', id: null };
    localStorage.removeItem('aidreach_profile');
    showAuthScreen('register');
}

// ═══════════════════════════════════════════════════════════════
// EMERGENCY MODULES (unchanged from original)
// ═══════════════════════════════════════════════════════════════

const bleedSteps = [
    { icon: '🤲', title: 'Apply Direct Pressure', sub: 'Use cloth, clothing or bandage. Press HARD with both hands.' },
    { icon: '⏱️', title: 'Hold for 10–15 Minutes', sub: 'Do NOT lift to check — keep constant firm pressure.' },
    { icon: '🧣', title: 'Elevate the Limb', sub: 'Raise the wound above heart level if possible to slow bleeding.' },
    { icon: '🩹', title: 'Secure with Bandage', sub: 'Wrap firmly but not too tight. Check circulation below bandage.' },
    { icon: '🚑', title: 'Call Emergency Services', sub: 'Dial 108 or local emergency number. Keep pressure until help arrives.' }
];
let bleedIdx = 0;

function initBleeding() { bleedIdx = 0; renderStep('bleed', bleedSteps, bleedIdx); }

const fracSteps = [
    { icon: '🛑', title: 'Do NOT Move', sub: 'Keep the person still. Do not straighten or reposition the injured limb.' },
    { icon: '🧊', title: 'Immobilize the Area', sub: 'Use rolled newspapers, sticks or firm padding as a splint.' },
    { icon: '🧣', title: 'Tie the Splint Gently', sub: 'Use cloth or bandage — not so tight it cuts circulation.' },
    { icon: '🧊', title: 'Apply Ice Pack', sub: 'Wrap ice in cloth and apply for 15–20 minutes to reduce swelling.' },
    { icon: '🚑', title: 'Get Medical Help', sub: 'Dial 108. Do not try to set or straighten the bone yourself.' }
];
let fracIdx = 0;

function initFracture() { fracIdx = 0; renderStep('frac', fracSteps, fracIdx); }

const chokeAdult = [
    { icon: '🗣️', title: 'Are you choking?', sub: 'If cannot speak, cough or breathe — act immediately.' },
    { icon: '👊', title: '5 Back Blows', sub: 'Lean forward. Give 5 firm blows between shoulder blades with heel of hand.' },
    { icon: '✊', title: '5 Abdominal Thrusts (Heimlich)', sub: 'Stand behind, arms around waist, sharp inward-upward thrust below ribcage.' },
    { icon: '🔁', title: 'Repeat Until Clear', sub: 'Alternate 5 back blows + 5 abdominal thrusts until object dislodges.' }
];
const chokeChild = [
    { icon: '🗣️', title: 'Confirm Choking', sub: 'Child cannot cry, cough or breathe properly — act immediately.' },
    { icon: '🤰', title: 'Head-Down Position', sub: 'Hold child face-down on your forearm, head lower than chest.' },
    { icon: '✋', title: '5 Back Blows', sub: 'Give 5 firm back blows with heel of hand between shoulder blades.' },
    { icon: '🤲', title: '5 Chest Thrusts', sub: 'Turn face-up. 2 fingers on center of chest, push inward firmly. Repeat cycle.' }
];
let chokeIdx = 0;
let chokeMode = 'adult';

function initChoking() {
    chokeIdx = 0;
    chokeMode = 'adult';
    document.querySelectorAll('.choking-toggle-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === 'adult'));
    renderStep('choke', chokeAdult, chokeIdx);
}

const burnsSteps = [
    { icon: '💧', title: 'Cool with Water', sub: 'Run cool running water over burn for 10 minutes.', timer: true },
    { icon: '🚫', title: 'Do NOT Use Ice', sub: 'No ice, butter, toothpaste or home remedies — they make it worse.' },
    { icon: '🩹', title: 'Cover Loosely', sub: 'Use a clean non-fluffy dressing or cling film. Do not wrap tightly.' },
    { icon: '🚑', title: 'Seek Medical Help', sub: 'For blisters, large burns or face/hands/genitals — call 108 immediately.' }
];
let burnsIdx = 0, burnsTimer = null, burnsSeconds = 600;

function initBurns() {
    burnsIdx = 0; clearInterval(burnsTimer); burnsTimer = null; burnsSeconds = 600;
    const timeEl = document.getElementById('burns-time');
    if (timeEl) timeEl.textContent = '10:00';
    const timerBtn = document.getElementById('burns-timer-btn');
    if (timerBtn) { timerBtn.textContent = 'START 10-MIN TIMER'; timerBtn.disabled = false; }
    const ring = document.getElementById('burns-ring');
    if (ring) ring.style.strokeDashoffset = '565.48';
    renderStep('burns', burnsSteps, burnsIdx);
}

function startBurnsTimer() {
    if (burnsTimer) {
        clearInterval(burnsTimer); burnsTimer = null;
        document.getElementById('burns-timer-btn').textContent = 'RESUME TIMER'; return;
    }
    document.getElementById('burns-timer-btn').textContent = 'PAUSE TIMER';
    burnsTimer = setInterval(() => {
        burnsSeconds--;
        const m = Math.floor(burnsSeconds / 60).toString().padStart(2, '0');
        const s = (burnsSeconds % 60).toString().padStart(2, '0');
        document.getElementById('burns-time').textContent = `${m}:${s}`;
        const pct = burnsSeconds / 600;
        document.getElementById('burns-ring').style.strokeDashoffset = 565.48 - (565.48 * pct);
        if (burnsSeconds <= 0) {
            clearInterval(burnsTimer); burnsTimer = null;
            document.getElementById('burns-time').textContent = 'DONE';
            document.getElementById('burns-timer-btn').textContent = '✅ Timer Complete';
            document.getElementById('burns-timer-btn').disabled = true;
            speak('Water cooling complete. Proceed to the next step.', lang);
        }
    }, 1000);
}

function renderStep(prefix, steps, idx) {
    const s = steps[idx];
    const numEl = document.getElementById(`${prefix}-step-num`);
    const iconEl = document.getElementById(`${prefix}-step-icon`);
    const titleEl = document.getElementById(`${prefix}-step-title`);
    const subEl = document.getElementById(`${prefix}-step-sub`);
    const dots = document.getElementById(`${prefix}-dots`);
    const prevBtn = document.getElementById(`${prefix}-prev`);
    const nextBtn = document.getElementById(`${prefix}-next`);

    if (numEl) numEl.textContent = `STEP ${idx + 1} OF ${steps.length}`;
    if (iconEl) iconEl.textContent = s.icon;
    if (titleEl) titleEl.textContent = s.title;
    if (subEl) subEl.textContent = s.sub;
    if (dots) {
        dots.innerHTML = '';
        steps.forEach((_, i) => {
            const d = document.createElement('div');
            d.className = 'step-dot' + (i === idx ? ' active' : '');
            dots.appendChild(d);
        });
    }
    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.textContent = idx === steps.length - 1 ? 'Finish ✓' : 'Next →';
    speak(s.title + '. ' + s.sub, lang);
}

function renderBurnsStep(idx) {
    const s = burnsSteps[idx];
    const numEl = document.getElementById('burns-step-num');
    const iconEl = document.getElementById('burns-step-icon');
    const titleEl = document.getElementById('burns-step-title');
    const subEl = document.getElementById('burns-step-sub');
    const dots = document.getElementById('burns-dots');
    const prevBtn = document.getElementById('burns-prev');
    const nextBtn = document.getElementById('burns-next');
    const timerRing = document.querySelector('.burns-timer-ring');
    const timerBtn = document.getElementById('burns-timer-btn');

    if (numEl) numEl.textContent = `STEP ${idx + 1} OF ${burnsSteps.length}`;
    if (iconEl) iconEl.textContent = s.icon;
    if (titleEl) titleEl.textContent = s.title;
    if (subEl) subEl.textContent = s.sub;
    if (timerRing) timerRing.style.display = idx === 0 ? 'block' : 'none';
    if (timerBtn) timerBtn.style.display = idx === 0 ? 'block' : 'none';
    if (dots) {
        dots.innerHTML = '';
        burnsSteps.forEach((_, i) => {
            const d = document.createElement('div');
            d.className = 'step-dot' + (i === idx ? ' active' : '');
            dots.appendChild(d);
        });
    }
    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.textContent = idx === burnsSteps.length - 1 ? 'Finish ✓' : 'Next →';
    speak(s.title + '. ' + s.sub, lang);
}

// CPR
let cprRunning = false, cprInterval = null, cprCount = 0;
const CPR_INTERVAL_MS = 545;

function initCPR() {
    cprRunning = false; clearInterval(cprInterval); cprCount = 0;
    document.getElementById('cpr-counter').textContent = '0';
    document.getElementById('cpr-start-btn').textContent = 'START CPR';
    document.getElementById('cpr-instruction').textContent = 'Push HARD & FAST';
    document.getElementById('cpr-sub').textContent = '2 inches deep · 110 BPM · Center of chest';
}

function toggleCPR() {
    if (cprRunning) {
        clearInterval(cprInterval); cprRunning = false;
        document.getElementById('cpr-start-btn').textContent = 'RESUME CPR';
        document.getElementById('cpr-instruction').textContent = 'Paused';
        stopSpeaking();
    } else {
        cprRunning = true;
        document.getElementById('cpr-start-btn').textContent = 'PAUSE CPR';
        document.getElementById('cpr-instruction').textContent = 'Push HARD & FAST';
        const heart = document.getElementById('cpr-heart');
        cprInterval = setInterval(() => {
            cprCount++;
            document.getElementById('cpr-counter').textContent = cprCount;
            heart.classList.remove('beat'); void heart.offsetWidth; heart.classList.add('beat');
            if (cprCount % 30 === 0) {
                document.getElementById('cpr-instruction').textContent = 'Give 2 Rescue Breaths!';
                document.getElementById('cpr-sub').textContent = 'Tilt head back, lift chin, blow into mouth';
                speak('Give two rescue breaths now!', lang);
                setTimeout(() => {
                    if (cprRunning) {
                        document.getElementById('cpr-instruction').textContent = 'Push HARD & FAST';
                        document.getElementById('cpr-sub').textContent = '2 inches deep · 110 BPM · Center of chest';
                    }
                }, 4000);
            }
        }, CPR_INTERVAL_MS);
    }
}

function stopCPR() {
    clearInterval(cprInterval); cprRunning = false; initCPR();
    speak('CPR stopped.', lang);
}

// Disaster overlay
function showDisaster() { document.getElementById('disaster-overlay')?.classList.add('active'); }
function dismissDisaster() { document.getElementById('disaster-overlay')?.classList.remove('active'); }

// ─── REQUEST HELP FORM ────────────────────────────────────────
function showRequestHelpForm() {
    const modal = document.getElementById('request-help-modal');
    if (modal) { modal.style.display = 'flex'; return; }

    // Create the modal dynamically if not in HTML
    const m = document.createElement('div');
    m.id = 'request-help-modal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.8);display:flex;align-items:center;justify-content:center;padding:20px;';
    m.innerHTML = `
        <div style="background:#181818;border:1px solid rgba(229,57,53,0.3);border-radius:20px;padding:24px;width:100%;max-width:460px;max-height:90vh;overflow-y:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">
                <div style="font-size:18px;font-weight:900;color:#fff">🆘 Request Help</div>
                <button onclick="document.getElementById('request-help-modal').style.display='none'"
                    style="background:none;border:none;color:#757575;font-size:22px;cursor:pointer;">✕</button>
            </div>
            <form id="request-help-form">
                <div class="form-group" style="margin-bottom:14px">
                    <div class="form-label">Emergency Description *</div>
                    <textarea name="req-description" class="form-input" rows="3"
                        placeholder="Describe what happened and what help is needed..."
                        style="resize:none;height:auto;padding:12px;"></textarea>
                </div>
                <div class="form-group" style="margin-bottom:14px">
                    <div class="form-label">Urgency Level</div>
                    <select name="req-urgency" class="form-input" style="appearance:auto;background:#1a1a1a;color:#fff;border:1px solid rgba(255,255,255,0.1);">
                        <option value="critical">🔴 Critical — Life threatening</option>
                        <option value="high">🟠 High — Serious injury</option>
                        <option value="medium" selected>🟡 Medium — Needs help soon</option>
                        <option value="low">🟢 Low — Non-urgent</option>
                    </select>
                </div>
                <div class="form-group" style="margin-bottom:14px">
                    <div class="form-label">Category</div>
                    <select name="req-category" class="form-input" style="appearance:auto;background:#1a1a1a;color:#fff;border:1px solid rgba(255,255,255,0.1);">
                        <option value="medical">🏥 Medical</option>
                        <option value="rescue">🚁 Rescue</option>
                        <option value="food">🍛 Food</option>
                        <option value="shelter">🏠 Shelter</option>
                        <option value="general" selected>📋 General</option>
                    </select>
                </div>
                <div class="form-group" style="margin-bottom:14px">
                    <div class="form-label">People Needing Help</div>
                    <input name="req-people" type="number" min="1" max="500" value="1" class="form-input" />
                </div>
                <div class="form-group" style="margin-bottom:20px">
                    <div class="form-label">Photo (optional)</div>
                    <input name="req-image" type="file" accept="image/*" capture="environment" class="form-input" style="padding:8px;" />
                </div>
                <div style="font-size:12px;color:#757575;margin-bottom:16px;display:flex;align-items:center;gap:8px">
                    📍 Your location will be captured automatically
                </div>
                <button type="button" class="btn-primary" style="width:100%" data-action="submit-request">
                    🚀 Send Help Request
                </button>
            </form>
        </div>
    `;
    document.body.appendChild(m);
}

// ─── GLOBAL CLICK ROUTER ──────────────────────────────────────
document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    switch (action) {

        // Auth
        case 'auth-tab': showAuthScreen(el.dataset.tab); break;
        case 'do-register': await doRegister(); break;
        case 'do-login': await doLogin(); break;
        case 'do-google-login': await doGoogleLogin(); break;
        case 'logout': await logout(); break;

        // Blood group onboarding
        case 'blood-group-select': {
            user.bloodGroup = el.dataset.blood;
            document.querySelectorAll('[data-action="blood-group-select"]').forEach(b => {
                b.style.background = b.dataset.blood === user.bloodGroup ? 'var(--red-light)' : '';
                b.style.color = b.dataset.blood === user.bloodGroup ? '#fff' : '';
            });
            const errEl = document.getElementById('blood-group-error');
            if (errEl) errEl.style.display = 'none';
            break;
        }
        case 'save-blood-group': await saveBloodGroup(); break;

        // Profile
        case 'go-profile': showProfile(); break;
        case 'save-profile': await saveProfile(); break;
        case 'blood-select': {
            user.bloodGroup = el.dataset.blood;
            highlightBlood(user.bloodGroup, '.blood-btn');
            break;
        }

        // Dashboard
        case 'go-dashboard': await showDashboard(); break;
        case 'go-settings': showScreen('settings'); break;
        case 'go-map': await showMapScreen(); break;
        case 'request-help': showRequestHelpForm(); break;

        // Submit aid request
        case 'submit-request': {
            const form = document.getElementById('request-help-form');
            if (!form) break;
            el.textContent = '⏳ Sending...'; el.disabled = true;
            const result = await submitHelpRequest(form);
            el.textContent = '🚀 Send Help Request'; el.disabled = false;
            if (result.ok) {
                document.getElementById('request-help-modal')?.remove();
                if (user.role === ROLES.VOLUNTEER || user.role === ROLES.ADMIN) {
                    loadNearbyRequests('volunteer-requests-container');
                }
            }
            break;
        }

        // Volunteer actions
        case 'volunteer-accept': {
            const requestId = el.dataset.requestId;
            el.textContent = '⏳ Accepting...'; el.disabled = true;
            await handleAcceptRequest(requestId);
            el.textContent = '🙋 Accept Request'; el.disabled = false;
            break;
        }
        case 'task-in-progress': {
            const taskId = el.dataset.taskId;
            const reqId = el.dataset.requestId;
            await handleTaskStatusUpdate(taskId, 'in_progress', reqId);
            loadMyTasks('my-tasks-container');
            break;
        }
        case 'task-complete': {
            const taskId = el.dataset.taskId;
            const reqId = el.dataset.requestId;
            await handleTaskStatusUpdate(taskId, 'completed', reqId);
            loadMyTasks('my-tasks-container');
            break;
        }

        // Settings
        case 'toggle-voice': {
            voiceOn = !voiceOn; setVoiceEnabled(voiceOn);
            await saveSetting('voice', voiceOn);
            const tog = document.getElementById('voice-toggle');
            if (tog) tog.classList.toggle('on', voiceOn);
            break;
        }
        case 'switch-lang': {
            lang = el.dataset.lang; setLanguage(lang);
            await saveSetting('lang', lang);
            document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
            break;
        }

        // Emergency navigation
        case 'go-cpr': initCPR(); showScreen('cpr'); speak('CPR Guide. Press START CPR to begin.', lang); break;
        case 'go-bleeding': initBleeding(); showScreen('bleeding'); break;
        case 'go-burns': initBurns(); showScreen('burns'); break;
        case 'go-fracture': initFracture(); showScreen('fracture'); break;
        case 'go-choking': initChoking(); showScreen('choking'); break;

        case 'go-back': {
            stopCPR(); clearInterval(burnsTimer); burnsTimer = null; stopSpeaking();
            await showDashboard();
            break;
        }

        // CPR
        case 'cpr-toggle': toggleCPR(); break;
        case 'cpr-stop': stopCPR(); break;

        // Bleeding
        case 'bleed-prev': if (bleedIdx > 0) renderStep('bleed', bleedSteps, --bleedIdx); break;
        case 'bleed-next':
            if (bleedIdx < bleedSteps.length - 1) renderStep('bleed', bleedSteps, ++bleedIdx);
            else await showDashboard(); break;

        // Burns
        case 'burns-timer': startBurnsTimer(); break;
        case 'burns-prev': if (burnsIdx > 0) { burnsIdx--; renderBurnsStep(burnsIdx); } break;
        case 'burns-next':
            if (burnsIdx < burnsSteps.length - 1) { burnsIdx++; renderBurnsStep(burnsIdx); }
            else await showDashboard(); break;

        // Fracture
        case 'frac-prev': if (fracIdx > 0) renderStep('frac', fracSteps, --fracIdx); break;
        case 'frac-next':
            if (fracIdx < fracSteps.length - 1) renderStep('frac', fracSteps, ++fracIdx);
            else await showDashboard(); break;

        // Choking
        case 'choke-mode': {
            chokeMode = el.dataset.mode; chokeIdx = 0;
            document.querySelectorAll('.choking-toggle-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === chokeMode));
            renderStep('choke', chokeMode === 'adult' ? chokeAdult : chokeChild, chokeIdx);
            break;
        }
        case 'choke-prev': if (chokeIdx > 0) renderStep('choke', chokeMode === 'adult' ? chokeAdult : chokeChild, --chokeIdx); break;
        case 'choke-next': {
            const steps = chokeMode === 'adult' ? chokeAdult : chokeChild;
            if (chokeIdx < steps.length - 1) renderStep('choke', steps, ++chokeIdx);
            else await showDashboard(); break;
        }

        // Chatbot
        case 'go-chatbot': {
            setSidebarVisible(true); showScreen('chatbot'); initChatbot(); break;
        }

        // Disaster overlay
        case 'show-disaster': showDisaster(); break;
        case 'dismiss-disaster': dismissDisaster(); break;
    }
});

// ─── AUTH STATE CHANGE (handles OAuth redirects) ──────────────
onAuthStateChange(async (event, session) => {
    console.log('[App] Auth state change:', event);
    if (event === 'SIGNED_IN' && session && !supabaseUser) {
        supabaseUser = session.user;
        await loadUserData(session.user);
        if (!user.bloodGroup) {
            showBloodGroupStep();
        } else {
            await showDashboard();
        }
    }
    if (event === 'SIGNED_OUT') {
        supabaseUser = null;
    }
});

// ─── INIT ──────────────────────────────────────────────────────
initSplash();