/* === server.js (배포용 v1.1.1) ===
   1) 간편 공용 계정 인증 (/api/auth), 비밀번호 변경 (/api/auth/password), 계정 삭제 (/api/auth DELETE)
   2) 즐겨찾기 (/api/favorites): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   3) 맛집 (/api/restaurants): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   4) 건의 (/api/feedback): 도배 방지 + 메일 발송(Resend HTTPS 선택적 연동) + 관리자 조회/수정/삭제
   5) 관리자 공지사항 (/api/notice): GET/PUT (v1.1) + 통합 게시판 (/api/notices) 이미지 포함
   6) 관할 아파트 캐시 병합(/api/apartments) + 좌표 자동 조회/캐시(/api/apt-coord)
   7) __KAKAO_JS_KEY__ 치환 보장
*/

const express = require('express');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');
const crypto  = require('crypto');

try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch {}

const PORT     = process.env.PORT || 8888;
const REST_KEY = (process.env.KAKAO_REST_KEY || '0d96cf1c89e7c72de3728e28dd1a524c').trim();
const JS_KEY   = (process.env.KAKAO_JS_KEY || '2c9ce0d4d052c95ffb98b26ddc6c39ae').trim();
const JUSO_KEY = (process.env.JUSO_API_KEY || process.env.JUSO_KEY || '').trim();

if (!REST_KEY) console.warn('[WARN] Missing KAKAO_REST_KEY in .env');

const app = express();
app.use(express.json({ limit: '35mb' }));

// 매뉴얼/가이드 API 용량·권한 검증 상수 (Render 공용 기준 계정당 30MB, 파일당 20MB)
const MANUAL_FILE_LIMIT_BYTES = 20 * 1024 * 1024;
const MANUAL_USER_QUOTA_BYTES = 30 * 1024 * 1024;


function safeParseJSON(raw){
  try{ return JSON.parse(raw); }catch(e){
    let t = raw.replace(/^\uFEFF/, '');
    t = t.replace(/\/\/.*$/mg, '').replace(/\/\*[\s\S]*?\*\//g,'');
    t = t.replace(/([{,]\s*)'([^']*)'\s*:/g, '$1"$2":');
    t = t.replace(/:\s*'([^']*)'/g, ':"$1"');
    t = t.replace(/,(\s*[}\]])/g, '$1');
    return JSON.parse(t);
  }
}

function writeFileAtomic(targetPath, content){
  const tmp = targetPath + '.tmp.' + process.pid + '.' + Math.random().toString(36).slice(2, 6);
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, targetPath);
}

function hashPw(pw, salt){
  const s = salt || crypto.randomBytes(8).toString('hex');
  const h = crypto.createHash('sha256').update(s + ':' + String(pw)).digest('hex');
  return s + '$' + h;
}

function generateRecoveryCode(){
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) out += chars[bytes[i] % chars.length];
  return out.slice(0, 4) + '-' + out.slice(4);
}

function verifyPw(pw, stored){
  if (!stored) return false;
  if (!stored.includes('$')) return stored === String(pw);
  const [salt, h] = stored.split('$');
  const test = crypto.createHash('sha256').update(salt + ':' + String(pw)).digest('hex');
  return test === h;
}

const DATA_DIR   = path.join(__dirname, 'data');
const LOCAL_JSON = path.join(DATA_DIR, 'centers_kr.json');
const CACHE_JSON = path.join(DATA_DIR, 'centers_kr.cache.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

const CENTERS_SOURCE_URL = process.env.CENTERS_SOURCE_URL || '';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const ADMIN_ID = process.env.ADMIN_ID || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_AUTH_TOKEN = ADMIN_TOKEN || (
  ADMIN_ID && ADMIN_PASSWORD
    ? crypto.createHmac('sha256', ADMIN_PASSWORD).update(ADMIN_ID).digest('hex')
    : ''
);
const USER_SESSION_SECRET = process.env.USER_SESSION_SECRET || ADMIN_AUTH_TOKEN ||
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || crypto.randomBytes(32).toString('hex');
const USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_INTERVAL_MINUTES = parseInt(process.env.REFRESH_INTERVAL_MINUTES || '1440', 10);
const OFFICIAL_CENTER_COUNT = 3551;

let CENTER_DB = [];
let lastUpdated = null;

function isValidCenterRow(o){ return o && typeof o==='object' && o.sido && o.sigungu && o.name && o.addr; }
function setCenterDB(arr, src){
  const clean = Array.isArray(arr) ? arr.filter(isValidCenterRow) : [];
  CENTER_DB = clean; lastUpdated = new Date();
  console.log('[OK] Centers loaded: ' + CENTER_DB.length + ' (' + src + ') @ ' + lastUpdated.toISOString());
}
function loadCentersFromLocal(){
  try {
    if (fs.existsSync(LOCAL_JSON)) {
      setCenterDB(safeParseJSON(fs.readFileSync(LOCAL_JSON,'utf8')), 'local');
    } else if (fs.existsSync(CACHE_JSON)) {
      setCenterDB(safeParseJSON(fs.readFileSync(CACHE_JSON,'utf8')), 'cache');
    }
  } catch(e){ console.log('[!] local centers load fail:', e.message); }
}
async function fetchCentersFromRemote(){
  if(!CENTERS_SOURCE_URL) return {ok:false,error:'no_url'};
  try{
    const {data}=await axios.get(CENTERS_SOURCE_URL,{timeout:20000});
    if(!Array.isArray(data)) return {ok:false,error:'bad_format'};
    setCenterDB(data,'remote');
    try{ writeFileAtomic(CACHE_JSON, JSON.stringify(data,null,2)); }catch{}
    return {ok:true,count:data.length};
  }catch(e){ return {ok:false,error:e.message}; }
}

loadCentersFromLocal();
(async()=>{ if(CENTER_DB.length===0 && CENTERS_SOURCE_URL){ await fetchCentersFromRemote(); }})();

try{
  if(fs.existsSync(LOCAL_JSON)){
    fs.watchFile(LOCAL_JSON,{interval:1500},(cur,prev)=>{
      if(cur.mtimeMs!==prev.mtimeMs){ loadCentersFromLocal(); }
    });
  }
}catch{}
if(CENTERS_SOURCE_URL && REFRESH_INTERVAL_MINUTES>0){
  setInterval(async()=>{ await fetchCentersFromRemote(); }, REFRESH_INTERVAL_MINUTES*60*1000);
}

function isAdminAuthorized(req){
  const token = String(req.query.token || req.headers['x-admin-token'] || req.body?.token || '').trim();
  if (ADMIN_AUTH_TOKEN && token && token === ADMIN_AUTH_TOKEN) return true;
  const adminId = String(req.headers['x-admin-id'] || req.body?.adminId || '').trim();
  const adminPw = String(req.headers['x-admin-password'] || req.body?.adminPassword || '').trim();
  if (ADMIN_ID && ADMIN_PASSWORD && adminId === ADMIN_ID && adminPw === ADMIN_PASSWORD) return true;
  return false;
}

function issueUserSessionToken(userId) {
  const payload = Buffer.from(JSON.stringify({
    sub: normalizeId(userId),
    exp: Date.now() + USER_SESSION_TTL_MS
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', USER_SESSION_SECRET).update(payload).digest('base64url');
  return payload + '.' + signature;
}

function getUserSessionId(token) {
  const [payload, signature, extra] = String(token || '').split('.');
  if (!payload || !signature || extra) return '';
  const expected = crypto.createHmac('sha256', USER_SESSION_SECRET).update(payload).digest('base64url');
  const actualBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length || !crypto.timingSafeEqual(actualBytes, expectedBytes)) return '';
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof data.sub === 'string' && data.exp > Date.now() ? normalizeId(data.sub) : '';
  } catch {
    return '';
  }
}

app.get('/admin/refresh-centers', async (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({ok:false,error:'forbidden'});
  const r=await fetchCentersFromRemote();
  res.json({ok:r.ok, ...r, at:new Date().toISOString()});
});
app.get('/data/centers',(req,res)=>res.json(CENTER_DB));

const GEOJSON_DIR = path.join(DATA_DIR, 'geojson');
const OVERRIDE_FILE = path.join(DATA_DIR, 'polygons_override.json');
fs.mkdirSync(GEOJSON_DIR, { recursive: true });

app.get('/api/geojson/:sido', (req, res) => {
  try {
    const sido = String(req.params.sido || '').trim();
    if (!sido) return res.status(400).json({ error: 'sido required' });
    const safeName = sido.replace(/[\\/:*?"<>|]/g, '');
    const localFile = path.join(GEOJSON_DIR, safeName + '.geojson');
    if (fs.existsSync(localFile)) return res.json(safeParseJSON(fs.readFileSync(localFile, 'utf8')));
    if (fs.existsSync(OVERRIDE_FILE)) {
      const ov = safeParseJSON(fs.readFileSync(OVERRIDE_FILE, 'utf8'));
      if (ov && ov[sido] && ov[sido].features) return res.json(ov[sido]);
    }
    return res.status(404).json({ error: 'local_override_not_found' });
  } catch (e) { return res.status(500).json({ error: e.message }); }
});

/* -------------------- Supabase 영구 DB 연동 (미설정 시 로컬 JSON 자동 폴백) -------------------- */
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '').trim();
const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);
const SUPABASE_KEY_ROLE = (() => {
  if (SUPABASE_KEY.startsWith('sb_publishable_')) return 'publishable';
  if (SUPABASE_KEY.startsWith('sb_secret_')) return 'service_role';
  try {
    const payload = SUPABASE_KEY.split('.')[1];
    return payload ? JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).role || 'unknown' : 'unknown';
  } catch {
    return 'unknown';
  }
})();

const sbHeaders = {
  apikey: SUPABASE_KEY,
  'Content-Type': 'application/json'
};
if (SUPABASE_KEY && !SUPABASE_KEY.startsWith('sb_')) {
  sbHeaders.Authorization = 'Bearer ' + SUPABASE_KEY;
}
const sb = HAS_SUPABASE ? axios.create({
  baseURL: SUPABASE_URL + '/rest/v1',
  headers: sbHeaders,
  timeout: 10000
}) : null;

console.log('[OK] Storage mode:', HAS_SUPABASE ? ('supabase (' + SUPABASE_URL + ')') : 'local_json');
if (HAS_SUPABASE && SUPABASE_KEY_ROLE !== 'service_role') {
  console.warn('[WARN] Supabase server storage requires a service-role key; configured key role:', SUPABASE_KEY_ROLE);
}

app.get('/api/storage/status', (req, res) => {
  const keyType = !SUPABASE_KEY ? 'none' : (SUPABASE_KEY.startsWith('sb_secret_') ? 'sb_secret' : (SUPABASE_KEY.startsWith('sb_publishable_') ? 'sb_publishable_WRONG_KEY' : (SUPABASE_KEY.startsWith('eyJ') ? 'legacy_jwt' : 'unknown')));
  res.json({ ok: true, mode: HAS_SUPABASE ? 'supabase' : 'local_json', configured: HAS_SUPABASE, keyType });
});

function normalizeId(raw){ return String(raw || '').trim().toLowerCase(); }

// 로컬 JSON 폴백 파일
const USERS_JSON = path.join(DATA_DIR, 'users.json');
if (!fs.existsSync(USERS_JSON)) fs.writeFileSync(USERS_JSON, '{}', 'utf8');
let authQueue = Promise.resolve();
function runAuthSerialized(fn){ const next = authQueue.then(fn, fn); authQueue = next.catch(()=>{}); return next; }
function readUsersLocal(){ try { return safeParseJSON(fs.readFileSync(USERS_JSON, 'utf8')) || {}; } catch { return {}; } }
function saveUsersLocal(u){ writeFileAtomic(USERS_JSON, JSON.stringify(u, null, 2)); }
function findUserEntry(users, rawId){
  const norm = normalizeId(rawId);
  if (!norm) return { key: '', entry: null };
  if (users[norm]) return { key: norm, entry: users[norm] };
  const matchedKey = Object.keys(users).find(k => normalizeId(k) === norm);
  return matchedKey ? { key: matchedKey, entry: users[matchedKey] } : { key: norm, entry: null };
}

const FAV_JSON = path.join(DATA_DIR, 'favorites.json');
if (!fs.existsSync(FAV_JSON)) fs.writeFileSync(FAV_JSON, '[]', 'utf8');
function readFavoritesLocal(){ try { const p = safeParseJSON(fs.readFileSync(FAV_JSON,'utf8')); return Array.isArray(p)?p:[]; } catch { return []; } }
function writeFavoritesLocal(list){ writeFileAtomic(FAV_JSON, JSON.stringify(list, null, 2)); }

const FAV_GROUPS_JSON = path.join(DATA_DIR, 'favorite-groups.json');
if (!fs.existsSync(FAV_GROUPS_JSON)) fs.writeFileSync(FAV_GROUPS_JSON, '[]', 'utf8');
function readFavoriteGroupsLocal(){ try { const p = safeParseJSON(fs.readFileSync(FAV_GROUPS_JSON,'utf8')); return Array.isArray(p)?p:[]; } catch { return []; } }
function writeFavoriteGroupsLocal(list){ writeFileAtomic(FAV_GROUPS_JSON, JSON.stringify(list, null, 2)); }

const REST_JSON = path.join(DATA_DIR, 'restaurants.json');
if (!fs.existsSync(REST_JSON)) fs.writeFileSync(REST_JSON, '[]', 'utf8');
function readRestaurantsLocal(){ try { const d = safeParseJSON(fs.readFileSync(REST_JSON,'utf8')); return Array.isArray(d)?d:[]; } catch { return []; } }
function writeRestaurantsLocal(data){ writeFileAtomic(REST_JSON, JSON.stringify(data, null, 2)); }

const CUSTOM_APT_JSON = path.join(DATA_DIR, 'custom_apartments.json');
if (!fs.existsSync(CUSTOM_APT_JSON)) fs.writeFileSync(CUSTOM_APT_JSON, '[]', 'utf8');
function readCustomAptsLocal(){ try { const d = safeParseJSON(fs.readFileSync(CUSTOM_APT_JSON,'utf8')); return Array.isArray(d)?d:[]; } catch { return []; } }
function writeCustomAptsLocal(data){ writeFileAtomic(CUSTOM_APT_JSON, JSON.stringify(data, null, 2)); }

const FB_JSON = path.join(DATA_DIR, 'feedback.json');
if (!fs.existsSync(FB_JSON)) fs.writeFileSync(FB_JSON, '[]', 'utf8');
function readFeedbackLocal(){ try { const p = safeParseJSON(fs.readFileSync(FB_JSON,'utf8')); return Array.isArray(p)?p:[]; } catch { return []; } }

const NOTICE_JSON = path.join(DATA_DIR, 'notice.json');
const DEFAULT_NOTICE = {
  version: 'v1.1',
  enabled: true,
  title: '관할·주소 변동 참고 안내',
  body: '본 화면의 관할·주소·아파트 목록은 참고용이며, 행정구역 개편·신축/재개발·DB 누락 등 변동사항으로 인해 정확하지 않을 수 있습니다. 오류가 확인되면 건의 메뉴에 남겨 주세요.',
  updatedAt: new Date().toISOString()
};
if (!fs.existsSync(NOTICE_JSON)) writeFileAtomic(NOTICE_JSON, JSON.stringify(DEFAULT_NOTICE, null, 2));
function readNoticeLocal(){ try { return safeParseJSON(fs.readFileSync(NOTICE_JSON,'utf8')) || DEFAULT_NOTICE; } catch { return DEFAULT_NOTICE; } }

function favFromDb(r){
  return {
    id: r.id, ownerId: r.owner_id, name: r.name, category: r.category || '기관',
    groupName: r.group_name || '',
    address: r.address || '', road_address: r.road_address || '', phone: r.phone || '',
    memo: r.memo || '', lat: r.lat, lng: r.lng, url: r.url || '',
    sido: r.sido || '', sigungu: r.sigungu || '', dong: r.dong || '',
    createdAt: r.created_at, updatedAt: r.updated_at || undefined
  };
}
function restFromDb(r){
  return {
    id: r.id, ownerId: r.owner_id, author: r.author || r.owner_id, dong: r.dong,
    name: r.name, lat: r.lat, lng: r.lng, address: r.address || '', phone: r.phone || '', url: r.url || '',
    rating: Number(r.rating) || 5, memo: r.memo || '',
    createdAt: r.created_at, updatedAt: r.updated_at || undefined
  };
}
function customAptFromDb(r){
  return {
    id: r.id, ownerId: r.owner_id, adm_cd: r.adm_cd || '', sido: r.sido || '', sigungu: r.sigungu || '',
    dong: r.dong, place_name: r.name, name: r.name,
    road_address_name: r.road_address || '', address_name: r.address || '',
    x: r.lng, y: r.lat, memo: r.memo || '', isCustom: true, createdAt: r.created_at
  };
}

/* -------------------- 1) 계정 인증 & Stage 1 승인제/활동추적 -------------------- */
const SETTINGS_JSON = path.join(DATA_DIR, 'app_settings.json');
const DEFAULT_APP_SETTINGS = { signupApprovalRequired: false, approvalThreshold: 100 };

function readAppSettingsLocal() {
  try {
    if (fs.existsSync(SETTINGS_JSON)) {
      return { ...DEFAULT_APP_SETTINGS, ...safeParseJSON(fs.readFileSync(SETTINGS_JSON, 'utf8')) };
    }
  } catch {}
  return { ...DEFAULT_APP_SETTINGS };
}

async function getSignupApprovalSetting() {
  if (HAS_SUPABASE) {
    try {
      const { data } = await sb.get('/dc_app_settings', {
        params: { key: 'eq.signup_approval_required', select: 'value' }
      });
      const val = Array.isArray(data) && data[0]?.value ? data[0].value : {};
      return {
        signupApprovalRequired: Boolean(val.enabled),
        approvalThreshold: Number(val.threshold) || 100
      };
    } catch {}
  }
  return readAppSettingsLocal();
}

async function setSignupApprovalSetting(enabled, threshold = 100) {
  const next = { enabled: Boolean(enabled), threshold: Number(threshold) || 100 };
  if (HAS_SUPABASE) {
    await sb.post(
      '/dc_app_settings',
      { key: 'signup_approval_required', value: next, updated_at: new Date().toISOString() },
      {
        params: { on_conflict: 'key' },
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
      }
    );
    return { signupApprovalRequired: next.enabled, approvalThreshold: next.threshold };
  }
  const saved = { signupApprovalRequired: next.enabled, approvalThreshold: next.threshold };
  writeFileAtomic(SETTINGS_JSON, JSON.stringify(saved, null, 2));
  return saved;
}

async function isValidReferrer(rawRef) {
  const refNorm = normalizeId(rawRef);
  if (!refNorm) return false;
  if (ADMIN_ID && refNorm === normalizeId(ADMIN_ID)) return true;
  if (HAS_SUPABASE) {
    const { data } = await sb.get('/dc_users', {
      params: { user_id: 'eq.' + refNorm, select: 'user_id,status' }
    });
    const row = Array.isArray(data) && data[0] ? data[0] : null;
    return Boolean(row && (row.status || 'active') === 'active');
  }
  const found = findUserEntry(readUsersLocal(), refNorm);
  return Boolean(found.entry && (found.entry.status || 'active') === 'active');
}

async function ensureActiveUser(userId) {
  const norm = normalizeId(userId);
  if (!norm) return { ok: false, status: 401, error: 'login_required' };
  if (HAS_SUPABASE) {
    const { data } = await sb.get('/dc_users', {
      params: { user_id: 'eq.' + norm, select: 'user_id,status' }
    });
    const row = Array.isArray(data) && data[0] ? data[0] : null;
    if (!row) return { ok: false, status: 401, error: 'login_required' };
    if ((row.status || 'active') !== 'active') {
      return { ok: false, status: 403, error: 'account_' + row.status };
    }
    return { ok: true, userId: norm };
  }
  const found = findUserEntry(readUsersLocal(), norm);
  if (!found.entry) return { ok: false, status: 401, error: 'login_required' };
  const st = found.entry.status || 'active';
  if (st !== 'active') return { ok: false, status: 403, error: 'account_' + st };
  return { ok: true, userId: found.key };
}

async function touchUserActivity(userId, offline = false) {
  const norm = normalizeId(userId);
  if (!norm || offline) return;
  const ts = new Date().toISOString();
  if (HAS_SUPABASE) {
    await sb.patch(
      '/dc_users',
      { last_active_at: ts },
      { params: { user_id: 'eq.' + norm }, headers: { Prefer: 'return=minimal' } }
    ).catch(e => {
      console.warn('[dc_users activity update]', e.response?.data?.message || e.message);
    });
    return;
  }
  await runAuthSerialized(() => {
    const users = readUsersLocal();
    const found = findUserEntry(users, norm);
    if (found.entry) {
      found.entry.lastActiveAt = ts;
      users[found.key] = found.entry;
      saveUsersLocal(users);
    }
  });
}

app.post('/api/auth', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim();
    const password = String(req.body?.password || '').trim();
    const mode = String(req.body?.mode || 'auto').trim();
    const referrerId = normalizeId(req.body?.referrerId || '');
    if (!rawId || !password) return res.status(400).json({ error: '아이디와 비밀번호를 입력하세요.' });
    if (rawId.length > 30) return res.status(400).json({ error: '아이디는 30자 이하로 입력하세요.' });
    if (password.length < 4) return res.status(400).json({ error: '비밀번호는 4자 이상 입력하세요.' });
    const normId = normalizeId(rawId);
    const reservedAdminId = normalizeId(ADMIN_ID) || 'admin';
    if (mode !== 'login' && normId === reservedAdminId) {
      return res.status(409).json({ error: '관리자 전용 아이디입니다. 관리자 로그인으로 접속하세요.' });
    }
    const settings = await getSignupApprovalSetting();
    const now = new Date().toISOString();

    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_users', { params: { user_id: 'eq.' + normId, select: '*' } });
      const found = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!found) {
        if (mode === 'login') return res.status(404).json({ error: '존재하지 않는 아이디입니다.' });
        if (!referrerId) return res.status(400).json({ error: '가입 시 추천인 ID가 필요합니다.', code: 'REFERRER_REQUIRED' });
        if (!(await isValidReferrer(referrerId))) return res.status(400).json({ error: '유효하지 않은 추천인 ID입니다.' });

        const initialStatus = settings.signupApprovalRequired ? 'pending' : 'active';
        const recoveryCode = generateRecoveryCode();
        await sb.post('/dc_users', {
          user_id: normId,
          display_id: rawId,
          pw_hash: hashPw(password),
          recovery_code_hash: hashPw(recoveryCode),
          status: initialStatus,
          referrer_id: referrerId,
          last_active_at: initialStatus === 'active' ? now : null,
          approved_at: initialStatus === 'active' ? now : null,
          created_at: now
        }, { headers: { Prefer: 'return=minimal' } });

        return res.json({
          ok: true,
          userId: normId,
          displayId: rawId,
          isNew: true,
          status: initialStatus,
          pendingApproval: initialStatus === 'pending',
          recoveryCode,
          sessionToken: initialStatus === 'active' ? issueUserSessionToken(normId) : undefined,
          message: initialStatus === 'pending'
            ? '가입 신청이 완료되었습니다. 관리자 승인 후 이용할 수 있습니다.'
            : '가입이 완료되었습니다.'
        });
      }
      if (mode === 'register') return res.status(409).json({ error: '이미 존재하는 아이디입니다.' });
      if (!verifyPw(password, found.pw_hash)) return res.status(403).json({ error: '이미 등록된 아이디이거나 비밀번호가 일치하지 않습니다.' });
      const userStatus = found.status || 'active';
      if (userStatus === 'pending') return res.status(403).json({ error: '관리자 승인 대기 중인 계정입니다.', code: 'ACCOUNT_PENDING' });
      if (userStatus === 'suspended') return res.status(403).json({ error: '사용이 정지되었거나 반려된 계정입니다.', code: 'ACCOUNT_SUSPENDED' });
      await touchUserActivity(found.user_id, false);
      return res.json({
        ok: true,
        userId: found.user_id,
        displayId: found.display_id || found.user_id,
        isNew: false,
        status: userStatus,
        sessionToken: issueUserSessionToken(found.user_id)
      });
    }

    const result = await runAuthSerialized(async () => {
      const users = readUsersLocal();
      const found = findUserEntry(users, normId);
      if (!found.entry) {
        if (mode === 'login') return { status: 404, body: { error: '존재하지 않는 아이디입니다.' } };
        if (!referrerId) return { status: 400, body: { error: '가입 시 추천인 ID가 필요합니다.', code: 'REFERRER_REQUIRED' } };
        if (!(await isValidReferrer(referrerId))) return { status: 400, body: { error: '유효하지 않은 추천인 ID입니다.' } };

        const initialStatus = settings.signupApprovalRequired ? 'pending' : 'active';
        const recoveryCode = generateRecoveryCode();
        users[normId] = {
          displayId: rawId,
          pw: hashPw(password),
          recoveryCodeHash: hashPw(recoveryCode),
          status: initialStatus,
          referrerId,
          lastActiveAt: initialStatus === 'active' ? now : null,
          createdAt: now
        };
        saveUsersLocal(users);
        return {
          status: 200,
          body: {
            ok: true,
            userId: normId,
            displayId: rawId,
            isNew: true,
            status: initialStatus,
            pendingApproval: initialStatus === 'pending',
            recoveryCode,
            sessionToken: initialStatus === 'active' ? issueUserSessionToken(normId) : undefined,
            message: initialStatus === 'pending'
              ? '가입 신청이 완료되었습니다. 관리자 승인 후 이용할 수 있습니다.'
              : '가입이 완료되었습니다.'
          }
        };
      }
      if (mode === 'register') return { status: 409, body: { error: '이미 존재하는 아이디입니다.' } };
      if (!verifyPw(password, found.entry.pw)) return { status: 403, body: { error: '이미 등록된 아이디이거나 비밀번호가 일치하지 않습니다.' } };
      const userStatus = found.entry.status || 'active';
      if (userStatus === 'pending') return { status: 403, body: { error: '관리자 승인 대기 중인 계정입니다.', code: 'ACCOUNT_PENDING' } };
      if (userStatus === 'suspended') return { status: 403, body: { error: '사용이 정지되었거나 반려된 계정입니다.', code: 'ACCOUNT_SUSPENDED' } };
      found.entry.lastActiveAt = now;
      users[found.key] = found.entry;
      saveUsersLocal(users);
      return {
        status: 200,
        body: {
          ok: true,
          userId: found.key,
          displayId: found.entry.displayId || found.key,
          isNew: false,
          status: userStatus,
          sessionToken: issueUserSessionToken(found.key)
        }
      };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.response?.data?.message || e.message }); }
});

app.post('/api/ping', async (req, res) => {
  const userId = normalizeId(req.body?.userId || req.headers['x-user-id'] || '');
  if (!userId) return res.json({ ok: false });
  await touchUserActivity(userId, false);
  res.json({ ok: true });
});

app.post('/api/auth/logout', async (req, res) => {
  const userId = normalizeId(req.body?.userId || req.headers['x-user-id'] || '');
  if (userId) await touchUserActivity(userId, true);
  res.json({ ok: true });
});

app.get('/api/admin/users/overview', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const settings = await getSignupApprovalSetting();
    const nowMs = Date.now();
    const onlineCutoff = nowMs - 5 * 60 * 1000;
    const dayCutoff = nowMs - 24 * 60 * 60 * 1000;
    let users = [];
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_users', {
        params: { order: 'created_at.desc', select: 'user_id,display_id,status,referrer_id,last_active_at,created_at,approved_at' }
      });
      users = (Array.isArray(data) ? data : []).map(r => ({
        userId: r.user_id, displayId: r.display_id || r.user_id, status: r.status || 'active',
        referrerId: r.referrer_id || '', lastActiveAt: r.last_active_at || null, createdAt: r.created_at || null
      }));
    } else {
      users = Object.entries(readUsersLocal()).map(([k, v]) => ({
        userId: k, displayId: v.displayId || k, status: v.status || 'active',
        referrerId: v.referrerId || '', lastActiveAt: v.lastActiveAt || null, createdAt: v.createdAt || null
      })).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    }
    const summary = {
      total: users.length,
      active: users.filter(u => u.status === 'active').length,
      pending: users.filter(u => u.status === 'pending').length,
      suspended: users.filter(u => u.status === 'suspended').length,
      onlineNow: users.filter(u => u.lastActiveAt && new Date(u.lastActiveAt).getTime() >= onlineCutoff).length,
      active24h: users.filter(u => u.lastActiveAt && new Date(u.lastActiveAt).getTime() >= dayCutoff).length
    };
    res.json({ ok: true, settings, summary, users });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.put('/api/admin/settings/approval', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const enabled = Boolean(req.body?.enabled);
    const threshold = Number(req.body?.threshold) || 100;
    const settings = await setSignupApprovalSetting(enabled, threshold);
    res.json({ ok: true, settings });
  } catch (e) {
    const rawDetail = e.response?.data?.message || e.response?.data?.details || e.message;
    const detail = /permission denied.*dc_app_settings/i.test(String(rawDetail))
      ? 'Supabase 권한이 없습니다. Render의 SUPABASE_SERVICE_ROLE_KEY에 service_role 비밀 키를 설정하고 최신 supabase_schema.sql의 권한 구문을 적용해 주세요.'
      : rawDetail;
    res.status(500).json({ ok: false, error: detail || 'approval_setting_save_failed' });
  }
});

app.patch('/api/admin/users/:userId/status', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const targetId = normalizeId(req.params.userId);
    const status = String(req.body?.status || '').trim();
    if (!['active', 'pending', 'suspended'].includes(status)) return res.status(400).json({ ok: false, error: 'invalid_status' });
    if (targetId === (normalizeId(ADMIN_ID) || 'admin') && status !== 'active') {
      return res.status(400).json({ ok: false, error: '관리자 전용 계정은 정지하거나 승인 대기 상태로 바꿀 수 없습니다.' });
    }
    const now = new Date().toISOString();
    if (HAS_SUPABASE) {
      const patch = { status, updated_at: now };
      if (status === 'active') { patch.approved_at = now; patch.approved_by = ADMIN_ID || 'admin'; }
      await sb.patch('/dc_users', patch, { params: { user_id: 'eq.' + targetId }, headers: { Prefer: 'return=minimal' } });
    } else {
      await runAuthSerialized(() => {
        const users = readUsersLocal();
        const found = findUserEntry(users, targetId);
        if (found.entry) {
          found.entry.status = status; found.entry.updatedAt = now;
          users[found.key] = found.entry; saveUsersLocal(users);
        }
      });
    }
    res.json({ ok: true, userId: targetId, status });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.patch('/api/auth/password', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim();
    const currentPassword = String(req.body?.currentPassword || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();
    const normId = normalizeId(rawId);
    if (newPassword.length < 4) return res.status(400).json({ error: '새 비밀번호는 4자 이상 입력하세요.' });
    const recoveryCode = generateRecoveryCode();

    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_users', { params: { user_id: 'eq.' + normId, select: '*' } });
      const found = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!found) return res.status(404).json({ error: '아이디를 찾을 수 없습니다.' });
      if (!verifyPw(currentPassword, found.pw_hash)) return res.status(403).json({ error: '현재 비밀번호가 일치하지 않습니다.' });
      await sb.patch('/dc_users', { pw_hash: hashPw(newPassword), recovery_code_hash: hashPw(recoveryCode), updated_at: new Date().toISOString() }, { params: { user_id: 'eq.' + normId }, headers: { Prefer: 'return=minimal' } });
      return res.json({ ok: true, recoveryCode, message: '비밀번호가 변경되었습니다. 새 복구 코드를 꼭 보관하세요.' });
    }

    const result = await runAuthSerialized(() => {
      const users = readUsersLocal(); const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(currentPassword, found.entry.pw)) return { status: 403, body: { error: '현재 비밀번호가 일치하지 않습니다.' } };
      found.entry.pw = hashPw(newPassword);
      found.entry.recoveryCodeHash = hashPw(recoveryCode);
      found.entry.updatedAt = new Date().toISOString(); users[found.key] = found.entry; saveUsersLocal(users);
      return { status: 200, body: { ok: true, recoveryCode, message: '비밀번호가 변경되었습니다. 새 복구 코드를 꼭 보관하세요.' } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.response?.data?.message || e.message }); }
});

app.delete('/api/auth', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || req.query.userId || '').trim();
    const password = String(req.body?.password || req.query.password || '').trim();
    const purgeData = Boolean(req.body?.purgeData);
    const normId = normalizeId(rawId);
    if (normId === (normalizeId(ADMIN_ID) || 'admin')) {
      return res.status(403).json({ error: '관리자 전용 계정은 일반 계정 삭제 기능으로 삭제할 수 없습니다.' });
    }

    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_users', { params: { user_id: 'eq.' + normId, select: '*' } });
      const found = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!found) return res.status(404).json({ error: '아이디를 찾을 수 없습니다.' });
      if (!verifyPw(password, found.pw_hash)) return res.status(403).json({ error: '비밀번호가 일치하지 않습니다.' });
      await sb.delete('/dc_users', { params: { user_id: 'eq.' + normId } });
      if (purgeData) {
        try { await sb.delete('/dc_guide_user_data', { params: { user_id: 'eq.' + normId } }); } catch (ge) { console.warn('[dc_guide_user_data delete]', ge.message); }
        await sb.delete('/dc_favorites', { params: { owner_id: 'eq.' + normId } });
        await sb.delete('/dc_favorite_groups', { params: { owner_id: 'eq.' + normId } });
        await sb.delete('/dc_restaurants', { params: { owner_id: 'eq.' + normId } });
        await sb.delete('/dc_custom_apartments', { params: { owner_id: 'eq.' + normId } });
        try { await sb.delete('/dc_guide_history', { params: { user_id: 'eq.' + normId } }); } catch (ghe) { console.warn('[dc_guide_history delete]', ghe.message); }
      }
      return res.json({ ok: true, deletedUserId: normId, purged: purgeData });
    }

    const result = await runAuthSerialized(() => {
      const users = readUsersLocal(); const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(password, found.entry.pw)) return { status: 403, body: { error: '비밀번호가 일치하지 않습니다.' } };
      delete users[found.key]; saveUsersLocal(users);
      if (purgeData) {
        try {
          const gAll = readLocalGuideUsers();
          if (gAll && gAll[normId]) { delete gAll[normId]; writeLocalGuideUsers(gAll); }
          const gHist = readLocalGuideHistory().filter(it => normalizeId(it.user_id) !== normId);
          writeLocalGuideHistory(gHist);
        } catch (gle) {}
      }
      if (purgeData) {
        writeFavoritesLocal(readFavoritesLocal().filter(it => it && normalizeId(it.ownerId) !== found.key));
        writeFavoriteGroupsLocal(readFavoriteGroupsLocal().filter(it => it && normalizeId(it.ownerId) !== found.key));
        writeRestaurantsLocal(readRestaurantsLocal().filter(it => it && normalizeId(it.ownerId || it.author) !== found.key));
        writeCustomAptsLocal(readCustomAptsLocal().filter(it => it && normalizeId(it.ownerId) !== found.key));
      }
      return { status: 200, body: { ok: true, deletedUserId: found.key, purged: purgeData } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.response?.data?.message || e.message }); }
});

/* -------------------- 2) 즐겨찾기 -------------------- */
app.get('/api/favorite-groups', async (req, res) => {
  try {
    const ownerId = normalizeId(req.query.ownerId);
    if (!ownerId) return res.json([]);
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_favorite_groups', { params: { owner_id: 'eq.' + ownerId, order: 'created_at.asc', select: '*' } });
      return res.json((Array.isArray(data) ? data : []).map(r => ({ id: r.id, ownerId: r.owner_id, name: r.name, createdAt: r.created_at })));
    }
    return res.json(readFavoriteGroupsLocal().filter(it => it && normalizeId(it.ownerId) === ownerId));
  } catch (e) { res.status(e.response?.status || 500).json({ error: e.response?.data?.message || e.message }); }
});

app.post('/api/favorite-groups', async (req, res) => {
  try {
    const ownerId = normalizeId(req.body?.ownerId);
    const name = String(req.body?.name || '').trim().slice(0, 40);
    if (!ownerId) return res.status(401).json({ error: 'login_required' });
    if (!name) return res.status(400).json({ error: 'group_name_required' });
    if (HAS_SUPABASE) {
      const { data: existing } = await sb.get('/dc_favorite_groups', { params: { owner_id: 'eq.' + ownerId, name: 'eq.' + name, select: '*' } });
      if (Array.isArray(existing) && existing[0]) {
        const row = existing[0];
        return res.json({ id: row.id, ownerId: row.owner_id, name: row.name, createdAt: row.created_at });
      }
      const group = { id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6), owner_id: ownerId, name, created_at: new Date().toISOString() };
      await sb.post('/dc_favorite_groups', group, { headers: { Prefer: 'return=representation' } });
      return res.status(201).json({ id: group.id, ownerId, name, createdAt: group.created_at });
    }
    const groups = readFavoriteGroupsLocal();
    const existing = groups.find(it => it && normalizeId(it.ownerId) === ownerId && it.name === name);
    if (existing) return res.json(existing);
    const group = { id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6), ownerId, name, createdAt: new Date().toISOString() };
    groups.push(group);
    writeFavoriteGroupsLocal(groups);
    return res.status(201).json(group);
  } catch (e) { res.status(e.response?.status || 500).json({ error: e.response?.data?.message || e.message }); }
});

app.get('/api/favorites', async (req, res) => {
  try {
    const ownerId = normalizeId(req.query.ownerId);
    if (!ownerId) return res.json([]);
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_favorites', { params: { owner_id: 'eq.' + ownerId, order: 'created_at.asc', select: '*' } });
      return res.json((Array.isArray(data) ? data : []).map(favFromDb));
    }
    return res.json(readFavoritesLocal().filter(it => it && normalizeId(it.ownerId) === ownerId));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/favorites', async (req, res) => {
  try {
    const { ownerId, name, category, groupName, address, road_address, phone, memo, lat, lng, url, sido, sigungu, dong } = req.body || {};
    const normOwner = normalizeId(ownerId);
    if (!normOwner) return res.status(401).json({ error: 'login_required' });
    const id = Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6);
    const now = new Date().toISOString();
    const newItem = {
      id, ownerId: normOwner, name: String(name || '').trim(), category: String(category || '기관').trim(),
      groupName: String(groupName || '').trim().slice(0, 40),
      address: String(address || '').trim(), road_address: String(road_address || '').trim(),
      phone: String(phone || '').trim(), memo: String(memo || '').trim().slice(0, 100),
      lat: parseFloat(lat), lng: parseFloat(lng), url: String(url || '').trim(),
      sido: String(sido || '').trim(), sigungu: String(sigungu || '').trim(), dong: String(dong || '').trim(),
      createdAt: now
    };
    if (HAS_SUPABASE) {
      await sb.post('/dc_favorites', {
        id, owner_id: normOwner, name: newItem.name, category: newItem.category, group_name: newItem.groupName,
        address: newItem.address, road_address: newItem.road_address, phone: newItem.phone,
        memo: newItem.memo, lat: isFinite(newItem.lat) ? newItem.lat : null, lng: isFinite(newItem.lng) ? newItem.lng : null,
        url: newItem.url, sido: newItem.sido, sigungu: newItem.sigungu, dong: newItem.dong, created_at: now
      }, { headers: { Prefer: 'return=minimal' } });
      return res.json(newItem);
    }
    const list = readFavoritesLocal(); list.push(newItem); writeFavoritesLocal(list); return res.json(newItem);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/favorites/:id', async (req, res) => {
  try {
    const id = String(req.params.id || ''), ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_favorites', { params: { id: 'eq.' + id, select: '*' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (ownerId && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      const patch = { updated_at: new Date().toISOString() };
      if (req.body?.name !== undefined) patch.name = String(req.body.name).trim() || cur.name;
      if (req.body?.category !== undefined) patch.category = String(req.body.category).trim() || '장소';
      if (req.body?.groupName !== undefined) patch.group_name = String(req.body.groupName).trim().slice(0, 40);
      if (req.body?.memo !== undefined) patch.memo = String(req.body.memo).trim().slice(0, 100);
      const { data: updated } = await sb.patch('/dc_favorites', patch, { params: { id: 'eq.' + id }, headers: { Prefer: 'return=representation' } });
      return res.json(favFromDb(updated[0] || { ...cur, ...patch }));
    }
    const list = readFavoritesLocal(); const idx = list.findIndex(it => it && it.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (ownerId && normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    if (req.body?.name !== undefined) list[idx].name = String(req.body.name).trim() || list[idx].name;
    if (req.body?.category !== undefined) list[idx].category = String(req.body.category).trim() || '장소';
    if (req.body?.groupName !== undefined) list[idx].groupName = String(req.body.groupName).trim().slice(0, 40);
    if (req.body?.memo !== undefined) list[idx].memo = String(req.body.memo).trim().slice(0, 100);
    list[idx].updatedAt = new Date().toISOString(); writeFavoritesLocal(list); return res.json(list[idx]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/favorites/:id', async (req, res) => {
  try {
    const id = String(req.params.id || ''), ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_favorites', { params: { id: 'eq.' + id, select: 'id,owner_id' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (ownerId && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      await sb.delete('/dc_favorites', { params: { id: 'eq.' + id } });
      return res.json({ ok: true });
    }
    const list = readFavoritesLocal(); const idx = list.findIndex(it => it && it.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (ownerId && normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    list.splice(idx, 1); writeFavoritesLocal(list); return res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* -------------------- 3) 맛집 -------------------- */
async function ensureRestActor(req) {
  const _restOwnerCheck = normalizeId(req.query.ownerId || req.body?.ownerId || req.headers['x-user-id'] || '');
  const adminOk = isAdminAuthorized(req) || (typeof ADMIN_ID !== 'undefined' && ADMIN_ID && _restOwnerCheck === normalizeId(ADMIN_ID)) || _restOwnerCheck === 'admin';
  if (adminOk) {
    return { ok: true, userId: _restOwnerCheck || (typeof ADMIN_ID !== 'undefined' && ADMIN_ID ? normalizeId(ADMIN_ID) : 'admin'), isAdmin: true };
  }
  const _restAuth = await ensureActiveUser(_restOwnerCheck);
  if (!_restAuth.ok) return _restAuth;
  await touchUserActivity(_restAuth.userId, false);
  return { ok: true, userId: _restAuth.userId, isAdmin: false };
}

app.get('/api/restaurants', async (req, res) => {
  try {
    const _restAuth = await ensureRestActor(req);
    if (!_restAuth.ok) return res.status(_restAuth.status).json({ error: _restAuth.error });
    const dong = String(req.query.dong || '').trim(), ownerId = normalizeId(req.query.ownerId);
    if (HAS_SUPABASE) {
      const params = { order: 'created_at.asc', select: '*' };
      if (dong) params.dong = 'eq.' + dong;
      if (ownerId) params.owner_id = 'eq.' + ownerId;
      const { data } = await sb.get('/dc_restaurants', { params });
      return res.json((Array.isArray(data) ? data : []).map(restFromDb));
    }
    let data = readRestaurantsLocal();
    if (dong) data = data.filter(d => d.dong === dong);
    if (ownerId) data = data.filter(d => normalizeId(d.ownerId) === ownerId || normalizeId(d.author) === ownerId);
    return res.json(data);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/restaurants', async (req, res) => {
  try {
    const _restAuth = await ensureRestActor(req);
    if (!_restAuth.ok) return res.status(_restAuth.status).json({ error: _restAuth.error });
    const { dong, name, ownerId, author, lat, lng, address, phone, url, rating, memo } = req.body || {};
    const normOwner = normalizeId(ownerId) || _restAuth.userId;
    if (!dong || !name || !normOwner) return res.status(400).json({ error: 'bad' });
    const id = Date.now().toString();
    const now = new Date().toISOString();
    const newItem = {
      id, dong, name: String(name).trim(), ownerId: normOwner, author: normalizeId(author || normOwner),
      lat: parseFloat(lat), lng: parseFloat(lng), address: String(address || ''), phone: String(phone || '').trim(), url: String(url || ''),
      rating: Number(rating) || 5, memo: String(memo || '').trim().slice(0, 100), createdAt: now
    };
    if (HAS_SUPABASE) {
      await sb.post('/dc_restaurants', {
        id, owner_id: normOwner, author: newItem.author, dong, name: newItem.name,
        lat: isFinite(newItem.lat) ? newItem.lat : null, lng: isFinite(newItem.lng) ? newItem.lng : null,
        address: newItem.address, phone: newItem.phone, url: newItem.url, rating: newItem.rating, memo: newItem.memo, created_at: now
      }, { headers: { Prefer: 'return=minimal' } });
      return res.json(newItem);
    }
    const data = readRestaurantsLocal(); data.push(newItem); writeRestaurantsLocal(data); return res.json(newItem);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/restaurants/:id', async (req, res) => {
  try {
    const _restAuth = await ensureRestActor(req);
    if (!_restAuth.ok) return res.status(_restAuth.status).json({ error: _restAuth.error });
    const id = String(req.params.id || ''), ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_restaurants', { params: { id: 'eq.' + id, select: '*' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (!_restAuth.isAdmin && ownerId && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      const patch = { updated_at: new Date().toISOString() };
      if (req.body?.name !== undefined) patch.name = String(req.body.name).trim() || cur.name;
      if (req.body?.rating !== undefined) patch.rating = Math.min(5, Math.max(1, Number(req.body.rating) || 5));
      if (req.body?.memo !== undefined) patch.memo = String(req.body.memo).trim().slice(0, 100);
      if (req.body?.phone !== undefined) patch.phone = String(req.body.phone).trim();
      if (req.body?.address !== undefined) patch.address = String(req.body.address).trim();
      const { data: updated } = await sb.patch('/dc_restaurants', patch, { params: { id: 'eq.' + id }, headers: { Prefer: 'return=representation' } });
      return res.json(restFromDb(updated[0] || { ...cur, ...patch }));
    }
    const data = readRestaurantsLocal(); const idx = data.findIndex(d => d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (!_restAuth.isAdmin && ownerId && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    if (req.body?.name !== undefined) data[idx].name = String(req.body.name).trim() || data[idx].name;
    if (req.body?.rating !== undefined) data[idx].rating = Math.min(5, Math.max(1, Number(req.body.rating) || 5));
    if (req.body?.memo !== undefined) data[idx].memo = String(req.body.memo).trim().slice(0, 100);
    if (req.body?.phone !== undefined) data[idx].phone = String(req.body.phone).trim();
    if (req.body?.address !== undefined) data[idx].address = String(req.body.address).trim();
    data[idx].updatedAt = new Date().toISOString(); writeRestaurantsLocal(data); return res.json(data[idx]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/restaurants/:id', async (req, res) => {
  try {
    const _restAuth = await ensureRestActor(req);
    if (!_restAuth.ok) return res.status(_restAuth.status).json({ error: _restAuth.error });
    const id = String(req.params.id || ''), ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_restaurants', { params: { id: 'eq.' + id, select: 'id,owner_id' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (!_restAuth.isAdmin && ownerId && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      await sb.delete('/dc_restaurants', { params: { id: 'eq.' + id } });
      return res.json({ ok: true });
    }
    const data = readRestaurantsLocal(); const idx = data.findIndex(d => d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (!_restAuth.isAdmin && ownerId && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    data.splice(idx, 1); writeRestaurantsLocal(data); return res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* -------------------- 3-1) 계정별 개인 + 관리자 전역 관할 아파트 관리 -------------------- */
const ADMIN_GLOBAL_OWNER = '__admin_global__';

function tagGlobalApt(item) {
  if (!item) return item;
  const isGlobal = String(item.ownerId || item.owner_id || '') === ADMIN_GLOBAL_OWNER;
  return { ...item, isGlobal };
}


const ADMIN_HIDDEN_AUDIT_FILE = path.join(DATA_DIR, 'admin_hidden_audit.json');
function readHiddenAuditIds() {
  try {
    if (!fs.existsSync(ADMIN_HIDDEN_AUDIT_FILE)) return new Set();
    const arr = JSON.parse(fs.readFileSync(ADMIN_HIDDEN_AUDIT_FILE, 'utf8'));
    return new Set(Array.isArray(arr) ? arr.map(v => String(v || '').trim()).filter(Boolean) : []);
  } catch { return new Set(); }
}
function writeHiddenAuditIds(idSet) {
  try {
    writeFileAtomic(ADMIN_HIDDEN_AUDIT_FILE, JSON.stringify(Array.from(idSet), null, 2));
  } catch {}
}

app.get('/api/custom-apartments', async (req, res) => {
  try {
    const isAll = String(req.query.all || '') === '1';
    const isAdm = isAll && isAdminAuthorized(req);
    const ownerId = normalizeId(req.query.ownerId);
    const admCd = String(req.query.adm_cd || '').trim();
    const dong = String(req.query.dong || '').trim();
    const allowedOwners = ownerId ? [ADMIN_GLOBAL_OWNER, ownerId] : [ADMIN_GLOBAL_OWNER];
    if (HAS_SUPABASE) {
      const params = {
        order: isAdm ? 'created_at.desc' : 'created_at.asc',
        select: '*'
      };
      if (!isAdm) {
        params.owner_id = `in.(${allowedOwners.join(',')})`;
      }
      if (admCd) params.adm_cd = 'eq.' + admCd;
      else if (dong) params.dong = 'eq.' + dong;
      const { data } = await sb.get('/dc_custom_apartments', { params });
      const rows = (Array.isArray(data) ? data : []).map(r => tagGlobalApt(customAptFromDb(r)));
      if (isAdm) {
        const hiddenAudit = readHiddenAuditIds();
        const filtered = hiddenAudit.size ? rows.filter(r => !hiddenAudit.has(String(r.id || ''))) : rows;
        return res.json(filtered);
      }
      rows.sort((a, b) => (a.isGlobal === b.isGlobal ? 0 : (a.isGlobal ? -1 : 1)));
      return res.json(rows);
    }
    let data = readCustomAptsLocal()
      .filter(d => d && (isAdm || allowedOwners.includes(d.ownerId === ADMIN_GLOBAL_OWNER ? ADMIN_GLOBAL_OWNER : normalizeId(d.ownerId))))
      .map(tagGlobalApt);
    if (admCd) data = data.filter(d => String(d.adm_cd || '') === admCd || (!d.adm_cd && d.dong === dong));
    else if (dong) data = data.filter(d => d.dong === dong);
    if (isAdm) {
      const hiddenAudit = readHiddenAuditIds();
      if (hiddenAudit.size) data = data.filter(d => !hiddenAudit.has(String(d.id || '')));
      data.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } else {
      data.sort((a, b) => (a.isGlobal === b.isGlobal ? 0 : (a.isGlobal ? -1 : 1)));
    }
    return res.json(data);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/custom-apartments/audit-dismiss', (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(v => String(v || '').trim()).filter(Boolean)
      : [];
    if (!ids.length) return res.status(400).json({ ok: false, error: 'ids_required' });
    const hidden = readHiddenAuditIds();
    ids.forEach(id => hidden.add(id));
    writeHiddenAuditIds(hidden);
    return res.json({ ok: true, dismissedCount: ids.length });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.delete('/api/admin/custom-apartments/records', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map(v => String(v || '').trim()).filter(Boolean)
      : [];
    const deleteAllFiltered = Boolean(req.body?.all);
    const admCd = String(req.body?.adm_cd || req.query.adm_cd || '').trim();
    const dong = String(req.body?.dong || req.query.dong || '').trim();

    if (!ids.length && !deleteAllFiltered) {
      return res.status(400).json({ ok: false, error: 'ids_required' });
    }

    if (HAS_SUPABASE) {
      if (ids.length) {
        const encoded = ids.map(id => `"${id.replace(/"/g, '')}"`).join(',');
        await sb.delete('/dc_custom_apartments', { params: { id: `in.(${encoded})` } });
      } else {
        const params = { owner_id: `neq.${ADMIN_GLOBAL_OWNER}` };
        if (admCd) params.adm_cd = 'eq.' + admCd;
        else if (dong) params.dong = 'eq.' + dong;
        await sb.delete('/dc_custom_apartments', { params });
      }
      return res.json({ ok: true, deletedCount: ids.length });
    }

    const idSet = new Set(ids);
    const currentList = readCustomAptsLocal();
    const nextList = currentList.filter(item => {
      if (!item) return false;
      if (ids.length) return !idSet.has(String(item.id || ''));
      if (item.ownerId === ADMIN_GLOBAL_OWNER) return true;
      if (admCd && String(item.adm_cd || '') !== admCd) return true;
      if (!admCd && dong && String(item.dong || '') !== dong) return true;
      return false;
    });
    const deletedCount = currentList.length - nextList.length;
    writeFileAtomic(CUSTOM_APT_JSON, JSON.stringify(nextList, null, 2));
    return res.json({ ok: true, deletedCount, remaining: nextList.length });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.delete('/api/admin/custom-apartments', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const admCd = String(req.query.adm_cd || req.body?.adm_cd || '').trim();
    const dong = String(req.query.dong || req.body?.dong || '').trim();
    if (HAS_SUPABASE) {
      const params = {};
      if (admCd) params.adm_cd = 'eq.' + admCd;
      else if (dong) params.dong = 'eq.' + dong;
      else params.id = 'not.is.null';
      await sb.delete('/dc_custom_apartments', { params });
      return res.json({ ok: true });
    }
    let data = readCustomAptsLocal();
    if (admCd) data = data.filter(d => String(d.adm_cd || '') !== admCd);
    else if (dong) data = data.filter(d => d.dong !== dong);
    else data = [];
    writeFileAtomic(CUSTOM_APT_JSON, JSON.stringify(data, null, 2));
    return res.json({ ok: true, remaining: data.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/custom-apartments', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const admCd = String(req.query.adm_cd || '').trim();
    const dong = String(req.query.dong || '').trim();
    if (HAS_SUPABASE) {
      const params = { order: 'created_at.desc', select: '*' };
      if (admCd) params.adm_cd = 'eq.' + admCd;
      else if (dong) params.dong = 'eq.' + dong;
      const { data } = await sb.get('/dc_custom_apartments', { params });
      return res.json((Array.isArray(data) ? data : []).map(r => tagGlobalApt(customAptFromDb(r))));
    }
    let data = readCustomAptsLocal().map(tagGlobalApt);
    if (admCd) data = data.filter(d => String(d.adm_cd || '') === admCd || (!d.adm_cd && d.dong === dong));
    else if (dong) data = data.filter(d => d.dong === dong);
    data.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return res.json(data);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/custom-apartments', async (req, res) => {
  try {
    const isAdm = isAdminAuthorized(req);
    const { ownerId, adm_cd, sido, sigungu, dong, name, road_address, address, lat, lng, memo } = req.body || {};
    const normOwner = isAdm ? ADMIN_GLOBAL_OWNER : normalizeId(ownerId);
    const cleanName = String(name || '').trim();
    const cleanDong = String(dong || '').trim();
    if (!normOwner) return res.status(401).json({ error: 'login_required' });
    if (!cleanName || !cleanDong) return res.status(400).json({ error: '아파트명과 행정동을 입력하세요.' });
    const allowedPrefixes = { ca: 'ca_', ch: 'ch_', ce: 'ce_' };
    const pref = allowedPrefixes[String(req.body?.idPrefix || 'ca')] || 'ca_';
    const id = pref + Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6);
    const now = new Date().toISOString();
    const item = {
      id, ownerId: normOwner, adm_cd: String(adm_cd || '').trim(),
      sido: String(sido || '').trim(), sigungu: String(sigungu || '').trim(), dong: cleanDong,
      place_name: cleanName, name: cleanName,
      road_address_name: String(road_address || '').trim(),
      address_name: String(address || '').trim(),
      x: isFinite(parseFloat(lng)) ? parseFloat(lng) : null,
      y: isFinite(parseFloat(lat)) ? parseFloat(lat) : null,
      memo: String(memo || '').trim(), isCustom: true, isGlobal: isAdm, createdAt: now
    };
    if (HAS_SUPABASE) {
      await sb.post('/dc_custom_apartments', {
        id, owner_id: normOwner, adm_cd: item.adm_cd, sido: item.sido, sigungu: item.sigungu,
        dong: item.dong, name: item.name, road_address: item.road_address_name, address: item.address_name,
        lat: item.y, lng: item.x, memo: item.memo, created_at: now
      }, { headers: { Prefer: 'return=minimal' } });
      return res.json(item);
    }
    const data = readCustomAptsLocal(); data.push(item); writeCustomAptsLocal(data); return res.json(item);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/custom-apartments/:id', async (req, res) => {
  try {
    const isAdm = isAdminAuthorized(req);
    const id = String(req.params.id || ''), ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
    if (!ownerId && !isAdm) return res.status(401).json({ error: 'login_required' });
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
    const road_address = req.body?.road_address !== undefined ? String(req.body.road_address).trim() : undefined;
    const address = req.body?.address !== undefined ? String(req.body.address).trim() : undefined;
    const memo = req.body?.memo !== undefined ? String(req.body.memo).trim() : undefined;
    if (name !== undefined && !name) return res.status(400).json({ error: '아파트명을 입력하세요.' });

    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_custom_apartments', { params: { id: 'eq.' + id, select: '*' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (!isAdm && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      const patch = {};
      if (name !== undefined) patch.name = name;
      if (road_address !== undefined) patch.road_address = road_address;
      if (address !== undefined) patch.address = address;
      if (memo !== undefined) patch.memo = memo;
      const { data: updated } = await sb.patch('/dc_custom_apartments', patch, { params: { id: 'eq.' + id }, headers: { Prefer: 'return=representation' } });
      return res.json(tagGlobalApt(customAptFromDb(updated[0] || { ...cur, ...patch })));
    }
    const data = readCustomAptsLocal(); const idx = data.findIndex(d => d && d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (!isAdm && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    if (name !== undefined) { data[idx].name = name; data[idx].place_name = name; }
    if (road_address !== undefined) data[idx].road_address_name = road_address;
    if (address !== undefined) data[idx].address_name = address;
    if (memo !== undefined) data[idx].memo = memo;
    writeCustomAptsLocal(data); return res.json(tagGlobalApt(data[idx]));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/custom-apartments/:id', async (req, res) => {
  try {
    const isAdm = isAdminAuthorized(req);
    const id = String(req.params.id || ''), ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
    const isForce = String(req.query.force || req.body?.force || '') === '1';
    if (!ownerId && !isAdm) return res.status(401).json({ error: 'login_required' });
    if (isForce && !isAdm) return res.status(403).json({ error: 'forbidden' });
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_custom_apartments', { params: { id: 'eq.' + id, select: 'id,owner_id' } });
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return res.status(404).json({ error: 'not_found' });
      if (!isAdm && normalizeId(cur.owner_id) !== ownerId) return res.status(403).json({ error: 'forbidden' });
      await sb.delete('/dc_custom_apartments', { params: { id: 'eq.' + id } });
      return res.json({ ok: true });
    }
    const data = readCustomAptsLocal(); const idx = data.findIndex(d => d && d.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (!isAdm && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    data.splice(idx, 1); writeCustomAptsLocal(data); return res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* -------------------- 4) 건의사항 -------------------- */
const feedbackRateMap = new Map();
app.post('/api/feedback', async (req, res) => {
  try {
    const author = String(req.body?.author || '익명').trim().slice(0, 30) || '익명';
    const content = String(req.body?.content || '').trim();
    if (content.length < 5) return res.status(400).json({ error: '건의 내용은 5자 이상 입력하세요.' });
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    const rateKey = `${ip}|${normalizeId(author)}`;
    const prev = feedbackRateMap.get(rateKey); const now = Date.now();
    if (prev && now - prev.ts < 60000) return res.status(429).json({ error: '도배 방지를 위해 잠시 후 다시 등록해 주세요.' });
    const item = { id: now.toString() + '_' + Math.random().toString(36).slice(2, 5), author, content, status: '접수', reply: '', date: new Date().toISOString() };
    if (HAS_SUPABASE) {
      await sb.post('/dc_feedback', item, { headers: { Prefer: 'return=minimal' } });
    } else {
      const data = readFeedbackLocal(); data.push(item); writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    }
    feedbackRateMap.set(rateKey, { ts: now, lastContent: content });
    res.json({ ok: true, item, mailSent: false });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/feedback', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ error: 'forbidden' });
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_feedback', { params: { order: 'date.desc', select: '*' } });
      return res.json(Array.isArray(data) ? data : []);
    }
    res.json(readFeedbackLocal());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/feedback/:id', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ error: 'forbidden' });
    const id = String(req.params.id || '');
    if (HAS_SUPABASE) {
      const patch = { updated_at: new Date().toISOString() };
      if (req.body?.status !== undefined) patch.status = String(req.body.status).trim();
      if (req.body?.reply !== undefined) patch.reply = String(req.body.reply).trim();
      const { data: updated } = await sb.patch('/dc_feedback', patch, { params: { id: 'eq.' + id }, headers: { Prefer: 'return=representation' } });
      if (!updated || !updated.length) return res.status(404).json({ error: 'not_found' });
      return res.json({ ok: true, item: updated[0] });
    }
    const data = readFeedbackLocal(); const idx = data.findIndex(x => x.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (req.body?.status !== undefined) data[idx].status = String(req.body.status).trim();
    if (req.body?.reply !== undefined) data[idx].reply = String(req.body.reply).trim();
    data[idx].updatedAt = new Date().toISOString(); writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    res.json({ ok: true, item: data[idx] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/feedback/:id', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ error: 'forbidden' });
    const id = String(req.params.id || '');
    if (HAS_SUPABASE) {
      await sb.delete('/dc_feedback', { params: { id: 'eq.' + id } });
      return res.json({ ok: true });
    }
    const data = readFeedbackLocal(); const idx = data.findIndex(x => x.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    data.splice(idx, 1); writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* -------------------- 5) 관리자 공지사항 -------------------- */
app.get('/api/notice', async (req, res) => {
  try {
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_notice', { params: { id: 'eq.1', select: '*' } });
      const row = Array.isArray(data) && data[0] ? data[0] : null;
      const notice = row ? { version: row.version, enabled: row.enabled, title: row.title, body: row.body, updatedAt: row.updated_at } : DEFAULT_NOTICE;
      return res.json({ ok: true, version: 'v1.1', notice });
    }
    res.json({ ok: true, version: 'v1.1', notice: readNoticeLocal() });
  } catch (e) { res.json({ ok: true, version: 'v1.1', notice: readNoticeLocal() }); }
});

app.put('/api/notice', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const cur = HAS_SUPABASE
      ? ((await sb.get('/dc_notice', { params: { id: 'eq.1', select: '*' } })).data?.[0] || DEFAULT_NOTICE)
      : readNoticeLocal();
    const next = {
      version: 'v1.1',
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : cur.enabled,
      title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : cur.title,
      body: typeof req.body?.body === 'string' && req.body.body.trim() ? req.body.body.trim().slice(0, 2000000) : cur.body,
      updatedAt: new Date().toISOString()
    };
    if (HAS_SUPABASE) {
      await sb.post('/dc_notice', { id: 1, version: next.version, enabled: next.enabled, title: next.title, body: next.body, updated_at: next.updatedAt }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    } else {
      writeFileAtomic(NOTICE_JSON, JSON.stringify(next, null, 2));
    }
    res.json({ ok: true, notice: next });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* -------------------- 5-1) 관리자 안내(이용방법/출처) 편집 -------------------- */
const GUIDE_JSON = path.join(DATA_DIR, 'guide.json');
const DEFAULT_GUIDE = {
  version: 'v1.1',
  enabled: true,
  title: '이용방법 · 데이터 출처 안내',
  body: [
    '1. 공용 계정 권장: 여러 직원이 함께 쓸 때는 부서·창구 단위 공용 아이디를 만들어 공유하세요. 계정관리에서 비밀번호 변경과 삭제가 가능합니다.',
    '2. QR 바로 열림: QR은 웹 브라우저 기반 지도 주소로 연결되어 네이버지도·카카오맵 앱이 없어도 모바일 웹에서 열립니다.',
    '3. A4 인쇄: ★ 즐겨찾기 → QR 만들기 → A4 인쇄에서 이미지 삽입, QR 추가·삭제, 안내문 편집 후 인쇄할 수 있습니다.',
    '',
    '[데이터 출처]',
    '• 주소·좌표·관할 아파트: 카카오 로컬 API (실시간 조회 · DB 반영 시차 가능)',
    '• 행정동 경계: 브이월드·공공데이터포털 (센서스경계) 행정동경계 (확인 수정일: 2026-12-31)'
  ].join('\n'),
  updatedAt: new Date().toISOString()
};
if (!fs.existsSync(GUIDE_JSON)) writeFileAtomic(GUIDE_JSON, JSON.stringify(DEFAULT_GUIDE, null, 2));
function readGuideLocal(){ try { return safeParseJSON(fs.readFileSync(GUIDE_JSON, 'utf8')) || DEFAULT_GUIDE; } catch { return DEFAULT_GUIDE; } }

app.get('/api/guide', async (req, res) => {
  try {
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_notice', { params: { id: 'eq.2', select: '*' } });
      const row = Array.isArray(data) && data[0] ? data[0] : null;
      const guide = row ? { version: row.version, enabled: row.enabled, title: row.title, body: row.body, updatedAt: row.updated_at } : DEFAULT_GUIDE;
      return res.json({ ok: true, guide });
    }
    res.json({ ok: true, guide: readGuideLocal() });
  } catch (e) { res.json({ ok: true, guide: readGuideLocal() }); }
});

app.put('/api/guide', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const cur = HAS_SUPABASE
      ? ((await sb.get('/dc_notice', { params: { id: 'eq.2', select: '*' } })).data?.[0] || DEFAULT_GUIDE)
      : readGuideLocal();
    const next = {
      version: 'v1.1',
      enabled: true,
      title: typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : cur.title,
      body: typeof req.body?.body === 'string' && req.body.body.trim() ? req.body.body.trim().slice(0, 2000000) : cur.body,
      updatedAt: new Date().toISOString()
    };
    if (HAS_SUPABASE) {
      await sb.post('/dc_notice', { id: 2, version: next.version, enabled: next.enabled, title: next.title, body: next.body, updated_at: next.updatedAt }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    } else {
      writeFileAtomic(GUIDE_JSON, JSON.stringify(next, null, 2));
    }
    res.json({ ok: true, guide: next });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

/* -------------------- Kakao REST 프록시 -------------------- */
const kakao = axios.create({ baseURL:'https://dapi.kakao.com', headers:{ Authorization:'KakaoAK '+REST_KEY }, timeout:8000 });

/* -------------------- juso.go.kr 주소·건물 조회 프록시 -------------------- */
app.get('/api/juso/search', async (req, res) => {
  try {
    const keyword = String(req.query.keyword || req.query.q || '').trim();
    if (!keyword) return res.status(400).json({ ok: false, error: 'keyword_required' });
    if (!JUSO_KEY) {
      return res.json({ ok: false, configured: false, items: [], message: 'JUSO_API_KEY 미설정' });
    }
    const r = await axios.get('https://business.juso.go.kr/addrlink/addrLinkApi.do', {
      params: {
        confmKey: JUSO_KEY,
        currentPage: Number(req.query.page || 1),
        countPerPage: Math.min(20, Math.max(1, Number(req.query.size || 10))),
        keyword,
        resultType: 'json'
      },
      timeout: 8000
    });
    const results = r.data?.results || {};
    const common = results.common || {};
    const jusoList = Array.isArray(results.juso) ? results.juso : [];
    const items = jusoList.map(j => ({
      roadAddr: j.roadAddr || '',
      jibunAddr: j.jibunAddr || '',
      bdNm: j.bdNm || '',
      bdMgtSn: j.bdMgtSn || '',
      admCd: j.admCd || '',
      rnMgtSn: j.rnMgtSn || '',
      emdNm: j.emdNm || '',
      sggNm: j.sggNm || '',
      siNm: j.siNm || '',
      detBdNmList: j.detBdNmList || '',
      zipNo: j.zipNo || ''
    }));
    res.json({
      ok: common.errorCode === '0',
      configured: true,
      totalCount: Number(common.totalCount || 0),
      message: common.errorMessage || '',
      items
    });
  } catch (e) {
    res.status(502).json({ ok: false, configured: Boolean(JUSO_KEY), error: e.message || 'juso_error', items: [] });
  }
});

/* -------------------- 5-2) 통합 공지·안내 게시판 (/api/notices, images 지원) -------------------- */
const NOTICE_CATS = ['필독', '공지', '사용법', '업데이트', '데이터'];
function parseNoticeTitleCat(rawTitle){
  const t = String(rawTitle || '').trim();
  const m = t.match(/^\[(필독|공지|사용법|업데이트|데이터)\]\s*(.*)$/);
  if (m) return { category: m[1], title: m[2] || t };
  return { category: '공지', title: t };
}
function formatNoticeTitleCat(category, title){
  const cat = NOTICE_CATS.includes(category) ? category : '공지';
  const clean = String(title || '').replace(/^\[(필독|공지|사용법|업데이트|데이터)\]\s*/, '').trim();
  return `[${cat}] ${clean}`;
}
function packNoticeBody(body, images){
  const cleanBody = String(body || '').trim().slice(0, 2000000);
  const cleanImgs = Array.isArray(images)
    ? images.map(u => String(u || '').trim()).filter(u => u && (u.startsWith('data:image/') || /^https?:\/\//i.test(u))).slice(0, 10)
    : [];
  if (!cleanImgs.length) return cleanBody;
  return JSON.stringify({ __nb_rich: 1, body: cleanBody, images: cleanImgs });
}
function unpackNoticeBody(raw){
  const s = String(raw || '');
  if (s.startsWith('{"__nb_rich":1')) {
    try {
      const p = JSON.parse(s);
      return { body: String(p.body || ''), images: Array.isArray(p.images) ? p.images : [] };
    } catch {}
  }
  return { body: s, images: [] };
}
function readNoticesLocalAll(){
  const n = readNoticeLocal();
  const g = readGuideLocal();
  const pN = parseNoticeTitleCat(n.title);
  const pG = parseNoticeTitleCat(g.title);
  const uN = unpackNoticeBody(n.body || '');
  const uG = unpackNoticeBody(g.body || '');
  return [
    { id: 1, category: pN.category, title: pN.title, body: uN.body, images: uN.images, enabled: n.enabled !== false, updatedAt: n.updatedAt || new Date().toISOString() },
    { id: 2, category: pG.category === '공지' ? '사용법' : pG.category, title: pG.title, body: uG.body, images: uG.images, enabled: true, updatedAt: g.updatedAt || new Date().toISOString() }
  ];
}
const NOTICES_BOARD_JSON = path.join(DATA_DIR, 'notices_board.json');
function readBoardLocal(){
  try {
    const p = safeParseJSON(fs.readFileSync(NOTICES_BOARD_JSON, 'utf8'));
    if (Array.isArray(p) && p.length) return p;
  } catch {}
  return readNoticesLocalAll();
}
function writeBoardLocal(arr){ writeFileAtomic(NOTICES_BOARD_JSON, JSON.stringify(arr, null, 2)); }

app.get('/api/notices', async (req, res) => {
  try {
    if (HAS_SUPABASE) {
      const { data } = await sb.get('/dc_notice', { params: { order: 'updated_at.desc', select: '*' } });
      const rows = Array.isArray(data) ? data : [];
      if (!rows.length) {
        return res.json({ ok: true, items: readNoticesLocalAll() });
      }
      const items = rows
        .filter(r => r && r.enabled !== false)
        .map(r => {
          const parsed = parseNoticeTitleCat(r.title);
          const unpacked = unpackNoticeBody(r.body);
          return {
            id: Number(r.id),
            category: r.id === 2 && !/^\[(필독|공지|사용법|업데이트|데이터)\]/.test(String(r.title || '')) ? '사용법' : parsed.category,
            title: parsed.title,
            body: unpacked.body,
            images: unpacked.images,
            enabled: r.enabled !== false,
            updatedAt: r.updated_at || new Date().toISOString()
          };
        });
      return res.json({ ok: true, items });
    }
    const items = readBoardLocal()
      .filter(x => x && x.enabled !== false)
      .map(x => {
        const u = unpackNoticeBody(x.body);
        return { ...x, body: Array.isArray(x.images) ? x.body : u.body, images: Array.isArray(x.images) ? x.images : u.images };
      })
      .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    res.json({ ok: true, items });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.post('/api/notices', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const category = NOTICE_CATS.includes(req.body?.category) ? req.body.category : '공지';
    const rawTitle = String(req.body?.title || '').trim();
    const rawBody = String(req.body?.body || '').trim();
    if (!rawTitle || !rawBody) return res.status(400).json({ ok: false, error: '제목과 내용을 입력하세요.' });
    const storedTitle = formatNoticeTitleCat(category, rawTitle).slice(0, 140);
    const packedBody = packNoticeBody(rawBody, req.body?.images);
    const unpacked = unpackNoticeBody(packedBody);
    const now = new Date().toISOString();
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_notice', { params: { select: 'id', order: 'id.desc', limit: 1 } });
      const maxId = (Array.isArray(rows) && rows[0] ? Number(rows[0].id) : 2) || 2;
      const newId = Math.max(3, maxId + 1);
      await sb.post('/dc_notice', { id: newId, version: 'v1.1', enabled: true, title: storedTitle, body: packedBody, updated_at: now }, { headers: { Prefer: 'return=minimal' } });
      const parsed = parseNoticeTitleCat(storedTitle);
      return res.json({ ok: true, item: { id: newId, category: parsed.category, title: parsed.title, body: unpacked.body, images: unpacked.images, enabled: true, updatedAt: now } });
    }
    const list = readBoardLocal();
    const newId = Math.max(3, ...list.map(x => Number(x.id) || 0)) + 1;
    const item = { id: newId, category, title: rawTitle, body: unpacked.body, images: unpacked.images, enabled: true, updatedAt: now };
    list.unshift(item);
    writeBoardLocal(list);
    res.json({ ok: true, item });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.put('/api/notices/:id', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ ok: false, error: 'invalid_id' });
    const category = NOTICE_CATS.includes(req.body?.category) ? req.body.category : '공지';
    const rawTitle = String(req.body?.title || '').trim();
    const rawBody = String(req.body?.body || '').trim();
    if (!rawTitle || !rawBody) return res.status(400).json({ ok: false, error: '제목과 내용을 입력하세요.' });
    const storedTitle = formatNoticeTitleCat(category, rawTitle).slice(0, 140);
    const packedBody = packNoticeBody(rawBody, req.body?.images);
    const unpacked = unpackNoticeBody(packedBody);
    const now = new Date().toISOString();
    if (HAS_SUPABASE) {
      await sb.post('/dc_notice', { id, version: 'v1.1', enabled: true, title: storedTitle, body: packedBody, updated_at: now }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      const parsed = parseNoticeTitleCat(storedTitle);
      return res.json({ ok: true, item: { id, category: parsed.category, title: parsed.title, body: unpacked.body, images: unpacked.images, enabled: true, updatedAt: now } });
    }
    const list = readBoardLocal();
    const idx = list.findIndex(x => Number(x.id) === id);
    const item = { id, category, title: rawTitle, body: unpacked.body, images: unpacked.images, enabled: true, updatedAt: now };
    if (idx === -1) list.unshift(item); else list[idx] = item;
    writeBoardLocal(list);
    res.json({ ok: true, item });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

app.delete('/api/notices/:id', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ ok: false, error: 'invalid_id' });
    if (HAS_SUPABASE) {
      await sb.delete('/dc_notice', { params: { id: 'eq.' + id } });
      return res.json({ ok: true });
    }
    const list = readBoardLocal().filter(x => Number(x.id) !== id);
    writeBoardLocal(list);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

async function ensureAdminUserRecord() {
  const userId = normalizeId(ADMIN_ID) || 'admin';
  const displayId = ADMIN_ID || 'admin';
  const password = ADMIN_PASSWORD || ('admin-token:' + ADMIN_AUTH_TOKEN);
  const now = new Date().toISOString();
  const recoveryCodeHash = hashPw(crypto.randomBytes(24).toString('hex'));
  if (HAS_SUPABASE) {
    const { data: rows } = await sb.get('/dc_users', {
      params: { user_id: 'eq.' + userId, select: 'created_at', limit: 1 }
    });
    await sb.post('/dc_users', {
      user_id: userId,
      display_id: displayId,
      pw_hash: hashPw(password),
      recovery_code_hash: recoveryCodeHash,
      status: 'active',
      referrer_id: 'admin',
      last_active_at: now,
      approved_at: now,
      approved_by: userId,
      updated_at: now,
      created_at: Array.isArray(rows) && rows[0]?.created_at ? rows[0].created_at : now
    }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    return userId;
  }
  await runAuthSerialized(() => {
    const users = readUsersLocal();
    const found = findUserEntry(users, userId);
    const existing = found.entry || {};
    users[userId] = {
      ...existing,
      displayId,
      pw: hashPw(password),
      recoveryCodeHash,
      status: 'active',
      referrerId: 'admin',
      lastActiveAt: now,
      createdAt: existing.createdAt || now
    };
    saveUsersLocal(users);
  });
  return userId;
}

app.post('/api/admin/login', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const id = String(req.body?.id || req.body?.adminId || '').trim();
  const pw = String(req.body?.password || req.body?.adminPassword || '').trim();
  if (!ADMIN_AUTH_TOKEN) return res.status(503).json({ ok: false, error: '관리자 인증 정보를 서버에 설정하세요.' });
  const tokenAuthorized = Boolean(token && token === ADMIN_AUTH_TOKEN);
  const credentialsAuthorized = Boolean(ADMIN_ID && ADMIN_PASSWORD && id === ADMIN_ID && pw === ADMIN_PASSWORD);
  if (!tokenAuthorized && !credentialsAuthorized) {
    return res.status(403).json({ ok: false, error: '관리자 인증 정보가 올바르지 않습니다.' });
  }
  try {
    const userId = await ensureAdminUserRecord();
    return res.json({ ok: true, token: ADMIN_AUTH_TOKEN, userId, mode: tokenAuthorized ? 'token' : 'credentials' });
  } catch (e) {
    console.error('[admin account sync]', e.response?.data?.message || e.message);
    return res.status(500).json({ ok: false, error: '관리자 계정을 DB에 동기화하지 못했습니다.' });
  }
});

app.get('/api/admin/verify', (req, res) => {
  if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
  return res.json({ ok: true, userId: normalizeId(ADMIN_ID) || 'admin' });
});

app.get('/api/health', (req,res)=>res.json({ok:true, version:'v1.1.1'}));
app.get('/api/version', (req,res)=>res.json({version:'v1.1.1', updatedAt:'2026-12-31'}));
app.get('/api/geocode', async (req,res)=>{ try{ const q=(req.query.query||'').toString().trim(); if(!q) return res.status(400).json({error:'query required'}); const {data}=await kakao.get('/v2/local/search/address.json',{params:{query:q,analyze_type:'similar'}}); const doc=data.documents?.[0]; if(!doc) return res.status(404).json({error:'not_found'}); res.json({x:parseFloat(doc.x),y:parseFloat(doc.y),address_type:doc.address_type,address_name:doc.address?.address_name||'',road_address_name:doc.road_address?.address_name||''}); }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error',detail:e.message}); }});
app.get('/api/geocode-list', async (req,res)=>{ try{ const q=(req.query.query||'').toString().trim(); if(!q) return res.status(400).json({error:'query required'}); const {data}=await kakao.get('/v2/local/search/address.json',{params:{query:q,analyze_type:'similar'}}); const docs=(data.documents||[]).slice(0,12).map(d=>({x:parseFloat(d.x),y:parseFloat(d.y),address_type:d.address_type,road_address_name:d.road_address?.address_name||'',address_name:d.address?.address_name||''})); if(!docs.length) return res.status(404).json([]); res.json(docs); }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error',detail:e.message}); }});
app.get('/api/keyword', async (req,res)=>{ try{ const q=(req.query.query||'').toString().trim(); let size=parseInt(req.query.size||'12',10); if(!q) return res.status(400).json({error:'query required'}); if(isNaN(size)||size<1) size=12; if(size>15) size=15; let out=[]; if(req.query.all==='true'){ for(let p=1;p<=8;p++){ const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:q,size:15,page:p}}); out.push(...(data.documents||[]).map(d=>({x:parseFloat(d.x),y:parseFloat(d.y),place_name:d.place_name,address_name:d.address_name||'',road_address_name:d.road_address_name||'',phone:d.phone||'',place_url:d.place_url||'',category_name:d.category_name||''}))); if(data.meta&&data.meta.is_end) break; } }else{ const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:q,size}}); out=(data.documents||[]).map(d=>({x:parseFloat(d.x),y:parseFloat(d.y),place_name:d.place_name,address_name:d.address_name||'',road_address_name:d.road_address_name||'',phone:d.phone||'',place_url:d.place_url||'',category_name:d.category_name||''})); } res.json(out); }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error',detail:e.message}); }});
app.get('/api/coord2region', async (req,res)=>{ try{ const x=req.query.x,y=req.query.y; if(!x||!y) return res.status(400).json({error:'x,y required'}); const {data}=await kakao.get('/v2/local/geo/coord2regioncode.json',{params:{x,y,input_coord:'WGS84'}}); const h=data.documents?.find(d=>d.region_type==='H')||data.documents?.[0]||null; if(!h) return res.status(404).json({error:'not_found'}); res.json(h); }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error',detail:e.message}); }});
app.get('/api/nearest-center', async (req,res)=>{ try{ const lat=parseFloat(req.query.lat),lng=parseFloat(req.query.lng); if(!isFinite(lat)||!isFinite(lng)) return res.status(400).json({error:'lat,lng required'}); const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:'행정복지센터',x:lng,y:lat,radius:20000,sort:'distance'}}); const d0=(data.documents||[])[0]; if(!d0) return res.status(404).json({error:'not_found'}); res.json({name:d0.place_name,addr:d0.address_name,road:d0.road_address_name||'',lat:parseFloat(d0.y),lng:parseFloat(d0.x),distance:parseInt(d0.distance||'0',10),kakao_url:d0.place_url||''}); }catch(e){ res.status(e.response?.status||500).json({error:'nearest_failed',detail:e.message}); }});

const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');
app.get(['/', '/index.html'], (req, res) => {
  res.set('content-type', 'text/html; charset=utf-8');
  if (!fs.existsSync(INDEX_HTML)) return res.status(500).send('public/index.html 파일을 찾을 수 없습니다.');
  return res.send(fs.readFileSync(INDEX_HTML, 'utf8').replace(/__KAKAO_JS_KEY__/g, JS_KEY));
});
app.use(express.static(PUBLIC_DIR));
app.get('/version', (req, res) => res.json({ version:'v1.1.1', lastUpdated, centers:CENTER_DB.length, official:OFFICIAL_CENTER_COUNT }));

/* -------------------- 관할 아파트 자동 갱신 & 캐시 (data/apartments) -------------------- */
const APT_DIR = path.join(DATA_DIR, 'apartments');
const APT_META_FILE = path.join(APT_DIR, 'meta.json');
const APT_COORD_CACHE_FILE = path.join(APT_DIR, 'coord_cache.json');
fs.mkdirSync(APT_DIR, { recursive: true });

const DATA_GO_KR_KEY = (process.env.DATA_GO_KR_KEY || '').trim();
const APT_SOURCE_URL = (process.env.APT_SOURCE_URL || '').trim();
const APT_LIST_URL   = (process.env.APT_LIST_URL || 'https://apis.data.go.kr/1613000/AptListService3/getTotalAptList3').trim();
const APT_REFRESH_DAYS = Math.max(1, parseInt(process.env.APT_REFRESH_DAYS || '30', 10));

let aptRefreshRunning = false;

const APT_SIDO_CODE_MAP = {
  '11': '서울특별시', '21': '부산광역시', '22': '대구광역시', '23': '인천광역시',
  '24': '광주광역시', '25': '대전광역시', '26': '울산광역시', '29': '세종특별자치시',
  '31': '경기도', '32': '강원특별자치도', '33': '충청북도', '34': '충청남도',
  '35': '전북특별자치도', '36': '전라남도', '37': '경상북도', '38': '경상남도', '39': '제주특별자치도',
  '41': '경기도', '42': '강원특별자치도', '43': '충청북도', '44': '충청남도',
  '45': '전북특별자치도', '46': '전라남도', '47': '경상북도', '48': '경상남도',
  '50': '제주특별자치도', '51': '강원특별자치도', '52': '전북특별자치도'
};

function readAptMeta(){
  try {
    if (fs.existsSync(APT_META_FILE)) return safeParseJSON(fs.readFileSync(APT_META_FILE, 'utf8')) || {};
  } catch {}
  return {};
}
function saveAptMeta(meta){
  writeFileAtomic(APT_META_FILE, JSON.stringify(meta, null, 2));
}
function readAptCoordCache(){
  try {
    if (fs.existsSync(APT_COORD_CACHE_FILE)) return safeParseJSON(fs.readFileSync(APT_COORD_CACHE_FILE, 'utf8')) || {};
  } catch {}
  return {};
}
function saveAptCoordCache(cache){
  writeFileAtomic(APT_COORD_CACHE_FILE, JSON.stringify(cache, null, 2));
}
function aptFileForSido(sido){
  const safe = String(sido || '').replace(/[\\/:*?"<>|]/g, '').trim();
  return path.join(APT_DIR, safe + '.json');
}
function pointInGeoJsonGeometry(lat, lng, geom){
  if (!geom || !geom.coordinates) return false;
  const inRing = (ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
    }
    return inside;
  };
  if (geom.type === 'Polygon') return geom.coordinates.some(inRing);
  if (geom.type === 'MultiPolygon') return geom.coordinates.some(poly => poly.some(inRing));
  return false;
}
function loadSidoFeatures(sido){
  try {
    const safe = String(sido || '').replace(/[\\/:*?"<>|]/g, '').trim();
    const fp = path.join(GEOJSON_DIR, safe + '.geojson');
    if (fs.existsSync(fp)) {
      const g = safeParseJSON(fs.readFileSync(fp, 'utf8'));
      return Array.isArray(g?.features) ? g.features : [];
    }
  } catch {}
  return [];
}
function matchAdmCdByCoord(lat, lng, features){
  if (!isFinite(lat) || !isFinite(lng) || !features.length) return '';
  for (const f of features) {
    if (pointInGeoJsonGeometry(lat, lng, f.geometry)) return String(f.properties?.adm_cd || '').trim();
  }
  return '';
}
function normalizeSidoName(raw, bjdCode){
  const s = String(raw || '').trim();
  if (s.includes('서울')) return '서울특별시';
  if (s.includes('부산')) return '부산광역시';
  if (s.includes('대구')) return '대구광역시';
  if (s.includes('인천')) return '인천광역시';
  if (s.includes('광주')) return '광주광역시';
  if (s.includes('대전')) return '대전광역시';
  if (s.includes('울산')) return '울산광역시';
  if (s.includes('세종')) return '세종특별자치시';
  if (s.includes('경기')) return '경기도';
  if (s.includes('강원')) return '강원특별자치도';
  if (s.includes('충청북') || s.includes('충북')) return '충청북도';
  if (s.includes('충청남') || s.includes('충남')) return '충청남도';
  if (s.includes('전북') || s.includes('전라북')) return '전북특별자치도';
  if (s.includes('전남') || s.includes('전라남')) return '전라남도';
  if (s.includes('경상북') || s.includes('경북')) return '경상북도';
  if (s.includes('경상남') || s.includes('경남')) return '경상남도';
  if (s.includes('제주')) return '제주특별자치도';
  const prefix = String(bjdCode || '').slice(0, 2);
  return APT_SIDO_CODE_MAP[prefix] || '';
}

async function fetchApartmentsFromSourceUrl(){
  const { data } = await axios.get(APT_SOURCE_URL, { timeout: 30000 });
  const rows = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
  if (!rows.length) return { ok: false, error: 'empty_source' };
  const bySido = {};
  for (const r of rows) {
    const sido = normalizeSidoName(r.sido || r.as1 || r.road_address_name || r.address_name, r.bjdCode || r.adm_cd);
    if (!sido) continue;
    (bySido[sido] ||= []).push({
      place_name: String(r.place_name || r.kaptName || r.name || '').trim(),
      road_address_name: String(r.road_address_name || r.road || r.doroJuso || '').trim(),
      address_name: String(r.address_name || r.jibun || r.kaptAddr || '').trim(),
      x: isFinite(parseFloat(r.x ?? r.lng ?? r.lon)) ? parseFloat(r.x ?? r.lng ?? r.lon) : null,
      y: isFinite(parseFloat(r.y ?? r.lat)) ? parseFloat(r.y ?? r.lat) : null,
      adm_cd: String(r.adm_cd || '').trim(),
      kaptCode: String(r.kaptCode || '').trim()
    });
  }
  const counts = {};
  for (const [sido, list] of Object.entries(bySido)) {
    const features = loadSidoFeatures(sido);
    for (const item of list) {
      if (!item.adm_cd && isFinite(item.y) && isFinite(item.x) && features.length) {
        item.adm_cd = matchAdmCdByCoord(item.y, item.x, features);
      }
    }
    const clean = list.filter(it => it.place_name);
    writeFileAtomic(aptFileForSido(sido), JSON.stringify(clean));
    counts[sido] = clean.length;
  }
  const meta = { source: 'url', updatedAt: new Date().toISOString(), refreshDays: APT_REFRESH_DAYS, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
  saveAptMeta(meta);
  return { ok: true, ...meta };
}

async function fetchApartmentsFromDataGoKr(){
  const rawKey = DATA_GO_KR_KEY;
  const serviceKey = rawKey.includes('%') ? decodeURIComponent(rawKey) : rawKey;
  const numOfRows = 1000;
  let pageNo = 1;
  let totalCount = Infinity;
  const allRows = [];

  while (allRows.length < totalCount && pageNo <= 30) {
    const { data } = await axios.get(APT_LIST_URL, {
      params: { serviceKey, pageNo, numOfRows, _type: 'json' },
      timeout: 20000
    });
    const body = data?.response?.body || {};
    const itemsRaw = body?.items;
    const items = Array.isArray(itemsRaw) ? itemsRaw : (Array.isArray(itemsRaw?.item) ? itemsRaw.item : (itemsRaw?.item ? [itemsRaw.item] : []));
    if (!items.length) break;
    allRows.push(...items);
    const tc = parseInt(body.totalCount || '0', 10);
    if (tc > 0) totalCount = tc;
    else if (items.length < numOfRows) break;
    pageNo++;
  }
  if (!allRows.length) return { ok: false, error: 'no_items_from_api' };

  const bySido = {};
  for (const r of allRows) {
    const sido = normalizeSidoName(r.as1 || '', r.bjdCode || '');
    if (!sido) continue;
    const road = [r.as1, r.as2, r.as3, r.as4].filter(Boolean).join(' ').trim();
    const jibun = [r.as1, r.as2, r.as3].filter(Boolean).join(' ').trim();
    (bySido[sido] ||= []).push({
      place_name: String(r.kaptName || '').trim(),
      road_address_name: String(r.doroJuso || road).trim(),
      address_name: String(r.kaptAddr || jibun).trim(),
      x: null,
      y: null,
      adm_cd: '',
      kaptCode: String(r.kaptCode || '').trim(),
      as2: String(r.as2 || '').trim(),
      as3: String(r.as3 || '').trim(),
      as4: String(r.as4 || '').trim()
    });
  }

  const counts = {};
  for (const [sido, list] of Object.entries(bySido)) {
    const clean = list.filter(it => it.place_name);
    writeFileAtomic(aptFileForSido(sido), JSON.stringify(clean));
    counts[sido] = clean.length;
  }
  const meta = { source: 'data_go_kr', updatedAt: new Date().toISOString(), refreshDays: APT_REFRESH_DAYS, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
  saveAptMeta(meta);
  console.log('[OK] Apartments auto-synced:', meta.total, 'items @', meta.updatedAt);
  return { ok: true, ...meta };
}

async function refreshApartments(force){
  if (aptRefreshRunning) return { ok: false, error: 'already_running' };
  if (!APT_SOURCE_URL && !DATA_GO_KR_KEY) return { ok: false, error: 'no_apt_key_or_url' };
  if (!force) {
    const meta = readAptMeta();
    if (meta.updatedAt) {
      const ageMs = Date.now() - new Date(meta.updatedAt).getTime();
      if (ageMs < APT_REFRESH_DAYS * 86400 * 1000) return { ok: true, skipped: true, updatedAt: meta.updatedAt };
    }
  }
  aptRefreshRunning = true;
  try {
    if (APT_SOURCE_URL) return await fetchApartmentsFromSourceUrl();
    return await fetchApartmentsFromDataGoKr();
  } catch (e) {
    console.warn('[WARN] Apartment auto-sync failed:', e.message);
    return { ok: false, error: e.message };
  } finally {
    aptRefreshRunning = false;
  }
}

app.get('/api/apartments/status', (req, res) => {
  const meta = readAptMeta();
  res.json({
    ok: true,
    configured: Boolean(APT_SOURCE_URL || DATA_GO_KR_KEY),
    mode: APT_SOURCE_URL ? 'source_url' : (DATA_GO_KR_KEY ? 'data_go_kr' : 'none'),
    refreshDays: APT_REFRESH_DAYS,
    running: aptRefreshRunning,
    ...meta
  });
});

app.get('/admin/refresh-apartments', async (req, res) => {
  if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
  const r = await refreshApartments(true);
  res.json(r);
});

app.get('/api/apartments', (req, res) => {
  try {
    const sido = String(req.query.sido || '').trim();
    const admCd = String(req.query.adm_cd || '').trim();
    const sigungu = String(req.query.sigungu || '').replace(/\s+/g, '');
    const dong = String(req.query.dong || '').replace(/제(\d+)동/, '$1동').replace(/\s+/g, '');
    if (!sido) return res.status(400).json({ ok: false, error: 'sido required', items: [] });

    const fp = aptFileForSido(sido);
    const fallbackDaegu = path.join(DATA_DIR, 'apt_base_daegu.json');
    let source = 'cache';
    let sourcePath = fp;
    if (!fs.existsSync(sourcePath)) {
      if (sido.includes('대구') && fs.existsSync(fallbackDaegu)) {
        sourcePath = fallbackDaegu;
        source = 'apt_base_daegu';
      } else {
        return res.json({ ok: true, source: 'none', count: 0, items: [] });
      }
    }

    const rawList = safeParseJSON(fs.readFileSync(sourcePath, 'utf8'));
    if (!Array.isArray(rawList)) return res.json({ ok: true, source: 'none', count: 0, items: [] });

    const coordCache = readAptCoordCache();
    const list = rawList.map(it => {
      const name = String(it.place_name || it['단지명'] || '').trim();
      const sgg = String(it.as2 || it['시군구'] || sigungu || '').replace(/\s+/g, '');
      const emd = String(it.as3 || it['동리'] || dong || '').replace(/\s+/g, '');
      const cached = coordCache[`${sgg}|${emd}|${name}`] || coordCache[`${sigungu}|${dong}|${name}`];
      const rawX = parseFloat(it.x ?? it.lng);
      const rawY = parseFloat(it.y ?? it.lat);
      const x = isFinite(rawX) ? rawX : (cached && isFinite(cached.x) ? cached.x : null);
      const y = isFinite(rawY) ? rawY : (cached && isFinite(cached.y) ? cached.y : null);
      return {
        ...it,
        place_name: name,
        address_name: it.address_name || it['법정동주소'] || cached?.address_name || '',
        road_address_name: it.road_address_name || it['도로명주소'] || cached?.road_address_name || '',
        x,
        y,
        as2: it.as2 || it['시군구'] || '',
        as3: it.as3 || it['동리'] || ''
      };
    });

    const items = list.filter(it => {
      const itemAdm = String(it.verified_adm_cd || it.adm_cd || '').trim();
      if (admCd && itemAdm) return itemAdm === admCd || itemAdm.startsWith(admCd.slice(0, 8));
      const addr = String((it.address_name || '') + ' ' + (it.road_address_name || '') + ' ' + (it.as2 || '') + ' ' + (it.as3 || '')).replace(/\s+/g, '');
      if (sigungu && !addr.includes(sigungu)) return false;
      if (dong) return addr.includes(dong);
      return true;
    });

    const meta = readAptMeta();
    return res.json({ ok: true, source, updatedAt: meta.updatedAt || null, count: items.length, items });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message, items: [] });
  }
});

app.get('/api/apt-coord', async (req, res) => {
  try {
    const name = String(req.query.name || '').trim();
    const sido = String(req.query.sido || '').trim();
    const sigungu = String(req.query.sigungu || '').trim();
    const dong = String(req.query.dong || '').trim();
    const addr = String(req.query.addr || '').trim();
    if (!name) return res.status(400).json({ ok: false, error: 'name_required' });

    const cacheKey = `${sigungu.replace(/\s+/g, '')}|${dong.replace(/\s+/g, '')}|${name}`;
    const cache = readAptCoordCache();
    if (cache[cacheKey] && isFinite(cache[cacheKey].x) && isFinite(cache[cacheKey].y)) {
      return res.json({ ok: true, source: 'cache', ...cache[cacheKey] });
    }

    if (addr) {
      try {
        const { data } = await kakao.get('/v2/local/search/address.json', { params: { query: addr, analyze_type: 'similar' } });
        const d0 = data?.documents?.[0];
        if (d0) {
          const hit = {
            x: parseFloat(d0.x),
            y: parseFloat(d0.y),
            address_name: d0.address?.address_name || addr,
            road_address_name: d0.road_address?.address_name || ''
          };
          cache[cacheKey] = hit;
          saveAptCoordCache(cache);
          return res.json({ ok: true, source: 'kakao_addr', ...hit });
        }
      } catch {}
    }

    const q = [sido, sigungu, name.replace(/\s*아파트$/i, '')].filter(Boolean).join(' ').trim();
    const { data } = await kakao.get('/v2/local/search/keyword.json', { params: { query: q, size: 5 } });
    const d0 = (data?.documents || []).find(d => {
      const cat = String(d.category_name || '');
      return !cat || cat.includes('아파트') || cat.includes('주상복합') || cat.includes('주택');
    }) || data?.documents?.[0];

    if (!d0) return res.status(404).json({ ok: false, error: 'not_found' });

    const hit = {
      x: parseFloat(d0.x),
      y: parseFloat(d0.y),
      address_name: d0.address_name || '',
      road_address_name: d0.road_address_name || '',
      place_url: d0.place_url || ''
    };
    cache[cacheKey] = hit;
    saveAptCoordCache(cache);
    return res.json({ ok: true, source: 'kakao_keyword', ...hit });
  } catch (e) {
    return res.status(e.response?.status || 500).json({ ok: false, error: e.message });
  }
});

setTimeout(() => { refreshApartments(false); }, 5000);
setInterval(() => { refreshApartments(false); }, 12 * 60 * 60 * 1000);

/* -------------------- 폴리곤 경계 내 아파트 조회 -------------------- */
function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lng < ((xj - xi) * (lat - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}
function pointInGeometry(lng, lat, geom) {
  if (!geom) return false;
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates || [];
    if (!rings.length || !pointInRing(lng, lat, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) {
      if (pointInRing(lng, lat, rings[i])) return false;
    }
    return true;
  }
  if (geom.type === 'MultiPolygon') {
    return (geom.coordinates || []).some(poly => pointInGeometry(lng, lat, { type: 'Polygon', coordinates: poly }));
  }
  return false;
}

const __regionCache = new Map();
async function lookupAdmCodeByCoord(x, y) {
  const key = `${Number(x).toFixed(5)},${Number(y).toFixed(5)}`;
  if (__regionCache.has(key)) return __regionCache.get(key);
  try {
    const { data } = await kakao.get('/v2/local/geo/coord2regioncode.json', {
      params: { x, y, input_coord: 'WGS84' }
    });
    const h = data?.documents?.find(d => d.region_type === 'H') || data?.documents?.[0];
    const code = String(h?.code || '').trim();
    __regionCache.set(key, code);
    return code;
  } catch {
    __regionCache.set(key, '');
    return '';
  }
}

app.get('/api/apartments-in-bounds', async (req, res) => {
  try {
    const sido = String(req.query.sido || '').trim();
    const admCd = String(req.query.adm_cd || '').trim();
    const swLng = parseFloat(req.query.swLng);
    const swLat = parseFloat(req.query.swLat);
    const neLng = parseFloat(req.query.neLng);
    const neLat = parseFloat(req.query.neLat);
    if (![swLng, swLat, neLng, neLat].every(isFinite)) {
      return res.status(400).json({ ok: false, error: 'bounds required', items: [] });
    }

    const features = sido ? loadSidoFeatures(sido) : [];
    const normAdm = admCd.trim();
    const targetFeat = normAdm
      ? features.find(f => {
          const p = f?.properties || {};
          const code = String(p.adm_cd || p.ADM_CD || p.code || p.EMD_CD || p.SIG_CD || '').trim();
          return code && code === normAdm;
        })
      : null;

    const midLng = (swLng + neLng) / 2;
    const midLat = (swLat + neLat) / 2;
    const rects = [
      `${swLng},${swLat},${midLng},${midLat}`,
      `${midLng},${swLat},${neLng},${midLat}`,
      `${swLng},${midLat},${midLng},${neLat}`,
      `${midLng},${midLat},${neLng},${neLat}`
    ];

    const seen = new Set();
    const collected = [];

    for (const rect of rects) {
      for (let p = 1; p <= 3; p++) {
        const { data } = await kakao.get('/v2/local/search/keyword.json', {
          params: { query: '아파트', rect, size: 15, page: p }
        });
        const docs = data?.documents || [];
        for (const d of docs) {
          const id = d.id || `${d.place_name}|${d.x}|${d.y}`;
          if (seen.has(id)) continue;
          seen.add(id);
          const x = parseFloat(d.x), y = parseFloat(d.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const cat = String(d.category_name || '');
          if (cat && !cat.includes('아파트') && !cat.includes('주상복합') && !cat.includes('주택') && !cat.includes('부동산')) continue;
          collected.push({
            id: d.id || '',
            x, y,
            place_name: d.place_name,
            address_name: d.address_name || '',
            road_address_name: d.road_address_name || '',
            phone: d.phone || '',
            place_url: d.place_url || '',
            category_name: cat
          });
        }
        if (data?.meta?.is_end) break;
      }
    }

    collected.sort((a, b) => String(a.place_name).localeCompare(String(b.place_name), 'ko'));

    let finalItems = collected;
    let verificationMode = 'bounds_only';

    if (normAdm) {
      verificationMode = targetFeat ? 'polygon_and_coord_adm' : 'coord_adm';
      const candidates = [];
      for (const it of collected) {
        const inPoly = targetFeat ? pointInGeometry(it.x, it.y, targetFeat.geometry) : false;
        let coordAdm = '';
        if (!targetFeat || candidates.length < 60) {
          coordAdm = await lookupAdmCodeByCoord(it.x, it.y);
        }
        const matchedByCoord = Boolean(coordAdm && (coordAdm === normAdm || coordAdm.startsWith(normAdm.slice(0, 8))));
        if (inPoly || matchedByCoord) {
          candidates.push({
            ...it,
            verified_adm_cd: coordAdm || (inPoly ? normAdm : ''),
            adm_match_source: inPoly && matchedByCoord ? 'polygon+coord' : (inPoly ? 'polygon' : 'coord'),
            polygon_mismatch: targetFeat ? (!inPoly && matchedByCoord) : false
          });
        }
      }
      finalItems = candidates;
    }

    return res.json({
      ok: true,
      source: verificationMode,
      adm_cd: normAdm || null,
      count: finalItems.length,
      items: finalItems
    });
  } catch (e) {
    return res.status(e.response?.status || 500).json({ ok: false, error: e.message, items: [] });
  }
});


/* -------------------- 아이디별 민원서류 안내 가이드 DB & 관리자 이력 API -------------------- */
const GUIDE_USER_JSON = path.join(DATA_DIR, 'guide_user_data.json');
const GUIDE_HISTORY_JSON = path.join(DATA_DIR, 'guide_history.json');
const GUIDE_MANUAL_BUCKET = 'guide-private-manuals';
const GUIDE_MANUAL_DIR = path.join(DATA_DIR, 'guide_manual_files');
const guideStorage = HAS_SUPABASE ? axios.create({
  baseURL: SUPABASE_URL + '/storage/v1',
  headers: sbHeaders,
  timeout: 120000,
  maxBodyLength: MANUAL_FILE_LIMIT_BYTES + 1024
}) : null;
let guideManualBucketReady = false;

function readLocalGuideUsers() {
  try {
    if (!fs.existsSync(GUIDE_USER_JSON)) return {};
    return JSON.parse(fs.readFileSync(GUIDE_USER_JSON, 'utf8')) || {};
  } catch { return {}; }
}
function writeLocalGuideUsers(obj) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileAtomic(GUIDE_USER_JSON, JSON.stringify(obj, null, 2));
  } catch (e) { console.error('[guide_user_data write]', e.message); }
}
function readLocalGuideHistory() {
  try {
    if (!fs.existsSync(GUIDE_HISTORY_JSON)) return [];
    const arr = JSON.parse(fs.readFileSync(GUIDE_HISTORY_JSON, 'utf8'));
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function writeLocalGuideHistory(arr) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileAtomic(GUIDE_HISTORY_JSON, JSON.stringify(arr.slice(0, 500), null, 2));
  } catch (e) { console.error('[guide_history write]', e.message); }
}

async function ensureGuideManualBucket() {
  if (!guideStorage || guideManualBucketReady) return;
  try {
    await guideStorage.post('/bucket', {
      id: GUIDE_MANUAL_BUCKET,
      name: GUIDE_MANUAL_BUCKET,
      public: false,
      file_size_limit: MANUAL_FILE_LIMIT_BYTES
    });
  } catch (e) {
    if (e.response?.status !== 409) throw e;
  }
  guideManualBucketReady = true;
}

async function readGuideUserData(userId) {
  if (HAS_SUPABASE) {
    const r = await sb.get('/dc_guide_user_data', {
      params: { select: 'user_id,data,updated_at', user_id: 'eq.' + userId, limit: 1 }
    });
    const row = Array.isArray(r.data) ? r.data[0] : null;
    return row ? { data: row.data, updated_at: row.updated_at } : null;
  }
  return readLocalGuideUsers()[userId] || null;
}

async function writeGuideUserData(userId, data, updatedAt = new Date().toISOString()) {
  if (HAS_SUPABASE) {
    await sb.post('/dc_guide_user_data', {
      user_id: userId, data, updated_at: updatedAt
    }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    return;
  }
  const all = readLocalGuideUsers();
  all[userId] = { data, updated_at: updatedAt };
  writeLocalGuideUsers(all);
}

function summarizeGuideChanges(before, after) {
  const labels = {
    name: '서류명',
    title: '제목',
    category: '분류',
    content: '내용',
    summary: '요약',
    version: '버전',
    effectiveDate: '시행일',
    tags: '태그',
    linkedDocIds: '연결 서류',
    linkedPurposeIds: '연결 목적',
    feeCounter: '창구 수수료',
    feeKiosk: '무인 수수료',
    feeOnline: '온라인 수수료',
    channel: '발급 경로',
    options: '세부 옵션',
    period: '발급 기간',
    qty: '수량',
    note: '비고',
    required: '필수 여부',
    deadline: '처리 기한',
    tip: '안내 사항',
    target: '대상',
    items: '항목 목록'
  };
  const ignored = new Set(['sharing', 'updatedAt', 'history', 'fileData']);
  const changed = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])]
    .filter(key => !ignored.has(key) && JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
  const describe = value => {
    if (value === undefined || value === null || value === '') return '없음';
    if (Array.isArray(value)) return `${value.length}개`;
    if (typeof value === 'object') return '내용 변경';
    return String(value).slice(0, 60);
  };
  const details = changed.slice(0, 8).map(key =>
    `${labels[key] || key}: ${describe(before?.[key])} → ${describe(after?.[key])}`
  );
  if (changed.length > details.length) details.push(`외 ${changed.length - details.length}개 항목`);
  return details.join(' · ') || '변경 내용 없음';
}

function describeGuideStateChanges(before, after) {
  const sections = [
    { key: 'masterDocs', label: '발급서류', title: item => item.name || item.title || item.id || '이름 없는 서류' },
    { key: 'purposes', label: '목적별 안내', title: item => item.title || item.name || item.id || '이름 없는 목적' },
    { key: 'manuals', label: '매뉴얼', title: item => item.title || item.fileName || item.id || '이름 없는 매뉴얼' }
  ];
  const details = [];
  const itemKey = item => String(item?.id || item?.name || item?.title || item?.fileName || '');
  const push = value => {
    if (details.length < 40) details.push(value);
  };

  for (const section of sections) {
    const previous = Array.isArray(before?.[section.key]) ? before[section.key] : [];
    const current = Array.isArray(after?.[section.key]) ? after[section.key] : [];
    const oldById = new Map(previous.map(item => [itemKey(item), item]).filter(([id]) => id));
    const newById = new Map(current.map(item => [itemKey(item), item]).filter(([id]) => id));

    for (const [id, item] of oldById) {
      if (!newById.has(id)) push(`${section.label}에서 "${section.title(item)}" 삭제`);
    }
    for (const [id, item] of newById) {
      if (!oldById.has(id)) {
        push(`${section.label}에 "${section.title(item)}" 추가`);
        continue;
      }

      const oldItem = oldById.get(id);
      if (section.key === 'purposes') {
        const oldDocs = Array.isArray(oldItem.items) ? oldItem.items : [];
        const newDocs = Array.isArray(item.items) ? item.items : [];
        const docName = doc => String(doc?.name || doc?.title || doc?.docName || doc?.docId || doc?.id || '이름 없는 서류');
        const oldDocKeys = new Set(oldDocs.map(doc => String(doc?.docId || doc?.id || doc?.name || doc?.title || '')));
        const newDocKeys = new Set(newDocs.map(doc => String(doc?.docId || doc?.id || doc?.name || doc?.title || '')));
        for (const doc of oldDocs) {
          const key = String(doc?.docId || doc?.id || doc?.name || doc?.title || '');
          if (key && !newDocKeys.has(key)) push(`"${section.title(item)}" 목적별 서류에서 "${docName(doc)}" 제외`);
        }
        for (const doc of newDocs) {
          const key = String(doc?.docId || doc?.id || doc?.name || doc?.title || '');
          if (key && !oldDocKeys.has(key)) push(`"${section.title(item)}" 목적별 서류에 "${docName(doc)}" 추가`);
        }
        const oldDocsById = new Map(oldDocs.map(doc => [String(doc?.docId || doc?.id || doc?.name || doc?.title || ''), doc]).filter(([key]) => key));
        for (const doc of newDocs) {
          const key = String(doc?.docId || doc?.id || doc?.name || doc?.title || '');
          const oldDoc = oldDocsById.get(key);
          if (!oldDoc) continue;
          const summary = summarizeGuideChanges(oldDoc, doc);
          if (summary !== '변경 내용 없음') {
            push(`"${section.title(item)}" 목적별 서류 "${docName(doc)}" 수정: ${summary}`);
          }
        }
      }

      const summary = summarizeGuideChanges(oldItem, item);
      if (summary !== '변경 내용 없음') {
        push(`${section.label} "${section.title(item)}" 수정: ${summary}`);
      }
    }
  }

  if (!details.length && JSON.stringify(before) !== JSON.stringify(after)) {
    return ['가이드 설정 또는 기타 항목 변경'];
  }
  return details.length ? details : ['변경 내용 없음'];
}

async function resolveGuideCaller(req) {
  if (isAdminAuthorized(req)) {
    const asUser = normalizeId(req.query.user_id || req.body?.user_id || req.headers['x-user-id'] || '');
    return { ok: true, userId: asUser || 'admin', isAdmin: true };
  }
  const rawId = normalizeId(req.query.user_id || req.body?.user_id || req.headers['x-user-id'] || '');
  if (!rawId) return { ok: false, error: '로그인이 필요합니다.' };
  const headerId = normalizeId(req.headers['x-user-id'] || '');
  if (headerId && headerId !== rawId) return { ok: false, error: '본인 계정만 조회할 수 있습니다.' };
  const sessionUserId = getUserSessionId(req.headers['x-user-token']);
  if (!sessionUserId || sessionUserId !== rawId) return { ok: false, error: '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.' };

  if (HAS_SUPABASE) {
    try {
      const r = await sb.get('/dc_users', { params: { select: 'user_id,display_id,status', user_id: 'eq.' + rawId, limit: 1 } });
      const row = Array.isArray(r.data) ? r.data[0] : null;
      if (row && (row.status || 'active') === 'active') return { ok: true, userId: normalizeId(row.user_id), displayId: row.display_id || row.user_id, isAdmin: false };
      return { ok: false, error: '등록된 계정을 찾을 수 없습니다. 다시 로그인해 주세요.' };
    } catch (e) {
      return { ok: false, error: '계정 확인 오류: ' + e.message };
    }
  } else {
    const users = readUsersLocal();
    const found = findUserEntry(users, rawId);
    if (found.entry && (found.entry.status || 'active') === 'active') {
      return { ok: true, userId: found.key, displayId: found.entry.displayId || found.key, isAdmin: false };
    }
    return { ok: false, error: '등록된 계정을 찾을 수 없습니다. 다시 로그인해 주세요.' };
  }
}

// 1) 내 아이디(또는 관리자 지정 아이디)의 가이드 데이터 조회
app.get('/api/guide/user', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error, exists: false, data: null, user_id: null });

    if (HAS_SUPABASE) {
      try {
        const r = await sb.get('/dc_guide_user_data', {
          params: { select: 'user_id,data,updated_at', user_id: 'eq.' + caller.userId, limit: 1 }
        });
        const row = Array.isArray(r.data) ? r.data[0] : null;
        if (!row) return res.json({ ok: true, mode: 'supabase', exists: false, user_id: caller.userId, data: null, updated_at: null });
        return res.json({ ok: true, mode: 'supabase', exists: true, user_id: row.user_id, data: row.data, updated_at: row.updated_at });
      } catch (sbe) {
        console.warn('[dc_guide_user_data get fallback]', sbe.response?.status, sbe.message);
        const all = readLocalGuideUsers();
        const row = all[caller.userId];
        return res.json({
          ok: true,
          mode: 'local_fallback',
          exists: Boolean(row),
          user_id: caller.userId,
          data: row ? row.data : null,
          updated_at: row ? row.updated_at : null
        });
      }
    } else {
      const all = readLocalGuideUsers();
      const row = all[caller.userId];
      if (!row) return res.json({ ok: true, mode: 'local_json', exists: false, user_id: caller.userId, data: null, updated_at: null });
      return res.json({ ok: true, mode: 'local_json', exists: true, user_id: caller.userId, data: row.data, updated_at: row.updated_at });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

app.get('/api/guide/shared', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    let rows = [];
    if (HAS_SUPABASE) {
      const r = await sb.get('/dc_guide_user_data', {
        params: { select: 'user_id,data', order: 'updated_at.desc', limit: 500 }
      });
      rows = Array.isArray(r.data) ? r.data : [];
    } else {
      rows = Object.entries(readLocalGuideUsers()).map(([user_id, row]) => ({ user_id, data: row.data }));
    }
    const result = { manuals: [], masterDocs: [], purposes: [] };
    for (const row of rows) {
      const ownerId = normalizeId(row.user_id);
      if (!ownerId || ownerId === caller.userId) continue;
      for (const key of Object.keys(result)) {
        const items = Array.isArray(row.data?.[key]) ? row.data[key] : [];
        for (const item of items) {
          const share = item?.sharing;
          if (!share || share.ownerId !== ownerId) continue;
          const visible = share.visibility === 'public' ||
            (share.visibility === 'shared' && Array.isArray(share.sharedWith) && share.sharedWith.includes(caller.userId));
          if (visible) result[key].push({ ...item, sharing: { ...share }, ownerId });
        }
      }
    }
    return res.json({ ok: true, user_id: caller.userId, ...result });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

app.patch('/api/admin/guide/manuals/:ownerId/:manualId/sharing', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: '관리자 권한이 필요합니다.' });
    const ownerId = normalizeId(req.params.ownerId);
    const manualId = String(req.params.manualId || '');
    const visibility = String(req.body?.visibility || '').trim();
    if (!['private', 'public'].includes(visibility)) return res.status(400).json({ ok: false, error: 'invalid_visibility' });
    const row = await readGuideUserData(ownerId);
    const manuals = Array.isArray(row?.data?.manuals) ? row.data.manuals : [];
    const idx = manuals.findIndex(item => item && item.id === manualId);
    if (idx < 0) return res.status(404).json({ ok: false, error: '매뉴얼을 찾을 수 없습니다.' });
    manuals[idx] = {
      ...manuals[idx],
      sharing: {
        ownerId,
        visibility,
        sharedWith: [],
        permission: manuals[idx].sharing?.permission === 'edit' ? 'edit' : 'read'
      }
    };
    const updatedAt = new Date().toISOString();
    await writeGuideUserData(ownerId, { ...row.data, manuals }, updatedAt);
    const histId = 'gh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const summary = `관리자 · ${manuals[idx].title || manualId} · ${visibility === 'public' ? '전체 공개 승인' : '공개 해제'}`;
    if (HAS_SUPABASE) {
      await sb.post('/dc_guide_history', { id: histId, user_id: ownerId, action: '공개 승인', summary, created_at: updatedAt });
    }
    const history = readLocalGuideHistory();
    history.unshift({ id: histId, user_id: ownerId, action: '공개 승인', summary, created_at: updatedAt });
    writeLocalGuideHistory(history);
    return res.json({ ok: true, owner_id: ownerId, manual: manuals[idx], updated_at: updatedAt });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

app.put('/api/guide/manual-file/:manualId', express.raw({ type: 'application/octet-stream', limit: MANUAL_FILE_LIMIT_BYTES }), async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    const actorId = normalizeId(req.query.user_id || '');
    const ownerId = normalizeId(req.query.owner_id || actorId);
    const manualId = String(req.params.manualId || '');
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    if (!actorId || actorId !== caller.userId) return res.status(403).json({ ok: false, error: '로그인 아이디가 일치하지 않습니다.' });
    if (ownerId !== actorId) {
      const ownerData = await readGuideUserData(ownerId);
      const manual = ownerData?.data?.manuals?.find(item => item && item.id === manualId);
      const share = manual?.sharing;
      if (share?.ownerId !== ownerId || share.permission !== 'edit' ||
          !(share.visibility === 'public' || (share.visibility === 'shared' && Array.isArray(share.sharedWith) && share.sharedWith.includes(actorId)))) {
        return res.status(403).json({ ok: false, error: '공동 편집 권한이 없습니다.' });
      }
    }
    if (!/^[\w.-]{1,120}$/.test(manualId)) return res.status(400).json({ ok: false, error: 'invalid_manual_id' });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ ok: false, error: '업로드할 파일이 없습니다.' });
    if (req.body.length > MANUAL_FILE_LIMIT_BYTES) return res.status(413).json({ ok: false, error: '파일은 20MB 이하만 업로드할 수 있습니다.' });
    const ownerData = await readGuideUserData(ownerId);
    const currentBytes = (ownerData?.data?.manuals || []).reduce((sum, item) =>
      sum + (item?.id === manualId ? 0 : (Number(item?.fileSize) || 0)), 0);
    if (currentBytes + req.body.length > MANUAL_USER_QUOTA_BYTES) {
      return res.status(413).json({ ok: false, error: '계정당 매뉴얼 파일 저장 한도 30MB를 초과합니다.' });
    }
    const objectPath = `${ownerId}/${manualId}`;
    if (HAS_SUPABASE) {
      await ensureGuideManualBucket();
      await guideStorage.post(`/object/${GUIDE_MANUAL_BUCKET}/${objectPath}`, req.body, {
        headers: {
          'Content-Type': String(req.headers['x-file-type'] || 'application/octet-stream').slice(0, 120),
          'x-upsert': 'true'
        },
        maxBodyLength: MANUAL_FILE_LIMIT_BYTES + 1024
      });
    } else {
      const ownerDir = path.join(GUIDE_MANUAL_DIR, ownerId);
      fs.mkdirSync(ownerDir, { recursive: true });
      writeFileAtomic(path.join(ownerDir, manualId), req.body.toString('base64'));
    }
    return res.json({ ok: true, ownerId, manualId });
  } catch (e) {
    console.error('[guide manual upload]', e.response?.data?.message || e.message);
    return res.status(e.response?.status || 500).json({ ok: false, error: '매뉴얼 파일 저장에 실패했습니다.' });
  }
});

app.put('/api/guide/shared/manual/:ownerId/:manualId', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    const ownerId = normalizeId(req.params.ownerId);
    const manualId = String(req.params.manualId || '');
    const actorId = normalizeId(req.body?.user_id || req.headers['x-user-id'] || '');
    if (!ownerId || !actorId || actorId !== caller.userId) return res.status(403).json({ ok: false, error: '로그인 아이디가 일치하지 않습니다.' });
    const ownerRow = await readGuideUserData(ownerId);
    const manuals = Array.isArray(ownerRow?.data?.manuals) ? ownerRow.data.manuals : [];
    const idx = manuals.findIndex(item => item && item.id === manualId);
    if (idx < 0) return res.status(404).json({ ok: false, error: '매뉴얼을 찾을 수 없습니다.' });
    const current = manuals[idx];
    const share = current.sharing;
    const canEdit = !caller.isAdmin && share?.ownerId === ownerId && share.permission === 'edit' &&
      (share.visibility === 'public' || (share.visibility === 'shared' && Array.isArray(share.sharedWith) && share.sharedWith.includes(actorId)));
    if (!canEdit) return res.status(403).json({ ok: false, error: '공동 편집 권한이 없습니다.' });
    const next = req.body?.manual;
    if (!next || next.id !== manualId || next.type !== current.type) return res.status(400).json({ ok: false, error: '저장할 매뉴얼 데이터가 올바르지 않습니다.' });
    manuals[idx] = { ...current, ...next, sharing: current.sharing, updatedAt: new Date().toISOString() };
    const data = { ...ownerRow.data, manuals };
    await writeGuideUserData(ownerId, data);
    const nowIso = new Date().toISOString();
    const histId = 'gh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const changes = summarizeGuideChanges(current, next);
    const summary = `${actorId} · ${String(next.title || current.title).slice(0, 100)} · ${changes}`;
    if (HAS_SUPABASE) {
      await sb.post('/dc_guide_history', { id: histId, user_id: ownerId, action: '공동 편집', summary, created_at: nowIso });
    }
    const history = readLocalGuideHistory();
    history.unshift({ id: histId, user_id: ownerId, action: '공동 편집', summary, created_at: nowIso });
    writeLocalGuideHistory(history);
    return res.json({ ok: true, owner_id: ownerId, manual: manuals[idx], updated_at: nowIso });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

app.put('/api/guide/shared/item/:collection/:ownerId/:itemId', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    const collection = String(req.params.collection || '');
    const ownerId = normalizeId(req.params.ownerId);
    const itemId = String(req.params.itemId || '');
    const actorId = normalizeId(req.body?.user_id || req.headers['x-user-id'] || '');
    if (!['masterDocs', 'purposes'].includes(collection)) return res.status(400).json({ ok: false, error: 'invalid_collection' });
    if (!ownerId || !actorId || actorId !== caller.userId) return res.status(403).json({ ok: false, error: '로그인 아이디가 일치하지 않습니다.' });
    const ownerRow = await readGuideUserData(ownerId);
    const items = Array.isArray(ownerRow?.data?.[collection]) ? ownerRow.data[collection] : [];
    const idx = items.findIndex(item => item && item.id === itemId);
    if (idx < 0) return res.status(404).json({ ok: false, error: '공유 항목을 찾을 수 없습니다.' });
    const current = items[idx];
    const share = current.sharing;
    const canEdit = !caller.isAdmin && share?.ownerId === ownerId && share.permission === 'edit' &&
      (share.visibility === 'public' || (share.visibility === 'shared' && Array.isArray(share.sharedWith) && share.sharedWith.includes(actorId)));
    if (!canEdit) return res.status(403).json({ ok: false, error: '공동 편집 권한이 없습니다.' });
    const next = req.body?.item;
    if (!next || next.id !== itemId) return res.status(400).json({ ok: false, error: '저장할 공유 항목이 올바르지 않습니다.' });
    items[idx] = { ...current, ...next, sharing: current.sharing };
    await writeGuideUserData(ownerId, { ...ownerRow.data, [collection]: items });
    const nowIso = new Date().toISOString();
    const action = collection === 'masterDocs' ? '공동 편집 · 발급서류' : '공동 편집 · 목적별 안내';
    const changes = summarizeGuideChanges(current, next);
    const summary = `${actorId} · ${String(next.name || next.title || itemId).slice(0, 100)} · ${changes}`;
    const histId = 'gh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    if (HAS_SUPABASE) {
      await sb.post('/dc_guide_history', { id: histId, user_id: ownerId, action, summary, created_at: nowIso });
    }
    const history = readLocalGuideHistory();
    history.unshift({ id: histId, user_id: ownerId, action, summary, created_at: nowIso });
    writeLocalGuideHistory(history);
    return res.json({ ok: true, owner_id: ownerId, item: items[idx], updated_at: nowIso });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

app.delete('/api/guide/manual-file/:ownerId/:manualId', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    const ownerId = normalizeId(req.params.ownerId);
    const manualId = String(req.params.manualId || '');
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    if (caller.isAdmin || caller.userId !== ownerId) return res.status(403).json({ ok: false, error: '작성자만 첨부 파일을 삭제할 수 있습니다.' });
    if (!/^[\w.-]{1,60}$/.test(ownerId) || !/^[\w.-]{1,120}$/.test(manualId)) return res.status(400).json({ ok: false, error: 'invalid_manual_id' });
    if (HAS_SUPABASE) {
      await guideStorage.delete(`/object/${GUIDE_MANUAL_BUCKET}/${ownerId}/${manualId}`);
    } else {
      const filePath = path.join(GUIDE_MANUAL_DIR, ownerId, manualId);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    return res.json({ ok: true });
  } catch (e) {
    return res.status(e.response?.status || 500).json({ ok: false, error: '첨부 파일 삭제에 실패했습니다.' });
  }
});

app.get('/api/guide/manual-file/:ownerId/:manualId', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });
    const ownerId = normalizeId(req.params.ownerId);
    const manualId = String(req.params.manualId || '');
    if (!/^[\w.-]{1,60}$/.test(ownerId) || !/^[\w.-]{1,120}$/.test(manualId)) {
      return res.status(400).json({ ok: false, error: 'invalid_manual_id' });
    }
    const ownerRow = await readGuideUserData(ownerId);
    const manual = ownerRow?.data?.manuals?.find(item => item && item.id === manualId);
    const share = manual?.sharing;
    const isShared = share?.ownerId === ownerId &&
      (share.visibility === 'public' || (share.visibility === 'shared' && Array.isArray(share.sharedWith) && share.sharedWith.includes(caller.userId)));
    if (!manual || (!caller.isAdmin && caller.userId !== ownerId && !isShared)) {
      return res.status(403).json({ ok: false, error: '매뉴얼 파일을 볼 권한이 없습니다.' });
    }
    let file;
    let contentType = String(manual.fileType || 'application/octet-stream').slice(0, 120);
    if (HAS_SUPABASE) {
      const r = await guideStorage.get(`/object/${GUIDE_MANUAL_BUCKET}/${ownerId}/${manualId}`, { responseType: 'arraybuffer' });
      file = Buffer.from(r.data);
      contentType = r.headers['content-type'] || contentType;
    } else {
      const filePath = path.join(GUIDE_MANUAL_DIR, ownerId, manualId);
      if (!fs.existsSync(filePath)) return res.status(404).json({ ok: false, error: '첨부 파일을 찾을 수 없습니다.' });
      file = Buffer.from(fs.readFileSync(filePath, 'utf8'), 'base64');
    }
    res.set({
      'Content-Type': contentType,
      'Content-Length': String(file.length),
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store'
    });
    return res.send(file);
  } catch (e) {
    return res.status(e.response?.status || 500).json({ ok: false, error: '매뉴얼 파일을 불러오지 못했습니다.' });
  }
});

// 2) 내 아이디 전용 가이드 데이터 저장 + 이력 기록
app.put('/api/guide/user', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: caller.error });

    const data = req.body?.data;
    if (!data || typeof data !== 'object') {
      return res.status(400).json({ ok: false, error: '저장할 가이드 데이터가 올바르지 않습니다.' });
    }

    const nowIso = new Date().toISOString();
    const incomingEvents = Array.isArray(req.body?.events) ? req.body.events.slice(0, 100) : [];
    const historyEvents = incomingEvents
      .filter(event => event && typeof event === 'object' && /^[a-z0-9_-]{1,80}$/i.test(String(event.id || '')))
      .map(event => {
        const eventId = String(event.id);
        const createdAt = typeof event.createdAt === 'string' && !Number.isNaN(Date.parse(event.createdAt))
          ? new Date(event.createdAt).toISOString()
          : nowIso;
        const details = [event.editor || caller.userId, event.target, event.summary]
          .filter(Boolean)
          .map(value => String(value).slice(0, 100))
          .join(' · ');
        return {
          id: 'gh_' + caller.userId + '_' + eventId,
          user_id: caller.userId,
          action: String(event.action || '수정').slice(0, 30),
          summary: details.slice(0, 200) || '가이드 데이터 수정',
          created_at: createdAt
        };
      });
    if (!historyEvents.length) {
      historyEvents.push({
        id: 'gh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        user_id: caller.userId,
        action: String(req.body?.action || '수정').slice(0, 30),
        summary: String(req.body?.summary || '가이드 데이터 저장').slice(0, 200),
        created_at: nowIso
      });
    }

    // 덮어쓰기 전 이전 데이터 자동 스냅샷 백업 (복구용)
    try {
      const luPrev = readLocalGuideUsers()[caller.userId];
      if (luPrev && luPrev.data) saveUserGuideSnapshot(caller.userId, luPrev.data, '저장 전 자동 백업', data);
    } catch {}

    if (HAS_SUPABASE) {
      try {
        const prevR = await sb.get('/dc_guide_user_data', { params: { select: 'data', user_id: 'eq.' + caller.userId, limit: 1 } });
        const prevRow = Array.isArray(prevR.data) ? prevR.data[0] : null;
        if (prevRow && prevRow.data) saveUserGuideSnapshot(caller.userId, prevRow.data, '저장 전 자동 백업', data);
      } catch {}
      await sb.post('/dc_guide_user_data', {
        user_id: caller.userId,
        data,
        updated_at: nowIso
      }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });

      await sb.post('/dc_guide_history', historyEvents, {
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }
      });

      return res.json({ ok: true, mode: 'supabase', user_id: caller.userId, updated_at: nowIso });
    } else {
      const all = readLocalGuideUsers();
      all[caller.userId] = { data, updated_at: nowIso };
      writeLocalGuideUsers(all);
      const hist = readLocalGuideHistory();
      const knownIds = new Set(hist.map(item => item.id));
      writeLocalGuideHistory(historyEvents.filter(item => !knownIds.has(item.id)).concat(hist));
      return res.json({ ok: true, mode: 'local_json', user_id: caller.userId, updated_at: nowIso });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

// 3) 수정 이력 조회 (관리자는 전체 아이디 조회 가능, 일반 사용자는 본인 아이디만)
app.get('/api/guide/history', async (req, res) => {
  try {
    const isAdmin = isAdminAuthorized(req);
    const reqUserId = normalizeId(req.query.user_id || req.headers['x-user-id'] || '');
    const filterUser = isAdmin ? normalizeId(req.query.filter_user || '') : reqUserId;

    if (!isAdmin && (!reqUserId || getUserSessionId(req.headers['x-user-token']) !== reqUserId)) {
      return res.status(401).json({ ok: false, error: '로그인 세션이 만료되었습니다. 다시 로그인해 주세요.', items: [] });
    }
    if (!isAdmin && !filterUser) {
      return res.json({ ok: true, isAdmin: false, items: [] });
    }
    if (!isAdmin && normalizeId(req.query.user_id || '') && normalizeId(req.query.user_id) !== normalizeId(req.headers['x-user-id'] || '')) {
      return res.status(403).json({ ok: false, error: '본인 계정의 이력만 조회할 수 있습니다.', items: [] });
    }

    if (HAS_SUPABASE) {
      try {
        const params = {
          select: 'id,user_id,action,summary,created_at',
          order: 'created_at.desc',
          limit: isAdmin ? 200 : 100
        };
        if (filterUser) params.user_id = 'eq.' + filterUser;
        const r = await sb.get('/dc_guide_history', { params });
        return res.json({ ok: true, mode: 'supabase', isAdmin, items: Array.isArray(r.data) ? r.data : [] });
      } catch (sbe) {
        console.warn('[dc_guide_history supabase fallback]', sbe.response?.status, sbe.message);
        let items = readLocalGuideHistory();
        if (filterUser) items = items.filter(it => normalizeId(it.user_id) === filterUser);
        return res.json({
          ok: true,
          mode: 'local_fallback',
          isAdmin,
          warning: 'Supabase 조회 오류(HTTP ' + (sbe.response?.status || 'ERR') + ')로 로컬 이력을 표시합니다. SUPABASE_SERVICE_ROLE_KEY 및 RLS/테이블을 확인하세요.',
          items: items.slice(0, isAdmin ? 200 : 100)
        });
      }
    } else {
      let items = readLocalGuideHistory();
      if (filterUser) items = items.filter(it => normalizeId(it.user_id) === filterUser);
      return res.json({ ok: true, mode: 'local_json', isAdmin, items: items.slice(0, isAdmin ? 200 : 100) });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message, items: [] });
  }
});

// 4) 관리자 전용: 저장된 모든 아이디 목록 & 각 아이디별 가이드 데이터 조회
app.get('/api/admin/guide/overview', async (req, res) => {
  try {
    if (!isAdminAuthorized(req)) return res.status(403).json({ ok: false, error: '관리자 권한이 필요합니다.' });

    if (HAS_SUPABASE) {
      const rUsers = await sb.get('/dc_guide_user_data', {
        params: { select: 'user_id,updated_at', order: 'updated_at.desc', limit: 200 }
      });
      const rHist = await sb.get('/dc_guide_history', {
        params: { select: 'id,user_id,action,summary,created_at', order: 'created_at.desc', limit: 200 }
      });
      return res.json({
        ok: true,
        mode: 'supabase',
        users: Array.isArray(rUsers.data) ? rUsers.data : [],
        history: Array.isArray(rHist.data) ? rHist.data : []
      });
    } else {
      const all = readLocalGuideUsers();
      const users = Object.keys(all).map(uid => ({ user_id: uid, updated_at: all[uid].updated_at }))
        .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return res.json({
        ok: true,
        mode: 'local_json',
        users,
        history: readLocalGuideHistory().slice(0, 200)
      });
    }
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});


/* -------------------- 아이디별 가이드 스냅샷 백업 & 복구 API -------------------- */
const GUIDE_BACKUP_JSON = path.join(DATA_DIR, 'guide_backups.json');

function readLocalGuideBackups() {
  try {
    if (!fs.existsSync(GUIDE_BACKUP_JSON)) return {};
    return JSON.parse(fs.readFileSync(GUIDE_BACKUP_JSON, 'utf8')) || {};
  } catch { return {}; }
}
function writeLocalGuideBackups(obj) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    writeFileAtomic(GUIDE_BACKUP_JSON, JSON.stringify(obj, null, 2));
  } catch (e) { console.error('[guide_backups write]', e.message); }
}
function saveUserGuideSnapshot(userId, prevData, label, nextData) {
  if (!userId || !prevData || typeof prevData !== 'object') return;
  const all = readLocalGuideBackups();
  const list = Array.isArray(all[userId]) ? all[userId] : [];
  const changes = nextData && typeof nextData === 'object'
    ? describeGuideStateChanges(prevData, nextData)
    : ['변경 내용 미기록'];
  list.unshift({
    id: 'bk_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    label: String(label || '자동 백업').slice(0, 60),
    created_at: new Date().toISOString(),
    changes,
    data: prevData
  });
  all[userId] = list.slice(0, 15); // 아이디당 최근 15개 스냅샷 유지
  writeLocalGuideBackups(all);
}

// 내 아이디 백업 목록 조회
app.get('/api/guide/backups', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: '로그인이 필요합니다.', items: [] });
    const all = readLocalGuideBackups();
    const list = (Array.isArray(all[caller.userId]) ? all[caller.userId] : []).map(it => ({
      id: it.id,
      label: it.label,
      created_at: it.created_at,
      changes: Array.isArray(it.changes) ? it.changes : []
    }));
    return res.json({ ok: true, user_id: caller.userId, items: list });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message, items: [] });
  }
});

// 선택한 백업으로 복구
app.post('/api/guide/restore', async (req, res) => {
  try {
    const caller = await resolveGuideCaller(req);
    if (!caller.ok) return res.status(401).json({ ok: false, error: '로그인이 필요합니다.' });
    const backupId = String(req.body?.backup_id || '').trim();
    if (!backupId) return res.status(400).json({ ok: false, error: '복구할 백업 ID가 없습니다.' });

    const all = readLocalGuideBackups();
    const list = Array.isArray(all[caller.userId]) ? all[caller.userId] : [];
    const target = list.find(it => it.id === backupId);
    if (!target) return res.status(404).json({ ok: false, error: '해당 백업을 찾을 수 없습니다.' });

    const nowIso = new Date().toISOString();
    const histId = 'gh_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const current = await readGuideUserData(caller.userId);
    if (current?.data) saveUserGuideSnapshot(caller.userId, current.data, '복구 전 자동 백업', target.data);
    const restoreDetails = describeGuideStateChanges(current?.data || {}, target.data);

    if (HAS_SUPABASE) {
      try {
        await sb.post('/dc_guide_user_data', {
          user_id: caller.userId,
          data: target.data,
          updated_at: nowIso
        }, { headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      } catch (sbe) {
        const lu = readLocalGuideUsers();
        lu[caller.userId] = { data: target.data, updated_at: nowIso };
        writeLocalGuideUsers(lu);
      }
      try {
        await sb.post('/dc_guide_history', {
          id: histId,
          user_id: caller.userId,
          action: '복구',
          summary: '백업에서 복구 (' + target.label + '): ' + restoreDetails.join(' · ').slice(0, 160),
          created_at: nowIso
        });
      } catch {}
    } else {
      const lu = readLocalGuideUsers();
      lu[caller.userId] = { data: target.data, updated_at: nowIso };
      writeLocalGuideUsers(lu);
    }

    const hist = readLocalGuideHistory();
    hist.unshift({ id: histId, user_id: caller.userId, action: '복구', summary: '백업에서 복구 (' + target.label + '): ' + restoreDetails.join(' · ').slice(0, 160), created_at: nowIso });
    writeLocalGuideHistory(hist);

    return res.json({ ok: true, user_id: caller.userId, updated_at: nowIso, data: target.data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});


/* -------------------- v2.3.3 복구 코드 기반 비밀번호 재설정 -------------------- */
app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim();
    const recoveryCode = String(req.body?.recoveryCode || '').trim().toUpperCase();
    const newPassword = String(req.body?.newPassword || '').trim();
    if (!rawId || !recoveryCode || !newPassword) return res.status(400).json({ error: '아이디, 복구 코드, 새 비밀번호를 모두 입력하세요.' });
    if (newPassword.length < 4) return res.status(400).json({ error: '새 비밀번호는 4자 이상 입력하세요.' });
    const normId = normalizeId(rawId);
    const nextCode = generateRecoveryCode();
    const now = new Date().toISOString();
    if (HAS_SUPABASE) {
      const { data: rows } = await sb.get('/dc_users', { params: { user_id: 'eq.' + normId, select: '*' } });
      const found = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!found) return res.status(404).json({ error: '아이디를 찾을 수 없습니다.' });
      if (!found.recovery_code_hash || !verifyPw(recoveryCode, found.recovery_code_hash)) {
        return res.status(403).json({ error: '복구 코드가 일치하지 않습니다.' });
      }
      await sb.patch('/dc_users', { pw_hash: hashPw(newPassword), recovery_code_hash: hashPw(nextCode), updated_at: now }, { params: { user_id: 'eq.' + normId }, headers: { Prefer: 'return=minimal' } });
      return res.json({ ok: true, recoveryCode: nextCode, message: '비밀번호가 재설정되었습니다. 새 복구 코드를 꼭 보관하세요.' });
    }
    const result = await runAuthSerialized(() => {
      const users = readUsersLocal();
      const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!found.entry.recoveryCodeHash || !verifyPw(recoveryCode, found.entry.recoveryCodeHash)) {
        return { status: 403, body: { error: '복구 코드가 일치하지 않습니다.' } };
      }
      found.entry.pw = hashPw(newPassword);
      found.entry.recoveryCodeHash = hashPw(nextCode);
      found.entry.updatedAt = now;
      users[found.key] = found.entry;
      saveUsersLocal(users);
      return { status: 200, body: { ok: true, recoveryCode: nextCode, message: '비밀번호가 재설정되었습니다. 새 복구 코드를 꼭 보관하세요.' } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) {
    res.status(500).json({ error: e.response?.data?.message || e.message });
  }
});

app.use((err, req, res, next) => { if (err) return res.status(err.status || 400).json({ ok: false, error: err.message || 'bad_request' }); next(); });

app.listen(PORT, '0.0.0.0', () => {
  console.log('[OK] v1.1.1 on http://localhost:' + PORT);
});
