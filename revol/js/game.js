/**
 * РЕВОЛЮЦИЯ — Core Game Engine
 * Main game loop, state management, player actions, win/lose conditions
 */

const Game = (() => {
  'use strict';

  // =====================================================================
  // BUILDING TYPES
  // =====================================================================
  const BUILDING_TYPES = {
    factory: {
      name: 'Завод', emoji: '🏭', buildTime: 20, cost: { industry: 30 },
      modes: {
        weapons: { prod: { weapons: 3 }, cons: { iron: 3, coal: 3 } },
        goods:   { prod: { goods:  5 }, cons: { iron: 1, coal: 2 } }
      }
    },
    workshop: {
      name: 'Фабрика', emoji: '🏗', buildTime: 12, cost: { industry: 20 },
      modes: {
        goods:   { prod: { goods:   4 }, cons: { coal: 1,   iron: 0.5 } },
        weapons: { prod: { weapons: 1 }, cons: { iron: 2,   coal: 1.5 } }
      }
    },
    farm: {
      name: 'Ферма', emoji: '🌾', buildTime: 8, cost: { industry: 10 },
      modes: {
        farming: { prod: { food: 5 }, cons: { goods: 0.3 } }
      }
    }
  };

  // =====================================================================
  // GAME STATE
  // =====================================================================
  let state = null;
  let tickTimer = null;
  let gameOver = false;
  let eventPaused = false;

  const ACTION_COOLDOWN = 15; // ticks for action cooldowns
  let actionCooldowns = {};

  // =====================================================================
  // INIT
  // =====================================================================
  function init(difficulty) {
    gameOver = false;
    eventPaused = false;
    actionCooldowns = {};
    Audio.setMusicState('calm');

    const diffSettings = DATA.difficulty[difficulty];
    const startRes = { ...diffSettings.startResources };

    // Deep copy provinces
    const provinces = DATA.provinces.map(p => ({ ...p }));

    state = {
      difficulty,
      tick: 0,
      speed: 1,
      lastSpeed: 1,
      paused: false,
      activeEvent: null,
      date: { day: 1, month: 0, year: 1920 },
      daysPassed: 0,
      resources: {
        support: startRes.support,
        morale: startRes.morale,
        military: startRes.military,
        industry: startRes.industry,
        international: startRes.international
      },
      economy: {
        iron:  { production: 0, consumption: 0, stock: 50,  maxStock: 200 },
        coal:  { production: 0, consumption: 0, stock: 80,  maxStock: 300 },
        food:  { production: 0, consumption: 0, stock: 120, maxStock: 500 },
        goods: { production: 0, consumption: 0, stock: 60,  maxStock: 400 }
      },
      provinces,
      activeEffects: []
    };

    // Init subsystems
    UI.init();
    MapRenderer.render(state.provinces);
    GovAI.init(difficulty);
    EventSystem.initQueue();
    if (typeof DevMode !== 'undefined') DevMode.applyCustomNames();

    // Initial UI update
    UI.updateResourceDisplay();
    UI.updateDate(state.date);
    UI.updateSpeedDisplay(state.speed);
    UI.addLog('Революция началась. Краснов свободен. Враг не дремлет.', 'event');
    UI.addLog('Управляйте провинциями, ресурсами и событиями чтобы победить.', '');

    // Start game loop
    startLoop();
  }

  // =====================================================================
  // GAME LOOP
  // =====================================================================
  function startLoop() {
    stopLoop();
    const interval = DATA.speeds[state.speed] || 1500;
    if (interval === 0) return; // Paused
    tickTimer = setInterval(gameTick, interval);
  }

  function stopLoop() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function gameTick() {
    if (gameOver || eventPaused) return;

    state.tick++;
    advanceTime();
    updateResources();
    updateProvinces();
    processConstruction();
    updateEconomy();
    GovAI.tick(state);
    checkEvents();
    checkWinConditions();
    updateMusicState();

    // UI Updates every tick
    UI.updateResourceDisplay();
    UI.updateDate(state.date);
    UI.updateActiveEffects(state.activeEffects);
    UI.updateActionButtons(state.resources, actionCooldowns);

    // Decrement action cooldowns
    for (const k in actionCooldowns) {
      if (actionCooldowns[k] > 0) actionCooldowns[k]--;
    }

    // Autosave every 50 ticks
    if (state.tick % 50 === 0) saveGame(true, 0); // autosave → slot 0
  }

  // =====================================================================
  // TIME
  // =====================================================================
  function advanceTime() {
    // Each tick = 3 days
    state.daysPassed++;
    let day = state.date.day + 3;
    let month = state.date.month;
    let year = state.date.year;

    const daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    while (day > daysInMonth[month]) {
      day -= daysInMonth[month];
      month++;
      if (month > 11) { month = 0; year++; }
    }

    state.date = { day, month, year };
  }

  // =====================================================================
  // RESOURCE TICK UPDATES
  // =====================================================================
  function updateResources() {
    const r = state.resources;
    const provinces = state.provinces;
    const diff = state.difficulty;

    // Count province contributions
    let revProvinces = provinces.filter(p => p.control >= 55);
    let govProvinces = provinces.filter(p => p.control <= 45);
    let revPct = revProvinces.length / provinces.length;

    // Industry from controlled industrial/capital provinces
    let industryBonus = 0;
    revProvinces.forEach(p => { industryBonus += p.factories * 0.04; });
    govProvinces.forEach(p => { industryBonus -= p.factories * 0.015; });

    // Food bonus to morale
    let foodBonus = 0;
    revProvinces.forEach(p => { foodBonus += p.food * 0.01; });

    // Support natural drift based on success
    let supportDrift = (revPct - 0.5) * 0.5;   // positive if winning
    supportDrift -= (0.5 - Math.min(r.morale, 100) / 100) * 0.3; // morale affects support

    // Morale natural drift
    let moraleDrift = 0;
    if (r.support > 65) moraleDrift += 0.2;
    if (r.support < 30) moraleDrift -= 0.3;
    if (r.military < 50) moraleDrift -= 0.2;
    moraleDrift += foodBonus;

    // Military natural drift (recruitment from support)
    let militaryDrift = -0.1; // attrition
    if (r.support > 50) militaryDrift += 0.2;
    if (r.industry > 40) militaryDrift += 0.15;

    // International drift
    let intlDrift = 0;
    if (r.support > 60) intlDrift += 0.1;
    if (r.morale < 30) intlDrift -= 0.1;

    // Difficulty multiplier
    const dm = diff === 'casual' ? 0.7 : diff === 'hard' ? 1.3 : 1.0;

    // Apply active effects
    state.activeEffects = state.activeEffects.filter(e => e.remaining > 0);
    state.activeEffects.forEach(eff => {
      for (const [k, v] of Object.entries(eff.effects || {})) {
        if (k in r) r[k] += v;
      }
      eff.remaining--;
    });

    // Apply drifts
    r.support      = clamp(r.support + supportDrift, 0, 100);
    r.morale       = clamp(r.morale + moraleDrift, 0, 100);
    r.military     = clamp(r.military + militaryDrift, 0, 1000);
    r.industry     = clamp(r.industry + industryBonus, 0, 100);
    r.international = clamp(r.international + intlDrift, 0, 100);

    // Hard pressure: regime slowly recovers if not pressured
    if (diff === 'hard') {
      r.support = clamp(r.support - 0.05, 0, 100);
    }
  }

  // =====================================================================
  // PROVINCE CONTROL UPDATES
  // =====================================================================

  // Track city ownership for capture detection: cityId -> 'revolution'|'government'|'contested'
  const cityOwnership = {};

  /**
   * Determine which side controls a city based purely on its X position
   * relative to the front line within the province.
   * Left of the front line = revolution, right = government.
   * No dead-zone, no "contested" state — purely front-line driven.
   * @param {object} city  - city data object with .x
   * @param {object} prov  - province data object
   * @param {number} [ctrlOverride] - use a specific control value instead of prov.control
   */
  function getCityOwner(city, prov, ctrlOverride) {
    const ctrl = (ctrlOverride !== undefined) ? ctrlOverride : prov.control;
    const bbox = MapRenderer.getProvinceBBox(prov.id);
    if (!bbox) {
      // Fallback before map is initialised
      return ctrl >= 50 ? 'revolution' : 'government';
    }
    const frontX = bbox.x + (ctrl / 100) * bbox.width;
    // Pure front-line ownership: left side = revolution, right side = government
    return city.x < frontX ? 'revolution' : 'government';
  }

  // Helper: apply a province control delta only when NOT paused
  function applyFrontDelta(prov, delta) {
    if (state.paused) return;
    const prev = prov.control;
    prov.control = clamp(prov.control + delta, 0, 100);
    prov.garrison = Math.max(0, prov.garrison - (delta > 0 ? 0.5 : -0.2));
    MapRenderer.updateProvince(prov);
    // City capture check after explicit change
    checkCityCapture(prov, prev);
  }

  function checkCityCapture(prov, prevControl) {
    if (!prov.cities || !prov.cities.length) return;
    prov.cities.forEach(city => {
      const newCityOwner  = getCityOwner(city, prov);
      const prevCityOwner = cityOwnership[city.id] !== undefined
        ? cityOwnership[city.id]
        : getCityOwner(city, prov, prevControl);
      if (prevCityOwner !== newCityOwner) {
        cityOwnership[city.id] = newCityOwner;
        onCityCaptured(city, prov, newCityOwner);
      } else if (cityOwnership[city.id] === undefined) {
        cityOwnership[city.id] = newCityOwner;
      }
    });
  }

  function updateProvinces() {
    // NOTE: Province control no longer drifts automatically.
    // The front line ONLY moves from explicit player or AI actions.
    // This function handles map rendering AND detects city captures
    // from any source (player, AI, events) every tick.
    state.provinces.forEach(prov => {
      MapRenderer.updateProvince(prov);
      if (prov.cities) {
        prov.cities.forEach(city => {
          const newOwner = getCityOwner(city, prov);
          const prevOwner = cityOwnership[city.id];
          if (prevOwner === undefined) {
            // First tick — just record ownership
            cityOwnership[city.id] = newOwner;
          } else if (prevOwner !== newOwner) {
            // Ownership changed — trigger capture event
            cityOwnership[city.id] = newOwner;
            onCityCaptured(city, prov, newOwner);
          }
        });
      }
    });
    MapRenderer.updateCityDotColors(state.provinces);
  }

  function onCityCaptured(city, prov, capturedBy) {
    const side = capturedBy === 'revolution' ? '🔴 Революция' : '🔵 Режим';
    const msg = `${side} захватила ${city.name} в провинции ${prov.name}!`;
    UI.addLog(msg, capturedBy === 'revolution' ? 'good' : 'bad');
    UI.showToast(msg, capturedBy === 'revolution' ? 'good' : 'bad');
    MapRenderer.showBattleIcon(prov.id, capturedBy === 'revolution' ? '🔴' : '🔵');

    // Transfer province resources to the capturing side
    const res = prov.resources || {};
    if (capturedBy === 'revolution') {
      // Resource bonuses to revolutionary faction
      state.resources.industry = clamp(state.resources.industry + (res.iron || 0) * 0.5 + (res.coal || 0) * 0.4, 0, 100);
      state.resources.military = clamp(state.resources.military + (city.population || 0) * 0.02, 0, 1000);
      state.resources.morale   = clamp(state.resources.morale + 3, 0, 100);
      state.resources.support  = clamp(state.resources.support + 2, 0, 100);
      if ((res.food || 0) >= 6) state.resources.support = clamp(state.resources.support + 4, 0, 100);
    } else {
      // Government captures city — hurts revolution
      state.resources.industry = clamp(state.resources.industry - (res.iron || 0) * 0.3 - (res.coal || 0) * 0.25, 0, 100);
      state.resources.military = clamp(state.resources.military - (city.population || 0) * 0.015, 0, 1000);
      state.resources.morale   = clamp(state.resources.morale - 4, 0, 100);
    }

    // Fire a city-capture event if not paused
    if (!eventPaused && !gameOver) {
      EventSystem.scheduleEvent('ev_city_captured', 2);
      EventSystem._lastCapturedCity = { city, prov, capturedBy };
    }
  }

  // =====================================================================
  // ECONOMY SYSTEM
  // =====================================================================
  function updateEconomy() {
    const eco = state.economy;
    if (!eco) return;
    const revProvs = state.provinces.filter(p => p.control >= 50);

    // Reset rates each tick
    for (const k of Object.keys(eco)) {
      eco[k].production = 0;
      eco[k].consumption = 0;
    }

    // Province deposit production (raw extraction from controlled land)
    revProvs.forEach(p => {
      const r = p.resources || {};
      eco.iron.production  += (r.iron  || 0) * 0.4;
      eco.coal.production  += (r.coal  || 0) * 0.4;
      eco.food.production  += (r.food  || 0) * 0.4;
      eco.goods.production += (r.goods || 0) * 0.2;
    });

    // Building production and consumption (completed buildings only, revolution side)
    state.provinces.forEach(prov => {
      if (prov.control < 50) return;
      (prov.buildings || []).forEach(bld => {
        if (bld.progress < bld.maxProgress) return;
        if (bld.side !== 'revolution') return;
        const bt = BUILDING_TYPES[bld.type];
        if (!bt) return;
        const mode = bt.modes[bld.mode];
        if (!mode) return;
        for (const [k, v] of Object.entries(mode.cons || {})) {
          if (eco[k] !== undefined) eco[k].consumption += v;
        }
        for (const [k, v] of Object.entries(mode.prod || {})) {
          if (k === 'weapons') {
            state.resources.military = clamp(state.resources.military + v * 0.3, 0, 1000);
          } else if (eco[k] !== undefined) {
            eco[k].production += v;
          }
        }
      });
    });

    // Population consumes food and goods each tick
    revProvs.forEach(p => {
      eco.food.consumption  += (p.population || 0) * 0.008;
      eco.goods.consumption += (p.population || 0) * 0.006;
      eco.coal.consumption  += (p.population || 0) * 0.003;
    });

    // Update stocks: gradually fill/drain
    for (const k of Object.keys(eco)) {
      const e = eco[k];
      e.stock = clamp(e.stock + (e.production - e.consumption) * 0.1, 0, e.maxStock);
    }

    // Shortage penalties
    const foodShortage  = eco.food.stock < 10  && eco.food.production  < eco.food.consumption  * 0.7;
    const goodsShortage = eco.goods.stock < 8  && eco.goods.production < eco.goods.consumption * 0.7;
    const coalShortage  = eco.coal.stock  < 5  && eco.coal.production  < eco.coal.consumption  * 0.7;

    if (foodShortage) {
      state.resources.morale  = clamp(state.resources.morale  - 0.6, 0, 100);
      state.resources.support = clamp(state.resources.support - 0.3, 0, 100);
      if (state.tick % 15 === 0) UI.addLog('⚠ Голод! Нехватка продовольствия. Мораль падает.', 'bad');
    }
    if (goodsShortage) {
      state.resources.support = clamp(state.resources.support - 0.4, 0, 100);
      if (state.tick % 20 === 0) UI.addLog('⚠ Нехватка ТНП! Население недовольно.', 'bad');
    }
    if (coalShortage) {
      state.resources.morale = clamp(state.resources.morale - 0.2, 0, 100);
      if (state.tick % 25 === 0) UI.addLog('⚠ Нехватка угля. Заводы не работают в полную силу.', 'bad');
    }

    // Surplus bonuses
    if (eco.food.stock  > eco.food.maxStock  * 0.7) state.resources.morale  = clamp(state.resources.morale  + 0.12, 0, 100);
    if (eco.goods.stock > eco.goods.maxStock * 0.7) state.resources.support = clamp(state.resources.support + 0.06, 0, 100);

    // Industrial bonus from iron & coal availability
    const ironBonus = (eco.iron.stock  / eco.iron.maxStock)  * 1.5;
    const coalBonus = (eco.coal.stock  / eco.coal.maxStock)  * 1.2;
    state.resources.industry = clamp(state.resources.industry + (ironBonus + coalBonus) * 0.04, 0, 100);

    // Update HUD
    UI.updateEconomyDisplay(eco);
  }

  // =====================================================================
  // CONSTRUCTION SYSTEM
  // =====================================================================

  // Advance construction queue each tick
  function processConstruction() {
    state.provinces.forEach(prov => {
      if (!prov.buildings) return;
      prov.buildings.forEach(bld => {
        if (bld.progress >= bld.maxProgress) return;
        bld.progress++;
        if (bld.progress >= bld.maxProgress) {
          const bt = BUILDING_TYPES[bld.type];
          const name = bt ? bt.emoji + ' ' + bt.name : 'Постройка';
          UI.addLog(`✅ ${name} завершена в ${prov.name}!`, 'good');
          UI.showToast(`${name} в ${prov.name} готова!`, 'good');
          MapRenderer.updateBuildingIcons(state.provinces);
        }
      });
    });
  }

  // Start construction in a province (called from UI)
  function startConstruction(provId, type, mode) {
    if (!state) return false;
    const prov = state.provinces.find(p => p.id === provId);
    if (!prov) { UI.showToast('Провинция не найдена', 'bad'); return false; }

    if (prov.control < 50) {
      UI.showToast('Строительство — только в провинциях Революции!', 'bad');
      return false;
    }

    const bt = BUILDING_TYPES[type];
    if (!bt) { UI.showToast('Неизвестный тип постройки', 'bad'); return false; }

    if (state.resources.industry < bt.cost.industry) {
      UI.showToast(`Недостаточно Промышленности (нужно ${bt.cost.industry})`, 'bad');
      return false;
    }

    // Limit 3 buildings of same type per province
    if (!prov.buildings) prov.buildings = [];
    const same = prov.buildings.filter(b => b.type === type && b.side === 'revolution');
    if (same.length >= 3) {
      UI.showToast('Максимум 3 постройки одного типа в провинции', 'bad');
      return false;
    }

    state.resources.industry = clamp(state.resources.industry - bt.cost.industry, 0, 100);
    const modeKey = mode || Object.keys(bt.modes)[0];

    prov.buildings.push({
      id:          type + '_' + Date.now().toString(36),
      type,
      mode:        modeKey,
      progress:    0,
      maxProgress: bt.buildTime,
      side:        'revolution'
    });

    UI.addLog(`🔨 ${bt.emoji} ${bt.name} — строительство в ${prov.name} (${bt.buildTime} тиков)`, 'good');
    UI.showToast(`Строительство ${bt.emoji} ${bt.name} начато!`, 'good');
    MapRenderer.updateBuildingIcons(state.provinces);
    UI.updateResourceDisplay();
    return true;
  }

  // Switch building mode (weapons ↔ goods) for a completed building
  function setBuildingMode(provId, buildingId, newMode) {
    if (!state) return;
    const prov = state.provinces.find(p => p.id === provId);
    if (!prov) return;
    const bld = (prov.buildings || []).find(b => b.id === buildingId);
    if (!bld) return;
    const bt = BUILDING_TYPES[bld.type];
    if (!bt || !bt.modes[newMode]) return;
    bld.mode = newMode;
    UI.showToast(`Режим производства изменён`, 'good');
  }

  // Province adjacency map — 25 provinces (seamless redesign)
  const adjacency = {
    byelov:         ['nordmark', 'westfeld'],
    nordmark:       ['byelov', 'steinmark', 'westfeld', 'valograd'],
    steinmark:      ['nordmark', 'galtstat', 'valograd', 'dalniya'],
    galtstat:       ['steinmark', 'grenzberg', 'dalniya', 'kiravsk'],
    grenzberg:      ['galtstat', 'ostburg', 'kiravsk', 'aginsk'],
    ostburg:        ['grenzberg', 'aginsk', 'vostochny'],
    westfeld:       ['byelov', 'nordmark', 'valograd', 'bergholm'],
    valograd:       ['nordmark', 'steinmark', 'westfeld', 'dalniya', 'valograd_south', 'krasnov'],
    dalniya:        ['steinmark', 'galtstat', 'valograd', 'kiravsk', 'stepnoye', 'valograd_south', 'polye'],
    kiravsk:        ['galtstat', 'grenzberg', 'dalniya', 'aginsk', 'raiso', 'stepnoye'],
    aginsk:         ['grenzberg', 'ostburg', 'kiravsk', 'vostochny', 'mezhgore', 'ustchye_north'],
    vostochny:      ['ostburg', 'aginsk', 'ustchye_north'],
    bergholm:       ['westfeld', 'krasnov', 'bergholm_south'],
    krasnov:        ['westfeld', 'valograd', 'valograd_south', 'polye', 'bergholm', 'krasnov_south', 'portgrad'],
    valograd_south: ['valograd', 'krasnov', 'polye', 'portgrad', 'portgrad_east'],
    polye:          ['valograd_south', 'dalniya', 'krasnov', 'stepnoye', 'portgrad_east', 'stepnoye_south'],
    stepnoye:       ['dalniya', 'kiravsk', 'polye', 'raiso', 'stepnoye_south'],
    raiso:          ['kiravsk', 'stepnoye', 'mezhgore', 'ustchye_north', 'ustchye'],
    mezhgore:       ['aginsk', 'raiso', 'ustchye_north', 'ustchye'],
    ustchye_north:  ['aginsk', 'vostochny', 'raiso', 'mezhgore', 'ustchye'],
    bergholm_south: ['bergholm', 'krasnov_south'],
    krasnov_south:  ['bergholm_south', 'krasnov', 'portgrad'],
    portgrad:       ['krasnov', 'krasnov_south', 'valograd_south', 'portgrad_east'],
    portgrad_east:  ['portgrad', 'polye', 'stepnoye_south'],
    stepnoye_south: ['polye', 'stepnoye', 'portgrad_east', 'ustchye'],
    ustchye:        ['raiso', 'mezhgore', 'ustchye_north', 'stepnoye_south']
  };

  function getNeighborIds(id) {
    return adjacency[id] || [];
  }

  // =====================================================================
  // EVENTS
  // =====================================================================
  function checkEvents() {
    EventSystem.checkEvents();
  }

  function pauseForEvent() {
    eventPaused = true;
    state.lastSpeed = state.speed;
    stopLoop();
  }

  function resumeAfterEvent() {
    eventPaused = false;
    if (!gameOver) startLoop();
  }

  // =====================================================================
  // PLAYER ACTIONS
  // =====================================================================
  function doAction(actionId) {
    if (gameOver) return;
    if (actionCooldowns[actionId] > 0) {
      UI.showToast('Действие на перезарядке!', 'info');
      return;
    }
    Audio.playClick();

    const r = state.resources;
    let success = false;
    let message = '';

    switch(actionId) {
      case 'recruit': {
        if (r.support < 8 || r.industry < 5) {
          UI.showToast('Недостаточно Поддержки или Промышленности', 'bad'); return;
        }
        const gain = 15 + Math.random() * 20 + r.support * 0.1;
        r.support   = clamp(r.support - 8, 0, 100);
        r.industry  = clamp(r.industry - 5, 0, 100);
        r.military  = clamp(r.military + gain, 0, 1000);
        r.morale    = clamp(r.morale + 3, 0, 100);
        message = `Завербовано +${Math.round(gain)} бойцов`;
        success = true;
        Audio.playCrowd(0.25);
        break;
      }
      case 'propaganda': {
        if (r.industry < 10) {
          UI.showToast('Недостаточно Промышленности', 'bad'); return;
        }
        const gain = 8 + Math.random() * 8 + r.morale * 0.05;
        r.industry  = clamp(r.industry - 10, 0, 100);
        r.support   = clamp(r.support + gain, 0, 100);
        r.international = clamp(r.international + 3, 0, 100);
        // Boost some province controls only if NOT paused
        if (!state.paused) {
          const lowCtrl = state.provinces.filter(p => p.control < 60).slice(0, 2);
          lowCtrl.forEach(p => {
            applyFrontDelta(p, 3 + Math.random() * 3);
          });
          GovAI.onPlayerAction('propaganda', 0.6);
        }
        message = state.paused
          ? `Пропаганда: +${Math.round(gain)} Поддержки (пауза — фронт не сдвигается)`
          : `Пропаганда: +${Math.round(gain)} Поддержки`;
        success = true;
        Audio.playRadio();
        break;
      }
      case 'raid': {
        if (r.military < 15) {
          UI.showToast('Недостаточно Военной Силы', 'bad'); return;
        }
        // Raid a contested province
        const target = state.provinces
          .filter(p => p.control < 65)
          .sort((a, b) => b.strategic - a.strategic)[0];
        if (!target) { UI.showToast('Нет подходящих целей', 'info'); return; }

        const gain = 5 + Math.random() * 10;
        const ml_cost = 15 + Math.random() * 5;
        r.military  = clamp(r.military - ml_cost, 0, 1000);
        r.support   = clamp(r.support - 5, 0, 100);
        r.morale    = clamp(r.morale + 5, 0, 100);
        if (!state.paused) {
          applyFrontDelta(target, gain);
          target.garrison = Math.max(0, target.garrison - 20);
          MapRenderer.showBattleIcon(target.id, '⚔');
          GovAI.onPlayerAction('assault', 0.5);
          Audio.playBoom(0.4);
          message = `Рейд в ${target.name}: +${Math.round(gain)}% контроля`;
        } else {
          message = `Рейд подготовлен (пауза — фронт не сдвигается)`;
        }
        success = true;
        break;
      }
      case 'negotiate': {
        if (r.support < 6) {
          UI.showToast('Недостаточно Поддержки', 'bad'); return;
        }
        const int_gain = 8 + Math.random() * 8;
        const sup_gain = 4 + Math.random() * 4;
        r.support = clamp(r.support - 6 + sup_gain, 0, 100);
        r.international = clamp(r.international + int_gain, 0, 100);
        r.morale = clamp(r.morale + 2, 0, 100);
        message = `Дипломатия: +${Math.round(int_gain)} Международной поддержки`;
        success = true;
        break;
      }
      case 'supply': {
        if (r.international < 12) {
          UI.showToast('Недостаточно Международной поддержки', 'bad'); return;
        }
        const ind_gain = 15 + Math.random() * 10;
        const mil_gain = 10 + Math.random() * 10;
        r.international = clamp(r.international - 12, 0, 100);
        r.industry   = clamp(r.industry + ind_gain, 0, 100);
        r.military   = clamp(r.military + mil_gain, 0, 1000);
        r.morale     = clamp(r.morale + 5, 0, 100);
        message = `Поставки прибыли: +${Math.round(ind_gain)} Пром-ть, +${Math.round(mil_gain)} Армия`;
        success = true;
        Audio.playMarching();
        break;
      }
      case 'sabotage': {
        if (r.military < 10 || r.international < 5) {
          UI.showToast('Недостаточно ресурсов для диверсии', 'bad'); return;
        }
        r.military = clamp(r.military - 10, 0, 1000);
        r.international = clamp(r.international - 5, 0, 100);
        GovAI.onPlayerAction('sabotage', 1);
        // Sabotage industrial provinces under regime control (no front movement)
        const govIndustrial = state.provinces.filter(p => p.control < 40 && p.factories >= 4);
        govIndustrial.slice(0, 1).forEach(p => {
          p.factories = Math.max(1, p.factories - 1);
          MapRenderer.showBattleIcon(p.id, '💣');
        });
        r.morale = clamp(r.morale + 5, 0, 100);
        Audio.playBoom(0.6);
        message = 'Диверсия проведена — заводы режима повреждены';
        success = true;
        break;
      }
      case 'strike': {
        if (r.support < 10) {
          UI.showToast('Недостаточно Народной поддержки', 'bad'); return;
        }
        r.support = clamp(r.support - 10, 0, 100);
        GovAI.onPlayerAction('strike', 1);
        // Increase international pressure
        r.international = clamp(r.international + 8, 0, 100);
        r.morale = clamp(r.morale + 6, 0, 100);
        message = 'Забастовки охватили заводы режима!';
        success = true;
        Audio.playCrowd(0.4);
        break;
      }
      case 'assault': {
        if (r.military < 30 || r.morale < 10) {
          UI.showToast('Недостаточно Армии или Морального духа', 'bad'); return;
        }
        // Major assault: target the most strategically important province
        const targets = state.provinces
          .filter(p => p.control < 70)
          .sort((a, b) => (b.strategic + (100 - b.control) / 10) - (a.strategic + (100 - a.control) / 10));

        if (targets.length === 0) { UI.showToast('Все провинции под контролем!', 'good'); return; }

        const target = targets[0];
        const successChance = Math.max(0.3, (r.military / 200) - 0.2);
        const roll = Math.random();

        r.military = clamp(r.military - 30, 0, 1000);
        r.morale   = clamp(r.morale - 10, 0, 100);

        if (state.paused) {
          message = `Наступление подготовлено (пауза — фронт не сдвигается)`;
          success = true;
        } else if (roll < successChance) {
          const gain = 15 + Math.random() * 20;
          applyFrontDelta(target, gain);
          target.garrison = Math.max(0, target.garrison - 50);
          MapRenderer.showBattleIcon(target.id, '🔴');
          r.morale = clamp(r.morale + 8, 0, 100);
          GovAI.onPlayerAction('assault', 1);
          Audio.playBoom(0.7);
          message = `Наступление на ${target.name}: захвачено +${Math.round(gain)}% территории!`;
          success = true;
        } else {
          r.military = clamp(r.military - 15, 0, 1000);
          r.morale   = clamp(r.morale - 8, 0, 100);
          MapRenderer.showBattleIcon(target.id, '💀');
          Audio.playBoom(0.5);
          message = `Наступление на ${target.name} отбито! Потери!`;
          success = false;
        }
        break;
      }
    }

    if (message) {
      UI.showToast(message, success ? 'good' : 'bad');
      UI.addLog(message, success ? 'good' : 'bad');
    }

    if (success) {
      actionCooldowns[actionId] = ACTION_COOLDOWN;
      UI.updateResourceDisplay();
    }
  }

  // =====================================================================
  // SPEED CONTROL
  // =====================================================================
  function setSpeed(speed) {
    if (gameOver) return;
    state.speed = speed;
    state.paused = (speed === 0);
    state.lastSpeed = speed > 0 ? speed : state.lastSpeed;
    stopLoop();
    if (speed > 0 && !eventPaused) startLoop();
    UI.updateSpeedDisplay(speed);

    // Adjust music intensity
    if (speed >= 3) Audio.setMusicState('tense');
    else Audio.setMusicState('calm');
  }

  // =====================================================================
  // MUSIC STATE BASED ON GAME STATE
  // =====================================================================
  function updateMusicState() {
    const r = state.resources;
    const ctrl = MapRenderer.getRevControlPercent(state.provinces);

    if (ctrl > 70 || r.military > 300) {
      Audio.setMusicState('battle');
    } else if (ctrl < 30 || r.morale < 30) {
      Audio.setMusicState('tense');
    } else {
      Audio.setMusicState('calm');
    }
  }

  // =====================================================================
  // WIN/LOSE CONDITIONS
  // =====================================================================
  function checkWinConditions() {
    if (gameOver) return;

    const r = state.resources;
    const ctrlPct = MapRenderer.getRevControlPercent(state.provinces);

    const context = {
      r,
      controlPercent: ctrlPct,
      daysPassed: state.daysPassed
    };

    // Check if Valograd (capital) is captured — major milestone
    const capital = state.provinces.find(p => p.id === 'valograd');
    if (capital && capital.control >= 70 && !state.capitalWarned) {
      state.capitalWarned = true;
      UI.showToast('⚡ Валоград почти под контролем революции!', 'info');
      Audio.playAlert();
    }

    // Check endings
    for (const ending of DATA.endings) {
      if (ending.condition(context)) {
        triggerEnding(ending);
        return;
      }
    }
  }

  function triggerEnding(ending) {
    gameOver = true;
    stopLoop();
    setTimeout(() => {
      UI.showEnding(ending, state);
    }, 1000);
  }

  // =====================================================================
  // SAVE / LOAD
  // =====================================================================
  function saveGame(auto = false, slot = 0) {
    try {
      const key = `revol_save_${slot}`;
      const saveData = {
        state: JSON.parse(JSON.stringify(state)),
        version: '1.1',
        savedAt: Date.now(),
        name: auto ? 'Автосохранение' : `${new Date().toLocaleDateString('ru-RU')}`
      };
      localStorage.setItem(key, JSON.stringify(saveData));
      if (!auto) UI.showToast('Игра сохранена', 'good');
    } catch(e) {
      UI.showToast('Ошибка сохранения', 'bad');
    }
  }

  function saveToSlot(slotIdx) {
    saveGame(false, slotIdx);
    UI.renderSaveSlots();
  }

  function saveSetup(slotIdx) {
    try {
      const setupData = {
        provinces: JSON.parse(JSON.stringify(state.provinces.map(p => ({
          id: p.id, control: p.control, buildings: p.buildings || []
        })))),
        difficulty: state.difficulty,
        savedAt: Date.now(),
        name: `Сетап ${new Date().toLocaleDateString('ru-RU')}`
      };
      localStorage.setItem(`revol_setup_${slotIdx}`, JSON.stringify(setupData));
      UI.showToast('Сетап сохранён', 'good');
      UI.renderSaveSlots();
    } catch(e) {
      UI.showToast('Ошибка сохранения сетапа', 'bad');
    }
  }

  function loadFromSlot(slotIdx) {
    const key = `revol_save_${slotIdx}`;
    const saved = localStorage.getItem(key);
    if (!saved) { UI.showToast('Слот пуст', 'info'); return; }
    try {
      const data = JSON.parse(saved);
      const inGame = document.getElementById('game-screen')?.classList.contains('active');
      if (!inGame) {
        UI.showScreen('game-screen');
        Audio.resume();
        setTimeout(() => { Audio.startMusic(); loadState(data); }, 300);
      } else {
        loadState(data);
      }
      UI.hideLoadModal();
    } catch(e) {
      UI.showToast('Ошибка загрузки', 'bad');
    }
  }

  function loadSetup(slotIdx) {
    const key = `revol_setup_${slotIdx}`;
    const saved = localStorage.getItem(key);
    if (!saved) { UI.showToast('Слот пуст', 'info'); return; }
    try {
      const setup = JSON.parse(saved);
      // Apply control/buildings from the setup to DATA.provinces
      setup.provinces.forEach(sp => {
        const prov = DATA.provinces.find(p => p.id === sp.id);
        if (prov) {
          prov.control   = sp.control;
          prov.buildings = sp.buildings || [];
        }
      });
      UI.showToast('Сетап загружен — выберите сложность и начните игру', 'good');
      UI.hideLoadModal();
      UI.showScreen('difficulty-screen');
    } catch(e) {
      UI.showToast('Ошибка загрузки сетапа', 'bad');
    }
  }

  function loadState(data) {
    if (!data || !data.state) throw new Error('Invalid save data');

    gameOver = false;
    eventPaused = false;
    actionCooldowns = {};

    state = data.state;
    state.activeEvent = null;

    // Migrate saves that pre-date the economy system
    if (!state.economy) {
      state.economy = {
        iron:  { production: 0, consumption: 0, stock: 50,  maxStock: 200 },
        coal:  { production: 0, consumption: 0, stock: 80,  maxStock: 300 },
        food:  { production: 0, consumption: 0, stock: 120, maxStock: 500 },
        goods: { production: 0, consumption: 0, stock: 60,  maxStock: 400 }
      };
    }
    // Migrate provinces that lack buildings array
    state.provinces.forEach(p => { if (!p.buildings) p.buildings = []; });

    UI.init();
    MapRenderer.render(state.provinces);
    GovAI.init(state.difficulty);
    EventSystem.initQueue();
    if (typeof DevMode !== 'undefined') DevMode.applyCustomNames();

    UI.updateResourceDisplay();
    UI.updateDate(state.date);
    UI.updateSpeedDisplay(state.speed);
    UI.addLog('Игра загружена. Продолжаем борьбу.', 'event');

    startLoop();
  }

  // =====================================================================
  // UTILITY
  // =====================================================================
  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  // =====================================================================
  // PUBLIC API
  // =====================================================================
  return {
    get state()        { return state; },
    get BUILDING_TYPES(){ return BUILDING_TYPES; },
    get economy()      { return state ? state.economy : null; },
    init,
    gameTick,
    setSpeed,
    doAction,
    pauseForEvent,
    resumeAfterEvent,
    saveGame,
    saveToSlot,
    saveSetup,
    loadState,
    loadFromSlot,
    loadSetup,
    startConstruction,
    setBuildingMode
  };
})();
