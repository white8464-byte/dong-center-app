/**
 * 행정동 경계 / 관할 아파트 / 주요 시설 / 우리동네 맛집 지도 서버 (v6.4.2)
 * - 인코딩 깨짐·중복 코드 제거 및 구문 오류(kakaoRouteURL) 수정
 * - UI 이모지 전면 제거 -> 단색 미니멀 SVG 라인 아이콘 & 컬러 배지 적용
 * - POI 검색 정확도 강화 (시청/구청에서 행정복지센터 제외, 비관련 시설 필터링)
 * - 로컬 GeoJSON 오버라이드 지원 (/api/geojson/:sido)
 */

'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const KAKAO_JS_KEY = process.env.KAKAO_JS_KEY || '';
const KAKAO_REST_KEY = process.env.KAKAO_REST_KEY || '';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'change-this-admin-token';

const DATA_DIR = path.join(__dirname, 'data');
const GEOJSON_DIR = path.join(DATA_DIR, 'geojson');
const OVERRIDE_FILE = path.join(DATA_DIR, 'polygons_override.json');
const RESTAURANTS_FILE = path.join(DATA_DIR, 'restaurants.json');
const SUGGESTIONS_FILE = path.join(DATA_DIR, 'suggestions.json');

fs.mkdirSync(GEOJSON_DIR, { recursive: true });
if (!fs.existsSync(RESTAURANTS_FILE)) fs.writeFileSync(RESTAURANTS_FILE, '[]', 'utf8');
if (!fs.existsSync(SUGGESTIONS_FILE)) fs.writeFileSync(SUGGESTIONS_FILE, '[]', 'utf8');

app.use(express.json({ limit: '5mb' }));

// ============================================================
// 유틸리티
// ============================================================
function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error('[JSON READ ERROR]', filePath, err.message);
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function hashPassword(pw, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), s, 64).toString('hex');
  return `${s}:${hash}`;
}

function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [s, orig] = stored.split(':');
  const hash = crypto.scryptSync(String(pw), s, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(orig, 'hex'));
}

function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-token'] || req.query.adminToken || '';
  if (!token || token !== ADMIN_TOKEN) {
    return res.status(401).json({ ok: false, error: '관리자 인증이 필요합니다.' });
  }
  next();
}

// ============================================================
// 외부 GeoJSON 미러 (로컬 오버라이드 우선)
// ============================================================
const SIDO_GEOJSON_URLS = {
  seoul: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%84%9C%EC%9A%B8%ED%8A%B9%EB%B3%84%EC%8B%9C.geojson',
  busan: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EB%B6%80%EC%82%B0%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  daegu: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EB%8C%80%EA%B5%AC%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  incheon: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%9D%B8%EC%B2%9C%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  gwangju: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EA%B4%91%EC%A3%BC%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  daejeon: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EB%8C%80%EC%A0%84%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  ulsan: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%9A%B8%EC%82%B0%EA%B4%91%EC%97%AD%EC%8B%9C.geojson',
  sejong: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%84%B8%EC%A2%85%ED%8A%B9%EB%B3%84%EC%9E%90%EC%B9%98%EC%8B%9C.geojson',
  gyeonggi: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EA%B2%BD%EA%B8%B0%EB%8F%84.geojson',
  gangwon: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EA%B0%95%EC%9B%90%EB%8F%84.geojson',
  chungbuk: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%B6%A9%EC%B2%AD%EB%B6%81%EB%8F%84.geojson',
  chungnam: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%B6%A9%EC%B2%AD%EB%82%A8%EB%8F%84.geojson',
  jeonbuk: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%A0%84%EB%9D%BC%EB%B6%81%EB%8F%84.geojson',
  jeonnam: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%A0%84%EB%9D%BC%EB%82%A8%EB%8F%84.geojson',
  gyeongbuk: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EA%B2%BD%EC%83%81%EB%B6%81%EB%8F%84.geojson',
  gyeongnam: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EA%B2%BD%EC%83%81%EB%82%A8%EB%8F%84.geojson',
  jeju: 'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong@master/hangjeongdong_%EC%A0%9C%EC%A3%BC%ED%8A%B9%EB%B3%84%EC%9E%90%EC%B9%98%EB%8F%84.geojson'
};

// ============================================================
// API: GeoJSON (로컬 파일 우선 로드 + 개별 동 오버라이드 병합)
// ============================================================
app.get('/api/geojson/:sido', async (req, res) => {
  const sido = String(req.params.sido || '').toLowerCase();
  if (!SIDO_GEOJSON_URLS[sido]) {
    return res.status(400).json({ ok: false, error: '지원하지 않는 시도 코드입니다.' });
  }

  let geojson = null;
  let source = 'remote';

  // 1) 로컬 시도별 GeoJSON 우선 확인 (data/geojson/<sido>.geojson)
  const localPath = path.join(GEOJSON_DIR, `${sido}.geojson`);
  if (fs.existsSync(localPath)) {
    geojson = readJson(localPath, null);
    if (geojson && Array.isArray(geojson.features)) {
      source = 'local';
    }
  }

  // 2) 로컬 파일이 없으면 외부 jsDelivr 미러에서 로드
  if (!geojson) {
    try {
      const response = await fetch(SIDO_GEOJSON_URLS[sido]);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      geojson = await response.json();
    } catch (err) {
      return res.status(502).json({ ok: false, error: `GeoJSON 로드 실패: ${err.message}` });
    }
  }

  // 3) 개별 행정동 오버라이드 파일 병합 (data/polygons_override.json)
  if (fs.existsSync(OVERRIDE_FILE)) {
    const overrides = readJson(OVERRIDE_FILE, { features: [] });
    if (overrides && Array.isArray(overrides.features) && overrides.features.length > 0) {
      const overrideMap = new Map();
      overrides.features.forEach((f) => {
        const key = f?.properties?.adm_cd || f?.properties?.adm_nm;
        if (key) overrideMap.set(String(key), f);
      });
      geojson.features = (geojson.features || []).map((f) => {
        const k1 = f?.properties?.adm_cd ? String(f.properties.adm_cd) : '';
        const k2 = f?.properties?.adm_nm ? String(f.properties.adm_nm) : '';
        if (k1 && overrideMap.has(k1)) return overrideMap.get(k1);
        if (k2 && overrideMap.has(k2)) return overrideMap.get(k2);
        return f;
      });
      source += '+override';
    }
  }

  res.setHeader('X-GeoJSON-Source', source);
  res.json(geojson);
});

// ============================================================
// API: 카카오 REST 프록시 (옵션)
// ============================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, version: '6.4.2', hasJsKey: Boolean(KAKAO_JS_KEY), hasRestKey: Boolean(KAKAO_REST_KEY) });
});

// ============================================================
// API: 우리동네 맛집 (scrypt 비밀번호 인증)
// ============================================================
app.get('/api/restaurants', (_req, res) => {
  const rows = readJson(RESTAURANTS_FILE, []).map(({ passwordHash, ...pub }) => pub);
  res.json({ ok: true, items: rows });
});

app.post('/api/restaurants', (req, res) => {
  const { name, category, address, lat, lng, rating, memo, author, password } = req.body || {};
  if (!name || !address || !password) {
    return res.status(400).json({ ok: false, error: '상호명, 주소, 비밀번호는 필수입니다.' });
  }
  const rows = readJson(RESTAURANTS_FILE, []);
  const item = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    category: String(category || '일반').trim(),
    address: String(address).trim(),
    lat: Number(lat || 0),
    lng: Number(lng || 0),
    rating: Math.max(1, Math.min(5, Number(rating || 5))),
    memo: String(memo || '').trim(),
    author: String(author || '익명').trim(),
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString()
  };
  rows.unshift(item);
  writeJson(RESTAURANTS_FILE, rows);
  const { passwordHash, ...pub } = item;
  res.status(201).json({ ok: true, item: pub });
});

app.delete('/api/restaurants/:id', (req, res) => {
  const { id } = req.params;
  const password = (req.body && req.body.password) || req.headers['x-item-password'] || '';
  const rows = readJson(RESTAURANTS_FILE, []);
  const idx = rows.findIndex((r) => r.id === id);
  if (idx === -1) return res.status(404).json({ ok: false, error: '항목을 찾을 수 없습니다.' });
  const isAdmin = (req.headers['x-admin-token'] || '') === ADMIN_TOKEN;
  if (!isAdmin && !verifyPassword(password, rows[idx].passwordHash)) {
    return res.status(403).json({ ok: false, error: '비밀번호가 일치하지 않습니다.' });
  }
  rows.splice(idx, 1);
  writeJson(RESTAURANTS_FILE, rows);
  res.json({ ok: true });
});

// ============================================================
// API: 건의사항 (관리자 토큰으로 조회/삭제)
// ============================================================
app.post('/api/suggestions', (req, res) => {
  const { title, content, contact } = req.body || {};
  if (!content || !String(content).trim()) {
    return res.status(400).json({ ok: false, error: '내용을 입력해 주세요.' });
  }
  const rows = readJson(SUGGESTIONS_FILE, []);
  const item = {
    id: crypto.randomUUID(),
    title: String(title || '건의사항').trim(),
    content: String(content).trim(),
    contact: String(contact || '').trim(),
    createdAt: new Date().toISOString()
  };
  rows.unshift(item);
  writeJson(SUGGESTIONS_FILE, rows);
  res.status(201).json({ ok: true, id: item.id });
});

app.get('/api/suggestions', requireAdmin, (_req, res) => {
  res.json({ ok: true, items: readJson(SUGGESTIONS_FILE, []) });
});

app.delete('/api/suggestions/:id', requireAdmin, (req, res) => {
  const rows = readJson(SUGGESTIONS_FILE, []).filter((r) => r.id !== req.params.id);
  writeJson(SUGGESTIONS_FILE, rows);
  res.json({ ok: true });
});

// ============================================================
// 프론트엔드 HTML 렌더링 (이모지 없는 미니멀 SVG UI)
// ============================================================
function renderIndexHtml() {
  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>행정동 경계·관할 아파트·주요시설 지도 v6.4.2</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --primary: #1d4ed8;
      --primary-hover: #1e40af;
      --danger: #dc2626;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
      color: var(--text);
      background: var(--bg);
      display: flex;
      flex-direction: column;
      height: 100vh;
    }
    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      z-index: 20;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 700;
      font-size: 15px;
      letter-spacing: -0.02em;
    }
    .toolbar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    select, input[type="text"], button {
      height: 34px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      padding: 0 10px;
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-weight: 500;
      transition: background 0.15s, border-color 0.15s;
    }
    button:hover { background: #f1f5f9; }
    button.primary {
      background: var(--primary);
      border-color: var(--primary);
      color: #fff;
    }
    button.primary:hover { background: var(--primary-hover); }
    button svg { width: 15px; height: 15px; flex-shrink: 0; }
    main {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 320px;
      min-height: 0;
    }
    #map { width: 100%; height: 100%; background: #e5e7eb; }
    aside {
      background: var(--surface);
      border-left: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .panel-head {
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 600;
      font-size: 13px;
    }
    .panel-body {
      flex: 1;
      overflow-y: auto;
      padding: 10px 14px;
      font-size: 13px;
    }
    .poi-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
    }
    .chip {
      height: 28px;
      padding: 0 9px;
      font-size: 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: #fff;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      cursor: pointer;
    }
    .chip .dot { width: 8px; height: 8px; border-radius: 50%; }
    .chip.active { background: #eff6ff; border-color: var(--primary); color: var(--primary); }
    .list-item {
      padding: 10px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .list-item .title { font-weight: 600; margin-bottom: 3px; }
    .list-item .meta { color: var(--muted); font-size: 12px; }
    .list-item .actions { margin-top: 6px; display: flex; gap: 6px; }
    .list-item .actions button { height: 26px; font-size: 11px; padding: 0 8px; }
    .poi-badge {
      padding: 3px 7px;
      border-radius: 999px;
      color: #fff;
      font-size: 11px;
      font-weight: 600;
      box-shadow: 0 1px 4px rgba(0,0,0,0.22);
      white-space: nowrap;
      border: 1px solid rgba(255,255,255,0.85);
    }
    #toast {
      position: fixed;
      bottom: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(15,23,42,0.92);
      color: #fff;
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 13px;
      display: none;
      z-index: 999;
    }
    @keyframes fadein { from { opacity: 0; transform: translate(-50%, 6px); } to { opacity: 1; transform: translate(-50%, 0); } }
    #toast.show { display: block; animation: fadein 0.2s ease-out; }
    @media (max-width: 900px) {
      main { grid-template-columns: 1fr; grid-template-rows: 58% 42%; }
      aside { border-left: none; border-top: 1px solid var(--border); }
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"/>
      </svg>
      <span>행정동 경계·시설 지도</span>
      <span style="font-size:11px;color:var(--muted);font-weight:500;">v6.4.2</span>
    </div>
    <div class="toolbar">
      <select id="sidoSelect" aria-label="시도 선택">
        <option value="daegu" selected>대구광역시</option>
        <option value="seoul">서울특별시</option>
        <option value="busan">부산광역시</option>
        <option value="incheon">인천광역시</option>
        <option value="gwangju">광주광역시</option>
        <option value="daejeon">대전광역시</option>
        <option value="ulsan">울산광역시</option>
        <option value="sejong">세종특별자치시</option>
        <option value="gyeonggi">경기도</option>
        <option value="gangwon">강원도</option>
        <option value="chungbuk">충청북도</option>
        <option value="chungnam">충청남도</option>
        <option value="jeonbuk">전라북도</option>
        <option value="jeonnam">전라남도</option>
        <option value="gyeongbuk">경상북도</option>
        <option value="gyeongnam">경상남도</option>
        <option value="jeju">제주특별자치도</option>
      </select>
      <input type="text" id="searchInput" placeholder="행정동 또는 장소 검색" style="width:180px;" />
      <button id="btnSearch" class="primary">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>
        검색
      </button>
      <button id="btnClear">초기화</button>
      <button id="btnCsv">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>
        CSV
      </button>
    </div>
  </header>

  <main>
    <div id="map"></div>
    <aside>
      <div class="poi-group" id="poiButtons"></div>
      <div class="panel-head">
        <span>검색 결과</span>
        <span id="resultCount" style="color:var(--muted);font-weight:500;">0건</span>
      </div>
      <div class="panel-body" id="resultList">
        <div style="color:var(--muted);padding:12px 0;">
          상단 시설 버튼을 누르거나 행정동·장소를 검색하세요.
        </div>
      </div>
    </aside>
  </main>

  <div id="toast"></div>

  <script>
    const KAKAO_JS_KEY = ${JSON.stringify(KAKAO_JS_KEY)};

    // 이모지 대신 단색 배지 + 명확한 라벨 사용
    const POI_META = {
      gov:         { label: '시청/구청', color: '#1d4ed8', queries: ['시청', '구청', '군청', '도청'] },
      dong:        { label: '행정복지센터', color: '#2563eb', queries: ['행정복지센터', '주민센터'] },
      police:      { label: '경찰서', color: '#0f172a', queries: ['경찰서'] },
      fire:        { label: '소방서', color: '#dc2626', queries: ['소방서'] },
      post:        { label: '우체국', color: '#ea580c', queries: ['우체국'] },
      tax:         { label: '세무서', color: '#0d9488', queries: ['세무서'] },
      court:       { label: '법원', color: '#475569', queries: ['법원'] },
      school_elem: { label: '초등학교', color: '#16a34a', queries: ['초등학교'] },
      apt:         { label: '아파트', color: '#7c3aed', queries: ['아파트'] }
    };

    // 구문 오류 수정 완료: mode 매개변수 중복 선언 제거
    function kakaoRouteURL(mode, start, dest, sLabel, dLabel) {
      const safeMode = mode || 'car';
      const s = start && start.lat && start.lng
        ? \`\${encodeURIComponent(sLabel || '출발지')},\${start.lat},\${start.lng}\`
        : '';
      const d = dest && dest.lat && dest.lng
        ? \`\${encodeURIComponent(dLabel || '도착지')},\${dest.lat},\${dest.lng}\`
        : '';
      if (s && d) return \`https://map.kakao.com/link/from/\${s}/to/\${d}\`;
      if (d) return \`https://map.kakao.com/link/to/\${d}\`;
      return \`https://map.kakao.com/\`;
    }

    // 강화된 POI 결과 필터 (동사무소/파출소/대리점/민간사무소 혼입 차단)
    function isGoodPOIResult(type, item) {
      const name = String(item.place_name || '');
      const cat = String(item.category_name || '');
      if (!name) return false;

      if (type === 'gov') {
        if (/행정복지센터|주민센터|동사무소|면사무소|읍사무소|의회|보건소|출장소|민원실|주차장|어린이집|도서관|체육관|문화센터|구내식당|카페|은행/.test(name)) {
          return false;
        }
        return /(시청|구청|군청|도청)$/.test(name.replace(/\s+/g, '')) || /지방행정기관|시청|구청|군청|도청/.test(cat);
      }
      if (type === 'dong') {
        if (/주차장|어린이집|도서관|체육관|작은도서관|헬스장|주민자치|보건/.test(name)) return false;
        return /행정복지센터|주민센터/.test(name);
      }
      if (type === 'police') {
        if (/경비|용역|보안|주차장|지구대|파출소|치안센터|어린이집/.test(name)) return false;
        return /경찰서/.test(name);
      }
      if (type === 'fire') {
        if (/의용소방대|소방용품|소방설비|소방공사|안전관리|주차장|119안전센터/.test(name)) return false;
        return /소방서/.test(name);
      }
      if (type === 'post') {
        if (/우편취급국|택배|대리점|주차장|ATM|무인/.test(name)) return false;
        return /우체국/.test(name);
      }
      if (type === 'tax') {
        if (/세무사|회계|주차장|민원/.test(name)) return false;
        return /세무서/.test(name);
      }
      if (type === 'court') {
        if (/법무사|변호사|노무사|주차장|등기소|민원|구내식당/.test(name)) return false;
        return /법원/.test(name);
      }
      if (type === 'school_elem') {
        if (/병설유치원|유치원|학원|문구|태권도|체육관|주차장|통학/.test(name)) return false;
        return /초등학교/.test(name);
      }
      return true;
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
    }

    let map = null;
    let polygons = [];
    let overlays = [];
    let lastResults = [];

    function renderPoiButtons() {
      const wrap = document.getElementById('poiButtons');
      wrap.innerHTML = '';
      Object.entries(POI_META).forEach(([key, meta]) => {
        const btn = document.createElement('button');
        btn.className = 'chip';
        btn.dataset.type = key;
        btn.innerHTML = \`<span class="dot" style="background:\${meta.color}"></span><span>\${meta.label}</span>\`;
        btn.onclick = () => searchPoi(key, btn);
        wrap.appendChild(btn);
      });
    }

    function clearOverlays() {
      overlays.forEach((o) => o.setMap(null));
      overlays = [];
      lastResults = [];
      renderResults([]);
      document.querySelectorAll('.chip.active').forEach((c) => c.classList.remove('active'));
    }

    function renderResults(items, type) {
      const list = document.getElementById('resultList');
      document.getElementById('resultCount').textContent = \`\${items.length}건\`;
      if (!items.length) {
        list.innerHTML = '<div style="color:var(--muted);padding:12px 0;">표시할 결과가 없습니다.</div>';
        return;
      }
      list.innerHTML = items.map((item, idx) => \`
        <div class="list-item">
          <div class="title">\${item.place_name}</div>
          <div class="meta">\${item.road_address_name || item.address_name || ''}</div>
          <div class="actions">
            <button onclick="focusItem(\${idx})">지도 이동</button>
            <button onclick="openRoute(\${idx})">길찾기</button>
          </div>
        </div>
      \`).join('');
    }

    window.focusItem = function(idx) {
      const item = lastResults[idx];
      if (!item || !map) return;
      map.setCenter(new kakao.maps.LatLng(Number(item.y), Number(item.x)));
      map.setLevel(4);
    };

    window.openRoute = function(idx) {
      const item = lastResults[idx];
      if (!item) return;
      const url = kakaoRouteURL('car', null, { lat: item.y, lng: item.x }, '', item.place_name);
      window.open(url, '_blank', 'noopener');
    };

    function addPoiOverlay(type, item) {
      const meta = POI_META[type] || { label: '시설', color: '#334155' };
      const content = document.createElement('div');
      content.className = 'poi-badge';
      content.style.background = meta.color;
      content.textContent = item.place_name;
      content.onclick = () => {
        const url = kakaoRouteURL('car', null, { lat: item.y, lng: item.x }, '', item.place_name);
        window.open(url, '_blank', 'noopener');
      };
      const ov = new kakao.maps.CustomOverlay({
        position: new kakao.maps.LatLng(Number(item.y), Number(item.x)),
        content,
        yAnchor: 1.2
      });
      ov.setMap(map);
      overlays.push(ov);
    }

    function searchPoi(type, btn) {
      if (!map || !window.kakao || !kakao.maps.services) {
        showToast('카카오 지도 SDK가 로드되지 않았습니다. .env의 KAKAO_JS_KEY를 확인하세요.');
        return;
      }
      clearOverlays();
      btn.classList.add('active');
      const meta = POI_META[type];
      const ps = new kakao.maps.services.Places();
      const bounds = map.getBounds();
      const seen = new Set();
      const collected = [];

      let pending = meta.queries.length;
      meta.queries.forEach((q) => {
        ps.keywordSearch(q, (data, status) => {
          if (status === kakao.maps.services.Status.OK && Array.isArray(data)) {
            data.forEach((item) => {
              if (!seen.has(item.id) && isGoodPOIResult(type, item)) {
                seen.add(item.id);
                collected.push(item);
                addPoiOverlay(type, item);
              }
            });
          }
          pending -= 1;
          if (pending === 0) {
            lastResults = collected;
            renderResults(collected, type);
            showToast(\`\${meta.label} \${collected.length}건 표시\`);
          }
        }, { bounds, size: 15 });
      });
    }

    function exportCsv() {
      if (!lastResults.length) {
        showToast('내보낼 검색 결과가 없습니다.');
        return;
      }
      const header = ['명칭', '도로명주소', '지번주소', '위도', '경도', '전화번호'];
      const rows = lastResults.map((r) => [
        r.place_name, r.road_address_name, r.address_name, r.y, r.x, r.phone
      ].map((v) => \`"\${String(v || '').replace(/"/g, '""')}"\`).join(','));
      const csv = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = \`poi_export_\${Date.now()}.csv\`;
      a.click();
    }

    async function loadGeoJson(sido) {
      polygons.forEach((p) => p.setMap(null));
      polygons = [];
      try {
        const res = await fetch(\`/api/geojson/\${encodeURIComponent(sido)}\`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const geo = await res.json();
        const src = res.headers.get('X-GeoJSON-Source') || '';
        (geo.features || []).forEach((f) => {
          const geom = f.geometry;
          if (!geom) return;
          const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
          polys.forEach((rings) => {
            const path = (rings[0] || []).map(([lng, lat]) => new kakao.maps.LatLng(lat, lng));
            if (path.length < 3) return;
            const poly = new kakao.maps.Polygon({
              map,
              path,
              strokeWeight: 1.5,
              strokeColor: '#1d4ed8',
              strokeOpacity: 0.65,
              fillColor: '#3b82f6',
              fillOpacity: 0.06
            });
            polygons.push(poly);
          });
        });
        showToast(\`경계 데이터 로드 완료 (\${src})\`);
      } catch (err) {
        showToast('경계 데이터 로드 실패: ' + err.message);
      }
    }

    function initMap() {
      const container = document.getElementById('map');
      map = new kakao.maps.Map(container, {
        center: new kakao.maps.LatLng(35.8714, 128.6014),
        level: 6
      });
      loadGeoJson(document.getElementById('sidoSelect').value);
    }

    renderPoiButtons();
    document.getElementById('sidoSelect').addEventListener('change', (e) => loadGeoJson(e.target.value));
    document.getElementById('btnClear').addEventListener('click', clearOverlays);
    document.getElementById('btnCsv').addEventListener('click', exportCsv);
    document.getElementById('btnSearch').addEventListener('click', () => {
      const q = document.getElementById('searchInput').value.trim();
      if (!q || !map) return;
      clearOverlays();
      const ps = new kakao.maps.services.Places();
      ps.keywordSearch(q, (data, status) => {
        if (status === kakao.maps.services.Status.OK && data.length) {
          lastResults = data;
          data.forEach((item) => addPoiOverlay('gov', item));
          renderResults(data);
          map.setCenter(new kakao.maps.LatLng(Number(data[0].y), Number(data[0].x)));
          map.setLevel(5);
        } else {
          showToast('검색 결과가 없습니다.');
        }
      });
    });

    if (KAKAO_JS_KEY) {
      const s = document.createElement('script');
      s.src = \`https://dapi.kakao.com/v2/maps/sdk.js?appkey=\${encodeURIComponent(KAKAO_JS_KEY)}&libraries=services&autoload=false\`;
      s.onload = () => kakao.maps.load(initMap);
      document.head.appendChild(s);
    } else {
      document.getElementById('map').innerHTML =
        '<div style="padding:24px;color:#475569;font-size:14px;">.env 파일에 <b>KAKAO_JS_KEY</b>를 설정한 뒤 서버를 다시 시작해 주세요.</div>';
    }
  </script>
</body>
</html>`;
}

app.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderIndexHtml());
});

app.listen(PORT, () => {
  console.log(`[server v6.4.2] http://localhost:${PORT} 실행 중`);
});
