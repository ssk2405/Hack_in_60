const API_BASE = 'https://9dfc-115-247-104-226.ngrok-free.app';
const STORAGE_KEY = 'agroSarthiChatHistory';

let isWaiting = false;

function getLanguageName(code) {
    const map = { en: 'English', hi: 'Hindi', mr: 'Marathi', english: 'English', hindi: 'Hindi', marathi: 'Marathi' };
    return map[code] || 'English';
}

function getGlobalLanguage() {
    const cookieLang = document.cookie.split('; ').find(r => r.startsWith('language='));
    return cookieLang ? cookieLang.split('=')[1] : (localStorage.getItem('language') || 'en');
}

// Read language from saved form data → global cookie → default English
function getActiveLang() {
    try {
        const formData = JSON.parse(localStorage.getItem('lastFormData') || '{}');
        if (formData.language) return getLanguageName(formData.language);
    } catch {}
    return getLanguageName(getGlobalLanguage());
}

// Current session language (can be changed via switcher)
let currentLang = 'English';

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('scroll', () => {
        document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 10);
    });

    // Set language from crop form selection
    currentLang = getActiveLang();
    updateLangUI(currentLang);

    // Language switcher buttons
    document.querySelectorAll('.lang-switch-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            currentLang = btn.dataset.lang;
            updateLangUI(currentLang);
            document.querySelectorAll('.lang-switch-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    loadHistory();
    initInput();
    initQuickTopics();
    document.getElementById('clearChatBtn').addEventListener('click', clearChat);
});

function updateLangUI(lang) {
    const badge = document.getElementById('activeLangBadge');
    if (badge) badge.textContent = lang;

    // Mark active switcher button
    document.querySelectorAll('.lang-switch-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.lang === lang);
    });

    // Toggle topic label spans
    const suffix = { English: 'en', Hindi: 'hi', Marathi: 'mr' }[lang] || 'en';
    ['en','hi','mr'].forEach(l => {
        document.querySelectorAll(`.topic-label-${l}`).forEach(el => {
            el.style.display = l === suffix ? 'inline' : 'none';
        });
    });

    // Update placeholder
    const placeholders = {
        English: 'Ask anything about farming… (e.g. How to treat pest on tomato?)',
        Hindi:   'खेती के बारे में कुछ भी पूछें… (जैसे टमाटर में कीड़ा लग गया)',
        Marathi: 'शेतीबद्दल काहीही विचारा… (उदा. टोमॅटोवर किडे लागले)'
    };
    const input = document.getElementById('chatInput');
    if (input) input.placeholder = placeholders[lang] || placeholders.English;
}

// ── Input handling ────────────────────────────────────────────────────────────
function initInput() {
    const input   = document.getElementById('chatInput');
    const sendBtn = document.getElementById('sendBtn');

    // Auto-resize textarea
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 140) + 'px';
        sendBtn.disabled = input.value.trim().length === 0;
    });

    // Send on Enter (Shift+Enter = newline)
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!sendBtn.disabled && !isWaiting) sendMessage();
        }
    });

    sendBtn.addEventListener('click', () => {
        if (!isWaiting) sendMessage();
    });
}

function initQuickTopics() {
    document.querySelectorAll('.topic-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const lang = currentLang;
            const msgs = {
                English: btn.dataset.msgEn,
                Hindi:   btn.dataset.msgHi,
                Marathi: btn.dataset.msgMr
            };
            const msg = msgs[lang] || btn.dataset.msgEn;
            document.getElementById('chatInput').value = msg;
            document.getElementById('chatInput').dispatchEvent(new Event('input'));
            sendMessage();
        });
    });
}

// ── Send message ──────────────────────────────────────────────────────────────
async function sendMessage() {
    const input = document.getElementById('chatInput');
    const text  = input.value.trim();
    if (!text || isWaiting) return;

    // Reset input
    input.value = '';
    input.style.height = 'auto';
    document.getElementById('sendBtn').disabled = true;

    appendMessage('user', text);
    saveToHistory('user', text);

    showTyping(true);
    isWaiting = true;

    try {
        const res = await fetch(`${API_BASE}/api/v1/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': '1'
            },
            body: JSON.stringify({ message: text, language: currentLang })
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || `HTTP ${res.status}`);
        }

        const data = await res.json();
        showTyping(false);
        appendMessage('bot', data.reply);
        saveToHistory('bot', data.reply);

    } catch (e) {
        showTyping(false);
        appendMessage('bot', `Sorry, I couldn't reach the server. Please try again. (${e.message})`, true);
    } finally {
        isWaiting = false;
    }
}

// ── Render messages ───────────────────────────────────────────────────────────
function appendMessage(role, text, isError = false) {
    const area = document.getElementById('messagesArea');

    const wrap = document.createElement('div');
    wrap.className = `msg-row ${role}-row`;

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (role === 'bot') {
        wrap.innerHTML = `
            <div class="msg-avatar bot-avatar-sm">
                <img src="images/bot-avatar.svg" alt="bot">
            </div>
            <div class="bubble-col">
                <div class="bubble bot-bubble ${isError ? 'error-bubble' : ''}">${formatText(text)}</div>
                <span class="msg-time">${time}</span>
            </div>
        `;
    } else {
        wrap.innerHTML = `
            <div class="bubble-col">
                <div class="bubble user-bubble">${escapeHtml(text)}</div>
                <span class="msg-time user-time">${time}</span>
            </div>
            <div class="msg-avatar user-avatar-sm">
                <i class="fas fa-user"></i>
            </div>
        `;
    }

    area.appendChild(wrap);
    wrap.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

// Convert newlines and basic markdown-like bold to HTML
function formatText(text) {
    return escapeHtml(text)
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
}

function escapeHtml(str) {
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

// ── Typing indicator ──────────────────────────────────────────────────────────
function showTyping(on) {
    const el = document.getElementById('typingIndicator');
    el.classList.toggle('active', on);
    if (on) el.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

// ── History ───────────────────────────────────────────────────────────────────
function saveToHistory(role, text) {
    const history = getHistory();
    history.push({ role, text, time: Date.now() });
    // Keep last 100 messages
    if (history.length > 100) history.splice(0, history.length - 100);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

function getHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}

function loadHistory() {
    const history = getHistory();
    if (history.length === 0) {
        appendWelcome();
        return;
    }
    history.forEach(({ role, text }) => appendMessage(role, text));
}

function appendWelcome() {
    const area = document.getElementById('messagesArea');
    const wrap = document.createElement('div');
    wrap.className = 'msg-row bot-row welcome-row';

    const welcomeText = {
        English: `<strong>Namaste! 🌱 I'm AgroSarthi Assistant</strong><br><br>
            Ask me anything about farming — crop diseases, fertilizers, irrigation, pest control, and more.<br><br>
            You can write in <strong>Hindi, Marathi, or English</strong> — I understand all three!`,
        Hindi: `<strong>नमस्ते! 🌱 मैं AgroSarthi सहायक हूँ</strong><br><br>
            खेती के बारे में कुछ भी पूछें — फसल रोग, उर्वरक, सिंचाई, कीट नियंत्रण और बहुत कुछ।<br><br>
            आप <strong>हिंदी, मराठी या अंग्रेजी</strong> में लिख सकते हैं — मैं तीनों समझता हूँ!`,
        Marathi: `<strong>नमस्कार! 🌱 मी AgroSarthi सहाय्यक आहे</strong><br><br>
            शेतीबद्दल काहीही विचारा — पीक रोग, खते, सिंचन, कीड नियंत्रण आणि बरेच काही.<br><br>
            तुम्ही <strong>हिंदी, मराठी किंवा इंग्रजी</strong> मध्ये लिहू शकता — मला तिन्ही समजतात!`
    };

    wrap.innerHTML = `
        <div class="msg-avatar bot-avatar-sm">
            <img src="images/bot-avatar.svg" alt="bot">
        </div>
        <div class="bubble-col">
            <div class="bubble bot-bubble welcome-bubble">
                ${welcomeText[currentLang] || welcomeText.English}
            </div>
        </div>
    `;
    area.appendChild(wrap);
}

function clearChat() {
    localStorage.removeItem(STORAGE_KEY);
    document.getElementById('messagesArea').innerHTML = '';
    appendWelcome();
}
