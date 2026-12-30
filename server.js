/* === server.js (v6.5.0, 2026-12-30) ===
   변경 사항:
   1) 하드코딩된 v6.4.2 HTML 문자열 제거
   2) public/index.html (v6.5.0) 및 public 폴더 정적 파일 직접 서빙하도록 수정
   3) 버전 표기 v6.4.2 -> v6.5.0 통일
*/

const express = require('express');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');

try { require('dotenv').config({ path: path.join(__dirname, '.env') }); } catch {}

const PORT     = process.env.PORT || 8888;
const REST_KEY = (process.env.KAKAO_REST_KEY || '0d96cf1c89e7c72de3728e28dd1a524c').trim();
const JS_KEY   = (process.env.KAKAO_JS_KEY || '2c9ce0d4d052c95ffb98b26ddc6c39ae').trim(); // public key ok

if (!REST_KEY) console.warn('[WARN] Missing KAKAO_REST_KEY in .env');

const app = express();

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

/* -------------------- (선택) 센터 DB 로컬/원격 캐시 -------------------- */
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
    try{ fs.writeFileSync(CACHE_JSON, JSON.stringify(data,null,2),'utf8'); }catch{}
    return {ok:true,count:data.length};
  }catch(e){ return {ok:false,error:e.message}; }
}

// 초기 로딩
loadCentersFromLocal();
(async()=>{ if(CENTER_DB.length===0 && CENTERS_SOURCE_URL){ await fetchCentersFromRemote(); }})();

// 핫리로드/주기동기
try{
  if(fs.existsSync(LOCAL_JSON)){
    fs.watchFile(LOCAL_JSON,{interval:1500},(cur,prev)=>{
      if(cur.mtimeMs!==prev.mtimeMs){ console.log('[i] centers_kr.json changed. Reloading...'); loadCentersFromLocal(); }
    });
  }
}catch(e){ console.log('[!] fs.watchFile fail:', e.message); }
if(CENTERS_SOURCE_URL && REFRESH_INTERVAL_MINUTES>0){
  setInterval(async()=>{ const r=await fetchCentersFromRemote(); if(!r.ok) console.log('[i] remote fetch failed:', r.error); }, REFRESH_INTERVAL_MINUTES*60*1000);
}

// admin + data
app.get('/admin/refresh-centers', async (req,res)=>{
  if(ADMIN_TOKEN && req.query.token!==ADMIN_TOKEN) return res.status(403).json({ok:false,error:'forbidden'});
  const r=await fetchCentersFromRemote();
  res.json({ok:r.ok, ...r, at:new Date().toISOString()});
});
app.get('/data/centers',(req,res)=>res.json(CENTER_DB));

/* -------------------- 로컬 행정동 경계 GeoJSON 오버라이드 -------------------- */
const GEOJSON_DIR = path.join(DATA_DIR, 'geojson');
const OVERRIDE_FILE = path.join(DATA_DIR, 'polygons_override.json');
fs.mkdirSync(GEOJSON_DIR, { recursive: true });

app.get('/api/geojson/:sido', (req, res) => {
  try {
    const sido = String(req.params.sido || '').trim();
    if (!sido) return res.status(400).json({ error: 'sido required' });

    const safeName = sido.replace(/[\\/:*?"<>|]/g, '');
    const localFile = path.join(GEOJSON_DIR, safeName + '.geojson');
    if (fs.existsSync(localFile)) {
      return res.json(safeParseJSON(fs.readFileSync(localFile, 'utf8')));
    }

    if (fs.existsSync(OVERRIDE_FILE)) {
      const ov = safeParseJSON(fs.readFileSync(OVERRIDE_FILE, 'utf8'));
      if (ov && ov[sido] && ov[sido].features) {
        return res.json(ov[sido]);
      }
    }

    return res.status(404).json({ error: 'local_override_not_found' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

/* -------------------- Kakao REST 프록시 -------------------- */
const kakao = axios.create({
  baseURL: 'https://dapi.kakao.com',
  headers: { Authorization: 'KakaoAK ' + REST_KEY },
  timeout: 8000
});

app.use(express.json());
app.get('/api/health', (req,res)=>res.json({ok:true}));
app.get('/api/version', (req,res)=>res.json({version:'v6.5.0',updatedAt:'2026-12-30'}));

const REST_JSON = path.join(DATA_DIR, 'restaurants.json');
if(!fs.existsSync(REST_JSON)) fs.writeFileSync(REST_JSON, '[]', 'utf8');
app.get('/api/restaurants', (req,res)=>{ try{ const dong=req.query.dong; const data=JSON.parse(fs.readFileSync(REST_JSON,'utf8')); res.json(dong?data.filter(d=>d.dong===dong):data); }catch(e){ res.status(500).json({error:e.message}); }});
app.post('/api/restaurants', (req,res)=>{ try{ const {dong,name,author,password,lat,lng,address,url,rating,memo}=req.body; if(!dong||!name||!password) return res.status(400).json({error:'bad'}); const data=JSON.parse(fs.readFileSync(REST_JSON,'utf8')); const newItem={id:Date.now().toString(),dong,name,author:author||'익명',password,lat,lng,address,url,rating,memo}; data.push(newItem); fs.writeFileSync(REST_JSON,JSON.stringify(data,null,2),'utf8'); res.json(newItem); }catch(e){ res.status(500).json({error:e.message}); }});
app.delete('/api/restaurants/:id', (req,res)=>{ try{ const {password} = req.body; const data=JSON.parse(fs.readFileSync(REST_JSON,'utf8')); const idx = data.findIndex(d=>d.id===req.params.id); if(idx===-1) return res.status(404).json({error:'not_found'}); if(data[idx].password!==password) return res.status(403).json({error:'wrong_password'}); data.splice(idx,1); fs.writeFileSync(REST_JSON,JSON.stringify(data,null,2),'utf8'); res.json({ok:true}); }catch(e){ res.status(500).json({error:e.message}); }});
app.delete('/api/restaurants/author/:author', (req,res)=>{ try{ const {password, dong} = req.body; const author = req.params.author; let data=JSON.parse(fs.readFileSync(REST_JSON,'utf8')); const hasAuth = data.some(d=>d.author===author && d.dong===dong && d.password===password); if(!hasAuth) return res.status(403).json({error:'wrong_password'}); data = data.filter(d=>!(d.author===author && d.dong===dong)); fs.writeFileSync(REST_JSON,JSON.stringify(data,null,2),'utf8'); res.json({ok:true}); }catch(e){ res.status(500).json({error:e.message}); }});

const FB_JSON = path.join(DATA_DIR, 'feedback.json');
if(!fs.existsSync(FB_JSON)) fs.writeFileSync(FB_JSON, '[]', 'utf8');
app.post('/api/feedback', (req,res)=>{ try{ const {author, content}=req.body; if(!content) return res.status(400).json({error:'bad'}); const data=JSON.parse(fs.readFileSync(FB_JSON,'utf8')); data.push({id:Date.now().toString(), author:author||'익명', content, date:new Date().toISOString()}); fs.writeFileSync(FB_JSON,JSON.stringify(data,null,2),'utf8'); res.json({ok:true}); }catch(e){ res.status(500).json({error:e.message}); }});
app.get('/api/feedback', (req,res)=>{ const secret = ADMIN_TOKEN || '1234'; if(req.query.token!==secret) return res.status(403).json({error:'forbidden'}); try{ res.json(JSON.parse(fs.readFileSync(FB_JSON,'utf8'))); }catch(e){ res.status(500).json({error:e.message}); }});

// /api/geocode?query=...
app.get('/api/geocode', async (req,res) => {
  try {
    const q = (req.query.query || '').toString().trim();
    if (!q) return res.status(400).json({ error: 'query required' });
    const {data} = await kakao.get('/v2/local/search/address.json', { params:{ query:q, analyze_type:'similar' }});
    const doc = data.documents?.[0];
    if (!doc) return res.status(404).json({ error:'not_found' });
    res.json({
      x:parseFloat(doc.x), y:parseFloat(doc.y),
      address_type:doc.address_type,
      address_name:doc.address?.address_name || '',
      road_address_name:doc.road_address?.address_name || ''
    });
  } catch(e) {
    const code = e.response?.status || 500;
    res.status(code).json({ error:'kakao_rest_error', status:code, detail:e.message });
  }
});

// /api/geocode-list?query=...
app.get('/api/geocode-list', async (req,res) => {
  try{
    const q=(req.query.query||'').toString().trim();
    if(!q) return res.status(400).json({error:'query required'});
    const {data}=await kakao.get('/v2/local/search/address.json',{params:{query:q, analyze_type:'similar'}});
    const docs=(data.documents||[]).slice(0,12).map(d=>({
      x:parseFloat(d.x), y:parseFloat(d.y),
      address_type:d.address_type,
      road_address_name:d.road_address?.address_name||'',
      address_name:d.address?.address_name||''
    }));
    if(!docs.length) return res.status(404).json([]);
    res.json(docs);
  }catch(e){
    const code=e.response?.status||500;
    res.status(code).json({error:'kakao_rest_error', status:code, detail:e.message});
  }
});

// /api/keyword?query=... (전화/URL 포함, all=true 시 여러 페이지 싹쓸이)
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
        out.push(...(data.documents||[]).map(d=>({ x:parseFloat(d.x), y:parseFloat(d.y), place_name:d.place_name, address_name:d.address_name||'', road_address_name:d.road_address_name||'', phone:d.phone||'', place_url:d.place_url||'' })));
        if(data.meta && data.meta.is_end) break;
      }
    }else{
      const {data}=await kakao.get('/v2/local/search/keyword.json',{params:{query:q,size}});
      out=(data.documents||[]).map(d=>({ x:parseFloat(d.x), y:parseFloat(d.y), place_name:d.place_name, address_name:d.address_name||'', road_address_name:d.road_address_name||'', phone:d.phone||'', place_url:d.place_url||'' }));
    }
    res.json(out);
  }catch(e){
    const code=e.response?.status||500;
    res.status(code).json({error:'kakao_rest_error', status:code, detail:e.message});
  }
});

// /api/keyword-near?query=&x=&y=&radius=&size=&category_group_code=
app.get('/api/keyword-near', async (req,res)=>{
  try{
    const q=(req.query.query||'').toString().trim();
    const x=parseFloat(req.query.x), y=parseFloat(req.query.y);
    let radius=parseInt(req.query.radius||'800',10);
    let size=parseInt(req.query.size||'5',10);
    let catCode=(req.query.category_group_code||'').toString().trim();

    if(!q || !isFinite(x) || !isFinite(y)) return res.status(400).json({error:'query,x,y required'});
    if(isNaN(radius)||radius<100) radius=800; if(radius>20000) radius=20000;
    if(isNaN(size)||size<1) size=5; if(size>15) size=15;

    let params = {query:q, x:x, y:y, radius:radius, sort:'distance', size:size};
    if(catCode) params.category_group_code = catCode;

    const {data}=await kakao.get('/v2/local/search/keyword.json',{params:params});
    const out=(data.documents||[]).map(d=>({
      x:parseFloat(d.x), y:parseFloat(d.y),
      place_name:d.place_name,
      category_name:d.category_name||'',
      category_group_code:d.category_group_code||'',
      address_name:d.address_name||'',
      road_address_name:d.road_address_name||'',
      distance: d.distance? parseInt(d.distance,10) : null,
      place_url:d.place_url||''
    }));
    res.json(out);
  }catch(e){
    const code=e.response?.status||500;
    res.status(code).json({error:'kakao_rest_error', status:code, detail:e.message});
  }
});

// /api/coord2region?x=lng&y=lat
app.get('/api/coord2region', async (req,res) => {
  try{
    const x=req.query.x, y=req.query.y;
    if(!x || !y) return res.status(400).json({error:'x,y required'});
    const {data}=await kakao.get('/v2/local/geo/coord2regioncode.json',{params:{x,y,input_coord:'WGS84'}});
    const h=data.documents?.find(d=>d.region_type==='H') || data.documents?.[0] || null;
    if(!h) return res.status(404).json({error:'not_found'});
    res.json(h);
  }catch(e){
    const code=e.response?.status||500;
    res.status(code).json({error:'kakao_rest_error', status:code, detail:e.message});
  }
});

// /api/nearest-center?lat=&lng=
app.get('/api/nearest-center', async (req,res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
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
      const {data}=await kakao.get('/v2/local/search/keyword.json',{
        params:{ query:'행정복지센터', x:lng, y:lat, radius:20000, sort:'distance' }
      });
      const d0=(data.documents||[])[0];
      if(!d0) return res.status(404).json({error:'not_found'});
      return res.json({
        name: d0.place_name,
        addr: d0.address_name,
        road: d0.road_address_name||'',
        lat: parseFloat(d0.y),
        lng: parseFloat(d0.x),
        distance: parseInt(d0.distance||'0',10),
        kakao_url: d0.place_url || ''
      });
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
  } catch (e) {
    const code = e.response?.status || 500;
    res.status(code).json({ error:'nearest_failed', status:code, detail:e.message });
  }
});

/* -------------------- 정적 파일 및 public/index.html 서빙 -------------------- */
const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');

app.use(express.static(PUBLIC_DIR));

app.get('/', (req, res) => {
  res.set('content-type', 'text/html; charset=utf-8');
  if (!fs.existsSync(INDEX_HTML)) {
    return res.status(500).send('public/index.html 파일을 찾을 수 없습니다.');
  }
  return res.sendFile(INDEX_HTML);
});

app.get('/version', (req, res) => res.json({
  version: 'v6.5.0',
  lastUpdated,
  centers: CENTER_DB.length,
  official: OFFICIAL_CENTER_COUNT
}));

app.listen(PORT, '0.0.0.0', () => {
  console.log('[OK] v6.5.0 on http://localhost:' + PORT);
  console.log('[*] REST KEY:', (REST_KEY ? 'OK(loaded)' : 'MISSING'),
              '| centers:', CENTER_DB.length);
});
