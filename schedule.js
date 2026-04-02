const API_BASE = 'https://9dfc-115-247-104-226.ngrok-free.app';

function getLanguageName(code) {
    const map = { en: 'English', hi: 'Hindi', mr: 'Marathi', english: 'English', hindi: 'Hindi', marathi: 'Marathi' };
    return map[code] || 'English';
}

function getGlobalLanguage() {
    const cookieLang = document.cookie.split('; ').find(r => r.startsWith('language='));
    return cookieLang ? cookieLang.split('=')[1] : (localStorage.getItem('language') || 'en');
}

// Read language from saved form data (most specific), fallback to global
function getActiveLang() {
    try {
        const formData = JSON.parse(sessionStorage.getItem('cropFormData') || localStorage.getItem('lastFormData') || '{}');
        if (formData.language) return getLanguageName(formData.language);
    } catch {}
    return getLanguageName(getGlobalLanguage());
}

// ── Bootstrap ────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    window.addEventListener('scroll', () => {
        document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 20);
    });

    const planData  = sessionStorage.getItem('cropPlanData');
    const formData  = sessionStorage.getItem('cropFormData');

    if (!planData) {
        showError('No crop recommendation found. Please go back and run the prediction first.');
        return;
    }

    const prediction = JSON.parse(planData);
    const form       = formData ? JSON.parse(formData) : {};

    // Show active language badge
    const lang = getActiveLang();
    const badge = document.getElementById('langBadge');
    if (badge) badge.textContent = lang;

    buildCropChips(prediction, form);
});

// ── Build crop selector chips ─────────────────────────────────────────────────
function buildCropChips(prediction, form) {
    const chips = document.getElementById('cropChips');
    chips.innerHTML = '';

    prediction.top_crops.forEach((crop, i) => {
        const score = prediction.confidence_scores?.[i];
        const pct   = score != null ? Math.round(score * 100) : '';

        const btn = document.createElement('button');
        btn.className = 'crop-chip' + (i === 0 ? ' active' : '');
        btn.innerHTML = `
            <i class="fas fa-seedling"></i>
            <span>${crop}</span>
            ${pct ? `<em>${pct}%</em>` : ''}
        `;
        btn.addEventListener('click', () => {
            document.querySelectorAll('.crop-chip').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            fetchPlan(crop, form);
        });
        chips.appendChild(btn);
    });

    // Auto-load the top crop
    fetchPlan(prediction.top_crops[0], form);
}

// ── Call /api/v1/crops/plan ───────────────────────────────────────────────────
async function fetchPlan(cropName, form) {
    showLoading(true);
    hideSchedule();
    hideError();

    const body = {
        crop:        cropName,
        n:           parseFloat(form.nitrogen   || 60),
        p:           parseFloat(form.phosphorus || 22),
        k:           parseFloat(form.potassium  || 260),
        soil_ph:     parseFloat(form.ph         || 7.0),
        temperature: parseFloat(form.temperature|| 24.3),
        humidity:    parseFloat(form.humidity   || 68.5),
        rainfall:    parseFloat(form.rainfall   || 120.0),
        language:    getActiveLang()
    };

    try {
        const res = await fetch(`${API_BASE}/api/v1/crops/plan`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': '1'
            },
            body: JSON.stringify(body)
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({ error: res.statusText }));
            throw new Error(err.error || `HTTP ${res.status}`);
        }

        const data = await res.json();
        renderPlan(data, body);
    } catch (e) {
        showError(`Failed to load crop plan: ${e.message}`);
    } finally {
        showLoading(false);
    }
}

// ── Render the full plan ──────────────────────────────────────────────────────
function renderPlan(data, inputs) {
    // Hero crop name
    document.getElementById('cropNameHero').textContent = data.name;

    // Plan header
    document.getElementById('planCropName').textContent = `${data.name} Cultivation Plan`;
    document.getElementById('planConditions').textContent =
        `N:${inputs.n} | P:${inputs.p} | K:${inputs.k} | pH:${inputs.soil_ph} | ${inputs.temperature}°C | ${inputs.humidity}% RH | ${inputs.rainfall}mm`;

    // Crop icon
    const iconEl = document.getElementById('planCropIcon');
    iconEl.innerHTML = `<i class="fas fa-seedling"></i>`;

    // Stats bar
    const statsEl = document.getElementById('planStats');
    const totalTasks = data.steps.reduce((s, st) => s + st.tasks.length, 0);
    const highTasks  = data.steps.reduce((s, st) => s + st.tasks.filter(t => t.importance === 'high').length, 0);
    statsEl.innerHTML = `
        <div class="stat"><span>${data.steps.length}</span><label>Phases</label></div>
        <div class="stat"><span>${totalTasks}</span><label>Tasks</label></div>
        <div class="stat"><span>${highTasks}</span><label>High Priority</label></div>
    `;

    // Timeline nav
    const nav = document.getElementById('timelineNav');
    nav.innerHTML = data.steps.map((step, i) => `
        <button class="phase-btn ${i === 0 ? 'active' : ''}" data-index="${i}" onclick="scrollToPhase(${i})">
            <i class="fas ${step.icon || 'fa-circle'}"></i>
            <span>${step.title}</span>
        </button>
    `).join('');

    // Steps
    const container = document.getElementById('stepsContainer');
    container.innerHTML = data.steps.map((step, i) => `
        <div class="step-card" id="phase-${i}">
            <div class="step-header">
                <div class="step-icon-wrap">
                    <i class="fas ${step.icon || 'fa-circle'}"></i>
                </div>
                <div class="step-meta">
                    <div class="step-phase-num">Phase ${i + 1}</div>
                    <h3 class="step-title">${step.title}</h3>
                    <div class="step-timeframe">
                        <i class="fas fa-clock"></i> ${step.timeframe}
                    </div>
                </div>
            </div>
            <p class="step-description">${step.description}</p>
            <div class="tasks-list">
                ${step.tasks.map(task => renderTask(task)).join('')}
            </div>
        </div>
    `).join('');

    showSchedule();
}

function renderTask(task) {
    const importanceClass = { high: 'imp-high', medium: 'imp-medium', low: 'imp-low' }[task.importance] || 'imp-low';
    const importanceLabel = { high: 'High Priority', medium: 'Medium', low: 'Low' }[task.importance] || 'Low';
    return `
        <div class="task-item ${importanceClass}">
            <div class="task-top">
                <div class="task-title-row">
                    <span class="task-dot"></span>
                    <h4 class="task-title">${task.title}</h4>
                </div>
                <div class="task-badges">
                    <span class="badge importance-badge ${importanceClass}">${importanceLabel}</span>
                    ${task.reminder ? '<span class="badge reminder-badge"><i class="fas fa-bell"></i> Reminder</span>' : ''}
                </div>
            </div>
            <p class="task-desc">${task.description}</p>
        </div>
    `;
}

// ── Timeline scroll sync ──────────────────────────────────────────────────────
function scrollToPhase(index) {
    const el = document.getElementById(`phase-${index}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.querySelectorAll('.phase-btn').forEach((b, i) => b.classList.toggle('active', i === index));
}

// Highlight active phase on scroll
window.addEventListener('scroll', () => {
    const phases = document.querySelectorAll('.step-card');
    let current = 0;
    phases.forEach((el, i) => {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.4) current = i;
    });
    document.querySelectorAll('.phase-btn').forEach((b, i) => b.classList.toggle('active', i === current));
});

// ── UI helpers ────────────────────────────────────────────────────────────────
function showLoading(on) {
    document.getElementById('loadingOverlay').classList.toggle('active', on);
}
function showSchedule() {
    document.getElementById('scheduleSection').classList.add('active');
}
function hideSchedule() {
    document.getElementById('scheduleSection').classList.remove('active');
}
function showError(msg) {
    document.getElementById('errorMsg').textContent = msg;
    document.getElementById('errorState').classList.add('active');
}
function hideError() {
    document.getElementById('errorState').classList.remove('active');
}
