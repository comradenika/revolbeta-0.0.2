/**
 * РЕВОЛЮЦИЯ — UI Manager
 * Handles all DOM updates, panels, toasts, and screen navigation
 */

const UI = (() => {
  'use strict';

  let toastContainer = null;
  let journalEntries = [];
  let logEntries = [];

  function init() {
    // Create toast container (guard against duplicates on load)
    if (!document.getElementById('toast-container')) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'toast-container';
      document.body.appendChild(toastContainer);
    } else {
      toastContainer = document.getElementById('toast-container');
    }

    // Create gov spirits container (guard duplicates)
    if (!document.getElementById('gov-spirits')) {
      const spiritsDiv = document.createElement('div');
      spiritsDiv.className = 'gov-spirits';
      spiritsDiv.id = 'gov-spirits';
      document.getElementById('game-screen').appendChild(spiritsDiv);
    }
  }

  // ---- Screen navigation ----
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(id);
    if (target) target.classList.add('active');
  }

  function showDifficultyScreen() {
    Audio.resume();
    showScreen('difficulty-screen');
  }

  function startGame(difficulty) {
    showScreen('game-screen');
    Audio.resume();
    setTimeout(() => {
      Audio.startMusic();
      Game.init(difficulty);
    }, 300);
  }

  function loadGame() {
    showLoadModal();
  }

  // ---- Resource display ----
  function updateResourceDisplay() {
    const r = Game.state.resources;

    setValue('val-support', Math.round(r.support));
    setValue('val-morale', Math.round(r.morale));
    setValue('val-military', Math.round(r.military));
    setValue('val-industry', Math.round(r.industry));
    setValue('val-international', Math.round(r.international));

    setBar('bar-support', r.support, 100);
    setBar('bar-morale', r.morale, 100);
    setBar('bar-military', r.military, 1000, 300);
    setBar('bar-industry', r.industry, 100);
    setBar('bar-international', r.international, 100);

    // Warning states
    setWarning('res-support', r.support, 20, 35);
    setWarning('res-morale', r.morale, 20, 35);
    setWarning('res-military', r.military, 30, 60);
    setWarning('res-industry', r.industry, 15, 25);
    setWarning('res-international', r.international, 15, 25);
  }

  function setValue(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function setBar(id, val, max, visMax) {
    const el = document.getElementById(id);
    if (!el) return;
    const pct = Math.min(100, (val / (visMax || max)) * 100);
    el.style.width = pct + '%';
  }

  function setWarning(id, val, dangerThresh, warningThresh) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('warning', 'danger');
    if (val <= dangerThresh) el.classList.add('danger');
    else if (val <= warningThresh) el.classList.add('warning');
  }

  function flashResource(key, delta) {
    const map = {
      support: 'res-support', morale: 'res-morale',
      military: 'res-military', industry: 'res-industry',
      international: 'res-international'
    };
    const el = document.getElementById(map[key]);
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 600);
  }

  // ---- Date display ----
  function updateDate(date) {
    const months = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн',
                    'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const d = document.getElementById('game-date');
    if (d) d.textContent = `${date.day} ${months[date.month]} ${date.year}`;
  }

  // ---- Speed buttons ----
  function updateSpeedDisplay(speed) {
    document.querySelectorAll('.sp-btn').forEach((btn, i) => {
      btn.classList.toggle('active', i === speed);
    });
  }

  // ---- Events list (left panel) ----
  function addEventToList(ev) {
    const list = document.getElementById('events-list');
    if (!list) return;

    const item = document.createElement('div');
    item.className = 'event-item';
    item.innerHTML = `
      <div class="ev-cat">${ev.catLabel}</div>
      <div class="ev-title">${ev.title}</div>
    `;
    item.addEventListener('click', () => {
      if (Game.state.activeEvent && Game.state.activeEvent.id === ev.id) {
        EventSystem.triggerEvent(ev);
      }
    });
    list.insertBefore(item, list.firstChild);

    // Keep only last 5
    while (list.children.length > 5) list.removeChild(list.lastChild);
  }

  // ---- Active effects display ----
  function updateActiveEffects(effects) {
    const container = document.getElementById('active-effects');
    if (!container) return;
    container.innerHTML = '';
    effects.forEach(eff => {
      const div = document.createElement('div');
      div.className = 'effect-item ' + (eff.positive ? 'positive' : 'negative');
      div.textContent = `${eff.name} (${eff.remaining}т)`;
      container.appendChild(div);
    });
  }

  // ---- Journal / Log ----
  function addJournalEntry(eventTitle, choiceLabel, effects, category) {
    const date = Game.state.date;
    const months = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн',
                    'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const dateStr = `${date.day} ${months[date.month]}.${date.year}`;

    journalEntries.unshift({ dateStr, eventTitle, choiceLabel, effects, category });

    // Build a summary
    const effSummary = Object.entries(effects || {})
      .filter(([k]) => k !== 'provinceControl')
      .map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k}`)
      .join(', ');

    addLog(`[${dateStr}] ${eventTitle}: "${choiceLabel}"${effSummary ? ' → ' + effSummary : ''}`, 'event');
  }

  function addLog(message, type = '') {
    const log = document.getElementById('journal-log');
    if (!log) return;

    const entry = document.createElement('div');
    entry.className = 'log-entry' + (type ? ' log-' + type : '');
    const date = Game.state ? Game.state.date : { day: 1, month: 0, year: 1920 };
    const months = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн',
                    'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    entry.innerHTML = `
      <span class="log-date">[${date.day} ${months[date.month]}] </span>
      <span class="log-msg">${message}</span>
    `;
    log.insertBefore(entry, log.firstChild);

    // Keep last 50 entries
    while (log.children.length > 50) log.removeChild(log.lastChild);
  }

  // ---- Province detail panel ----
  function showProvincePanel(id) {
    const prov = Game.state.provinces.find(p => p.id === id);
    if (!prov) return;

    MapRenderer.selectProvince(id);

    document.getElementById('province-detail').style.display = 'block';
    document.getElementById('journal-log').style.display = 'none';
    document.getElementById('prov-name-detail').textContent = prov.name;

    const controlLabel = prov.control >= 50 ? '🔴 Революция' : '🔵 Режим';
    const rs = prov.resources || {};
    const buildings = prov.buildings || [];

    const completedBuildings = buildings.filter(b => b.progress >= b.maxProgress);
    const inProgress        = buildings.filter(b => b.progress < b.maxProgress);

    const bldHtml = completedBuildings.length
      ? completedBuildings.map(b => {
          const bt = Game.BUILDING_TYPES[b.type] || {};
          return `<div class="pi-bld-item">${bt.emoji || '🏗'} ${bt.name || b.type}
            <span class="pi-bld-mode">[${b.mode}]</span>
            <button class="pi-bld-mode-btn" onclick="UI.cycleBuildingMode('${id}','${b.id}')">⟳ режим</button>
          </div>`;
        }).join('')
      : '<span style="color:#666;font-size:11px">нет построек</span>';

    const queueHtml = inProgress.map(b => {
      const bt = Game.BUILDING_TYPES[b.type] || {};
      const pct = Math.round((b.progress / b.maxProgress) * 100);
      return `<div class="pi-queue-item">${bt.emoji || '🔨'} ${bt.name || b.type} — ${pct}%
        <div class="pi-queue-bar"><div class="pi-queue-fill" style="width:${pct}%"></div></div>
      </div>`;
    }).join('');

    document.getElementById('prov-info').innerHTML = `
      <div class="pi-row"><span class="pi-label">Контроль</span><span class="pi-val">${controlLabel}</span></div>
      <div class="pi-row"><span class="pi-label">Тип</span><span class="pi-val">${prov.typeLabel || prov.type}</span></div>
      <div class="pi-row"><span class="pi-label">Население</span><span class="pi-val">${prov.population || 0}k чел.</span></div>
      <div class="pi-row"><span class="pi-label">Укрепления</span><span class="pi-val">${prov.fortification || 0}/10</span></div>
      <div class="pi-row"><span class="pi-label">Гарнизон</span><span class="pi-val">${prov.garrison || 0} ед.</span></div>
      <div class="pi-row"><span class="pi-label">Стратег.значение</span><span class="pi-val">${prov.strategic || 0}/10</span></div>
      <hr style="border-color:#333;margin:6px 0"/>
      <div class="pi-row"><span class="pi-label">⚒ Железо</span><span class="pi-val">${rs.iron || 0}</span></div>
      <div class="pi-row"><span class="pi-label">🪨 Уголь</span><span class="pi-val">${rs.coal || 0}</span></div>
      <div class="pi-row"><span class="pi-label">🌾 Продовольствие</span><span class="pi-val">${rs.food || 0}</span></div>
      <div class="pi-row"><span class="pi-label">📦 ТНП</span><span class="pi-val">${rs.goods || 0}</span></div>
      <hr style="border-color:#333;margin:6px 0"/>
      <div class="pi-section-title">🏭 Постройки</div>
      <div class="pi-buildings">${bldHtml}</div>
      ${queueHtml ? `<div class="pi-section-title">🔨 Строительство</div><div class="pi-queue">${queueHtml}</div>` : ''}
      ${prov.control >= 50 ? `<button class="pi-build-btn" onclick="UI.showStatePanel('${id}')">+ Начать строительство</button>` : ''}
      <div style="margin-top:8px;font-size:10px;color:#888;line-height:1.5">${prov.desc || ''}</div>
    `;
  }

  function closeProvincePanel() {
    document.getElementById('province-detail').style.display = 'none';
    document.getElementById('journal-log').style.display = 'flex';
    MapRenderer.deselectProvince();
  }

  // ---- Toast notifications ----
  function showToast(message, type = '') {
    if (!toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  // ---- Ending screen ----
  function showEnding(ending, state) {
    Audio.stopMusic();
    if (ending.type === 'victory') Audio.playVictory();
    else if (ending.type === 'defeat') Audio.playDefeat();

    const modal = document.getElementById('ending-modal');
    const typeEl = document.getElementById('ending-type');
    const titleEl = document.getElementById('ending-title');
    const textEl = document.getElementById('ending-text');
    const statsEl = document.getElementById('ending-stats');

    const typeLabels = { victory: '★ ПОБЕДА РЕВОЛЮЦИИ ★', defeat: '✕ РЕВОЛЮЦИЯ РАЗГРОМЛЕНА', neutral: '◆ ПАТ — ГРАЖДАНСКАЯ ВОЙНА' };
    typeEl.textContent = typeLabels[ending.type] || ending.type;
    typeEl.className = 'ending-type ' + ending.type;
    titleEl.textContent = ending.title;
    textEl.textContent = ending.text;

    const r = state.resources;
    const days = state.daysPassed;
    const ctrlPct = MapRenderer.getRevControlPercent(state.provinces);

    statsEl.innerHTML = `
      <div class="end-stat"><div class="end-stat-val">${ctrlPct}%</div><div class="end-stat-label">КОНТРОЛЬ КАРТЫ</div></div>
      <div class="end-stat"><div class="end-stat-val">${Math.round(r.support)}</div><div class="end-stat-label">ПОДДЕРЖКА</div></div>
      <div class="end-stat"><div class="end-stat-val">${Math.round(r.morale)}</div><div class="end-stat-label">МОРАЛЬ</div></div>
      <div class="end-stat"><div class="end-stat-val">${days}</div><div class="end-stat-label">ДНЕЙ БОРЬБЫ</div></div>
      <div class="end-stat"><div class="end-stat-val">${Math.round(r.military)}</div><div class="end-stat-label">АРМИЯ</div></div>
    `;

    modal.style.display = 'flex';
  }

  // ---- Menu ----
  function showMenu() {
    Game.setSpeed(0);
    document.getElementById('menu-overlay').style.display = 'flex';
  }

  function hideMenu() {
    document.getElementById('menu-overlay').style.display = 'none';
    Game.setSpeed(Game.state.lastSpeed || 1);
  }

  function toggleMusic() {
    const on = Audio.toggleMusic();
    document.getElementById('music-label').textContent = 'Музыка: ' + (on ? 'ВКЛ' : 'ВЫКЛ');
  }

  function toggleSFX() {
    const on = Audio.toggleSFX();
    document.getElementById('sfx-label').textContent = 'Звук: ' + (on ? 'ВКЛ' : 'ВЫКЛ');
  }

  // ---- Gov spirits display ----
  function updateGovSpirits(spirits) {
    const el = document.getElementById('gov-spirits');
    if (!el) return;
    el.innerHTML = spirits.map(s =>
      `<div class="spirit-badge">🔵 ${s.name}</div>`
    ).join('');
  }

  // ---- Action buttons state ----
  function updateActionButtons(resources, cooldowns) {
    const checks = {
      'act-recruit':   () => resources.support >= 8 && resources.industry >= 5,
      'act-propaganda':() => resources.industry >= 10,
      'act-raid':      () => resources.military >= 15,
      'act-negotiate': () => resources.support >= 6,
      'act-supply':    () => resources.international >= 12,
      'act-sabotage':  () => resources.military >= 10 && resources.international >= 5,
      'act-strike':    () => resources.support >= 10,
      'act-assault':   () => resources.military >= 30 && resources.morale >= 10
    };

    for (const [id, check] of Object.entries(checks)) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      const enabled = check();
      const cd = cooldowns && cooldowns[id.replace('act-', '')];
      btn.classList.toggle('disabled', !enabled || cd > 0);

      // Update cooldown bar
      let bar = btn.querySelector('.cooldown-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'cooldown-bar';
        btn.appendChild(bar);
      }
      if (cd > 0) {
        const maxCd = 15;
        bar.style.width = (cd / maxCd * 100) + '%';
      } else {
        bar.style.width = '0%';
      }
    }
  }

  // ---- Faction info panel ----
  function showFactionPanel(factionId) {
    const fac = DATA.factions && DATA.factions[factionId];
    if (!fac) return;

    // Remove existing
    const existing = document.getElementById('faction-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'faction-modal';
    modal.className = 'faction-modal-overlay';

    // Build SVG flag
    const flagSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 120" width="180" height="120">
      <rect width="180" height="120" fill="${fac.flagBg}"/>
      ${fac.flagStripes ? fac.flagStripes.map((s, i) =>
        `<rect y="${i * 30}" width="180" height="30" fill="${s}" opacity="0.25"/>`
      ).join('') : ''}
      <text x="90" y="72" font-size="48" text-anchor="middle" fill="rgba(255,255,255,0.9)"
        font-family="serif">${fac.flagSymbol}</text>
      <rect width="180" height="120" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="3"/>
    </svg>`;

    const spiritsHtml = (fac.nationalSpirits || []).map(s => `
      <div class="ns-spirit">
        <span class="ns-icon">${s.icon}</span>
        <div class="ns-content">
          <div class="ns-name">${s.name}</div>
          <div class="ns-desc">${s.desc}</div>
        </div>
      </div>
    `).join('');

    const sideColor = fac.color || '#888';
    modal.innerHTML = `
      <div class="faction-panel" style="border-top:3px solid ${sideColor}">
        <button class="faction-panel-close" onclick="this.closest('#faction-modal').remove()">✕</button>
        <div class="fp-header">
          <div class="fp-flag">${flagSvg}</div>
          <div class="fp-info">
            <div class="fp-shortname" style="color:${sideColor}">${fac.shortName}</div>
            <div class="fp-name">${fac.name}</div>
            <div class="fp-meta">
              <span>👤 ${fac.leader}</span>
              <span>🗓 Осн. ${fac.founded}</span>
            </div>
            <div class="fp-ideology">${fac.ideology}</div>
          </div>
        </div>
        <div class="fp-desc">${fac.description}</div>
        <div class="fp-spirits-title">НАЦИОНАЛЬНЫЕ ДУХИ</div>
        <div class="fp-spirits">${spiritsHtml}</div>
      </div>
    `;

    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    document.body.appendChild(modal);
  }

  // ---- Stats Panel ----
  function showStatsPanel() {
    const panel = document.getElementById('stats-panel');
    if (!panel) return;
    renderStatsContent();
    panel.style.display = 'flex';
  }

  function hideStatsPanel() {
    const panel = document.getElementById('stats-panel');
    if (panel) panel.style.display = 'none';
  }

  function renderStatsContent() {
    const container = document.getElementById('stats-content');
    if (!container || !Game.state) return;
    const r   = Game.state.resources;
    const eco = Game.state.economy;
    const provinces = Game.state.provinces;
    const date = Game.state.date;
    const months = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];

    const revProvinces = provinces.filter(p => p.control >= 50);
    const govProvinces = provinces.filter(p => p.control <  50);
    const ctrlPct = Math.round(revProvinces.length / provinces.length * 100);

    // Sum deposits by side
    let ri=0,rc=0,rf=0,rg=0, ti=0,tc=0,tf=0,tg=0;
    provinces.forEach(p => {
      const rs = p.resources || {};
      ti += rs.iron||0; tc += rs.coal||0; tf += rs.food||0; tg += rs.goods||0;
      if (p.control >= 50) { ri += rs.iron||0; rc += rs.coal||0; rf += rs.food||0; rg += rs.goods||0; }
    });

    // Buildings
    let revBldTotal=0, govBldTotal=0;
    provinces.forEach(p => {
      const done = (p.buildings||[]).filter(b=>b.progress>= b.maxProgress).length;
      if (p.control >= 50) revBldTotal += done; else govBldTotal += done;
    });

    let totalCities=0, revCities=0;
    provinces.forEach(p => {
      (p.cities||[]).forEach(()=>{
        totalCities++;
        if (p.control >= 50) revCities++;
      });
    });
    const totalPop = provinces.reduce((s,p)=>s+(p.population||0),0);
    const revPop   = revProvinces.reduce((s,p)=>s+(p.population||0),0);

    function statRow(label, revVal, totalVal) {
      return `<tr>
        <td class="st-label">${label}</td>
        <td class="st-rev">🔴 ${revVal}</td>
        <td class="st-total">/ ${totalVal}</td>
      </tr>`;
    }
    function resRow(key, label, val, max) {
      const pct = Math.min(100,(val/max)*100).toFixed(1);
      return `<tr>
        <td class="st-label">${label}</td>
        <td class="st-rev" colspan="2">${Math.round(val)} <span class="st-bar-wrap">
          <span class="st-bar" style="width:${pct}%"></span></span>
          <span class="st-pct">${Math.round(val)}/${max}</span></td>
      </tr>`;
    }
    function ecoRow(label, ecoKey) {
      if (!eco) return '';
      const e = eco[ecoKey];
      const pct = Math.min(100,(e.stock/e.maxStock)*100).toFixed(1);
      const netColor = (e.production - e.consumption) >= 0 ? '#7c4' : '#e74';
      return `<tr>
        <td class="st-label">${label}</td>
        <td class="st-rev" colspan="2">
          <span style="color:${netColor}">${e.stock >= 0 ? '+' : ''}${Math.round(e.stock)}</span>
          &nbsp;<span class="st-bar-wrap"><span class="st-bar" style="width:${pct}%"></span></span>
          &nbsp;<span style="color:#888;font-size:10px">${Math.round(e.production)}/т → ${Math.round(e.consumption)}/т</span>
        </td>
      </tr>`;
    }

    container.innerHTML = `
      <div class="stats-date">📅 ${date.day} ${months[date.month]} ${date.year} — День ${Game.state.daysPassed}</div>

      <div class="stats-section-title">⚔ РЕСУРСЫ РЕВОЛЮЦИИ</div>
      <table class="stats-table">
        ${resRow('support',       '✊ Поддержка',       r.support,       100)}
        ${resRow('morale',        '🔥 Мораль',          r.morale,        100)}
        ${resRow('military',      '⚔ Армия',            r.military,      1000)}
        ${resRow('industry',      '⚙ Промышленность',   r.industry,      100)}
        ${resRow('international', '🌍 Межд. поддержка', r.international, 100)}
      </table>

      <div class="stats-section-title">📦 ЭКОНОМИКА (запас / поток)</div>
      <table class="stats-table">
        ${ecoRow('⚒ Железо',         'iron')}
        ${ecoRow('🪨 Уголь',          'coal')}
        ${ecoRow('🌾 Продовольствие', 'food')}
        ${ecoRow('📦 ТНП',            'goods')}
      </table>

      <div class="stats-section-title">🗺 ТЕРРИТОРИЯ</div>
      <table class="stats-table">
        <tr><td class="st-label">Провинции</td><td class="st-rev">🔴 ${revProvinces.length}</td><td class="st-total">/ ${provinces.length} (${ctrlPct}%)</td></tr>
        <tr><td class="st-label">Провинции режима</td><td class="st-rev" style="color:#4090d0">🔵 ${govProvinces.length}</td><td class="st-total">/ ${provinces.length}</td></tr>
        ${statRow('Города', revCities, totalCities)}
        ${statRow('Население', revPop+'k', totalPop+'k')}
        ${statRow('Постройки', revBldTotal, revBldTotal+govBldTotal)}
      </table>

      <div class="stats-section-title">🏭 ПРИРОДНЫЕ РЕСУРСЫ (провинций в руках революции)</div>
      <table class="stats-table">
        ${statRow('⚒ Железо',         ri, ti)}
        ${statRow('🪨 Уголь',          rc, tc)}
        ${statRow('🌾 Продовольствие', rf, tf)}
        ${statRow('📦 ТНП',            rg, tg)}
      </table>

      <div class="stats-section-title">🏆 ПРОГРЕСС</div>
      <table class="stats-table">
        <tr><td class="st-label">Скорость</td><td class="st-rev" colspan="2">${['ПАУЗА','МЕДЛЕННО','СРЕДНЕ','БЫСТРО','⚡'][Game.state.speed]}</td></tr>
        <tr><td class="st-label">Дней прошло</td><td class="st-rev" colspan="2">${Game.state.daysPassed}</td></tr>
        <tr><td class="st-label">Сложность</td><td class="st-rev" colspan="2">${Game.state.difficulty}</td></tr>
      </table>
    `;
  }

  // =====================================================================
  // ECONOMY BAR UPDATE
  // =====================================================================
  function updateEconomyDisplay(eco) {
    if (!eco) return;
    ['iron','coal','food','goods'].forEach(key => {
      const e = eco[key];
      const valEl = document.getElementById(`val-eco-${key}`);
      const barEl = document.getElementById(`bar-eco-${key}`);
      if (valEl) valEl.textContent = Math.floor(e.stock);
      if (barEl) barEl.style.width = Math.min(100, (e.stock / e.maxStock) * 100) + '%';
    });
  }

  // =====================================================================
  // STATE PANEL (construction / economy)
  // =====================================================================
  let _statePanelProvId = null;

  function showStatePanel(provId) {
    _statePanelProvId = provId || null;
    const panel = document.getElementById('state-panel');
    if (panel) panel.style.display = 'flex';
    showStateTab('build');
  }

  function hideStatePanel() {
    const panel = document.getElementById('state-panel');
    if (panel) panel.style.display = 'none';
  }

  function showStateTab(tab) {
    document.querySelectorAll('#state-panel .state-tab').forEach(t => t.classList.remove('active'));
    const btnId = tab === 'build' ? 'stab-build' : 'stab-eco';
    const btn = document.getElementById(btnId);
    if (btn) btn.classList.add('active');

    const content = document.getElementById('state-tab-content');
    if (!content) return;

    if (tab === 'build') {
      renderConstructionTab(_statePanelProvId);
    } else if (tab === 'eco') {
      renderEconomyTab();
    }
  }

  function renderConstructionTab(selectedProvId) {
    const content = document.getElementById('state-tab-content');
    if (!content || !Game.state) return;

    const provinces = Game.state.provinces.filter(p => p.control >= 50);
    if (!provinces.length) {
      content.innerHTML = '<div style="color:#888;padding:16px">Нет провинций под контролем революции</div>';
      return;
    }

    const selProv = selectedProvId
      ? provinces.find(p => p.id === selectedProvId) || provinces[0]
      : provinces[0];

    const provOpts = provinces.map(p =>
      `<option value="${p.id}" ${p.id === selProv.id ? 'selected' : ''}>${p.name}</option>`
    ).join('');

    const BT = Game.BUILDING_TYPES;
    const BET = Object.entries(BT);

    const bldOptions = BET.map(([type, bt]) => {
      const existing = (selProv.buildings || []).filter(b => b.type === type && b.progress >= b.maxProgress).length;
      const inQueue  = (selProv.buildings || []).filter(b => b.type === type && b.progress < b.maxProgress).length;
      const canBuild = Game.state.resources.industry >= bt.cost.industry && existing + inQueue < 3;
      const modeOpt  = Object.keys(bt.modes).map(m =>
        `<option value="${m}">${m}</option>`
      ).join('');
      return `<div class="build-option ${canBuild ? '' : 'build-disabled'}">
        <span class="build-emoji">${bt.emoji}</span>
        <div class="build-info">
          <div class="build-name">${bt.name}${existing ? ` (${existing})` : ''}</div>
          <div class="build-cost">⚙ ${bt.cost.industry} пром. · 🕐 ${bt.buildTime} тиков</div>
          ${inQueue ? `<div class="build-queue-badge">🔨 ${inQueue} в очереди</div>` : ''}
        </div>
        <div class="build-actions">
          <select class="build-mode-sel" id="bsel-${type}">${modeOpt}</select>
          <button class="build-start-btn" ${canBuild ? '' : 'disabled'}
            onclick="UI.doStartConstruction('${selProv.id}','${type}',document.getElementById('bsel-${type}').value)">
            Построить
          </button>
        </div>
      </div>`;
    }).join('');

    // In-progress queue
    const queue = (selProv.buildings || []).filter(b => b.progress < b.maxProgress);
    const queueHtml = queue.length ? queue.map(b => {
      const bt = BT[b.type] || {};
      const pct = Math.round((b.progress / b.maxProgress) * 100);
      return `<div class="build-queue-item">
        ${bt.emoji || '🔨'} <strong>${bt.name || b.type}</strong> [${b.mode}] — ${pct}%
        <div class="pi-queue-bar"><div class="pi-queue-fill" style="width:${pct}%"></div></div>
      </div>`;
    }).join('') : '<div style="color:#666;font-size:11px">очередь пуста</div>';

    content.innerHTML = `
      <div class="ct-prov-select">
        <label style="font-size:11px;color:#999">Провинция:</label>
        <select onchange="UI.showStatePanel(this.value); UI.showStateTab('stab-build')">${provOpts}</select>
      </div>
      <div class="ct-ind-balance">⚙ Пром: ${Math.round(Game.state.resources.industry)}</div>
      <div class="build-list">${bldOptions}</div>
      <div class="ct-queue-title">🔨 В очереди постройки</div>
      <div class="build-queue">${queueHtml}</div>
    `;
  }

  function doStartConstruction(provId, type, mode) {
    const result = Game.startConstruction(provId, type, mode);
    if (result && result.error) {
      showToast(result.error, 'bad');
    } else {
      showToast(`Начато строительство: ${Game.BUILDING_TYPES[type]?.name || type}`, 'good');
    }
    renderConstructionTab(provId);
  }

  function cycleBuildingMode(provId, buildingId) {
    if (!Game.state) return;
    const prov = Game.state.provinces.find(p => p.id === provId);
    if (!prov) return;
    const bld = (prov.buildings || []).find(b => b.id === buildingId);
    if (!bld) return;
    const bt = Game.BUILDING_TYPES[bld.type];
    if (!bt) return;
    const modes = Object.keys(bt.modes);
    const idx = modes.indexOf(bld.mode);
    const newMode = modes[(idx + 1) % modes.length];
    Game.setBuildingMode(provId, buildingId, newMode);
    showProvincePanel(provId);
  }

  function renderEconomyTab() {
    const content = document.getElementById('state-tab-content');
    if (!content || !Game.state) return;
    const eco = Game.state.economy;
    if (!eco) { content.innerHTML = '<div style="padding:12px;color:#888">Нет данных экономики</div>'; return; }

    const rows = {
      iron:  { label: '⚒ Железо',         color: '#a88' },
      coal:  { label: '🪨 Уголь',          color: '#888' },
      food:  { label: '🌾 Продовольствие', color: '#8a6' },
      goods: { label: '📦 ТНП',            color: '#8ad' }
    };

    const html = Object.entries(rows).map(([key, meta]) => {
      const e = eco[key];
      const net = e.production - e.consumption;
      const pct = Math.min(100, (e.stock / e.maxStock) * 100);
      const col = net >= 0 ? '#7c4' : '#e74';
      return `<div class="eco-row">
        <div class="eco-row-header">
          <span class="eco-row-label" style="color:${meta.color}">${meta.label}</span>
          <span class="eco-row-stock">${Math.floor(e.stock)} / ${e.maxStock}</span>
        </div>
        <div class="eco-row-bar-bg"><div class="eco-row-bar-fill" style="width:${pct}%;background:${meta.color}"></div></div>
        <div class="eco-row-flow">
          <span>📈 +${e.production.toFixed(1)}/тик</span>
          <span>📉 ${e.consumption.toFixed(1)}/тик</span>
          <span style="color:${col}">Δ ${net >= 0 ? '+' : ''}${net.toFixed(1)}</span>
        </div>
      </div>`;
    }).join('');

    content.innerHTML = `<div class="eco-detail-list">${html}</div>`;
  }

  // =====================================================================
  // SAVE / LOAD MODALS
  // =====================================================================
  let _saveTab = 'game';
  let _loadTab = 'game';

  function showSaveModal() {
    Game.setSpeed(0);
    const m = document.getElementById('save-modal');
    if (m) m.style.display = 'flex';
    setSaveTab(_saveTab);
  }

  function hideSaveModal() {
    const m = document.getElementById('save-modal');
    if (m) m.style.display = 'none';
    if (Game.state) Game.setSpeed(Game.state.lastSpeed || 1);
  }

  function setSaveTab(tab) {
    _saveTab = tab;
    document.querySelectorAll('#save-modal .sl-tab').forEach(t => t.classList.remove('active'));
    const btnId = tab === 'setup' ? 'sl-save-setup-tab' : 'sl-save-game-tab';
    const btn = document.getElementById(btnId);
    if (btn) btn.classList.add('active');
    renderSaveSlots();
  }

  function renderSaveSlots() {
    const container = document.getElementById('save-slots-content');
    if (!container) return;
    const isSetup = _saveTab === 'setup';
    const prefix  = isSetup ? 'revol_setup_' : 'revol_save_';
    const slots   = 5;
    const inGame  = !!Game.state;

    let html = '';
    for (let i = 0; i < slots; i++) {
      const raw  = localStorage.getItem(prefix + i);
      const data = raw ? JSON.parse(raw) : null;
      const label = data ? data.name || `Слот ${i + 1}` : `— Слот ${i + 1} — (пусто)`;
      const date  = data && data.savedAt
        ? new Date(data.savedAt).toLocaleString('ru-RU')
        : '';
      const isAuto = i === 0 && !isSetup ? ' (автосохранение)' : '';
      html += `<div class="slot-item ${data ? 'slot-filled' : 'slot-empty'}">
        <div class="slot-info">
          <div class="slot-name">${label}${isAuto}</div>
          ${date ? `<div class="slot-date">${date}</div>` : ''}
        </div>
        <div class="slot-btns">
          ${inGame ? `<button class="slot-save-btn" onclick="${isSetup ? `Game.saveSetup(${i});UI.renderSaveSlots()` : `Game.saveToSlot(${i})`}">
            💾 Сохранить
          </button>` : ''}
        </div>
      </div>`;
    }
    container.innerHTML = html;
  }

  function showLoadModal() {
    const m = document.getElementById('load-modal');
    if (m) m.style.display = 'flex';
    setLoadTab(_loadTab);
  }

  function hideLoadModal() {
    const m = document.getElementById('load-modal');
    if (m) m.style.display = 'none';
  }

  function setLoadTab(tab) {
    _loadTab = tab;
    document.querySelectorAll('#load-modal .sl-tab').forEach(t => t.classList.remove('active'));
    const btnId = tab === 'setup' ? 'sl-load-setup-tab' : 'sl-load-game-tab';
    const btn = document.getElementById(btnId);
    if (btn) btn.classList.add('active');
    renderLoadSlots();
  }

  function renderLoadSlots() {
    const container = document.getElementById('load-slots-content');
    if (!container) return;
    const isSetup = _loadTab === 'setup';
    const prefix  = isSetup ? 'revol_setup_' : 'revol_save_';
    const slots   = 5;

    let html = '';
    for (let i = 0; i < slots; i++) {
      const raw  = localStorage.getItem(prefix + i);
      const data = raw ? JSON.parse(raw) : null;
      const label = data ? data.name || `Слот ${i + 1}` : `— Слот ${i + 1} — (пусто)`;
      const date  = data && data.savedAt ? new Date(data.savedAt).toLocaleString('ru-RU') : '';
      const isAuto = i === 0 && !isSetup ? ' (автосохранение)' : '';
      html += `<div class="slot-item ${data ? 'slot-filled' : 'slot-empty'}">
        <div class="slot-info">
          <div class="slot-name">${label}${isAuto}</div>
          ${date ? `<div class="slot-date">${date}</div>` : ''}
        </div>
        <div class="slot-btns">
          ${data ? `<button class="slot-load-btn" onclick="${isSetup ? `Game.loadSetup(${i})` : `Game.loadFromSlot(${i})`}">
            📂 Загрузить
          </button>` : '<span class="slot-empty-label">пусто</span>'}
        </div>
      </div>`;
    }
    container.innerHTML = html;
  }

  return {
    init,
    showScreen,
    showDifficultyScreen,
    startGame,
    loadGame,
    updateResourceDisplay,
    updateEconomyDisplay,
    flashResource,
    updateDate,
    updateSpeedDisplay,
    addEventToList,
    updateActiveEffects,
    addJournalEntry,
    addLog,
    showProvincePanel,
    closeProvincePanel,
    showToast,
    showEnding,
    showMenu,
    hideMenu,
    toggleMusic,
    toggleSFX,
    updateGovSpirits,
    updateActionButtons,
    showFactionPanel,
    showStatsPanel,
    hideStatsPanel,
    renderStatsContent,
    // State panel (construction / economy)
    showStatePanel,
    hideStatePanel,
    showStateTab,
    doStartConstruction,
    cycleBuildingMode,
    // Save / Load
    showSaveModal,
    hideSaveModal,
    setSaveTab,
    renderSaveSlots,
    showLoadModal,
    hideLoadModal,
    setLoadTab,
    renderLoadSlots
  };
})();
