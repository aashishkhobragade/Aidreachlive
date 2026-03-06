// ============================================================
// AidReach — AI Emergency Chatbot v1.0
// Voice input (Web Speech API) + Photo upload (Gemini Vision)
// + Offline keyword fallback
// ============================================================

import { GEMINI_API_KEY } from './config.js';

// ─── STATE ────────────────────────────────────────────────
let isListening = false;
let recognition = null;
let pendingImageBase64 = null;
let pendingImageMime = null;
let chatHistory = [];

// ─── SYSTEM PROMPT ────────────────────────────────────────
const SYSTEM_PROMPT = `You are AidBot, an emergency first-aid AI assistant built into AidReach, a life-saving app used in disasters and rural areas.  
Your job: Give clear, calm, step-by-step first-aid instructions for ANY emergency — bleeding, burns, CPR, fractures, choking, snake bites, allergic reactions, seizures, drowning, poisoning, and more.  
If someone uploads a photo of an injury, analyze it carefully and provide specific first-aid guidance.  
Rules:
- Always start with the most urgent action (e.g., "FIRST: Call emergency services / 108").
- Use numbered steps, plain language, no medical jargon.
- Keep responses concise but complete — people are in a crisis.
- If you see an image of an injury, describe what you observe and give tailored first-aid.
- End every response with: "⚠️ Call 108 (India) or your local emergency number if the situation is serious."
- Never refuse to help with a first-aid question.`;

// ─── OFFLINE KEYWORD FALLBACK ────────────────────────────
const offlineFallback = [
    {
        keywords: ['bleed', 'blood', 'wound', 'cut'],
        response: `🩸 **Bleeding Control:**\n1. Apply firm direct pressure with a clean cloth.\n2. Hold for 10–15 minutes without lifting.\n3. Raise the limb above heart level.\n4. Tie a firm bandage — not too tight.\n5. ⚠️ Call 108 if bleeding doesn't stop.`
    },
    {
        keywords: ['burn', 'fire', 'hot', 'scald'],
        response: `🔥 **Burns Treatment:**\n1. Run cool water over the burn for 10 minutes.\n2. Do NOT use ice, butter, or toothpaste.\n3. Cover loosely with a clean cloth.\n4. Do not pop blisters.\n5. ⚠️ Call 108 for large or deep burns.`
    },
    {
        keywords: ['cpr', 'heart', 'unconscious', 'not breathing', 'cardiac'],
        response: `❤️ **CPR Steps:**\n1. Check for response — shake shoulders and shout.\n2. Call 108 immediately.\n3. Place heel of hand on center of chest.\n4. Push hard and fast 30 times (2 inches deep, 110 BPM).\n5. Give 2 rescue breaths.\n6. Repeat until help arrives.\n⚠️ Call 108 immediately!`
    },
    {
        keywords: ['chok', 'choke', 'airway', 'heimlich', 'can\'t breathe'],
        response: `😮‍💨 **Choking Relief (Adult):**\n1. If they can cough — encourage coughing.\n2. Give 5 firm back blows between shoulder blades.\n3. Give 5 abdominal thrusts (Heimlich maneuver).\n4. Alternate until object dislodges.\n⚠️ Call 108 if unconscious.`
    },
    {
        keywords: ['fracture', 'broken', 'bone', 'break'],
        response: `🦴 **Fracture Care:**\n1. Do NOT move the injured limb.\n2. Immobilize with a splint (newspaper, stick).\n3. Tie loosely — do NOT cut off circulation.\n4. Apply ice wrapped in cloth for 15–20 mins.\n5. ⚠️ Call 108 — do not try to set the bone yourself.`
    },
    {
        keywords: ['snake', 'bite', 'venom', 'poison'],
        response: `🐍 **Snake Bite:**\n1. Keep the person CALM and still.\n2. Immobilize the bitten limb at heart level.\n3. Remove jewelry/tight clothing near the bite.\n4. Do NOT cut, suck, or apply tourniquet.\n5. ⚠️ Call 108 IMMEDIATELY — this is life-threatening.`
    },
    {
        keywords: ['seiz', 'convuls', 'fit', 'epilep'],
        response: `⚡ **Seizure Response:**\n1. Clear the area of hard objects.\n2. Place something soft under their head.\n3. Turn them on their side (recovery position).\n4. Do NOT hold them down or put anything in their mouth.\n5. Time the seizure — if over 5 minutes, call 108.\n⚠️ Call 108 if first seizure or doesn't stop.`
    },
    {
        keywords: ['drown', 'water', 'submerged'],
        response: `🌊 **Drowning Response:**\n1. Get them OUT of the water safely.\n2. Call 108 immediately.\n3. If not breathing — start CPR (30 compressions, 2 breaths).\n4. Keep them warm — drowning victims get hypothermia.\n⚠️ Call 108 immediately!`
    },
    {
        keywords: ['allerg', 'anaphyl', 'swell', 'sting', 'bee'],
        response: `🐝 **Allergic Reaction / Anaphylaxis:**\n1. Use EpiPen if available (outer thigh).\n2. Call 108 IMMEDIATELY.\n3. Lay them flat, legs elevated (unless difficulty breathing).\n4. If breathing difficulty → half-sitting position.\n5. Be ready to start CPR.\n⚠️ Anaphylaxis is life-threatening — act fast!`
    }
];

function offlineResponse(query) {
    const q = query.toLowerCase();
    for (const item of offlineFallback) {
        if (item.keywords.some(kw => q.includes(kw))) {
            return item.response + '\n\n_⚡ Offline mode — limited to built-in first-aid database._';
        }
    }
    return `🆘 I'm in offline mode and couldn't match a specific emergency.\n\nFor general first-aid:\n1. Ensure the scene is safe.\n2. Call 108 (India emergency).\n3. Keep the person calm and still.\n4. Apply pressure to any bleeding wounds.\n\n_⚡ Offline mode — connect to internet for full AI guidance._`;
}

// ─── GEMINI API CALL ──────────────────────────────────────
async function callGemini(text, imageBase64, imageMime) {
    if (!GEMINI_API_KEY || GEMINI_API_KEY === 'YOUR_GEMINI_API_KEY') {
        return offlineResponse(text);
    }

    const parts = [];

    // Add image if present
    if (imageBase64 && imageMime) {
        parts.push({
            inlineData: {
                mimeType: imageMime,
                data: imageBase64
            }
        });
    }

    // Add text
    parts.push({ text: text || 'Please analyze this injury photo and provide first-aid instructions.' });

    const body = {
        contents: [
            {
                role: 'user',
                parts: [{ text: SYSTEM_PROMPT }]
            },
            {
                role: 'model',
                parts: [{ text: 'Understood. I am AidBot, ready to provide emergency first-aid guidance. How can I help?' }]
            },
            {
                role: 'user',
                parts: parts
            }
        ],
        generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 800,
        }
    };

    const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${GEMINI_API_KEY}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }
    );

    if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error?.message || `API error ${resp.status}`);
    }

    const data = await resp.json();
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from AI.';
}

// ─── CHAT RENDERING ───────────────────────────────────────
function addMessage(role, content, imgSrc) {
    const area = document.getElementById('chatbot-messages');
    if (!area) return;

    const wrapper = document.createElement('div');
    wrapper.className = `chat-msg chat-msg-${role}`;

    if (imgSrc) {
        const img = document.createElement('img');
        img.src = imgSrc;
        img.className = 'chat-img-preview';
        img.alt = 'Uploaded injury photo';
        wrapper.appendChild(img);
    }

    if (content) {
        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble';
        // Convert markdown-like bold (**text**) and newlines to HTML
        bubble.innerHTML = content
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>');
        wrapper.appendChild(bubble);
    }

    area.appendChild(wrapper);
    area.scrollTop = area.scrollHeight;

    chatHistory.push({ role, content });
    return wrapper;
}

function addTypingIndicator() {
    const area = document.getElementById('chatbot-messages');
    if (!area) return null;

    const wrapper = document.createElement('div');
    wrapper.className = 'chat-msg chat-msg-bot';
    wrapper.id = 'chat-typing-indicator';
    wrapper.innerHTML = `<div class="chat-bubble chat-typing"><span></span><span></span><span></span></div>`;
    area.appendChild(wrapper);
    area.scrollTop = area.scrollHeight;
    return wrapper;
}

function removeTypingIndicator() {
    document.getElementById('chat-typing-indicator')?.remove();
}

// ─── VOICE INPUT ──────────────────────────────────────────
function setupSpeechRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.continuous = false;
    rec.interimResults = false;

    rec.onresult = (e) => {
        const transcript = e.results[0][0].transcript;
        document.getElementById('chatbot-text-input').value = transcript;
        stopListening();
        sendMessage(transcript);
    };

    rec.onerror = (e) => {
        console.warn('[AidBot] Speech error:', e.error);
        stopListening();
        if (e.error !== 'no-speech') {
            addMessage('bot', `🎤 Microphone error: ${e.error}. Try typing instead.`);
        }
    };

    rec.onend = () => stopListening();

    return rec;
}

function startListening() {
    if (!recognition) {
        recognition = setupSpeechRecognition();
    }
    if (!recognition) {
        addMessage('bot', '🎤 Voice input not supported in this browser. Please type your question.');
        return;
    }
    if (isListening) return;

    isListening = true;
    const micBtn = document.getElementById('chatbot-mic-btn');
    micBtn?.classList.add('listening');
    micBtn?.setAttribute('aria-label', 'Stop listening');

    const voiceToast = document.getElementById('chatbot-voice-status');
    if (voiceToast) { voiceToast.textContent = '🎤 Listening... speak now'; voiceToast.style.display = 'block'; }

    try {
        recognition.start();
    } catch (e) {
        stopListening();
    }
}

function stopListening() {
    isListening = false;
    const micBtn = document.getElementById('chatbot-mic-btn');
    micBtn?.classList.remove('listening');
    micBtn?.setAttribute('aria-label', 'Start voice input');

    const voiceToast = document.getElementById('chatbot-voice-status');
    if (voiceToast) voiceToast.style.display = 'none';

    try { recognition?.stop(); } catch (e) { /* ignore */ }
}

// ─── SPEAK RESPONSE ───────────────────────────────────────
function speakResponse(text) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();

    // Strip markdown symbols for cleaner speech
    const clean = text
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/#+\s*/g, '')
        .replace(/🩸|🔥|❤️|😮‍💨|🦴|🐍|⚡|🌊|🐝|🆘|⚠️|🎤|_/g, '')
        .replace(/<br>/g, '. ')
        .substring(0, 600); // limit length

    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = 'en-IN';
    utt.rate = 0.9;
    utt.pitch = 1;
    window.speechSynthesis.speak(utt);
}

// ─── SEND MESSAGE ─────────────────────────────────────────
async function sendMessage(textOverride) {
    const input = document.getElementById('chatbot-text-input');
    const text = textOverride || input?.value?.trim();

    if (!text && !pendingImageBase64) return;

    // Clear input
    if (input) input.value = '';

    // Disable send while processing
    const sendBtn = document.getElementById('chatbot-send-btn');
    if (sendBtn) sendBtn.disabled = true;

    // Show user message
    const imgSrc = pendingImageBase64 ? `data:${pendingImageMime};base64,${pendingImageBase64}` : null;
    addMessage('user', text || '(See attached photo)', imgSrc);

    // Clear pending image
    const imgCap = pendingImageBase64;
    const mimeCap = pendingImageMime;
    pendingImageBase64 = null;
    pendingImageMime = null;
    const preview = document.getElementById('chatbot-img-preview-bar');
    if (preview) { preview.style.display = 'none'; preview.innerHTML = ''; }

    // Show typing
    addTypingIndicator();

    try {
        let response;
        if (navigator.onLine && GEMINI_API_KEY && GEMINI_API_KEY !== 'YOUR_GEMINI_API_KEY') {
            response = await callGemini(text, imgCap, mimeCap);
        } else {
            // Offline or no API key
            await new Promise(r => setTimeout(r, 400)); // simulate slight delay
            response = offlineResponse(text || 'injury');
        }

        removeTypingIndicator();
        addMessage('bot', response);
        speakResponse(response);

    } catch (err) {
        removeTypingIndicator();
        console.error('[AidBot] Error:', err);

        // Fallback to offline
        const fallback = offlineResponse(text || '');
        addMessage('bot', fallback + '\n\n_(AI unavailable — showing offline guide)_');
        speakResponse(fallback);
    } finally {
        if (sendBtn) sendBtn.disabled = false;
    }
}

// ─── IMAGE UPLOAD ─────────────────────────────────────────
function handleImageUpload(file) {
    if (!file || !file.type.startsWith('image/')) {
        addMessage('bot', '⚠️ Please upload an image file (JPG, PNG, etc.)');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target.result;
        const base64 = dataUrl.split(',')[1];
        pendingImageBase64 = base64;
        pendingImageMime = file.type;

        // Show preview bar
        const preview = document.getElementById('chatbot-img-preview-bar');
        if (preview) {
            preview.innerHTML = `
                <img src="${dataUrl}" class="chatbot-pending-img" alt="Pending photo">
                <span class="chatbot-pending-label">📷 Photo ready — add a question or tap Send to analyze</span>
                <button class="chatbot-clear-img" id="chatbot-clear-img-btn">✕</button>
            `;
            preview.style.display = 'flex';
            document.getElementById('chatbot-clear-img-btn')?.addEventListener('click', () => {
                pendingImageBase64 = null;
                pendingImageMime = null;
                preview.style.display = 'none';
                preview.innerHTML = '';
            });
        }
    };
    reader.readAsDataURL(file);
}

// ─── INIT CHATBOT SCREEN ──────────────────────────────────
let chatbotInitialized = false;

export function initChatbot() {
    // Wire event listeners only ONCE (prevent duplicates on re-visit)
    if (!chatbotInitialized) {
        chatbotInitialized = true;

        // Mic button
        document.getElementById('chatbot-mic-btn')?.addEventListener('click', () => {
            if (isListening) stopListening();
            else startListening();
        });

        // Send button
        document.getElementById('chatbot-send-btn')?.addEventListener('click', () => sendMessage());

        // Text input Enter key
        document.getElementById('chatbot-text-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
        });

        // Photo upload input
        document.getElementById('chatbot-photo-input')?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (file) handleImageUpload(file);
            e.target.value = '';
        });

        // Photo button → triggers file picker
        document.getElementById('chatbot-photo-btn')?.addEventListener('click', () => {
            document.getElementById('chatbot-photo-input')?.click();
        });

        // Quick-action chips (use event delegation on the chips row)
        document.getElementById('screen-chatbot')?.addEventListener('click', (e) => {
            const chip = e.target.closest('.chat-chip');
            if (chip) {
                const q = chip.dataset.query;
                if (q) sendMessage(q);
            }
        });
    }

    // Show welcome message only on very first open
    const area = document.getElementById('chatbot-messages');
    if (area && area.children.length === 0) {
        addMessage('bot',
            `👋 Hi! I'm **AidBot**, your AI emergency assistant.\n\nYou can:\n• 🎤 **Speak** your emergency (tap the mic)\n• 📷 **Upload a photo** of an injury for analysis\n• ⌨️ **Type** any first-aid question\n\nI'm ready to help. What's the emergency?`
        );
    }

    // Update online/offline status text
    const statusEl = document.getElementById('chatbot-status-text');
    if (statusEl) {
        statusEl.textContent = navigator.onLine ? 'AI Emergency Assistant · Online' : 'Offline Mode · Built-in Guide';
    }
}

// ─── STOP CHATBOT (on screen leave) ──────────────────────
export function stopChatbot() {
    stopListening();
    window.speechSynthesis?.cancel();
}
