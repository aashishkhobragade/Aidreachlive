# AidReach v3.0 — Deployment Guide

## Step 1: Supabase — Run Database Schema

1. Open [Supabase Dashboard](https://app.supabase.com) → Your Project
2. Go to **SQL Editor** → **New Query**
3. Copy and paste the contents of `sql/schema.sql` → click **Run**
4. Paste and run `sql/rls_policies.sql`

---

## Step 2: Supabase — Create Storage Buckets

1. Go to **Storage** in the Supabase sidebar
2. Click **New Bucket** → name it `request-images` → check **Public** → Save
3. Click **New Bucket** → name it `org-documents` → leave Public **unchecked** → Save

**Storage Policies** (set via Supabase Dashboard → Storage → Policies):

### `request-images` bucket policies:
- **SELECT**: `true` (public read)
- **INSERT**: `auth.role() = 'authenticated'`
- **DELETE**: `auth.uid()::text = (storage.foldername(name))[1]`

### `org-documents` bucket policies:
- **SELECT**: `auth.uid()::text = (storage.foldername(name))[1]`
- **INSERT**: `auth.role() = 'authenticated'`

---

## Step 3: Supabase — Enable Google OAuth (optional)

1. Go to **Authentication** → **Providers**
2. Enable **Google**
3. Enter your Google OAuth Client ID and Secret
4. Set Authorized redirect URL to: `https://uchklndupngxboccppgp.supabase.co/auth/v1/callback`

---

## Step 4: Configure API Keys

Open `config/config.js`:

```js
// Replace with your actual Google Maps API key
export const GOOGLE_MAPS_API_KEY = 'AIza...YOUR_KEY_HERE';

// Replace with your Gemini API key (for chatbot)
export const GEMINI_API_KEY = 'AIza...YOUR_KEY_HERE';
```

**Getting a Google Maps API Key:**
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project → Enable **Maps JavaScript API**
3. Create credentials → **API Key**
4. Restrict key to your domain for production

**Getting a Gemini Key:**
1. Go to [AI Studio](https://aistudio.google.com/app/apikey)
2. Create API Key → copy it

> ⚠️ The app works without Google Maps — the Map screen will show a helpful error message.

---

## Step 5: Run Locally

```bash
# Option 1: VS Code Live Server (recommended)
# Install the "Live Server" extension → Right-click index.html → Open with Live Server
# URL: http://127.0.0.1:5500/AidReach-main/index.html

# Option 2: Python
python -m http.server 5500
# URL: http://localhost:5500

# Option 3: npx serve
npx serve . -p 5500
```

> ⚠️ Must be served via HTTP (not file://) for Service Worker and Supabase to work.

---

## Step 6: Enable Supabase Realtime

1. Go to **Database** → **Replication** in Supabase
2. Make sure `aid_requests`, `notifications`, and `tasks` tables are enabled for publication
3. If not, re-run this in SQL Editor:
```sql
ALTER PUBLICATION supabase_realtime ADD TABLE public.aid_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.tasks;
```

---

## Step 7: Test the Full Flow

### Auth Test
1. Open app → Register with name/email/phone/password
2. Select blood group → fill medical profile → dashboard loads
3. Open **Supabase Dashboard** → **Authentication** → **Users** — your user appears
4. Open **Table Editor** → `users` table — profile row exists

### Aid Request Test
1. Click **🆘 Request Help** on dashboard
2. Fill form → click **Send Help Request**
3. Check `aid_requests` table in Supabase — row appears
4. Image (if uploaded) appears in Storage → `request-images` bucket

### Volunteer Flow Test
1. Register second account with **Role: Volunteer**
2. Dashboard shows **Nearby Requests** panel with the request from step above
3. Click **🙋 Accept Request** → `tasks` table gets a new row

### Realtime Test
1. Open two browser tabs — both logged in
2. Tab 1: Submit a request
3. Tab 2: Should show a toast notification without refresh

### Offline Test
1. DevTools → Network → Throttling → **Offline**
2. Navigate through CPR/Bleeding/Burns screens — all work
3. Dashboard loads with cached profile

---

## Project Structure (Final)

```
AidReach-main/
├── index.html              # App (unchanged UI)
├── landing.html            # Marketing page (unchanged)
├── main.css                # Styles (unchanged)
├── app.js                  # Main app (updated with all integrations)
├── chatbot.js              # AI chatbot (unchanged)
├── db.js                   # IndexedDB (unchanged)
├── voice.js                # Voice guidance (unchanged)
├── i18n.js                 # Translations (unchanged)
├── manifest.json           # PWA manifest
├── service-worker.js       # Updated with new paths
├── icon-192.png
├── icon-512.png
│
├── config/
│   └── config.js           # ← PUT YOUR API KEYS HERE
│
├── js/
│   ├── supabaseClient.js   # Supabase singleton
│   ├── auth.js             # Full auth module
│   ├── requests.js         # Aid request UI
│   ├── volunteers.js       # Volunteer UI
│   ├── notifications.js    # Realtime + toasts
│   └── map.js              # Google Maps
│
├── services/
│   ├── userService.js      # User CRUD
│   ├── requestService.js   # Aid request CRUD
│   └── volunteerService.js # Task CRUD
│
└── sql/
    ├── schema.sql          # ← Run this in Supabase first
    └── rls_policies.sql    # ← Run this second
```
