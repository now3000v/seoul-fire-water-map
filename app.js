(function () {
  const DATA = window.FAC_DATA || [];
  const META = window.FAC_META || { guList: [] };

  // record shape: [id, typeCode, sigungu, address, installYear, station, avail, lat, lng]
  const F_ID = 0, F_TYPE = 1, F_GU = 2, F_ADDR = 3, F_YEAR = 4, F_STATION = 5, F_AVAIL = 6, F_LAT = 7, F_LNG = 8;

  const TYPE_NAMES = { 1: '지상식소화전', 2: '지하식소화전', 3: '급수탑', 4: '저수조', 5: '승하강식소화전' };
  const TYPE_SHORT = { 0: '전체', 1: '지상식', 2: '지하식', 3: '급수탑', 4: '저수조', 5: '승하강식' };
  const TYPE_COLOR = { 1: '#c0392b', 2: '#2c6e9c', 3: '#4e8a5b', 4: '#a07829', 5: '#6a5a9c' };
  const STATUS = {
    Y: { label: '사용가능', fg: '#2f7d4f', bg: '#e7f4ec' },
    N: { label: '사용불가', fg: '#b03225', bg: '#fbe8e5' },
    '': { label: '정보없음', fg: '#7a7a76', bg: '#eceae5' }
  };

  const PAGE_SIZE = 50;

  const state = { gu: '', keyword: '', type: 0, searched: false, results: [], shown: 0, view: 'list' };

  const guSelect = document.getElementById('guSelect');
  const keywordInput = document.getElementById('keywordInput');
  const typeChips = document.getElementById('typeChips');
  const searchBtn = document.getElementById('searchBtn');
  const guide = document.getElementById('guide');
  const resultsWrap = document.getElementById('resultsWrap');
  const resultCountEl = document.getElementById('resultCount');
  const scopeLabelEl = document.getElementById('scopeLabel');
  const emptyState = document.getElementById('emptyState');
  const cardsEl = document.getElementById('cards');
  const moreBtn = document.getElementById('moreBtn');
  const footNote = document.getElementById('footNote');
  const listView = document.getElementById('listView');
  const mapViewEl = document.getElementById('mapView');
  const mapNote = document.getElementById('mapNote');
  const listViewBtn = document.getElementById('listViewBtn');
  const mapViewBtn = document.getElementById('mapViewBtn');

  // -- map (lazy init on first switch to map view) --
  let map = null;
  let clusterGroup = null;
  let markerById = new Map();
  let mapDataResults = null; // tracks which state.results the map currently reflects

  function ensureMap() {
    if (map) return;
    map = L.map(mapViewEl).setView([37.5665, 126.9780], 11); // 서울시청 기준
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    clusterGroup = L.markerClusterGroup({ chunkedLoading: true, spiderfyOnMaxZoom: true });
    map.addLayer(clusterGroup);
  }

  function pinIcon(typeCode) {
    const color = TYPE_COLOR[typeCode] || '#8a8a86';
    return L.divIcon({
      className: '',
      html: `<div class="pinDot" style="width:14px;height:14px;background:${color}"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
  }

  function renderMap() {
    ensureMap();
    clusterGroup.clearLayers();
    markerById.clear();

    const withCoords = state.results.filter((f) => f[F_LAT] != null && f[F_LNG] != null);
    const markers = withCoords.map((f) => {
      const marker = L.marker([f[F_LAT], f[F_LNG]], { icon: pinIcon(f[F_TYPE]) });
      marker.bindPopup(
        `<b>${TYPE_NAMES[f[F_TYPE]] || '기타'}</b><br>${escapeHtml(f[F_ADDR])}<br>관리번호 ${escapeHtml(f[F_ID])}`
      );
      markerById.set(f[F_ID], marker);
      return marker;
    });
    clusterGroup.addLayers(markers);
    mapDataResults = state.results;

    const missing = state.results.length - withCoords.length;
    mapNote.style.display = missing > 0 ? '' : 'none';
    mapNote.textContent = missing > 0 ? `위치 정보가 없는 ${missing.toLocaleString()}건은 지도에 표시되지 않습니다` : '';

    if (withCoords.length > 0) {
      map.fitBounds(L.latLngBounds(withCoords.map((f) => [f[F_LAT], f[F_LNG]])), { padding: [24, 24], maxZoom: 16 });
    }
    // container was hidden (display:none) while off-screen, so Leaflet needs a nudge to recalc size
    setTimeout(() => map.invalidateSize(), 0);
  }

  function ensureMapRendered() {
    if (mapDataResults !== state.results) renderMap();
  }

  function setView(view) {
    state.view = view;
    listViewBtn.classList.toggle('active', view === 'list');
    mapViewBtn.classList.toggle('active', view === 'map');
    listView.style.display = view === 'list' ? '' : 'none';
    mapViewEl.style.display = view === 'map' ? '' : 'none';
    if (view === 'map' && state.searched) ensureMapRendered();
    else mapNote.style.display = 'none';
  }

  function goToLocation(f) {
    if (f[F_LAT] == null || f[F_LNG] == null) return;
    setView('map');
    ensureMapRendered();
    const marker = markerById.get(f[F_ID]);
    if (!marker) return;
    clusterGroup.zoomToShowLayer(marker, () => marker.openPopup());
  }

  listViewBtn.addEventListener('click', () => setView('list'));
  mapViewBtn.addEventListener('click', () => setView('map'));

  // -- init region select --
  META.guList.forEach((gu) => {
    const opt = document.createElement('option');
    opt.value = gu;
    opt.textContent = gu;
    guSelect.appendChild(opt);
  });
  guSelect.addEventListener('change', () => { state.gu = guSelect.value; });

  // -- init type chips --
  [0, 1, 2, 3, 4, 5].forEach((code) => {
    const btn = document.createElement('button');
    btn.className = 'chip' + (code === state.type ? ' active' : '');
    btn.textContent = TYPE_SHORT[code];
    btn.dataset.code = code;
    btn.addEventListener('click', () => {
      state.type = code;
      [...typeChips.children].forEach((c) => c.classList.toggle('active', Number(c.dataset.code) === code));
    });
    typeChips.appendChild(btn);
  });

  keywordInput.addEventListener('input', () => { state.keyword = keywordInput.value; });
  keywordInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
  searchBtn.addEventListener('click', runSearch);
  moreBtn.addEventListener('click', () => { state.shown += PAGE_SIZE; renderResults(); });

  function runSearch() {
    const kw = state.keyword.trim();
    const results = [];
    for (let i = 0; i < DATA.length; i++) {
      const f = DATA[i];
      if (state.gu && f[F_GU] !== state.gu) continue;
      if (state.type && f[F_TYPE] !== state.type) continue;
      if (kw && !(f[F_ADDR].includes(kw) || f[F_ID].includes(kw) || f[F_STATION].includes(kw))) continue;
      results.push(f);
    }
    state.searched = true;
    state.results = results;
    state.shown = PAGE_SIZE;
    renderResults();
  }

  function renderResults() {
    guide.style.display = state.searched ? 'none' : '';
    resultsWrap.style.display = state.searched ? '' : 'none';
    if (!state.searched) return;

    const total = state.results.length;
    resultCountEl.textContent = total.toLocaleString();
    scopeLabelEl.textContent = state.gu || '서울시 전체';

    emptyState.style.display = total === 0 ? '' : 'none';
    cardsEl.innerHTML = '';

    const slice = state.results.slice(0, state.shown);
    const frag = document.createDocumentFragment();
    slice.forEach((f) => frag.appendChild(renderCard(f)));
    cardsEl.appendChild(frag);

    moreBtn.style.display = state.shown < total ? '' : 'none';
    footNote.style.display = total > 0 && state.view === 'map' ? '' : 'none';

    if (state.view === 'map') ensureMapRendered();
  }

  function renderCard(f) {
    const st = STATUS[f[F_AVAIL]] || STATUS[''];
    const hasLocation = f[F_LAT] != null && f[F_LNG] != null;
    const card = document.createElement('div');
    card.className = 'card';
    if (hasLocation) card.classList.add('clickable');
    card.innerHTML = `
      <div class="cardTop">
        <div class="cardType">
          <span class="dot" style="background:${TYPE_COLOR[f[F_TYPE]]}"></span>
          <span class="typeName">${TYPE_NAMES[f[F_TYPE]] || '기타'}</span>
        </div>
        <span class="status" style="color:${st.fg};background:${st.bg}">${st.label}</span>
      </div>
      <div class="address">${escapeHtml(f[F_ADDR])}</div>
      <div class="meta">
        <span>관리번호</span><span>${escapeHtml(f[F_ID])}</span>
        <span>관할 소방서</span><span>${escapeHtml(f[F_STATION])}</span>
        <span>설치연도</span><span>${f[F_YEAR] ? escapeHtml(f[F_YEAR]) : '정보없음'}</span>
      </div>`;
    if (hasLocation) card.addEventListener('click', () => goToLocation(f));
    return card;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
})();
