/* === server.js (배포용 v1.00 — v6.7.0 기반) ===
   1) 간편 공용 계정 인증 (/api/auth), 비밀번호 변경 (/api/auth/password), 계정 삭제 (/api/auth DELETE)
   2) 즐겨찾기 (/api/favorites): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   3) 맛집 (/api/restaurants): 조회, 등록, 수정(PATCH), 삭제(DELETE)
   4) 건의 (/api/feedback): 도배 방지 + 메일 발송(Resend HTTPS 선택적 연동) + 관리자 조회/수정/삭제
   5) 관리자 공지사항 (/api/notice): GET/PUT (v1.00 추가)
   6) __KAKAO_JS_KEY__ 치환 보장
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

const USERS_JSON = path.join(DATA_DIR, 'users.json');
if (!fs.existsSync(USERS_JSON)) fs.writeFileSync(USERS_JSON, '{}', 'utf8');
let authQueue = Promise.resolve();
function runAuthSerialized(fn){ const next = authQueue.then(fn, fn); authQueue = next.catch(()=>{}); return next; }
function readUsers(){ try { return safeParseJSON(fs.readFileSync(USERS_JSON, 'utf8')) || {}; } catch { return {}; } }
function saveUsers(u){ writeFileAtomic(USERS_JSON, JSON.stringify(u, null, 2)); }
function normalizeId(raw){ return String(raw || '').trim().toLowerCase(); }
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
    const mode = String(req.body?.mode || 'auto').trim();
    if (!rawId || !password) return res.status(400).json({ error: '아이디와 비밀번호를 입력하세요.' });
    if (rawId.length > 30) return res.status(400).json({ error: '아이디는 30자 이하로 입력하세요.' });
    if (password.length < 4) return res.status(400).json({ error: '비밀번호는 4자 이상 입력하세요.' });
    const normId = normalizeId(rawId);
    const result = await runAuthSerialized(() => {
      const users = readUsers();
      const found = findUserEntry(users, normId);
      if (!found.entry) {
        if (mode === 'login') return { status: 404, body: { error: '존재하지 않는 아이디입니다.' } };
        users[normId] = { displayId: rawId, pw: hashPw(password), createdAt: new Date().toISOString() };
        saveUsers(users);
        return { status: 200, body: { ok: true, userId: normId, displayId: rawId, isNew: true } };
      }
      if (mode === 'register') return { status: 409, body: { error: '이미 존재하는 아이디입니다.' } };
      if (!verifyPw(password, found.entry.pw)) return { status: 403, body: { error: '이미 등록된 아이디이거나 비밀번호가 일치하지 않습니다.' } };
      return { status: 200, body: { ok: true, userId: found.key, displayId: found.entry.displayId || found.key, isNew: false } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/auth/password', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || '').trim(), currentPassword = String(req.body?.currentPassword || '').trim(), newPassword = String(req.body?.newPassword || '').trim();
    const result = await runAuthSerialized(() => {
      const users = readUsers(); const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(currentPassword, found.entry.pw)) return { status: 403, body: { error: '현재 비밀번호가 일치하지 않습니다.' } };
      found.entry.pw = hashPw(newPassword); found.entry.updatedAt = new Date().toISOString(); users[found.key] = found.entry; saveUsers(users);
      return { status: 200, body: { ok: true, message: '비밀번호가 변경되었습니다.' } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/auth', async (req, res) => {
  try {
    const rawId = String(req.body?.userId || req.query.userId || '').trim(), password = String(req.body?.password || req.query.password || '').trim(), purgeData = Boolean(req.body?.purgeData);
    const result = await runAuthSerialized(() => {
      const users = readUsers(); const found = findUserEntry(users, rawId);
      if (!found.entry) return { status: 404, body: { error: '아이디를 찾을 수 없습니다.' } };
      if (!verifyPw(password, found.entry.pw)) return { status: 403, body: { error: '비밀번호가 일치하지 않습니다.' } };
      delete users[found.key]; saveUsers(users);
      if (purgeData) {
        writeFavorites(readFavorites().filter(it => it && normalizeId(it.ownerId) !== found.key));
        writeRestaurants(readRestaurants().filter(it => it && normalizeId(it.ownerId || it.author) !== found.key));
      }
      return { status: 200, body: { ok: true, deletedUserId: found.key, purged: purgeData } };
    });
    return res.status(result.status).json(result.body);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

const FAV_JSON = path.join(DATA_DIR, 'favorites.json');
if (!fs.existsSync(FAV_JSON)) fs.writeFileSync(FAV_JSON, '[]', 'utf8');
function readFavorites(){ try { const p = safeParseJSON(fs.readFileSync(FAV_JSON,'utf8')); return Array.isArray(p)?p:[]; } catch { return []; } }
function writeFavorites(list){ writeFileAtomic(FAV_JSON, JSON.stringify(list, null, 2)); }
app.get('/api/favorites', (req, res) => { const ownerId = normalizeId(req.query.ownerId); if (!ownerId) return res.json([]); res.json(readFavorites().filter(it => it && normalizeId(it.ownerId) === ownerId)); });
app.post('/api/favorites', (req, res) => {
  const { ownerId, name, category, address, road_address, phone, memo, lat, lng, url, sido, sigungu, dong } = req.body || {};
  const normOwner = normalizeId(ownerId); if (!normOwner) return res.status(401).json({ error: 'login_required' });
  const list = readFavorites();
  const newItem = { id: Date.now().toString()+'_'+Math.random().toString(36).slice(2,6), ownerId: normOwner, name: String(name).trim(), category: String(category||'기관').trim(), address: String(address||'').trim(), road_address: String(road_address||'').trim(), phone: String(phone||'').trim(), memo: String(memo||'').trim(), lat: parseFloat(lat), lng: parseFloat(lng), url: String(url||'').trim(), sido: String(sido||'').trim(), sigungu: String(sigungu||'').trim(), dong: String(dong||'').trim(), createdAt: new Date().toISOString() };
  list.push(newItem); writeFavorites(list); res.json(newItem);
});
app.patch('/api/favorites/:id', (req, res) => {
  const id = String(req.params.id || ''), ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
  const list = readFavorites(); const idx = list.findIndex(it => it && it.id === id);
  if (idx === -1) return res.status(404).json({ error: 'not_found' });
  if (ownerId && normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
  if (req.body?.name !== undefined) list[idx].name = String(req.body.name).trim() || list[idx].name;
  if (req.body?.category !== undefined) list[idx].category = String(req.body.category).trim() || '장소';
  if (req.body?.memo !== undefined) list[idx].memo = String(req.body.memo).trim();
  list[idx].updatedAt = new Date().toISOString(); writeFavorites(list); res.json(list[idx]);
});
app.delete('/api/favorites/:id', (req, res) => {
  const id = String(req.params.id || ''), ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
  const list = readFavorites(); const idx = list.findIndex(it => it && it.id === id);
  if (idx === -1) return res.status(404).json({ error: 'not_found' });
  if (ownerId && normalizeId(list[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
  list.splice(idx, 1); writeFavorites(list); res.json({ ok: true });
});

const REST_JSON = path.join(DATA_DIR, 'restaurants.json');
if (!fs.existsSync(REST_JSON)) fs.writeFileSync(REST_JSON, '[]', 'utf8');
function readRestaurants(){ try { const d = safeParseJSON(fs.readFileSync(REST_JSON,'utf8')); return Array.isArray(d)?d:[]; } catch { return []; } }
function writeRestaurants(data){ writeFileAtomic(REST_JSON, JSON.stringify(data, null, 2)); }
app.get('/api/restaurants', (req, res) => {
  const dong = String(req.query.dong || '').trim(), ownerId = normalizeId(req.query.ownerId);
  let data = readRestaurants();
  if (dong) data = data.filter(d => d.dong === dong);
  if (ownerId) data = data.filter(d => normalizeId(d.ownerId) === ownerId || normalizeId(d.author) === ownerId);
  res.json(data);
});
app.post('/api/restaurants', (req, res) => {
  const { dong, name, ownerId, author, lat, lng, address, url, rating, memo } = req.body || {};
  const normOwner = normalizeId(ownerId); if (!dong || !name || !normOwner) return res.status(400).json({ error: 'bad' });
  const data = readRestaurants();
  const newItem = { id: Date.now().toString(), dong, name: String(name).trim(), ownerId: normOwner, author: normalizeId(author||normOwner), lat, lng, address, url, rating: Number(rating)||5, memo: String(memo||'').trim(), createdAt: new Date().toISOString() };
  data.push(newItem); writeRestaurants(data); res.json(newItem);
});
app.patch('/api/restaurants/:id', (req, res) => {
  const ownerId = normalizeId(req.body?.ownerId || req.query.ownerId);
  const data = readRestaurants(); const idx = data.findIndex(d => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'not_found' });
  if (ownerId && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
  if (req.body?.name !== undefined) data[idx].name = String(req.body.name).trim() || data[idx].name;
  if (req.body?.rating !== undefined) data[idx].rating = Math.min(5, Math.max(1, Number(req.body.rating)||5));
  if (req.body?.memo !== undefined) data[idx].memo = String(req.body.memo).trim();
  data[idx].updatedAt = new Date().toISOString(); writeRestaurants(data); res.json(data[idx]);
});
app.delete('/api/restaurants/:id', (req, res) => {
  const ownerId = normalizeId(req.query.ownerId || req.body?.ownerId);
  const data = readRestaurants(); const idx = data.findIndex(d => d.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'not_found' });
  if (ownerId && normalizeId(data[idx].ownerId) !== ownerId) return res.status(403).json({ error: 'forbidden' });
  data.splice(idx, 1); writeRestaurants(data); res.json({ ok: true });
});

const FB_JSON = path.join(DATA_DIR, 'feedback.json');
if (!fs.existsSync(FB_JSON)) fs.writeFileSync(FB_JSON, '[]', 'utf8');
const feedbackRateMap = new Map();
function readFeedback(){ try { const p = safeParseJSON(fs.readFileSync(FB_JSON,'utf8')); return Array.isArray(p)?p:[]; } catch { return []; } }
app.post('/api/feedback', async (req,res)=>{
  const author = String(req.body?.author||'익명').trim().slice(0,30) || '익명';
  const content = String(req.body?.content||'').trim();
  if(content.length < 5) return res.status(400).json({ error:'건의 내용은 5자 이상 입력하세요.' });
  const ip = (req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').toString().split(',')[0].trim();
  const rateKey = `${ip}|${normalizeId(author)}`;
  const prev = feedbackRateMap.get(rateKey); const now = Date.now();
  if(prev && now - prev.ts < 60000) return res.status(429).json({ error:'도배 방지를 위해 잠시 후 다시 등록해 주세요.' });
  const data = readFeedback();
  const item = { id: Date.now().toString()+'_'+Math.random().toString(36).slice(2,5), author, content, status:'접수', reply:'', date:new Date().toISOString() };
  data.push(item); writeFileAtomic(FB_JSON, JSON.stringify(data, null, 2));
  feedbackRateMap.set(rateKey, { ts: now, lastContent: content });
  res.json({ ok:true, item, mailSent:false });
});
app.get('/api/feedback', (req,res)=>{ if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'}); res.json(readFeedback()); });
app.patch('/api/feedback/:id', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'});
  const data = readFeedback(); const idx = data.findIndex(x=>x.id===req.params.id);
  if(idx===-1) return res.status(404).json({error:'not_found'});
  if(req.body?.status!==undefined) data[idx].status=String(req.body.status).trim();
  if(req.body?.reply!==undefined) data[idx].reply=String(req.body.reply).trim();
  data[idx].updatedAt=new Date().toISOString(); writeFileAtomic(FB_JSON, JSON.stringify(data,null,2)); res.json({ok:true,item:data[idx]});
});
app.delete('/api/feedback/:id', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({error:'forbidden'});
  const data = readFeedback(); const idx = data.findIndex(x=>x.id===req.params.id);
  if(idx===-1) return res.status(404).json({error:'not_found'});
  data.splice(idx,1); writeFileAtomic(FB_JSON, JSON.stringify(data,null,2)); res.json({ok:true});
});

/* -------------------- 관리자 공지사항 (v1.00 추가) -------------------- */
const NOTICE_JSON = path.join(DATA_DIR, 'notice.json');
const DEFAULT_NOTICE = {
  version: 'v1.00',
  enabled: true,
  title: '관할·주소 변동 참고 안내',
  body: '본 화면의 관할·주소·아파트 목록은 참고용이며, 행정구역 개편·신축/재개발·DB 누락 등 변동사항으로 인해 정확하지 않을 수 있습니다. 오류가 확인되면 건의 메뉴에 남겨 주세요.',
  updatedAt: new Date().toISOString()
};
if (!fs.existsSync(NOTICE_JSON)) writeFileAtomic(NOTICE_JSON, JSON.stringify(DEFAULT_NOTICE, null, 2));
function readNotice(){ try { return safeParseJSON(fs.readFileSync(NOTICE_JSON,'utf8')) || DEFAULT_NOTICE; } catch { return DEFAULT_NOTICE; } }
app.get('/api/notice', (req,res)=> res.json({ ok:true, version:'v1.10', notice:readNotice() }));
app.put('/api/notice', (req,res)=>{
  if(!isAdminAuthorized(req)) return res.status(403).json({ ok:false, error:'forbidden' });
  const cur = readNotice();
  const next = {
    version: 'v1.00',
    enabled: typeof req.body?.enabled==='boolean' ? req.body.enabled : cur.enabled,
    title: typeof req.body?.title==='string' && req.body.title.trim() ? req.body.title.trim().slice(0,140) : cur.title,
    body: typeof req.body?.body==='string' && req.body.body.trim() ? req.body.body.trim().slice(0,4000) : cur.body,
    updatedAt: new Date().toISOString()
  };
  writeFileAtomic(NOTICE_JSON, JSON.stringify(next,null,2));
  res.json({ ok:true, notice:next });
});

/* -------------------- Kakao REST 프록시 -------------------- */
const kakao = axios.create({ baseURL:'https://dapi.kakao.com', headers:{ Authorization:'KakaoAK '+REST_KEY }, timeout:8000 });
app.get('/api/health', (req,res)=>res.json({ok:true, version:'v1.10'}));
app.get('/api/version', (req,res)=>res.json({version:'v1.10', updatedAt:'2026-12-31'}));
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
app.get('/version', (req, res) => res.json({ version:'v1.10', lastUpdated, centers:CENTER_DB.length, official:OFFICIAL_CENTER_COUNT }));


/* -------------------- 관할 아파트 자동 갱신 & 캐시 (data/apartments) -------------------- */
const APT_DIR = path.join(DATA_DIR, 'apartments');
const APT_META_FILE = path.join(APT_DIR, 'meta.json');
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
      x: parseFloat(r.x ?? r.lng ?? r.lon),
      y: parseFloat(r.y ?? r.lat),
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
      x: NaN,
      y: NaN,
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
    if (!fs.existsSync(fp)) return res.json({ ok: true, source: 'none', count: 0, items: [] });
    const list = safeParseJSON(fs.readFileSync(fp, 'utf8'));
    if (!Array.isArray(list)) return res.json({ ok: true, source: 'none', count: 0, items: [] });
    const dongBase = dong.replace(/\d+동$/, '');
    const items = list.filter(it => {
      if (admCd && it.adm_cd) return String(it.adm_cd) === admCd;
      const addr = String((it.address_name || '') + ' ' + (it.road_address_name || '') + ' ' + (it.as2 || '') + ' ' + (it.as3 || '')).replace(/\s+/g, '');
      if (sigungu && !addr.includes(sigungu)) return false;
      if (dong) return addr.includes(dong) || (dongBase && addr.includes(dongBase));
      return true;
    });
    const meta = readAptMeta();
    return res.json({ ok: true, source: 'cache', updatedAt: meta.updatedAt || null, count: items.length, items });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message, items: [] });
  }
});

// 서버 기동 직후 만료 체크 + 12시간 주기 자동 갱신 스케줄러
setTimeout(() => { refreshApartments(false); }, 5000);
setInterval(() => { refreshApartments(false); }, 12 * 60 * 60 * 1000);


// 공식 행정동 폴리곤 영역(rect) 격자 분할 검색 + 폴리곤 내부 필터링 (법정동/행정동 불일치 & 45건 제한 해결)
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
    const targetFeat = admCd ? features.find(f => String(f.properties?.adm_cd || '').trim() === admCd) : null;

    // 2x2 격자로 분할해 카카오 키워드 검색의 45건 제한을 회피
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
          // 공식 GeoJSON 폴리곤이 있으면 폴리곤 내부 좌표만 정확히 남김
          if (targetFeat && !pointInGeoJsonGeometry(y, x, targetFeat.geometry)) continue;
          const cat = String(d.category_name || '');
          // 부동산/아파트 외 상가·부대시설 제외 (이름에 아파트/맨션/타운/캐슬/푸르지오/파크/자이/힐스테이트/센트리움 등 허용)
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
    return res.json({ ok: true, source: 'rect_polygon', count: collected.length, items: collected });
  } catch (e) {
    return res.status(e.response?.status || 500).json({ ok: false, error: e.message, items: [] });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('[OK] v1.00 on http://localhost:' + PORT);
});
