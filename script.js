// ================================
// POKÉDEX COMPLETA + FORMAS ESPECIALES
// ================================

const API_BASE = 'https://pokeapi.co/api/v2';
const CACHE_MASTER = 'pokedex_master_v4';
const CACHE_SPECIAL = 'pokedex_special_v1';
const CACHE_DETAILS = 'pokedex_details_v2';

// ---------- ESTADO GLOBAL ----------
let standardPokemon = [];      // id <= 1025, regiones estándar
let specialForms = [];         // formas alternativas (mega, gmax, regionales...)
let currentRegion = 'kanto';
let currentTypeFilter = null;
let currentSearchTerm = '';
let currentPage = 0;
const PAGE_SIZE = 36;
let isLoadingMore = false;
let hasMore = true;

let currentModalPokemon = null;
let isShiny = false;
let radarChart = null;

// DOM
const DOM = {
    grid: document.getElementById('pokedex'),
    skeleton: document.getElementById('skeleton-container'),
    search: document.getElementById('search'),
    count: document.getElementById('results-count'),
    typeFilters: document.getElementById('type-filters'),
    resetBtn: document.getElementById('reset-filters'),
    modal: document.getElementById('modal'),
    closeBtn: document.getElementById('close'),
    prevBtn: document.getElementById('prev-btn'),
    nextBtn: document.getElementById('next-btn'),
    img: document.getElementById('modal-img'),
    name: document.getElementById('modal-name'),
    types: document.getElementById('modal-types'),
    desc: document.getElementById('modal-description'),
    stats: document.getElementById('modal-stats'),
    extra: document.getElementById('modal-extra'),
    evolutions: document.getElementById('evolutions-container'),
    shinyBtn: document.getElementById('toggle-shiny'),
    cryBtn: document.getElementById('play-cry'),
    loadMoreBtn: document.getElementById('load-more-btn'),
    regionContainer: document.getElementById('region-buttons')
};

// Tokens de tipos (igual que antes)
const typeTokens = {
    fire: { name: "Fuego", color: "#ef4444" },
    water: { name: "Agua", color: "#3b82f6" },
    grass: { name: "Planta", color: "#10b981" },
    electric: { name: "Eléctrico", color: "#eab308" },
    poison: { name: "Veneno", color: "#8b5cf6" },
    bug: { name: "Bicho", color: "#84cc16" },
    normal: { name: "Normal", color: "#94a3b8" },
    flying: { name: "Volador", color: "#6366f1" },
    ground: { name: "Tierra", color: "#d97706" },
    fairy: { name: "Hada", color: "#ec4899" },
    fighting: { name: "Lucha", color: "#f43f5e" },
    psychic: { name: "Psíquico", color: "#d946ef" },
    rock: { name: "Roca", color: "#a8a29e" },
    ghost: { name: "Fantasma", color: "#7c3aed" },
    ice: { name: "Hielo", color: "#06b6d4" },
    dragon: { name: "Dragón", color: "#3b82f6" },
    steel: { name: "Acero", color: "#64748b" },
    dark: { name: "Siniestro", color: "#1e293b" }
};

const statLabels = { hp: "HP", attack: "ATK", defense: "DEF", "special-attack": "SPA", "special-defense": "SPD", speed: "SPE" };

// ---------- UTILIDADES ----------
function determineRegion(id, name) {
    if (id >= 1 && id <= 151) return 'kanto';
    if (id >= 152 && id <= 251) return 'johto';
    if (id >= 252 && id <= 386) return 'hoenn';
    if (id >= 387 && id <= 493) return 'sinnoh';
    if (id >= 494 && id <= 649) return 'unova';
    if (id >= 650 && id <= 721) return 'kalos';
    if (id >= 722 && id <= 809) return 'alola';
    if (id >= 810 && id <= 905) return 'galar';
    if (id >= 906 && id <= 1025) return 'paldea';
    return 'special';
}

function isSpecialForm(name) {
    const lower = name.toLowerCase();
    return lower.includes('-mega') || lower.includes('-gmax') || 
           lower.includes('-alola') || lower.includes('-galar') || 
           lower.includes('-hisui') || lower.includes('-paldea') ||
           lower.includes('-totem') || lower.includes('-starter') ||
           /-mega-x$/.test(lower) || /-mega-y$/.test(lower);
}

// Obtener lista base (hasta ID 1025) y formas especiales
async function fetchMasterData() {
    // Intentar caché
    const cachedStandard = localStorage.getItem(CACHE_MASTER);
    const cachedSpecial = localStorage.getItem(CACHE_SPECIAL);
    if (cachedStandard && cachedSpecial) {
        standardPokemon = JSON.parse(cachedStandard);
        specialForms = JSON.parse(cachedSpecial);
        return;
    }

    // Obtener lista completa de la API (hasta 2000)
    const response = await fetch(`${API_BASE}/pokemon?limit=2000`);
    const data = await response.json();
    const allResults = data.results;
    
    const standard = [];
    const special = [];
    
    for (const item of allResults) {
        const urlParts = item.url.split('/');
        const id = parseInt(urlParts[urlParts.length - 2]);
        const name = item.name;
        
        // Si es forma especial o ID mayor a 1025, va a specialForms
        if (id > 1025 || isSpecialForm(name)) {
            special.push({ id, name, region: 'special', isSpecial: true });
        } else {
            const region = determineRegion(id, name);
            standard.push({ id, name, region, isSpecial: false });
        }
    }
    
    // Ordenar por ID
    standard.sort((a,b) => a.id - b.id);
    special.sort((a,b) => a.id - b.id);
    
    standardPokemon = standard;
    specialForms = special;
    
    localStorage.setItem(CACHE_MASTER, JSON.stringify(standard));
    localStorage.setItem(CACHE_SPECIAL, JSON.stringify(special));
}

// Cargar detalles de un lote de Pokémon (para grid)
async function enrichPokemonBatch(pokemonArray) {
    const toFetch = pokemonArray.filter(p => !p.types);
    if (toFetch.length === 0) return;
    
    const promises = toFetch.map(async (p) => {
        try {
            const res = await fetch(`${API_BASE}/pokemon/${p.id}`);
            const data = await res.json();
            p.types = data.types.map(t => t.type.name);
            p.image = data.sprites.other?.["official-artwork"]?.front_default || data.sprites.front_default;
            p.shiny = data.sprites.other?.["official-artwork"]?.front_shiny || data.sprites.front_shiny;
            p.stats = data.stats.map(s => ({ name: s.stat.name, value: s.base_stat }));
            p.height = data.height;
            p.weight = data.weight;
            p.abilities = data.abilities.map(a => a.ability.name);
            p.cry = data.cries?.latest || null;
            p.speciesUrl = data.species.url;
        } catch (err) {
            console.warn(`Error cargando ${p.name}`, err);
        }
    });
    await Promise.all(promises);
}

// Obtener lista combinada según región/filtros
function getFilteredList() {
    let list = [];
    if (currentRegion === 'special') {
        list = [...specialForms];
    } else if (currentRegion === 'all') {
        list = [...standardPokemon, ...specialForms];
    } else {
        list = standardPokemon.filter(p => p.region === currentRegion);
    }
    
    // Búsqueda por texto
    if (currentSearchTerm) {
        list = list.filter(p => p.name.includes(currentSearchTerm) || String(p.id).includes(currentSearchTerm));
    }
    
    // Filtro por tipo (requiere cargar tipos, se hará después de paginar)
    return list;
}

// Renderizado paginado (con acumulación)
async function renderCurrentView(reset = true) {
    if (reset) {
        currentPage = 0;
        DOM.grid.innerHTML = '';
        hasMore = true;
    }
    
    // Mostrar skeleton
    DOM.skeleton.classList.remove('hidden');
    DOM.grid.classList.add('hidden');
    DOM.loadMoreBtn.style.display = 'none';
    
    let filtered = getFilteredList();
    
    // Si hay filtro de tipo, necesitamos cargar los tipos de los Pokémon que aún no lo tienen
    if (currentTypeFilter) {
        // Tomar una muestra suficiente para la página actual (para no cargar todos)
        const start = currentPage * PAGE_SIZE;
        const end = start + PAGE_SIZE;
        const pageItems = filtered.slice(start, end);
        await enrichPokemonBatch(pageItems);
        // Ahora filtrar por tipo
        filtered = filtered.filter(p => p.types && p.types.includes(currentTypeFilter));
        // Recalcular página porque el filtro puede cambiar el total
        // Para simplificar, reiniciamos la página si hay filtro de tipo activo
        if (reset === false && currentPage > 0) {
            // Podría causar discrepancias, mejor reiniciamos
            currentPage = 0;
            filtered = getFilteredList().filter(p => p.types && p.types.includes(currentTypeFilter));
        }
    }
    
    // Actualizar contador
    DOM.count.textContent = filtered.length;
    
    // Paginación
    const startIdx = currentPage * PAGE_SIZE;
    const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);
    hasMore = (startIdx + PAGE_SIZE) < filtered.length;
    
    if (pageItems.length === 0 && currentPage === 0) {
        DOM.grid.innerHTML = '<p style="text-align:center; grid-column: 1/-1; color: #94a3b8;">No se encontraron Pokémon.</p>';
        DOM.skeleton.classList.add('hidden');
        DOM.grid.classList.remove('hidden');
        return;
    }
    
    // Enriquecer los items de la página si es necesario
    await enrichPokemonBatch(pageItems);
    
    // Añadir tarjetas al grid
    appendGridCards(pageItems);
    
    DOM.skeleton.classList.add('hidden');
    DOM.grid.classList.remove('hidden');
    
    if (hasMore) {
        DOM.loadMoreBtn.style.display = 'flex';
    } else {
        DOM.loadMoreBtn.style.display = 'none';
    }
}

function appendGridCards(pokemonArray) {
    const fragment = document.createDocumentFragment();
    
    pokemonArray.forEach(pokemon => {
        const card = document.createElement('article');
        card.className = 'pokemon-card';
        const mainType = pokemon.types?.[0] || 'normal';
        card.style.setProperty('--type-color', typeTokens[mainType]?.color || '#94a3b8');
        
        // Determinar etiqueta especial si la hay
        let specialTag = '';
        if (pokemon.isSpecial || currentRegion === 'special') {
            const nameLower = pokemon.name.toLowerCase();
            if (nameLower.includes('-mega')) specialTag = '<span class="special-badge mega">MEGA</span>';
            else if (nameLower.includes('-gmax')) specialTag = '<span class="special-badge gmax">G-MAX</span>';
            else if (nameLower.includes('-alola')) specialTag = '<span class="special-badge regional">ALOLA</span>';
            else if (nameLower.includes('-galar')) specialTag = '<span class="special-badge regional">GALAR</span>';
            else if (nameLower.includes('-hisui')) specialTag = '<span class="special-badge regional">HISUI</span>';
            else if (nameLower.includes('-paldea')) specialTag = '<span class="special-badge regional">PALDEA</span>';
            else specialTag = '<span class="special-badge">ESPECIAL</span>';
        }
        
        const typesHTML = (pokemon.types || []).map(t => 
            `<span class="type-tag" style="background-color: ${typeTokens[t]?.color || '#333'}">${typeTokens[t]?.name || t}</span>`
        ).join('');
        
        card.innerHTML = `
            <span class="card-id">#${String(pokemon.id).padStart(4, '0')}</span>
            <div class="card-img-wrapper">
                <img src="${pokemon.image || ''}" alt="${pokemon.name}" loading="lazy" onload="this.classList.add('loaded')">
            </div>
            <h3 class="card-title">${pokemon.name.replace(/-/g, ' ')}</h3>
            ${specialTag}
            <div class="card-types">${typesHTML || '<span class="type-tag">??</span>'}</div>
        `;
        
        card.addEventListener('click', () => openModal(pokemon));
        fragment.appendChild(card);
    });
    
    DOM.grid.appendChild(fragment);
}

// Cargar más (paginación)
async function loadMore() {
    if (isLoadingMore || !hasMore) return;
    isLoadingMore = true;
    DOM.loadMoreBtn.textContent = "Cargando...";
    
    currentPage++;
    await renderCurrentView(false); // false = no reiniciar el grid
    
    DOM.loadMoreBtn.textContent = "Cargar más Pokémon";
    isLoadingMore = false;
}

// ---------- FILTROS DE TIPO ----------
function buildTypeFilters() {
    const types = Object.keys(typeTokens);
    DOM.typeFilters.innerHTML = types.map(type => 
        `<button class="type-btn" data-type="${type}" style="--type-color: ${typeTokens[type].color}">${typeTokens[type].name}</button>`
    ).join('');
    
    DOM.typeFilters.addEventListener('click', async (e) => {
        if (!e.target.classList.contains('type-btn')) return;
        const type = e.target.dataset.type;
        
        if (currentTypeFilter === type) {
            currentTypeFilter = null;
            document.querySelectorAll('.type-btn').forEach(btn => btn.classList.remove('active'));
        } else {
            currentTypeFilter = type;
            document.querySelectorAll('.type-btn').forEach(btn => btn.classList.remove('active'));
            e.target.classList.add('active');
        }
        // Reiniciar página y limpiar grid
        currentPage = 0;
        DOM.grid.innerHTML = '';
        await renderCurrentView(true);
    });
}

// ---------- SELECCIÓN DE REGIÓN ----------
function setupRegionSelector() {
    const buttons = document.querySelectorAll('.region-btn');
    buttons.forEach(btn => {
        btn.addEventListener('click', async () => {
            const region = btn.dataset.region;
            if (currentRegion === region) return;
            currentRegion = region;
            buttons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentPage = 0;
            currentTypeFilter = null;
            currentSearchTerm = '';
            DOM.search.value = '';
            document.querySelectorAll('.type-btn').forEach(btn => btn.classList.remove('active'));
            DOM.grid.innerHTML = ''; // Limpiar grid
            await renderCurrentView(true);
        });
    });
}

// Búsqueda
DOM.search.addEventListener('input', async (e) => {
    currentSearchTerm = e.target.value.toLowerCase().trim();
    currentPage = 0;
    DOM.grid.innerHTML = '';
    await renderCurrentView(true);
});

DOM.resetBtn.addEventListener('click', async () => {
    DOM.search.value = '';
    currentSearchTerm = '';
    currentTypeFilter = null;
    currentRegion = 'kanto';
    document.querySelectorAll('.region-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelector('.region-btn[data-region="kanto"]').classList.add('active');
    document.querySelectorAll('.type-btn').forEach(btn => btn.classList.remove('active'));
    currentPage = 0;
    DOM.grid.innerHTML = '';
    await renderCurrentView(true);
});

// ---------- MODAL (con navegación mejorada) ----------
async function openModal(pokemon) {
    if (!pokemon.types) await enrichPokemonBatch([pokemon]);
    currentModalPokemon = pokemon;
    isShiny = false;
    DOM.shinyBtn.classList.remove('active');
    
    const mainColor = typeTokens[pokemon.types?.[0]]?.color || '#94a3b8';
    document.querySelector('.modal-box').style.setProperty('--type-color', mainColor);
    
    DOM.img.src = isShiny ? (pokemon.shiny || pokemon.image) : pokemon.image;
    DOM.name.textContent = pokemon.name.replace(/-/g, ' ');
    DOM.types.innerHTML = (pokemon.types || []).map(t => `<span class="type-tag" style="background-color: ${typeTokens[t].color}">${typeTokens[t].name}</span>`).join('');
    
    renderStats(pokemon, mainColor);
    renderBiometrics(pokemon);
    
    DOM.modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    
    await fetchLoreAndEvolutions(pokemon);
    updateNavButtons();
}

function renderStats(pokemon, color) {
    const stats = pokemon.stats || [];
    DOM.stats.innerHTML = stats.map(s => `
        <div class="stat-row">
            <div class="stat-header"><span>${statLabels[s.name]}</span><span>${s.value}</span></div>
            <div class="stat-track">
                <div class="stat-fill" style="width: ${(s.value / 150) * 100}%; background: ${color}"></div>
            </div>
        </div>
    `).join('');
    
    const ctx = document.getElementById('stats-radar-chart').getContext('2d');
    if (radarChart) radarChart.destroy();
    Chart.defaults.color = '#94a3b8';
    radarChart = new Chart(ctx, {
        type: 'radar',
        data: {
            labels: Object.values(statLabels),
            datasets: [{
                data: stats.map(s => s.value),
                backgroundColor: `${color}40`,
                borderColor: color,
                borderWidth: 2,
                pointBackgroundColor: '#fff'
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { r: { max: 150, ticks: { display: false } } } }
    });
}

function renderBiometrics(pokemon) {
    const abilityName = pokemon.abilities?.[0]?.replace('-', ' ') || 'Desconocida';
    DOM.extra.innerHTML = `
        <div class="bio-item"><p>Altura</p><h4>${(pokemon.height / 10).toFixed(1)} m</h4></div>
        <div class="bio-item"><p>Peso</p><h4>${(pokemon.weight / 10).toFixed(1)} kg</h4></div>
        <div class="bio-item"><p>Habilidad Vital</p><h4>${abilityName}</h4></div>
    `;
}

async function fetchLoreAndEvolutions(pokemon) {
    DOM.desc.textContent = "Analizando biometría...";
    DOM.evolutions.innerHTML = "<span style='color: #94a3b8; font-size: 0.8rem;'>Trazando ADN...</span>";
    if (!pokemon.speciesUrl) return;
    try {
        const speciesRes = await fetch(pokemon.speciesUrl);
        const speciesData = await speciesRes.json();
        const entry = speciesData.flavor_text_entries.find(e => e.language.name === "es" || e.language.name === "en");
        DOM.desc.textContent = entry ? entry.flavor_text.replace(/[\n\f]/g, ' ') : "Sin registros.";
        
        const evoRes = await fetch(speciesData.evolution_chain.url);
        const evoData = await evoRes.json();
        const chain = [];
        let curr = evoData.chain;
        while (curr) {
            const id = parseInt(curr.species.url.split('/').filter(Boolean).pop());
            chain.push({ id, name: curr.species.name });
            if (curr.evolves_to.length > 1) {
                curr.evolves_to.forEach(branch => {
                    const bId = parseInt(branch.species.url.split('/').filter(Boolean).pop());
                    chain.push({ id: bId, name: branch.species.name });
                });
                break;
            }
            curr = curr.evolves_to[0];
        }
        if (chain.length < 2) {
            DOM.evolutions.innerHTML = "<span style='color:#94a3b8;'>No evoluciona</span>";
            return;
        }
        DOM.evolutions.innerHTML = chain.map((evo, i) => `
            <div class="evo-step" onclick="jumpToPokemon(${evo.id})">
                <img src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${evo.id}.png" alt="${evo.name}">
                <span>${evo.name}</span>
            </div>
            ${(i < chain.length - 1 && chain.length <= 3) ? '<div class="evo-arrow">›</div>' : ''}
        `).join('');
    } catch (e) {
        DOM.desc.textContent = "Error al cargar datos.";
    }
}

window.jumpToPokemon = (id) => {
    let all = [...standardPokemon, ...specialForms];
    const target = all.find(p => p.id === id);
    if (target) openModal(target);
};

function updateNavButtons() {
    let list = getFilteredList();
    if (currentTypeFilter) list = list.filter(p => p.types && p.types.includes(currentTypeFilter));
    const index = list.findIndex(p => p.id === currentModalPokemon.id);
    DOM.prevBtn.style.visibility = index > 0 ? 'visible' : 'hidden';
    DOM.nextBtn.style.visibility = index < list.length - 1 ? 'visible' : 'hidden';
}

DOM.prevBtn.addEventListener('click', () => {
    let list = getFilteredList();
    if (currentTypeFilter) list = list.filter(p => p.types && p.types.includes(currentTypeFilter));
    const index = list.findIndex(p => p.id === currentModalPokemon.id);
    if (index > 0) openModal(list[index - 1]);
});

DOM.nextBtn.addEventListener('click', () => {
    let list = getFilteredList();
    if (currentTypeFilter) list = list.filter(p => p.types && p.types.includes(currentTypeFilter));
    const index = list.findIndex(p => p.id === currentModalPokemon.id);
    if (index < list.length - 1) openModal(list[index + 1]);
});

DOM.shinyBtn.addEventListener('click', () => {
    isShiny = !isShiny;
    DOM.shinyBtn.classList.toggle('active');
    DOM.img.style.opacity = '0';
    setTimeout(() => {
        DOM.img.src = isShiny ? (currentModalPokemon.shiny || currentModalPokemon.image) : currentModalPokemon.image;
        DOM.img.style.opacity = '1';
    }, 200);
});

DOM.cryBtn.addEventListener('click', () => {
    if (currentModalPokemon?.cry) {
        const audio = new Audio(currentModalPokemon.cry);
        audio.volume = 0.4;
        audio.play().catch(() => {});
    }
});

function closeModal() {
    DOM.modal.classList.remove('is-open');
    document.body.style.overflow = '';
}
DOM.closeBtn.addEventListener('click', closeModal);
DOM.modal.addEventListener('click', (e) => {
    if (e.target === DOM.modal || e.target.classList.contains('modal-backdrop')) closeModal();
});

// Inicialización
async function init() {
    renderSkeletons(20);
    await fetchMasterData();
    buildTypeFilters();
    setupRegionSelector();
    DOM.loadMoreBtn.addEventListener('click', loadMore);
    await renderCurrentView(true);
}

function renderSkeletons(count) {
    DOM.skeleton.innerHTML = Array(count).fill('<div class="skeleton-card"></div>').join('');
    DOM.skeleton.classList.remove('hidden');
    DOM.grid.classList.add('hidden');
}

init();