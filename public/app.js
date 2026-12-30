const STORAGE_FAV = 'dc_v100_favs';
const state = {
  favs: JSON.parse(localStorage.getItem(STORAGE_FAV) || '[]'),
  sampleResults: [
    { id:'s1', dong:'중앙동', center:'중앙동 행정복지센터', color:'#2563eb', road:'시청로 1', jibun:'중앙동 1-1', apartments:['센트럴파크아파트','한빛마을아파트'] },
    { id:'s2', dong:'서부동', center:'서부동 행정복지센터', color:'#059669', road:'서부대로 204', jibun:'서부동 88-3', apartments:['서부자이아파트'] }
  ]
};

function saveFavs() { localStorage.setItem(STORAGE_FAV, JSON.stringify(state.favs)); }
function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

// 탭 전환
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('panel-' + btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'fav') renderFavAndQr();
    if (btn.dataset.tab === 'apt') renderAptGroups();
  });
});

function addFavorite(item) {
  if (!item || !item.title) return;
  if (state.favs.some(f => f.title === item.title)) return;
  state.favs.push({
    id: String(Date.now()) + '_' + Math.random().toString(36).slice(2, 6),
    title: item.title,
    dong: item.dong || '',
    center: item.center || '',
    road: item.road || '',
    jibun: item.jibun || '',
    photoDataUrl: ''
  });
  saveFavs();
  renderFavAndQr();
}

function renderSearch(query = '') {
  const q = query.trim().toLowerCase();
  const list = state.sampleResults.filter(r =>
    !q || [r.dong, r.center, r.road, r.jibun, ...r.apartments].some(v => v.toLowerCase().includes(q))
  );
  const el = document.getElementById('searchResults');
  el.innerHTML = list.map(r => `
    <div class="group-card">
      <div><span class="color-dot" style="background:${r.color}"></span><strong>${escapeHtml(r.center)}</strong> (${escapeHtml(r.dong)})</div>
      <div>도로명: ${escapeHtml(r.road)} / 지번: ${escapeHtml(r.jibun)}</div>
      <div style="margin-top:8px;">
        <button onclick='window.__addFavFromSearch(${JSON.stringify({ title: r.center + " (" + r.road + ")", dong: r.dong, center: r.center, road: r.road, jibun: r.jibun })})'>★ 즐겨찾기 추가</button>
      </div>
    </div>
  `).join('') || '<p>일치하는 결과가 없습니다. 상단 「★ 검색어 즐겨찾기 추가」로 바로 등록할 수 있습니다.</p>';
}
window.__addFavFromSearch = addFavorite;

document.getElementById('searchInput').addEventListener('input', e => renderSearch(e.target.value));
document.getElementById('searchBtn').addEventListener('click', () => renderSearch(document.getElementById('searchInput').value));
document.getElementById('quickFavBtn').addEventListener('click', () => {
  const val = document.getElementById('searchInput').value.trim();
  if (!val) return;
  addFavorite({ title: val, road: val });
  alert('즐겨찾기에 추가했습니다.');
});

// 즐겨찾기·QR (10개 단위 페이지 분리 + 사진 교체/삭제 + 폰트 크기)
function renderFavAndQr() {
  const editor = document.getElementById('favEditor');
  editor.innerHTML = state.favs.map((f, idx) => `
    <div class="group-card">
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <input type="text" value="${escapeHtml(f.title)}" onchange="window.__editFavTitle(${idx}, this.value)" />
        <input type="file" accept="image/*" onchange="window.__setFavPhoto(${idx}, this)" />
        ${f.photoDataUrl ? `<button onclick="window.__removeFavPhoto(${idx})">사진 삭제</button>` : ''}
        <button onclick="window.__removeFav(${idx})">항목 삭제</button>
      </div>
    </div>
  `).join('') || '<p>등록된 즐겨찾기가 없습니다.</p>';

  const fontSize = document.getElementById('qrFontSize').value;
  const pages = [];
  for (let i = 0; i < state.favs.length; i += 10) {
    const chunk = state.favs.slice(i, i + 10);
    const hasNext = i + 10 < state.favs.length;
    pages.push(`
      <div class="qr-grid ${hasNext ? 'page-break' : ''}" style="font-size:${fontSize};margin-bottom:16px;">
        ${chunk.map(f => `
          <div class="qr-card">
            <div><strong>${escapeHtml(f.title)}</strong></div>
            <div>${escapeHtml(f.center)}</div>
            <div>${escapeHtml(f.road)} ${escapeHtml(f.jibun)}</div>
            ${f.photoDataUrl ? `<img src="${f.photoDataUrl}" alt="첨부사진" style="max-width:100%;max-height:90px;margin-top:6px;object-fit:contain;" />` : ''}
          </div>
        `).join('')}
      </div>
    `);
  }
  document.getElementById('qrPages').innerHTML = pages.join('');
}
window.__editFavTitle = (idx, v) => { state.favs[idx].title = v; saveFavs(); renderFavAndQr(); };
window.__removeFav = (idx) => { state.favs.splice(idx, 1); saveFavs(); renderFavAndQr(); };
window.__removeFavPhoto = (idx) => { state.favs[idx].photoDataUrl = ''; saveFavs(); renderFavAndQr(); };
window.__setFavPhoto = (idx, input) => {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { state.favs[idx].photoDataUrl = String(reader.result || ''); saveFavs(); renderFavAndQr(); };
  reader.readAsDataURL(file);
};
document.getElementById('qrFontSize').addEventListener('change', renderFavAndQr);
document.getElementById('printQrBtn').addEventListener('click', () => window.print());

// 관할 아파트 탭: OO동 관할 아파트 (N개)
function renderAptGroups() {
  const el = document.getElementById('aptGroups');
  el.innerHTML = state.sampleResults.map(r => `
    <div class="group-card">
      <div><span class="color-dot" style="background:${r.color}"></span><strong>${escapeHtml(r.dong)} 관할 아파트 (${r.apartments.length}개)</strong> — ${escapeHtml(r.center)}</div>
      <ul>${r.apartments.map(a => `<li>${escapeHtml(a)}</li>`).join('')}</ul>
    </div>
  `).join('');
}

// 공지사항 로드
async function loadNotice() {
  try {
    const res = await fetch('/api/notice');
    const data = await res.json();
    if (data.ok && data.notice) {
      const n = data.notice;
      document.getElementById('noticeTitle').value = n.title || '';
      document.getElementById('noticeBody').value = n.body || '';
      document.getElementById('noticeEnabled').checked = Boolean(n.enabled);
      const bar = document.getElementById('noticeBar');
      if (n.enabled) {
        bar.style.display = 'block';
        bar.innerHTML = `<strong>[공지] ${escapeHtml(n.title)}</strong> — ${escapeHtml(n.body)}`;
      } else {
        bar.style.display = 'none';
      }
    }
  } catch {}
}

document.getElementById('saveNoticeBtn').addEventListener('click', async () => {
  const token = document.getElementById('adminToken').value.trim();
  const payload = {
    title: document.getElementById('noticeTitle').value,
    body: document.getElementById('noticeBody').value,
    enabled: document.getElementById('noticeEnabled').checked
  };
  const res = await fetch('/api/notice', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  document.getElementById('adminStatus').textContent = data.ok ? '저장 완료' : ('오류: ' + (data.error || res.status));
  loadNotice();
});

document.getElementById('loadFeedbackBtn').addEventListener('click', async () => {
  const token = document.getElementById('adminToken').value.trim();
  const res = await fetch('/api/feedback', { headers: { 'x-admin-token': token } });
  const data = await res.json();
  document.getElementById('feedbackList').textContent = JSON.stringify(data, null, 2);
});

document.getElementById('fbSubmit').addEventListener('click', async () => {
  const payload = {
    address: document.getElementById('fbAddr').value,
    currentCenter: document.getElementById('fbCurrent').value,
    actualCenter: document.getElementById('fbActual').value,
    note: document.getElementById('fbNote').value
  };
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  document.getElementById('fbStatus').textContent = data.ok ? '건의가 접수되었습니다.' : ('오류: ' + (data.error || res.status));
});

renderSearch('');
renderAptGroups();
loadNotice();
