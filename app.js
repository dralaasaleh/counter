/**
 * TallyFlow - Core Application Logic
 */

// --- Audio Synth Engine (Web Audio API) ---
class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggle(forceState) {
    this.enabled = forceState !== undefined ? forceState : !this.enabled;
    return this.enabled;
  }

  playClick(hue) {
    if (!this.enabled) return;
    this.init();

    // Map HSL hue (0-360) to a frequency range (200Hz - 600Hz)
    const baseFreq = 200 + (hue % 360) * 1.1;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, this.ctx.currentTime);
    // Exponential frequency decay for a satisfying "pluck/pop" sound
    osc.frequency.exponentialRampToValueAtTime(80, this.ctx.currentTime + 0.12);

    gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);

    osc.start();
    osc.stop(this.ctx.currentTime + 0.12);
  }

  playSuccess() {
    if (!this.enabled) return;
    this.init();

    const now = this.ctx.currentTime;
    const notes = [261.63, 329.63, 392.00, 523.25]; // C4, E4, G4, C5 chime

    notes.forEach((freq, index) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + index * 0.08);

      gain.gain.setValueAtTime(0, now + index * 0.08);
      gain.gain.linearRampToValueAtTime(0.25, now + index * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.08 + 0.25);

      osc.start(now + index * 0.08);
      osc.stop(now + index * 0.08 + 0.25);
    });
  }
}

const audio = new AudioEngine();

// --- Default Data State ---
const DEFAULT_STATE = {
  settings: {
    soundEnabled: true
  },
  counters: [
    {
      id: "water-intake",
      title: "Daily Water Intake",
      value: 3,
      step: 1,
      target: 8,
      minLimit: 0,
      colorHue: 200,
      history: [
        { timestamp: Date.now() - 3600000 * 5, value: 1, change: 1 },
        { timestamp: Date.now() - 3600000 * 3, value: 2, change: 1 },
        { timestamp: Date.now() - 3600000 * 1, value: 3, change: 1 }
      ]
    },
    {
      id: "gym-pushups",
      title: "Gym Push-ups",
      value: 20,
      step: 10,
      target: 50,
      minLimit: 0,
      colorHue: 330,
      history: [
        { timestamp: Date.now() - 3600000 * 6, value: 10, change: 10 },
        { timestamp: Date.now() - 3600000 * 2, value: 20, change: 10 }
      ]
    }
  ]
};

let appState = JSON.parse(localStorage.getItem('tallyflow_state')) || DEFAULT_STATE;

// --- State Helpers ---
function saveState() {
  localStorage.setItem('tallyflow_state', JSON.stringify(appState));
}

// --- Dynamic SVGs Rendering ---

/**
 * Creates inline SVG sparkline graph
 */
function createSparklineSVG(history, colorHue) {
  if (!history || history.length < 2) {
    return `<svg class="card-sparkline" viewBox="0 0 100 30"><line x1="0" y1="15" x2="100" y2="15" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/></svg>`;
  }

  const values = history.map(h => h.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = history.map((h, i) => {
    const x = (i / (history.length - 1)) * 100;
    const y = 25 - ((h.value - min) / range) * 20; // Bound between y=5 and y=25
    return `${x},${y}`;
  }).join(' ');

  return `
    <svg class="card-sparkline" viewBox="0 0 100 30">
      <polyline
        class="sparkline-path"
        fill="none"
        stroke="hsl(${colorHue}, 85%, 55%)"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        points="${points}"
      />
    </svg>
  `;
}

/**
 * Renders large detailed analytics SVG Chart
 */
function renderLargeChart(history, colorHue) {
  const container = document.getElementById('history-chart-container');
  if (!history || history.length === 0) {
    container.innerHTML = `<div class="empty-state">No historical activity recorded yet.</div>`;
    return;
  }

  const values = history.map(h => h.value);
  const min = Math.min(0, ...values); // always baseline to 0 if positive
  const max = Math.max(...values) * 1.1 || 10;
  const range = max - min;
  
  const width = container.clientWidth || 500;
  const height = 200;
  const paddingX = 40;
  const paddingY = 25;

  const chartWidth = width - paddingX * 2;
  const chartHeight = height - paddingY * 2;

  // Grid Lines and Labels
  let gridLines = '';
  const yTicks = 4;
  for (let i = 0; i <= yTicks; i++) {
    const val = Math.round(min + (range / yTicks) * i);
    const y = paddingY + chartHeight - (i / yTicks) * chartHeight;
    gridLines += `
      <line x1="${paddingX}" y1="${y}" x2="${width - paddingX}" y2="${y}" stroke="rgba(255,255,255,0.04)" stroke-dasharray="3,3"/>
      <text x="${paddingX - 10}" y="${y + 4}" fill="#64748b" font-size="10" text-anchor="end">${val}</text>
    `;
  }

  // Draw points
  let points = [];
  const pointsStr = history.map((h, i) => {
    const x = paddingX + (i / (history.length - 1 || 1)) * chartWidth;
    const y = paddingY + chartHeight - ((h.value - min) / range) * chartHeight;
    points.push({ x, y, val: h.value, time: new Date(h.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) });
    return `${x},${y}`;
  }).join(' ');

  // Gradient Area under curve
  const fillPath = history.length > 1
    ? `M ${paddingX} ${paddingY + chartHeight} L ${points[0].x} ${points[0].y} ${pointsStr.substring(pointsStr.indexOf(',') + 1)} L ${points[points.length - 1].x} ${paddingY + chartHeight} Z`
    : '';

  const curveLine = history.length > 1
    ? `<polyline fill="none" stroke="hsl(${colorHue}, 85%, 55%)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pointsStr}"/>`
    : `<circle cx="${paddingX + chartWidth/2}" cy="${paddingY + chartHeight/2}" r="4" fill="hsl(${colorHue}, 85%, 55%)"/>`;

  const filledArea = fillPath
    ? `<path d="${fillPath}" fill="url(#chart-grad)" opacity="0.12" />`
    : '';

  // Data Dots
  const dots = points.map(p => `
    <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="hsl(${colorHue}, 85%, 55%)" stroke="#14161c" stroke-width="1.5" />
  `).join('');

  container.innerHTML = `
    <svg width="100%" height="100%" viewBox="0 0 ${width} ${height}" style="overflow: visible;">
      <defs>
        <linearGradient id="chart-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="hsl(${colorHue}, 85%, 55%)" />
          <stop offset="100%" stop-color="hsl(${colorHue}, 85%, 55%)" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${filledArea}
      ${curveLine}
      ${dots}
    </svg>
  `;
}

// --- DOM Rendering Engine ---

function renderCounters() {
  const grid = document.getElementById('counters-grid');
  grid.innerHTML = '';

  if (appState.counters.length === 0) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1; padding: 4rem;">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width: 4rem; height: 4rem; color: var(--text-muted); margin-bottom: 1rem;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <h3>No Counters Active</h3>
        <p style="color: var(--text-secondary); margin-top: 0.5rem; margin-bottom: 1.5rem;">Create your first custom counter tracker to start counting reps, goals or tallies.</p>
        <button id="btn-empty-add" class="primary-btn">Create a Counter</button>
      </div>
    `;
    document.getElementById('btn-empty-add')?.addEventListener('click', openAddModal);
    return;
  }

  appState.counters.forEach(counter => {
    const card = document.createElement('div');
    card.className = 'counter-card';
    card.style.setProperty('--counter-hue', counter.colorHue);

    // Goal calculation
    const target = counter.target || null;
    const value = counter.value;
    const progressPercent = target ? Math.min(100, Math.max(0, (value / target) * 100)) : 0;
    const strokeDashoffset = target ? 200 - (progressPercent / 100) * 200 : 200;

    const targetLabel = target ? `${value}/${target}` : '';
    const progressStroke = target ? `
      <div class="progress-container">
        <svg width="70" height="70" viewBox="0 0 70 70">
          <circle class="progress-circle-bg" cx="35" cy="35" r="32" />
          <circle class="progress-circle-bar" cx="35" cy="35" r="32"
            stroke-dasharray="200" stroke-dashoffset="${strokeDashoffset}" />
        </svg>
        <span class="progress-label">${Math.round(progressPercent)}%</span>
      </div>
    ` : '';

    card.innerHTML = `
      <div class="card-header">
        <div class="card-info">
          <h3 class="card-title" title="${counter.title}">${counter.title}</h3>
          <div class="card-subtitle">
            ${target ? `<span class="target-badge">Target: ${target}</span>` : ''}
          </div>
        </div>
        <button class="card-menu-btn" data-id="${counter.id}" title="Counter Settings">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>

      <div class="card-body">
        <div class="card-value-display">
          <span class="card-number" id="number-${counter.id}">${counter.value}</span>
          <span class="card-step-indicator">Step: ${counter.step}</span>
        </div>
        ${progressStroke}
      </div>

      ${createSparklineSVG(counter.history, counter.colorHue)}

      <div class="card-controls">
        <button class="card-btn btn-dec" data-id="${counter.id}" title="Decrement by ${counter.step}">-${counter.step}</button>
        <button class="card-btn btn-inc" data-id="${counter.id}" title="Increment by ${counter.step}">+${counter.step}</button>
        <button class="icon-btn btn-history-trigger" data-id="${counter.id}" title="View History & Analytics">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V10"/><path d="M18 20V4"/><path d="M6 20v-4"/></svg>
        </button>
      </div>
    `;

    grid.appendChild(card);
  });

  // Bind individual card buttons
  document.querySelectorAll('.btn-inc').forEach(btn => {
    btn.addEventListener('click', () => changeValue(btn.dataset.id, 1));
  });

  document.querySelectorAll('.btn-dec').forEach(btn => {
    btn.addEventListener('click', () => changeValue(btn.dataset.id, -1));
  });

  document.querySelectorAll('.card-menu-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  document.querySelectorAll('.btn-history-trigger').forEach(btn => {
    btn.addEventListener('click', () => openHistoryModal(btn.dataset.id));
  });
}

// --- Mutator Functions ---

function changeValue(counterId, direction) {
  const counter = appState.counters.find(c => c.id === counterId);
  if (!counter) return;

  const rawChange = counter.step * direction;
  // Limit precision to avoid JS floating point bugs
  const stepDecimals = (counter.step.toString().split('.')[1] || '').length;
  const newValue = parseFloat((counter.value + rawChange).toFixed(stepDecimals || 4));

  // Minimum bounds check
  if (counter.minLimit !== null && counter.minLimit !== undefined && newValue < counter.minLimit) {
    return;
  }

  const previousValue = counter.value;
  counter.value = newValue;
  
  // Log history
  counter.history.push({
    timestamp: Date.now(),
    value: newValue,
    change: rawChange
  });

  // Keep history array lightweight (last 50 events)
  if (counter.history.length > 50) {
    counter.history.shift();
  }

  // Play satisfying pluck sound
  audio.playClick(counter.colorHue);

  // Trigger Goal Success fanfare chime
  if (counter.target && previousValue < counter.target && newValue >= counter.target) {
    audio.playSuccess();
    triggerGoalAnimation(counterId);
  }

  saveState();

  // Micro-interaction bounce animation on value update
  const numberElem = document.getElementById(`number-${counterId}`);
  if (numberElem) {
    numberElem.textContent = newValue;
    numberElem.classList.add('bump');
    setTimeout(() => numberElem.classList.remove('bump'), 150);
  }

  // Reload surrounding visual components (sparklines, circular graph, step indicators) without full rebuild
  renderCounters();
}

function triggerGoalAnimation(counterId) {
  // Toggle brief glow outline on the card
  const cards = document.querySelectorAll('.counter-card');
  cards.forEach(card => {
    // Determine card based on settings btn data attribute
    const settingsBtn = card.querySelector('.card-menu-btn');
    if (settingsBtn && settingsBtn.dataset.id === counterId) {
      card.style.transition = 'all 0.15s ease-out';
      card.style.boxShadow = `0 0 35px hsl(${card.style.getPropertyValue('--counter-hue')}, 85%, 65%)`;
      setTimeout(() => {
        card.style.boxShadow = '';
        card.style.transition = '';
      }, 700);
    }
  });
}

// --- Modals Controller Logic ---

function openAddModal() {
  const modal = document.getElementById('modal-settings');
  document.getElementById('modal-title').textContent = 'Create Counter';
  document.getElementById('form-settings').reset();
  document.getElementById('field-id').value = '';
  document.getElementById('btn-delete-counter').classList.add('hidden');
  
  // default color select
  document.querySelector('input[name="colorHue"][value="200"]').checked = true;

  modal.classList.remove('hidden');
}

function openEditModal(counterId) {
  const modal = document.getElementById('modal-settings');
  const counter = appState.counters.find(c => c.id === counterId);
  if (!counter) return;

  document.getElementById('modal-title').textContent = 'Configure Counter';
  document.getElementById('field-id').value = counter.id;
  document.getElementById('field-title').value = counter.title;
  document.getElementById('field-value').value = counter.value;
  document.getElementById('field-step').value = counter.step;
  document.getElementById('field-target').value = counter.target || '';
  document.getElementById('field-min-limit').value = counter.minLimit !== null && counter.minLimit !== undefined ? counter.minLimit : '';
  
  document.getElementById('btn-delete-counter').classList.remove('hidden');

  // Set preset radio value
  const radio = document.querySelector(`input[name="colorHue"][value="${counter.colorHue}"]`);
  if (radio) radio.checked = true;

  modal.classList.remove('hidden');
}

function closeSettingsModal() {
  document.getElementById('modal-settings').classList.add('hidden');
}

function openHistoryModal(counterId) {
  const modal = document.getElementById('modal-history');
  const counter = appState.counters.find(c => c.id === counterId);
  if (!counter) return;

  document.getElementById('history-modal-title').textContent = `${counter.title} Analytics`;
  
  // Populate statistics
  const increments = counter.history.filter(h => h.change > 0).length;
  const maxVal = counter.history.reduce((max, h) => Math.max(max, h.value), counter.value);
  
  document.getElementById('metric-total-increments').textContent = increments;
  document.getElementById('metric-max-value').textContent = maxVal;
  
  // Simple streak metric (count of active dates in log)
  const activeDays = new Set(counter.history.map(h => new Date(h.timestamp).toDateString())).size;
  document.getElementById('metric-streak').textContent = `${activeDays} day${activeDays !== 1 ? 's' : ''}`;

  // Timeline list
  const list = document.getElementById('history-timeline-list');
  list.innerHTML = '';
  
  const sortedHistory = [...counter.history].reverse();
  if (sortedHistory.length === 0) {
    list.innerHTML = `<div class="empty-state">No adjustments logged yet.</div>`;
  } else {
    sortedHistory.forEach(item => {
      const row = document.createElement('div');
      row.className = 'timeline-item';
      
      let typeClass = 'reset';
      let icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8m0 0V3m0 5h5"/></svg>';
      
      if (item.change > 0) {
        typeClass = 'inc';
        icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>';
      } else if (item.change < 0) {
        typeClass = 'dec';
        icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>';
      }

      const dateStr = new Date(item.timestamp).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      row.innerHTML = `
        <div class="timeline-icon ${typeClass}">${icon}</div>
        <div class="timeline-info">
          <span class="timeline-text">${item.change > 0 ? 'Increment' : item.change < 0 ? 'Decrement' : 'Adjustment'}</span>
          <span class="timeline-time">${dateStr}</span>
        </div>
        <div class="timeline-val">${item.change > 0 ? '+' : ''}${item.change} &rarr; ${item.value}</div>
      `;
      list.appendChild(row);
    });
  }

  modal.classList.remove('hidden');
  
  // Render graph (requires width calculations, do after class reveals modal)
  setTimeout(() => renderLargeChart(counter.history, counter.colorHue), 50);
}

function closeHistoryModal() {
  document.getElementById('modal-history').classList.add('hidden');
}

// --- Settings Form Submission ---

function handleSettingsSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('field-id').value;
  const title = document.getElementById('field-title').value;
  const value = parseFloat(document.getElementById('field-value').value) || 0;
  const step = Math.max(0.001, parseFloat(document.getElementById('field-step').value)) || 1;
  const targetVal = document.getElementById('field-target').value;
  const target = targetVal !== '' ? parseInt(targetVal) : null;
  const minLimitVal = document.getElementById('field-min-limit').value;
  const minLimit = minLimitVal !== '' ? parseFloat(minLimitVal) : null;
  
  const colorHue = parseInt(document.querySelector('input[name="colorHue"]:checked').value);

  if (id) {
    // Edit existing
    const counter = appState.counters.find(c => c.id === id);
    if (counter) {
      if (counter.value !== value) {
        counter.history.push({ timestamp: Date.now(), value: value, change: value - counter.value });
      }
      counter.title = title;
      counter.value = value;
      counter.step = step;
      counter.target = target;
      counter.minLimit = minLimit;
      counter.colorHue = colorHue;
    }
  } else {
    // Add new
    const newId = 'tally-' + Math.random().toString(36).substring(2, 11);
    appState.counters.push({
      id: newId,
      title,
      value,
      step,
      target,
      minLimit,
      colorHue,
      history: [{ timestamp: Date.now(), value: value, change: value }]
    });
  }

  saveState();
  closeSettingsModal();
  renderCounters();
}

function deleteCounter() {
  const id = document.getElementById('field-id').value;
  if (!id) return;

  if (confirm("Are you sure you want to delete this counter? This will lose all tracked history.")) {
    appState.counters = appState.counters.filter(c => c.id !== id);
    saveState();
    closeSettingsModal();
    renderCounters();
  }
}

// --- Import & Export Engine ---

function exportData() {
  const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tallyflow_backup_${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function importData(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const imported = JSON.parse(evt.target.result);
      if (imported.counters && Array.isArray(imported.counters)) {
        appState = imported;
        saveState();
        renderCounters();
        alert("Backup imported successfully!");
      } else {
        alert("Invalid backup file structure.");
      }
    } catch(err) {
      alert("Error parsing backup JSON file.");
    }
  };
  reader.readAsText(file);
}

// --- Event Bindings ---

function initApp() {
  // Global actions
  document.getElementById('btn-add-counter').addEventListener('click', openAddModal);
  document.getElementById('btn-close-settings').addEventListener('click', closeSettingsModal);
  document.getElementById('btn-cancel-settings').addEventListener('click', closeSettingsModal);
  document.getElementById('btn-close-history').addEventListener('click', closeHistoryModal);
  
  document.getElementById('btn-delete-counter').addEventListener('click', deleteCounter);
  document.getElementById('form-settings').addEventListener('submit', handleSettingsSubmit);
  
  // Export / Import
  document.getElementById('btn-export').addEventListener('click', exportData);
  document.getElementById('btn-import-trigger').addEventListener('click', () => {
    document.getElementById('file-import').click();
  });
  document.getElementById('file-import').addEventListener('change', importData);

  // Sound Toggle
  const btnSound = document.getElementById('btn-toggle-sound');
  const soundOn = btnSound.querySelector('.sound-on-icon');
  const soundOff = btnSound.querySelector('.sound-off-icon');

  // Sync initial button display
  if (appState.settings && appState.settings.soundEnabled === false) {
    audio.toggle(false);
    soundOn.classList.add('hidden');
    soundOff.classList.remove('hidden');
  }

  btnSound.addEventListener('click', () => {
    const isEnabled = audio.toggle();
    if (!appState.settings) appState.settings = {};
    appState.settings.soundEnabled = isEnabled;
    saveState();

    if (isEnabled) {
      soundOn.classList.remove('hidden');
      soundOff.classList.add('hidden');
      audio.playClick(200); // sound preview on active
    } else {
      soundOn.classList.add('hidden');
      soundOff.classList.remove('hidden');
    }
  });

  // Close modals on clicking outside content card
  document.querySelectorAll('.modal-backdrop').forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.add('hidden');
      }
    });
  });

  // Handle window resizing to redraw the SVG chart if history modal is open
  window.addEventListener('resize', () => {
    const modal = document.getElementById('modal-history');
    if (!modal.classList.contains('hidden')) {
      const activeHeader = document.getElementById('history-modal-title').textContent;
      const counterTitle = activeHeader.replace(' Analytics', '');
      const counter = appState.counters.find(c => c.title === counterTitle);
      if (counter) {
        renderLargeChart(counter.history, counter.colorHue);
      }
    }
  });

  // Initial draw
  renderCounters();
}

// Initialise application on load
window.addEventListener('DOMContentLoaded', initApp);
