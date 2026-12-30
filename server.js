/* === server.js (전국 관할 행정복지센터 · 행정동 경계/시설 지도 v6.4.2) ===
 * Render (onrender.com) 배포 최적화 · 단일 파일 서버
 * - Entry file: server.js (Start Command: node server.js)
 * - 환경변수(Render Dashboard -> Environment):
 *   KAKAO_JS_KEY   (필수: 브라우저 카카오맵 SDK)
 *   KAKAO_REST_KEY (선택: 서버 프록시 /api/address, /api/keyword 등)
 *   ADMIN_TOKEN    (선택: 관리자 API 보호)
 *   PORT           (Render 자동 주입, 기본 3000)
 */

const express = require('express');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

try {
  require('dotenv').config({ path: path.join(__dirname, '.env') });
} catch (_) {}

const VERSION = '6.4.2';
const PORT = parseInt(process.env.PORT || '3000', 10) || 3000;
const REST_KEY = (process.env.KAKAO_REST_KEY || '').trim();
const JS_KEY = (process.env.KAKAO_JS_KEY || '').trim();
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();

const DATA_DIR = path.join(__dirname, 'data');
const GEOJSON_DIR = path.join(DATA_DIR, 'geojson');
const OVERRIDE_FILE = path.join(DATA_DIR, 'polygons_override.json');
fs.mkdirSync(GEOJSON_DIR, { recursive: true });

if (!JS_KEY) {
  console.warn('[WARN] KAKAO_JS_KEY가 설정되지 않았습니다. 지도가 로드되지 않습니다.');
}
if (!REST_KEY) {
  console.warn('[WARN] KAKAO_REST_KEY가 설정되지 않았습니다. 일부 서버 검색 프록시(/api/keyword 등)가 503을 반환합니다.');
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// -------------------- 공통 유틸 --------------------
function timingSafeEqualStr(a, b) {
  const h1 = crypto.createHash('sha256').update(String(a || '')).digest();
  const h2 = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(h1, h2);
}

function requireAdminToken(req, res) {
  if (!ADMIN_TOKEN) {
    res.status(503).json({ ok: false, error: 'admin_token_not_configured' });
    return false;
  }
  const supplied = String(req.headers['x-admin-token'] || req.query.adminToken || req.query.token || '').trim();
  if (!supplied || !timingSafeEqualStr(supplied, ADMIN_TOKEN)) {
    res.status(403).json({ ok: false, error: 'forbidden' });
    return false;
  }
  return true;
}

function ensureRestKey(res) {
  if (!REST_KEY) {
    res.status(503).json({ ok: false, error: 'kakao_rest_key_missing' });
    return false;
  }
  return true;
}

const kakao = axios.create({
  baseURL: 'https://dapi.kakao.com',
  timeout: 8000
});

// -------------------- API 엔드포인트 --------------------
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    version: VERSION,
    hasJsKey: Boolean(JS_KEY),
    hasRestKey: Boolean(REST_KEY),
    hasAdminToken: Boolean(ADMIN_TOKEN)
  });
});

app.get('/api/geojson/override', (req, res) => {
  try {
    if (!fs.existsSync(OVERRIDE_FILE)) {
      return res.json({ ok: true, items: {} });
    }
    const raw = JSON.parse(fs.readFileSync(OVERRIDE_FILE, 'utf8'));
    return res.json({ ok: true, items: raw });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/geojson/list', (req, res) => {
  try {
    const files = fs.readdirSync(GEOJSON_DIR).filter(f => f.endsWith('.geojson') || f.endsWith('.json'));
    res.json({ ok: true, files });
  } catch (e) {
    res.json({ ok: true, files: [] });
  }
});

app.get('/api/geojson/file/:name', (req, res) => {
  const safeName = path.basename(String(req.params.name || ''));
  const target = path.join(GEOJSON_DIR, safeName);
  if (!fs.existsSync(target)) {
    return res.status(404).json({ ok: false, error: 'not_found' });
  }
  res.sendFile(target);
});

app.get('/api/address', async (req, res) => {
  if (!ensureRestKey(res)) return;
  const query = String(req.query.query || '').trim();
  if (!query) return res.status(400).json({ ok: false, error: 'missing_query' });
  try {
    const r = await kakao.get('/v2/local/search/address.json', {
      headers: { Authorization: 'KakaoAK ' + REST_KEY },
      params: { query, size: 10 }
    });
    res.json(r.data);
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

app.get('/api/keyword', async (req, res) => {
  if (!ensureRestKey(res)) return;
  const query = String(req.query.query || '').trim();
  if (!query) return res.status(400).json({ ok: false, error: 'missing_query' });
  const params = {
    query,
    size: Math.min(15, parseInt(req.query.size || '15', 10) || 15),
    page: Math.max(1, parseInt(req.query.page || '1', 10) || 1)
  };
  if (req.query.x && req.query.y) {
    params.x = req.query.x;
    params.y = req.query.y;
    if (req.query.radius) params.radius = req.query.radius;
    if (req.query.sort) params.sort = req.query.sort;
  }
  if (req.query.rect) params.rect = req.query.rect;
  try {
    const r = await kakao.get('/v2/local/search/keyword.json', {
      headers: { Authorization: 'KakaoAK ' + REST_KEY },
      params
    });
    res.json(r.data);
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

app.get('/api/admin/ping', (req, res) => {
  if (!requireAdminToken(req, res)) return;
  res.json({ ok: true, message: 'admin_verified' });
});

// -------------------- HTML 렌더러 --------------------
function renderIndexHtml() {
  const safeJsKey = JSON.stringify(JS_KEY);
  const safeVersion = JSON.stringify(VERSION);

  return `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>행정동 경계·시설 지도 v${VERSION}</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --primary: #2563eb;
      --primary-hover: #1d4ed8;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      height: 100vh;
      height: 100dvh;
      font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
      color: var(--text);
      background: var(--bg);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    header {
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 10px 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      z-index: 20;
    }
    .brand {
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: baseline;
      gap: 6px;
      margin-right: auto;
      white-space: nowrap;
    }
    .brand small {
      font-size: 11px;
      font-weight: 500;
      color: var(--muted);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    select, input[type="text"], button {
      height: 34px;
      border-radius: 8px;
      border: 1px solid var(--border);
      font-size: 13px;
      font-family: inherit;
    }
    select, input[type="text"] {
      padding: 0 10px;
      background: #fff;
      color: var(--text);
    }
    input[type="text"] {
      width: 220px;
      max-width: 55vw;
    }
    button {
      padding: 0 12px;
      background: #fff;
      color: var(--text);
      cursor: pointer;
      font-weight: 600;
    }
    button.primary {
      background: var(--primary);
      border-color: var(--primary);
      color: #fff;
    }
    button.primary:hover {
      background: var(--primary-hover);
    }
    .poi-bar {
      width: 100%;
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding-top: 4px;
      border-top: 1px solid #f1f5f9;
    }
    .poi-btn {
      height: 28px;
      padding: 0 10px;
      font-size: 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: #f8fafc;
      color: #334155;
      font-weight: 500;
    }
    .poi-btn.active {
      background: #eff6ff;
      border-color: var(--primary);
      color: var(--primary);
      font-weight: 600;
    }
    main {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr 340px;
      min-height: 0;
      position: relative;
    }
    #mapWrap {
      position: relative;
      width: 100%;
      height: 100%;
      background: #e2e8f0;
    }
    #map {
      width: 100%;
      height: 100%;
    }
    .map-fallback {
      position: absolute;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
      background: rgba(248, 250, 252, 0.96);
      color: #334155;
      font-size: 14px;
      line-height: 1.6;
      z-index: 15;
    }
    .map-fallback.show {
      display: flex;
    }
    aside {
      background: var(--surface);
      border-left: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    .aside-head {
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 700;
      font-size: 14px;
    }
    .aside-head span {
      color: var(--muted);
      font-weight: 500;
      font-size: 12px;
    }
    #resultList {
      flex: 1;
      overflow-y: auto;
      padding: 10px 12px;
    }
    .empty {
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
      padding: 12px 4px;
    }
    .item {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 8px;
      cursor: pointer;
      background: #fff;
    }
    .item:hover {
      border-color: var(--primary);
      background: #f8fafc;
    }
    .item-title {
      font-weight: 700;
      font-size: 13px;
      margin-bottom: 3px;
    }
    .item-meta {
      font-size: 12px;
      color: var(--muted);
      line-height: 1.4;
    }
    #toast {
      position: fixed;
      left: 50%;
      bottom: 18px;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.9);
      color: #fff;
      padding: 8px 14px;
      border-radius: 999px;
      font-size: 12px;
      display: none;
      z-index: 50;
      white-space: nowrap;
    }
    @media (max-width: 768px) {
      main {
        grid-template-columns: 1fr;
        grid-template-rows: 1fr 38vh;
      }
      aside {
        border-left: none;
        border-top: 1px solid var(--border);
      }
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">행정동 경계·시설 지도 <small>v${VERSION}</small></div>
    <div class="controls">
      <select id="sidoSelect" aria-label="시도 선택">
        <option value="대구광역시">대구광역시</option>
        <option value="서울특별시">서울특별시</option>
        <option value="부산광역시">부산광역시</option>
        <option value="인천광역시">인천광역시</option>
        <option value="광주광역시">광주광역시</option>
        <option value="대전광역시">대전광역시</option>
        <option value="울산광역시">울산광역시</option>
        <option value="세종특별자치시">세종특별자치시</option>
        <option value="경기도">경기도</option>
      </select>
      <input id="searchInput" type="text" placeholder="행정동 또는 장소 검색" />
      <button id="searchBtn" class="primary" type="button">검색</button>
      <button id="resetBtn" type="button">초기화</button>
      <button id="csvBtn" type="button">CSV</button>
    </div>
    <div id="poiButtons" class="poi-bar"></div>
  </header>

  <main>
    <div id="mapWrap">
      <div id="map"></div>
      <div id="mapFallback" class="map-fallback"></div>
    </div>
    <aside>
      <div class="aside-head">
        검색 결과 <span id="resultCount">0건</span>
      </div>
      <div id="resultList">
        <div class="empty">상단 시설 버튼을 누르거나 행정동·장소를 검색하세요.</div>
      </div>
    </aside>
  </main>

  <div id="toast"></div>

  <script>
    (function () {
      var KAKAO_JS_KEY = ${safeJsKey};
      var APP_VERSION = ${safeVersion};

      var SIDO_CENTER = {
        '대구광역시': [35.8714, 128.6014, 6],
        '서울특별시': [37.5665, 126.9780, 7],
        '부산광역시': [35.1796, 129.0756, 7],
        '인천광역시': [37.4563, 126.7052, 7],
        '광주광역시': [35.1595, 126.8526, 7],
        '대전광역시': [36.3504, 127.3845, 7],
        '울산광역시': [35.5384, 129.3114, 7],
        '세종특별자치시': [36.4800, 127.2890, 7],
        '경기도': [37.4138, 127.5183, 9]
      };

      var POI_DEFS = [
        { key: 'center', label: '행정복지센터', query: '행정복지센터' },
        { key: 'gov', label: '관공서', query: '구청' },
        { key: 'police', label: '경찰/파출소', query: '파출소' },
        { key: 'fire', label: '소방서', query: '소방서' },
        { key: 'post', label: '우체국', query: '우체국' },
        { key: 'hospital', label: '병원', query: '병원' },
        { key: 'pharmacy', label: '약국', query: '약국' },
        { key: 'bank', label: '은행', query: '은행' },
        { key: 'school', label: '학교', query: '초등학교' },
        { key: 'apt', label: '아파트', query: '아파트' }
      ];

      var map = null;
      var places = null;
      var geocoder = null;
      var markers = [];
      var infoWindow = null;
      var currentItems = [];
      var activePoiKey = '';

      function showToast(msg) {
        var el = document.getElementById('toast');
        if (!el) return;
        el.textContent = msg;
        el.style.display = 'block';
        clearTimeout(showToast._timer);
        showToast._timer = setTimeout(function () {
          el.style.display = 'none';
        }, 2500);
      }

      function showFallback(msg) {
        var el = document.getElementById('mapFallback');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('show');
      }

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function renderPoiButtons() {
        var wrap = document.getElementById('poiButtons');
        if (!wrap) return;
        wrap.innerHTML = '';
        POI_DEFS.forEach(function (def) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'poi-btn' + (activePoiKey === def.key ? ' active' : '');
          btn.textContent = def.label;
          btn.addEventListener('click', function () {
            activePoiKey = def.key;
            renderPoiButtons();
            searchKeyword(def.query, true);
          });
          wrap.appendChild(btn);
        });
      }

      function clearMarkers() {
        markers.forEach(function (m) { m.setMap(null); });
        markers = [];
        if (infoWindow) infoWindow.close();
      }

      function renderResults(items) {
        currentItems = Array.isArray(items) ? items : [];
        var countEl = document.getElementById('resultCount');
        var listEl = document.getElementById('resultList');
        if (countEl) countEl.textContent = currentItems.length + '건';
        if (!listEl) return;

        if (!currentItems.length) {
          listEl.innerHTML = '<div class="empty">검색 결과가 없습니다.</div>';
          return;
        }

        listEl.innerHTML = '';
        currentItems.forEach(function (it, idx) {
          var div = document.createElement('div');
          div.className = 'item';
          var addr = it.road_address_name || it.address_name || '';
          var phone = it.phone ? ' · ' + it.phone : '';
          div.innerHTML =
            '<div class="item-title">' + escapeHtml(it.place_name) + '</div>' +
            '<div class="item-meta">' + escapeHtml(addr) + escapeHtml(phone) + '</div>';
          div.addEventListener('click', function () {
            if (!map || !markers[idx]) return;
            var pos = markers[idx].getPosition();
            map.setCenter(pos);
            map.setLevel(4);
            if (infoWindow) {
              infoWindow.setContent('<div style="padding:6px 10px;font-size:12px;">' + escapeHtml(it.place_name) + '</div>');
              infoWindow.open(map, markers[idx]);
            }
          });
          listEl.appendChild(div);
        });
      }

      function plotItems(items) {
        clearMarkers();
        if (!map || !window.kakao || !window.kakao.maps) return;
        var bounds = new kakao.maps.LatLngBounds();
        var count = 0;

        items.forEach(function (it) {
          var lat = parseFloat(it.y);
          var lng = parseFloat(it.x);
          if (isNaN(lat) || isNaN(lng)) return;
          var pos = new kakao.maps.LatLng(lat, lng);
          var marker = new kakao.maps.Marker({ map: map, position: pos });
          kakao.maps.event.addListener(marker, 'click', function () {
            if (infoWindow) {
              infoWindow.setContent('<div style="padding:6px 10px;font-size:12px;">' + escapeHtml(it.place_name) + '</div>');
              infoWindow.open(map, marker);
            }
          });
          markers.push(marker);
          bounds.extend(pos);
          count++;
        });

        if (count > 0) {
          map.setBounds(bounds);
        }
      }

      function filterPoiNoise(query, docs) {
        if (!Array.isArray(docs)) return [];
        if (query === '구청' || query === '관공서') {
          return docs.filter(function (d) {
            var name = String(d.place_name || '');
            return name.indexOf('마을회관') === -1 && name.indexOf('경로당') === -1;
          });
        }
        return docs;
      }

      function searchKeyword(rawQuery, useBounds) {
        var q = String(rawQuery || '').trim();
        if (!q) {
          showToast('검색어를 입력해 주세요.');
          return;
        }
        if (!places) {
          showToast('지도가 아직 준비되지 않았습니다.');
          return;
        }
        var opts = { size: 15 };
        if (useBounds && map) {
          opts.bounds = map.getBounds();
        }
        places.keywordSearch(q, function (data, status) {
          if (status !== kakao.maps.services.Status.OK) {
            renderResults([]);
            clearMarkers();
            showToast('검색 결과가 없습니다.');
            return;
          }
          var filtered = filterPoiNoise(q, data);
          renderResults(filtered);
          plotItems(filtered);
        }, opts);
      }

      function downloadCsv() {
        if (!currentItems.length) {
          showToast('내보낼 검색 결과가 없습니다.');
          return;
        }
        var rows = [['장소명', '주소', '도로명주소', '전화번호', '위도', '경도']];
        currentItems.forEach(function (it) {
          rows.push([
            it.place_name || '',
            it.address_name || '',
            it.road_address_name || '',
            it.phone || '',
            it.y || '',
            it.x || ''
          ]);
        });
        var csv = rows.map(function (r) {
          return r.map(function (v) {
            var s = String(v).replace(/"/g, '""');
            return '"' + s + '"';
          }).join(',');
        }).join('\r\n');
        var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'hangjeongdong_results_v' + APP_VERSION + '.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }

      function bindUiEvents() {
        var sidoEl = document.getElementById('sidoSelect');
        var inputEl = document.getElementById('searchInput');
        var searchBtn = document.getElementById('searchBtn');
        var resetBtn = document.getElementById('resetBtn');
        var csvBtn = document.getElementById('csvBtn');

        if (sidoEl) {
          sidoEl.addEventListener('change', function () {
            var cfg = SIDO_CENTER[sidoEl.value];
            if (map && cfg) {
              map.setCenter(new kakao.maps.LatLng(cfg[0], cfg[1]));
              map.setLevel(cfg[2]);
            }
          });
        }
        if (searchBtn && inputEl) {
          searchBtn.addEventListener('click', function () {
            activePoiKey = '';
            renderPoiButtons();
            searchKeyword(inputEl.value, false);
          });
          inputEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
              activePoiKey = '';
              renderPoiButtons();
              searchKeyword(inputEl.value, false);
            }
          });
        }
        if (resetBtn) {
          resetBtn.addEventListener('click', function () {
            activePoiKey = '';
            renderPoiButtons();
            if (inputEl) inputEl.value = '';
            clearMarkers();
            renderResults([]);
            if (map && sidoEl && SIDO_CENTER[sidoEl.value]) {
              var cfg = SIDO_CENTER[sidoEl.value];
              map.setCenter(new kakao.maps.LatLng(cfg[0], cfg[1]));
              map.setLevel(cfg[2]);
            }
          });
        }
        if (csvBtn) {
          csvBtn.addEventListener('click', downloadCsv);
        }
      }

      function initMap() {
        var container = document.getElementById('map');
        if (!container || !window.kakao || !window.kakao.maps) {
          showFallback('카카오 지도 SDK를 불러오지 못했습니다. Render 환경변수 KAKAO_JS_KEY와 카카오 개발자 콘솔 도메인 등록을 확인해 주세요.');
          return;
        }
        map = new kakao.maps.Map(container, {
          center: new kakao.maps.LatLng(35.8714, 128.6014),
          level: 6
        });
        places = new kakao.maps.services.Places();
        geocoder = new kakao.maps.services.Geocoder();
        infoWindow = new kakao.maps.InfoWindow({ zIndex: 10 });
        showToast('지도가 준비되었습니다.');
      }

      renderPoiButtons();
      bindUiEvents();

      if (!KAKAO_JS_KEY) {
        showFallback('Render 환경변수에 KAKAO_JS_KEY가 설정되지 않았습니다. 환경변수 추가 후 재배포해 주세요.');
        return;
      }

      var sdk = document.createElement('script');
      sdk.src = 'https://dapi.kakao.com/v2/maps/sdk.js?appkey=' + encodeURIComponent(KAKAO_JS_KEY) + '&libraries=services&autoload=false';
      sdk.async = true;
      sdk.onload = function () {
        if (window.kakao && window.kakao.maps && typeof window.kakao.maps.load === 'function') {
          window.kakao.maps.load(initMap);
        } else {
          showFallback('카카오 지도 SDK 초기화에 실패했습니다.');
        }
      };
      sdk.onerror = function () {
        showFallback('카카오 지도 SDK 스크립트를 불러오지 못했습니다. KAKAO_JS_KEY 및 도메인 등록을 확인해 주세요.');
      };
      document.head.appendChild(sdk);
    })();
  </script>
</body>
</html>`;
}

app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderIndexHtml());
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('[server v' + VERSION + '] listening on port ' + PORT);
  console.log('[env] hasJsKey=' + Boolean(JS_KEY) + ', hasRestKey=' + Boolean(REST_KEY) + ', hasAdminToken=' + Boolean(ADMIN_TOKEN));
});
