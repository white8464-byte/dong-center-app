/* === server.js (전국 관할 행정복지센터 · 배포용 v1.00) ===
 * 기존 개발 버전(6.x 계열)에서 배포용 버전 번호 체계(v1.00)로 재시작
 * 반영 사항 (v1.00):
 * 1) 버전 번호 v1.00 및 /api/health, /api/notice 엔드포인트 추가
 * 2) 관리자 공지사항 에디터 API (GET /api/notice, PUT /api/notice — ADMIN_TOKEN 인증)
 * 3) 공무원용 오류 건의 API (POST /api/feedback, GET /api/feedback)
 * 4) 출력물 편집·QR 10개 단위 페이지 분리·관할 아파트 'OO동 관할 아파트 (N개)'·검색 즐겨찾기 버튼 대응
 */
const express = require('express');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch {}

const VERSION = 'v1.00';
const PORT = parseInt(process.env.PORT || '8888', 10) || 8888;
const REST_KEY = (process.env.KAKAO_REST_KEY || '').trim();
const JS_KEY = (process.env.KAKAO_JS_KEY || '').trim();
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '512kb' }));

const DATA_DIR = path.join(__dirname, 'data');
const NOTICE_JSON = path.join(DATA_DIR, 'notice.json');
const FB_JSON = path.join(DATA_DIR, 'feedback.json');
const REST_JSON = path.join(DATA_DIR, 'restaurants.json');
const LOCAL_JSON = path.join(DATA_DIR, 'centers_kr.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = filePath + '.tmp.' + process.pid + '.' + Date.now();
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

const DEFAULT_NOTICE = {
  version: VERSION,
  enabled: true,
  title: '배포용 v1.00 안내 및 주소 변동 공지',
  body: '본 시스템의 관할·주소·아파트 목록은 참고용이며, 행정구역 개편·신축/재개발·DB 누락 등 변동사항으로 인해 정확하지 않을 수 있습니다. 오류가 확인되면 건의 메뉴에 주소(도로명·지번), 기존 표시 관할, 실제 관할을 남겨 주세요. (향후 별도 버전 업데이트가 없더라도 주소/운영 변동사항은 본 공지란에 수시 반영됩니다.)',
  updatedAt: new Date().toISOString()
};

if (!fs.existsSync(NOTICE_JSON)) writeJsonAtomic(NOTICE_JSON, DEFAULT_NOTICE);
if (!fs.existsSync(FB_JSON)) writeJsonAtomic(FB_JSON, []);
if (!fs.existsSync(REST_JSON)) writeJsonAtomic(REST_JSON, []);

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
  const supplied = String(req.headers['x-admin-token'] || req.query.token || '').trim();
  if (!supplied || !timingSafeEqualStr(supplied, ADMIN_TOKEN)) {
    res.status(403).json({ ok: false, error: 'forbidden' });
    return false;
  }
  return true;
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, version: VERSION, kakaoJsKeyConfigured: Boolean(JS_KEY), kakaoRestKeyConfigured: Boolean(REST_KEY) });
});

app.get('/api/notice', (req, res) => {
  const notice = readJsonSafe(NOTICE_JSON, DEFAULT_NOTICE);
  res.json({ ok: true, version: VERSION, notice });
});

app.put('/api/notice', (req, res) => {
  if (!requireAdminToken(req, res)) return;
  const { title, body, enabled } = req.body || {};
  const current = readJsonSafe(NOTICE_JSON, DEFAULT_NOTICE);
  const nextNotice = {
    version: VERSION,
    enabled: typeof enabled === 'boolean' ? enabled : current.enabled,
    title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : current.title,
    body: typeof body === 'string' && body.trim() ? body.trim().slice(0, 4000) : current.body,
    updatedAt: new Date().toISOString()
  };
  writeJsonAtomic(NOTICE_JSON, nextNotice);
  res.json({ ok: true, notice: nextNotice });
});

app.get('/api/feedback', (req, res) => {
  if (!requireAdminToken(req, res)) return;
  const list = readJsonSafe(FB_JSON, []);
  res.json({ ok: true, items: list });
});

app.post('/api/feedback', (req, res) => {
  const { address, currentCenter, actualCenter, note } = req.body || {};
  if (!address || !String(address).trim()) {
    return res.status(400).json({ ok: false, error: 'address_required' });
  }
  const list = readJsonSafe(FB_JSON, []);
  const item = {
    id: crypto.randomUUID(),
    version: VERSION,
    address: String(address).trim().slice(0, 300),
    currentCenter: String(currentCenter || '').trim().slice(0, 120),
    actualCenter: String(actualCenter || '').trim().slice(0, 120),
    note: String(note || '').trim().slice(0, 1000),
    createdAt: new Date().toISOString()
  };
  list.unshift(item);
  writeJsonAtomic(FB_JSON, list.slice(0, 2000));
  res.status(201).json({ ok: true, item });
});

app.get('/api/centers', (req, res) => {
  const centers = readJsonSafe(LOCAL_JSON, []);
  res.json({ ok: true, version: VERSION, count: centers.length, items: centers });
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`[OK] dong-center ${VERSION} listening on :${PORT}`);
});
