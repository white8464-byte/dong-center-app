/* === server.js (v6.7.0) ===
   1) 간편 공용 계정 인증 (/api/auth), 비밀번호 변경 (/api/auth/password), 계정 삭제 (/api/auth DELETE)
      - 동시 가입 레이스 컨디션 방지(직렬화 큐 + 원자적 파일 저장)
      - 중복 아이디 존재 시 명확한 안내(409)
   2) 즐겨찾기 (/api/favorites): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   3) 맛집 (/api/restaurants): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   4) 건의 (/api/feedback): 도배 방지 + 메일 발송(Resend HTTPS 선택적 연동) + 관리자 조회/수정/삭제
   5) __KAKAO_JS_KEY__ 치환 보장
*/

const express = require('express');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');
const crypto  = require('crypto');
const https   = require('https');

try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch {}

const PORT     = process.env.PORT || 8888;
const REST_KEY = (process.env.KAKAO_REST_KEY || '0d96cf1c89e7c72de3728e28dd1a524c').trim();
const JS_KEY   = (process.env.KAKAO_JS_KEY || '2c9ce0d4d052c95ffb98b26ddc6c39ae').trim();

if (!REST_KEY) console.warn('[WARN] Missing KAKAO_REST_KEY in .env');

const app = express();
app.use(express.json({ limit: '5mb' }));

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
  const secret = ADMIN_TOKEN || '1234';
  const token = String(req.query.token || req.headers['x-admin-token'] || req.body?.token || '').trim();
  return token === secret;
}

app.get('/admin/refresh-centers', async (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({ok:false,error:'forbidden'});
  const r=await fetchCentersFromRemote();
  res.json({ok:r.ok, ...r, at:new Date().toISOString()});
});
app.get('/data/centers',(req,res)=>res.json(CENTER_DB));

/* -------------------- 로컬 GeoJSON 오버라이드 -------------------- */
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
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

/* -------------------- 간편 공용 계정 인증 + 비밀번호 변경 + 삭제 -------------------- */
const USERS_JSON = path.join(DATA_DIR, 'users.json');
if (!fs.existsSync(USERS_JSON)) fs.writeFileSync(USERS_JSON, '{}', 'utf8');

let authQueue = Promise.resolve();
function runAuthSerialized(fn){
  const next = authQueue.then(fn, fn);
  authQueue = next.catch(()=>{});
  return next;
}

function readUsers(){
  try { return safeParseJSON(fs.readFileSync(USERS_JSON, 'utf8')) || {}; } catch { return {}; }
}
function saveUsers(u){
  writeFileAtomic(USERS_JSON, JSON.stringify(u, null, 2));
}
function normalizeId(raw){
  return String(raw || '').trim().toLowerCase();
}
function findUserEntry(users, rawId){
  const norm = normalizeId(rawId);
  if (!norm) return { key: '', entry: null };
  if (users[norm]) return { key: norm, entry: users[norm] };
  const matchedKey = Object.keys(users).find(k => normalizeId(k) === norm);
  return matchedKey ? { key: matchedKey, entry: users[matchedKey] } : { key: norm, entry: null };
}

app.post('/api/auth', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim();
    const password = String(req.body?.password || '').trim();
    const mode = String(req.body?.mode || 'auto').trim(); // 'auto' | 'register' | 'login'
    if (!rawId || !password) return res.status(400).json({ error: '아이디와 비밀번호를 입력하세요.' });
    if (rawId.length > 30) return res.status(400).json({ error: '아이디는 30자 이하로 입력하세요.' });
    if (password.length < 4) return res.status(400).json({ error: '비밀번호는 4자 이상 입력하세요.' });

    const normId = normalizeId(rawId);
    const result = await runAuthSerialized(() => {
      const users = readUsers();
      const found = findUserEntry(users, normId);

      if (!found.entry) {
        if (mode === 'login') {
          return { status: 404, body: { error: '존재하지 않는 아이디입니다.' } };
        }
        users[normId] = {
          displayId: rawId,
          pw: hashPw(password),
          createdAt: new Date().toISOString()
        };
        saveUsers(users);
        return { status: 200, body: { ok: true, userId: normId, displayId: rawId, isNew: true } };
      }

      if (mode === 'register') {
        return { status: 409, body: { error: '이미 존재하는 아이디입니다. 다른 아이디를 사용하거나 비밀번호로 로그인하세요.' } };
      }

      if (!verifyPw(password, found.entry.pw)) {
        return { status: 403, body: { error: '이미 등록된 아이디이거나 비밀번호가 일치하지 않습니다.' } };
      }
      return { status: 200, body: { ok: true, userId: found.key, displayId: found.entry.displayId || found.key, isNew: false } };
    });

    return res.status(result.status).json(result.body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/auth/password', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim();
    const currentPassword = String(req.body?.currentPassword || '').trim();
    const newPassword = String(req.body?.newPassword || '').trim();
    if (!rawId || !currentPassword || !newPassword) {
      return res.status(400).json({ error: '아이디, 현재 비밀번호, 새 비밀번호를 모두 입력하세요.' });
    }
    if (newPassword.length < 4) {
      return res.status(400).json({ error: '새 비밀번호는 4자 이상 입력하세요.' });
    }
    const result = await runAuthSerialized(() => {
      const users = readUsers();
      const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(currentPassword, found.entry.pw)) {
        return { status: 403, body: { error: '현재 비밀번호가 일치하지 않습니다.' } };
      }
      found.entry.pw = hashPw(newPassword);
      found.entry.updatedAt = new Date().toISOString();
      users[found.key] = found.entry;
      saveUsers(users);
      return { status: 200, body: { ok: true, message: '비밀번호가 변경되었습니다.' } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/auth', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || req.query.userId || '').trim();
    const password = String(req.body?.password || req.query.password || '').trim();
    const purgeData = Boolean(req.body?.purgeData);
    if (!rawId || !password) {
      return res.status(400).json({ error: '아이디와 비밀번호를 입력하세요.' });
    }
    const result = await runAuthSerialized(() => {
      const users = readUsers();
      const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(password, found.entry.pw)) {
        return { status: 403, body: { error: '비밀번호가 일치하지 않습니다.' } };
      }
      delete users[found.key];
      saveUsers(users);

      if (purgeData) {
        const favs = readFavorites().filter(it => it && normalizeId(it.ownerId) !== found.key);
        writeFavorites(favs);
        const rests = readRestaurants().filter(it => it && normalizeId(it.ownerId || it.author) !== found.key);
        writeRestaurants(rests);
      }
      return { status: 200, body: { ok: true, deletedUserId: found.key, purged: purgeData } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* -------------------- 즐겨찾기 API (계정별 분리) -------------------- */
const FAV_JSON = path.join(DATA_DIR, 'favorites.json');
if (!fs.existsSync(FAV_JSON)) fs.writeFileSync(FAV_JSON, '[]', 'utf8');

function readFavorites() {
  try {
    const parsed = safeParseJSON(fs.readFileSync(FAV_JSON, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function writeFavorites(list) {
  writeFileAtomic(FAV_JSON, JSON.stringify(list, null, 2));
}

app.get('/api/favorites', (req, res) => {
  try {
    const ownerId = normalizeId(req.query.ownerId);
    if (!ownerId) return res.json([]);
    const list = readFavorites().filter(it => it && normalizeId(it.ownerId) === ownerId);
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/favorites', (req, res) => {
  try {
    const { ownerId, name, category, address, road_address, phone, memo, lat, lng, url, sido, sigungu, dong } = req.body || {};
    const normOwner = normalizeId(ownerId);
    if (!normOwner) return res.status(401).json({ error: 'login_required' });
    if (!name || !isFinite(parseFloat(lat)) || !isFinite(parseFloat(lng))) {
      return res.status(400).json({ error: 'name, lat, lng required' });
    }
    const list = readFavorites();
    const newItem = {
      id: Date.now().toString() + '_' + Math.random().toString(36).slice(2, 6),
      ownerId: normOwner,
      name: String(name).trim(),
      category: String(category || '기관').trim(),
      address: String(address || '').trim(),
      road_address: String(road_address || '').trim(),
      phone: String(phone || '').trim(),
      memo: String(memo || '').trim(),
      lat: parseFloat(lat),
      lng: parseFloat(lng),
      url: String(url || '').trim(),
      sido: String(sido || '').trim(),
      sigungu: String(sigungu || '').trim(),
      dong: String(dong || '').trim(),
      createdAt: new Date().toISOString()
    };
    list.push(newItem);
    writeFavorites(list);
    res.json(newItem);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.patch('/api/favorites/:id', (req, res) => {
  try {
    const id = String(req.params.id || '');
    const ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
    if (!ownerId) return res.status(401).json({ error: 'login_required' });
    const list = readFavorites();
    const idx = list.findIndex(it => it && it.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });

    if (req.body?.name !== undefined) list[idx].name = String(req.body.name).trim() || list[idx].name;
    if (req.body?.category !== undefined) list[idx].category = String(req.body.category).trim() || '장소';
    if (req.body?.memo !== undefined) list[idx].memo = String(req.body.memo).trim();
    if (req.body?.road_address !== undefined) list[idx].road_address = String(req.body.road_address).trim();
    if (req.body?.address !== undefined) list[idx].address = String(req.body.address).trim();
    if (req.body?.phone !== undefined) list[idx].phone = String(req.body.phone).trim();
    list[idx].updatedAt = new Date().toISOString();

    writeFavorites(list);
    res.json(list[idx]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/favorites/:id', (req, res) => {
  try {
    const id = String(req.params.id || '');
    const ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
    const list = readFavorites();
    const idx = list.findIndex(it => it && it.id === id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (ownerId && normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    list.splice(idx, 1);
    writeFavorites(list);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/* -------------------- 맛집 API (계정별 분리) -------------------- */
const REST_JSON = path.join(DATA_DIR, 'restaurants.json');
if (!fs.existsSync(REST_JSON)) fs.writeFileSync(REST_JSON, '[]', 'utf8');

function readRestaurants(){
  try{
    const d = safeParseJSON(fs.readFileSync(REST_JSON, 'utf8'));
    return Array.isArray(d) ? d : [];
  }catch{ return []; }
}
function writeRestaurants(data){
  writeFileAtomic(REST_JSON, JSON.stringify(data, null, 2));
}

app.get('/api/restaurants', (req, res) => {
  try {
    const dong = String(req.query.dong || '').trim();
    const ownerId = normalizeId(req.query.ownerId);
    let data = readRestaurants();
    if (dong) data = data.filter(d => d.dong === dong);
    if (ownerId) data = data.filter(d => normalizeId(d.ownerId) === ownerId || normalizeId(d.author) === ownerId);
    res.json(data);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/restaurants', (req, res) => {
  try {
    const { dong, name, ownerId, author, lat, lng, address, url, rating, memo } = req.body || {};
    const normOwner = normalizeId(ownerId);
    if (!dong || !name || !normOwner) return res.status(400).json({ error: 'bad' });
    const data = readRestaurants();
    const newItem = {
      id: Date.now().toString(),
      dong, name: String(name).trim(),
      ownerId: normOwner,
      author: normalizeId(author || normOwner),
      lat, lng, address, url,
      rating: Number(rating) || 5,
      memo: String(memo || '').trim(),
      createdAt: new Date().toISOString()
    };
    data.push(newItem);
    writeRestaurants(data);
    res.json(newItem);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/restaurants/:id', (req, res) => {
  try {
    const ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
    if (!ownerId) return res.status(401).json({ error: 'login_required' });
    const data = readRestaurants();
    const idx = data.findIndex(d => d.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (normalizeId(data[idx].ownerId) !== ownerId && normalizeId(data[idx].author) !== ownerId) return res.status(403).json({ error: 'forbidden' });

    if (req.body?.name !== undefined) data[idx].name = String(req.body.name).trim() || data[idx].name;
    if (req.body?.rating !== undefined) data[idx].rating = Math.min(5, Math.max(1, Number(req.body.rating) || 5));
    if (req.body?.memo !== undefined) data[idx].memo = String(req.body.memo).trim();
    data[idx].updatedAt = new Date().toISOString();

    writeRestaurants(data);
    res.json(data[idx]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/restaurants/:id', (req, res) => {
  try {
    const ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
    const data = readRestaurants();
    const idx = data.findIndex(d => d.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'not_found' });
    if (ownerId && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
    data.splice(idx, 1);
    writeRestaurants(data);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

/* -------------------- 건의 API (도배 방지 + Resend HTTPS 메일 선택적 발송) -------------------- */
const FB_JSON = path.join(DATA_DIR, 'feedback.json');
if (!fs.existsSync(FB_JSON)) fs.writeFileSync(FB_JSON, '[]', 'utf8');

const feedbackRateMap = new Map();
const MAIL_CFG = {
  provider: (process.env.MAIL_PROVIDER || 'none').trim(),
  apiKey: (process.env.RESEND_API_KEY || '').trim(),
  from: (process.env.MAIL_FROM || 'onboarding@resend.dev').trim(),
  to: (process.env.FEEDBACK_MAIL_TO || '').trim()
};

function postJsonHttps(urlStr, headers, bodyObj){
  return new Promise((resolve, reject)=>{
    const u = new URL(urlStr);
    const payload = JSON.stringify(bodyObj);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        ...headers
      }
    }, res=>{
      let raw = '';
      res.on('data', d => raw += d);
      res.on('end', ()=> res.statusCode >= 200 && res.statusCode < 300 ? resolve(raw) : reject(new Error(`HTTP ${res.statusCode}: ${raw}`)));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function sendFeedbackEmail(item){
  if (MAIL_CFG.provider !== 'resend' || !MAIL_CFG.apiKey || !MAIL_CFG.to) return false;
  await postJsonHttps(
    'https://api.resend.com/emails',
    { Authorization: `Bearer ${MAIL_CFG.apiKey}` },
    {
      from: MAIL_CFG.from,
      to: [MAIL_CFG.to],
      subject: `[관할센터 건의] ${item.author}님의 제보`,
      text: [`작성자: ${item.author}`, `접수일시: ${item.date}`, `상태: ${item.status}`, '', item.content].join('\n')
    }
  );
  return true;
}

function readFeedback(){
  try{
    const parsed = safeParseJSON(fs.readFileSync(FB_JSON, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  }catch{ return []; }
}

app.post('/api/feedback', async (req,res)=>{
  try{
    const author = String(req.body?.author || '익명').trim().slice(0, 30) || '익명';
    const content = String(req.body?.content || '').trim();
    if(content.length < 5) return res.status(400).json({ error:'건의 내용은 5자 이상 입력하세요.' });
    if(content.length > 1000) return res.status(400).json({ error:'건의 내용은 1000자 이내로 입력하세요.' });

    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim();
    const rateKey = `${ip}|${normalizeId(author)}`;
    const prev = feedbackRateMap.get(rateKey);
    const now = Date.now();
    if(prev && now - prev.ts < 60000){
      const waitSec = Math.ceil((60000 - (now - prev.ts)) / 1000);
      return res.status(429).json({ error:`도배 방지를 위해 ${waitSec}초 후 다시 등록해 주세요.` });
    }
    if(prev && prev.lastContent === content){
      return res.status(409).json({ error:'동일한 내용의 건의가 이미 접수되었습니다.' });
    }

    const data = readFeedback();
    const item = {
      id: Date.now().toString() + '_' + Math.random().toString(36).slice(2,5),
      author,
      content,
      status: '접수',
      reply: '',
      date: new Date().toISOString()
    };
    data.push(item);
    writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    feedbackRateMap.set(rateKey, { ts: now, lastContent: content });

    let mailSent = false;
    try{ mailSent = await sendFeedbackEmail(item); }
    catch(mailErr){ console.warn('[!] feedback mail fail:', mailErr.message); }

    res.json({ ok:true, item, mailSent });
  }catch(e){ res.status(500).json({error:e.message}); }
});

app.get('/api/feedback', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'});
  try{ res.json(readFeedback()); }catch(e){ res.status(500).json({error:e.message}); }
});

app.patch('/api/feedback/:id', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'});
  try{
    const data = readFeedback();
    const idx = data.findIndex(x=>x.id === req.params.id);
    if(idx === -1) return res.status(404).json({error:'not_found'});
    if(req.body?.status !== undefined) data[idx].status = String(req.body.status).trim();
    if(req.body?.reply !== undefined) data[idx].reply = String(req.body.reply).trim();
    if(req.body?.content !== undefined) data[idx].content = String(req.body.content).trim();
    data[idx].updatedAt = new Date().toISOString();
    writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    res.json({ ok:true, item:data[idx] });
  }catch(e){ res.status(500).json({error:e.message}); }
});

app.delete('/api/feedback/:id', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'});
  try{
    const data = readFeedback();
    const idx = data.findIndex(x=>x.id === req.params.id);
    if(idx === -1) return res.status(404).json({error:'not_found'});
    data.splice(idx, 1);
    writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
    res.json({ ok:true });
  }catch(e){ res.status(500).json({error:e.message}); }
});

/* -------------------- Kakao REST 프록시 -------------------- */
const kakao = axios.create({
  baseURL: 'https://dapi.kakao.com',
  headers: { Authorization: 'KakaoAK ' + REST_KEY },
  timeout: 8000
});

app.get('/api/health', (req,res)=>res.json({ok:true}));
app.get('/api/version', (req,res)=>res.json({version:'v6.7.0',updatedAt:'2026-12-30'}));

app.get('/api/geocode', async (req,res) => {
  try {
    const q = (req.query.query || '').toString().trim();
    if (!q) return res.status(400).json({ error: 'query required' });
    const {data} = await kakao.get('/v2/local/search/address.json', { params:{ query:q, analyze_type:'similar' }});
    const doc = data.documents?.[0];
    if (!doc) return res.status(404).json({ error:'not_found' });
    res.json({ x:parseFloat(doc.x), y:parseFloat(doc.y), address_type:doc.address_type, address_name:doc.address?.address_name || '', road_address_name:doc.road_address?.address_name || '' });
  } catch(e) {
    res.status(e.response?.status || 500).json({ error:'kakao_rest_error', detail:e.message });
  }
});

app.get('/api/geocode-list', async (req,res) => {
  try{
    const q=(req.query.query||'').toString().trim();
    if(!q) return res.status(400).json({error:'query required'});
    const {data}=await kakao.get('/v2/local/search/address.json',{params:{query:q, analyze_type:'similar'}});
    const docs=(data.documents||[]).slice(0,12).map(d=>({ x:parseFloat(d.x), y:parseFloat(d.y), address_type:d.address_type, road_address_name:d.road_address?.address_name||'', address_name:d.address?.address_name||'' }));
    if(!docs.length) return res.status(404).json([]);
    res.json(docs);
  }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error', detail:e.message}); }
});

app.get('/api/keyword', async (req,res) => {
  try{
    const q=(req.query.query||'').toString().trim();
    let size=parseInt(req.query.size||'12',10);
    if(!q) return res.status(400).json({error:'query required'});
    if(isNaN(size)||size<1) size=12; if(size>15) size=15;
    let out=[];
    if(req.query.all==='true'){
      for(let p=1;p<=8;p++){
        const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:q,size:15,page:p}});
        out.push(...(data.documents||[]).map(d=>({ x:parseFloat(d.x), y:parseFloat(d.y), place_name:d.place_name, address_name:d.address_name||'', road_address_name:d.road_address_name||'', phone:d.phone||'', place_url:d.place_url||'', category_name:d.category_name||'' })));
        if(data.meta && data.meta.is_end) break;
      }
    }else{
      const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:q,size}});
      out=(data.documents||[]).map(d=>({ x:parseFloat(d.x), y:parseFloat(d.y), place_name:d.place_name, address_name:d.address_name||'', road_address_name:d.road_address_name||'', phone:d.phone||'', place_url:d.place_url||'', category_name:d.category_name||'' }));
    }
    res.json(out);
  }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error', detail:e.message}); }
});

app.get('/api/coord2region', async (req,res) => {
  try{
    const x=req.query.x, y=req.query.y;
    if(!x || !y) return res.status(400).json({error:'x,y required'});
    const {data}=await kakao.get('/v2/local/geo/coord2regioncode.json',{params:{x,y,input_coord:'WGS84'}});
    const h=data.documents?.find(d=>d.region_type==='H') || data.documents?.[0] || null;
    if(!h) return res.status(404).json({error:'not_found'});
    res.json(h);
  }catch(e){ res.status(e.response?.status||500).json({error:'kakao_rest_error', detail:e.message}); }
});

app.get('/api/nearest-center', async (req,res) => {
  try {
    const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
    if (!isFinite(lat) || !isFinite(lng)) return res.status(400).json({ error: 'lat,lng required' });
    let sido=null,sigungu=null;
    try{
      const {data}=await kakao.get('/v2/local/geo/coord2regioncode.json',{params:{x:lng,y:lat,input_coord:'WGS84'}});
      const h=data.documents?.find(d=>d.region_type==='H')||data.documents?.[0];
      if(h){ sido=h.region_1depth_name; sigungu=h.region_2depth_name; }
    }catch{}
    let candidates=CENTER_DB;
    if(candidates.length){
      if(sigungu){ const sub=candidates.filter(c=>c.sigungu===sigungu); if(sub.length) candidates=sub; }
      else if(sido){ const sub=candidates.filter(c=>c.sido===sido); if(sub.length) candidates=sub; }
    }
    if(!candidates.length){
      const {data}=await kakao.get('/v2/local/search/keyword.json',{ params:{ query:'행정복지센터', x:lng, y:lat, radius:20000, sort:'distance' } });
      const d0=(data.documents||[])[0];
      if(!d0) return res.status(404).json({error:'not_found'});
      return res.json({ name:d0.place_name, addr:d0.address_name, road:d0.road_address_name||'', lat:parseFloat(d0.y), lng:parseFloat(d0.x), distance:parseInt(d0.distance||'0',10), kakao_url:d0.place_url||'' });
    }
    const client = axios.create({ baseURL:'https://dapi.kakao.com', headers:{ Authorization:'KakaoAK '+REST_KEY }, timeout:7000 });
    let best=null, bestD=Infinity;
    for(const c of candidates){
      let clat=Number(c.lat||c._lat), clng=Number(c.lng||c._lng);
      if(!isFinite(clat)||!isFinite(clng)){
        try{
          const {data}=await client.get('/v2/local/search/address.json',{params:{query:c.addr}});
          const d=data.documents?.[0];
          if(d){ clat=parseFloat(d.y); clng=parseFloat(d.x); c._lat=clat; c._lng=clng; }
        }catch{}
      }
      if(isFinite(clat)&&isFinite(clng)){
        const dkm=Math.hypot((lat-clat)*111,(lng-clng)*88);
        if(dkm<bestD){ bestD=dkm; best={...c,lat:clat,lng:clng,distance_km:Math.round(dkm*100)/100}; }
      }
    }
    if(!best) return res.status(404).json({error:'not_found'});
    res.json(best);
  } catch (e) { res.status(e.response?.status || 500).json({ error:'nearest_failed', detail:e.message }); }
});

/* -------------------- 정적 파일 및 public/index.html -------------------- */
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

app.get(['/', '/index.html'], (req, res) => {
  res.set('content-type', 'text/html; charset=utf-8');
  if (!fs.existsSync(INDEX_HTML)) return res.status(500).send('public/index.html 파일을 찾을 수 없습니다.');
  const html = fs.readFileSync(INDEX_HTML, 'utf8').replace(/__KAKAO_JS_KEY__/g, JS_KEY);
  return res.send(html);
});

app.use(express.static(PUBLIC_DIR));

app.get('/version', (req, res) => res.json({ version:'v6.7.0', lastUpdated, centers:CENTER_DB.length, official:OFFICIAL_CENTER_COUNT }));

app.listen(PORT, '0.0.0.0', () => {
  console.log('[OK] v6.7.0 on http://localhost:' + PORT);
  console.log('[*] REST KEY:', (REST_KEY ? 'OK' : 'MISSING'), '| JS KEY:', (JS_KEY ? 'OK' : 'MISSING'), '| centers:', CENTER_DB.length);
});
