<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>전국 관할 행정복지센터 · v6.6.0</title>
<link rel="preconnect" href="https://dapi.kakao.com" crossorigin>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>
:root{
  --bg:#0f172a;
  --bg-soft:#1e293b;
  --fg:#f8fafc;
  --line:#334155;
  --accent:#2563eb;
  --accent-hover:#1d4ed8;
  --panel:#ffffff;
  --text:#0f172a;
  --muted:#64748b;
  --border:#e2e8f0;
  --surface:#f8fafc;
  --shadow:0 12px 32px rgba(15,23,42,.16);
  --shadow-lg:0 24px 64px rgba(15,23,42,.24);
}
*{box-sizing:border-box}
html,body{
  height:100%;margin:0;overflow:hidden;
  font-family:'Pretendard Variable',Pretendard,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans KR','Malgun Gothic',sans-serif;
  letter-spacing:-0.015em;-webkit-font-smoothing:antialiased;
}
body{display:grid;grid-template-rows:auto 1fr;background:#f1f5f9;color:var(--fg)}

/* 심플 1줄 상단 바 */
.top{
  padding:8px 14px;
  padding-left:max(14px,env(safe-area-inset-left));
  padding-right:max(14px,env(safe-area-inset-right));
  background:var(--bg);
  border-bottom:1px solid rgba(255,255,255,.08);
  display:flex;align-items:center;gap:8px;flex-wrap:nowrap;
  z-index:2000;
}
input,button,select,textarea{font-family:inherit;font-size:13px;letter-spacing:-0.01em}
.top input[type="text"]{
  flex:1 1 auto;min-width:120px;height:36px;border-radius:9px;
  border:1px solid var(--line);padding:0 12px;
  background:var(--bg-soft);color:#f8fafc;outline:none;
}
.top input[type="text"]:focus{border-color:#60a5fa;box-shadow:0 0 0 2px rgba(59,130,246,.25)}
.top input::placeholder{color:#94a3b8}

.btn{
  height:36px;padding:0 11px;border-radius:9px;
  border:1px solid var(--line);background:#1e293b;color:#f1f5f9;
  font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;
}
.btn:hover{background:#293548}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.primary:hover{background:var(--accent-hover)}
.btn.sm{height:30px;padding:0 10px;font-size:12px;border-radius:8px}
.btn.ghost{background:transparent;border-color:rgba(255,255,255,.16);color:#e2e8f0}
.btn.ghost:hover{background:rgba(255,255,255,.08)}

/* 지도 위 주소 요약 뱃지 */
#searchEcho{
  position:absolute;left:14px;bottom:14px;z-index:900;
  display:none;gap:6px;align-items:center;flex-wrap:wrap;max-width:calc(100vw - 120px);
}
.badge{
  display:inline-flex;gap:5px;align-items:center;
  background:rgba(15,23,42,.86);backdrop-filter:blur(4px);
  border:1px solid rgba(255,255,255,.15);
  padding:5px 10px;border-radius:999px;font-size:12px;color:#e2e8f0;
}
.badge .cap{font-size:10px;font-weight:700;color:#93c5fd}

.dropdown-wrap{position:relative;display:inline-block}
.dropdown-menu{
  display:none;position:absolute;right:0;top:42px;
  background:#fff;color:var(--text);border:1px solid var(--border);
  border-radius:14px;box-shadow:var(--shadow-lg);
  min-width:260px;max-width:92vw;z-index:2200;overflow:hidden;
}
.dm-header{
  display:flex;align-items:center;justify-content:space-between;
  padding:10px 12px;background:var(--surface);border-bottom:1px solid var(--border);gap:6px;
}
.dm-title{font-size:13px;font-weight:700;color:var(--text)}
.dm-sub{font-size:11px;color:var(--muted)}
.dm-body{max-height:52vh;overflow-y:auto;padding:6px}
.dm-item{
  padding:9px 11px;border-radius:8px;cursor:pointer;font-size:13px;font-weight:500;color:var(--text);
  display:flex;align-items:center;justify-content:space-between;gap:8px;
}
.dm-item:hover{background:#f1f5f9}
.dm-sep{height:1px;background:#e2e8f0;margin:4px 6px}

.fav-row{
  display:flex;align-items:flex-start;gap:8px;padding:8px 9px;border-radius:9px;border:1px solid transparent;
}
.fav-row:hover{background:#f8fafc;border-color:#e2e8f0}
.fav-row input[type="checkbox"]{margin-top:3px;width:15px;height:15px;accent-color:var(--accent);cursor:pointer;flex:0 0 auto}
.fav-info{flex:1;min-width:0;cursor:pointer}
.fav-name{font-size:13px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.fav-tag{font-size:10px;font-weight:700;padding:2px 6px;border-radius:6px;background:#eff6ff;color:#1d4ed8}
.fav-addr{font-size:11px;color:var(--muted);margin-top:2px;line-height:1.35}
.fav-memo{font-size:11px;color:#334155;background:#f1f5f9;padding:4px 7px;border-radius:6px;margin-top:4px}
.fav-del{background:transparent;border:0;color:#94a3b8;font-size:16px;padding:2px 5px;border-radius:6px;cursor:pointer}
.fav-del:hover{color:#ef4444;background:#fef2f2}
.fav-empty{padding:20px 12px;text-align:center;color:var(--muted);font-size:12px;line-height:1.6}

#wrap{position:relative;height:100%;display:none;min-height:0}
#map{position:absolute;inset:0;width:100%;height:100%}

.panel{
  position:absolute;right:14px;top:14px;z-index:1000;
  background:var(--panel);color:var(--text);border:1px solid var(--border);
  border-radius:16px;width:min(340px, calc(100vw - 28px));max-height:calc(100% - 28px);
  overflow:auto;box-shadow:var(--shadow);
}
.panel .phdr{display:flex;align-items:center;justify-content:space-between;padding:11px 13px;border-bottom:1px solid var(--border);gap:8px}
.panel .phdr b{font-size:14px;font-weight:700}
.panel .phdr button{height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:12px;font-weight:600;cursor:pointer}
.panel .pbody{padding:13px;display:block}
.panel.collapsed .pbody{display:none}
.muted{color:var(--muted);font-size:12px}
.metric{display:flex;gap:12px;margin-top:10px;font-size:13px;color:#334155;background:var(--surface);padding:8px 10px;border-radius:10px;border:1px solid var(--border)}

#srchPanel{
  position:absolute;left:14px;top:58px;z-index:2100;background:#fff;border:1px solid var(--border);
  border-radius:14px;box-shadow:var(--shadow-lg);width:min(480px, calc(100vw - 28px));
  display:none;max-height:58vh;overflow:auto;color:var(--text);
}
.sitem{display:flex;gap:10px;padding:11px 13px;border-bottom:1px solid #f1f5f9;cursor:pointer}
.sitem:last-child{border-bottom:0}
.sitem:hover{background:#f8fafc}
.sname{font-weight:700;font-size:14px;color:var(--text)}
.saddr{font-size:12px;color:var(--muted);margin-top:2px}
.sdist{margin-left:auto;font-size:12px;font-weight:600;color:#475569;white-space:nowrap}

.dong-label{
  background:rgba(255,255,255,.86);border:1px solid rgba(203,213,225,.9);
  border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;color:var(--text);
  box-shadow:0 4px 14px rgba(15,23,42,.12);cursor:pointer;backdrop-filter:blur(4px);
}
.fav-pin{
  display:inline-flex;align-items:center;gap:5px;background:#fff;border:2px solid #2563eb;
  border-radius:999px;padding:4px 10px;box-shadow:0 8px 20px rgba(37,99,235,.22);
  font-size:12px;font-weight:700;color:#0f172a;white-space:nowrap;cursor:pointer;
}
.fav-pin .dot{width:8px;height:8px;border-radius:999px;background:#2563eb}

.iconbtn{
  display:inline-flex;align-items:center;justify-content:center;gap:5px;
  height:33px;padding:0 10px;border:1px solid var(--border);background:#fff;
  border-radius:9px;box-shadow:0 2px 5px rgba(15,23,42,.04);
  font-size:12px;font-weight:600;color:#0f172a;cursor:pointer;text-decoration:none;
}
.iconbtn:hover{background:#f8fafc;border-color:#cbd5e1}
.iconbtn .ico{width:17px;height:17px;display:inline-block;flex:0 0 auto}
.ico-kakao{background:#FEE500;border-radius:4px;position:relative}
.ico-kakao::after{content:"K";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;color:#191919;font-size:10px}
.ico-naver{background:#03C75A;border-radius:4px;position:relative}
.ico-naver::after{content:"N";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:10px}
.iconbtn.kakao-route{background:#FEE500;border-color:#f5d500;color:#191919;font-weight:700}
.iconbtn.naver-route{background:#03C75A;border-color:#02b351;color:#fff;font-weight:700}

.toast{
  position:fixed;left:16px;bottom:16px;z-index:5000;background:#0f172a;color:#f8fafc;
  padding:10px 15px;border-radius:11px;box-shadow:var(--shadow-lg);font-size:13px;display:none;max-width:80vw;
}
.toast.show{display:block}

/* 첫 접속 / 간편 로그인 화면 */
#welcome{display:flex;align-items:center;justify-content:center;padding:24px 16px;overflow-y:auto;height:100%}
.wcard{
  width:min(460px, 100%);background:#fff;color:var(--text);
  border:1px solid var(--border);border-radius:20px;box-shadow:var(--shadow);padding:26px;
}
.wcard h2{margin:0 0 6px;font-size:20px;font-weight:800}
.wcard .sub{font-size:13px;color:var(--muted);line-height:1.55;margin-bottom:16px}
.wcard .field{margin-bottom:10px}
.wcard .field label{display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:4px}
.wcard .field input{
  width:100%;height:40px;padding:0 12px;border-radius:10px;
  border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;outline:none;
}
.wcard .field input:focus{border-color:var(--accent);background:#fff;box-shadow:0 0 0 3px rgba(37,99,235,.15)}
.wcard .hint{font-size:11px;color:#64748b;background:#f1f5f9;padding:8px 10px;border-radius:8px;margin:10px 0 16px;line-height:1.45}

/* 모달 */
.modal-mask{display:none;position:fixed;inset:0;background:rgba(15,23,42,.5);backdrop-filter:blur(2px);z-index:4000}
.modal{
  display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);
  width:min(440px, 92vw);max-height:84vh;overflow-y:auto;background:#fff;color:var(--text);
  border-radius:18px;box-shadow:var(--shadow-lg);z-index:4001;padding:20px;
}
.modal.wide{width:min(640px, 92vw)}
.modal h3{margin:0 0 12px;font-size:17px;font-weight:800;display:flex;align-items:center;justify-content:space-between}
.modal input,.modal select,.modal textarea{width:100%;height:38px;padding:0 12px;background:#f8fafc;color:#0f172a;border:1px solid #cbd5e1;border-radius:10px;outline:none}
.modal textarea{height:92px;padding:10px 12px;resize:vertical}
.modal .field{margin-bottom:10px}
.modal .field label{display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:4px}
.modal .close-x{background:transparent;border:0;font-size:22px;color:#64748b;cursor:pointer;padding:2px 6px}
.modal .mbtn{height:36px;padding:0 13px;border-radius:9px;border:1px solid #cbd5e1;background:#f1f5f9;color:#0f172a;font-weight:700;cursor:pointer}
.modal .mbtn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.search-list{margin-top:8px;border:1px solid var(--border);border-radius:10px;max-height:190px;overflow-y:auto;display:none}
.search-list .sl-item{padding:9px 12px;border-bottom:1px solid #f1f5f9;cursor:pointer}
.search-list .sl-item:hover{background:#eff6ff}
.search-list .sl-name{font-size:13px;font-weight:700}
.search-list .sl-addr{font-size:11px;color:var(--muted);margin-top:2px}

@media (max-width:768px){
  .btn .lbl-hide{display:none}
  .panel{width:calc(100vw - 24px);right:12px;max-height:46vh}
}
</style>
<script defer src="https://dapi.kakao.com/v2/maps/sdk.js?appkey=__KAKAO_JS_KEY__&libraries=services&autoload=false"></script>
</head>
<body>
  <!-- 심플 1줄 상단 네이비 바 -->
  <div class="top">
    <input id="addr" type="text" placeholder="주소 또는 건물명 검색 (예: 대구시청, 동구 아양로 207)">
    <button id="search" class="btn primary">검색</button>
    <button id="btnMyLoc" class="btn" title="현재위치">내 위치</button>

    <span class="dropdown-wrap" id="favWrap">
      <button id="favBtn" class="btn" style="background:#1e3a8a;border-color:#2563eb">★ <span class="lbl-hide">즐겨찾기</span> <span id="favCountBadge"></span></button>
      <div id="favMenu" class="dropdown-menu" style="min-width:340px">
        <div class="dm-header">
          <div>
            <div class="dm-title">내 즐겨찾기</div>
            <div class="dm-sub" id="favScopeLabel">로그인 필요</div>
          </div>
          <div style="display:flex;gap:5px">
            <button id="favCsvBtn" class="btn sm" style="background:#fff;color:#1e3a8a;border-color:#bfdbfe">CSV</button>
            <button id="openFavAddBtn" class="btn primary sm">+ 추가</button>
          </div>
        </div>
        <div class="dm-body" id="favList">
          <div class="fav-empty">등록된 즐겨찾기가 없습니다.</div>
        </div>
      </div>
    </span>

    <button id="userBtn" class="btn ghost sm" title="계정 전환/로그아웃">계정</button>

    <span class="dropdown-wrap" id="moreWrap">
      <button id="moreBtn" class="btn ghost" title="더보기" style="padding:0 10px">⋮</button>
      <div id="moreMenu" class="dropdown-menu" style="min-width:220px">
        <div class="dm-body">
          <div class="dm-item" id="moreVoice">음성 검색</div>
          <div class="dm-item" id="moreAddrToCenter">검색위치 → 관할센터 경로</div>
          <div class="dm-item" id="moreToInputAddr">내 위치 → 검색주소</div>
          <div class="dm-item" id="moreToInputCenter">내 위치 → 관할센터</div>
          <div class="dm-item" id="moreToNearest">내 위치 → 가까운 센터</div>
          <div class="dm-sep"></div>
          <label class="dm-item" style="cursor:pointer">
            <span>행정동 라벨 표시</span>
            <input type="checkbox" id="toggleLabels" style="accent-color:#2563eb;width:15px;height:15px">
          </label>
          <div class="dm-sep"></div>
          <div class="dm-item" id="resetView">화면 초기화</div>
          <div class="dm-item" id="feedbackBtn">건의 및 제보</div>
          <div class="dm-item" id="aboutBtn">안내 · 데이터 출처</div>
        </div>
      </div>
    </span>
  </div>

  <!-- 간편 아이디/비밀번호 접속 화면 -->
  <div id="welcome">
    <div class="wcard">
      <h2>관할 행정복지센터 찾기</h2>
      <div class="sub">개인정보 없이 <b>임의의 아이디와 비밀번호</b>만으로 나만의 즐겨찾기와 맛집을 관리할 수 있습니다.</div>
      <div class="field">
        <label>아이디 (닉네임)</label>
        <input id="loginId" type="text" placeholder="예) hong123" autocomplete="username">
      </div>
      <div class="field">
        <label>비밀번호</label>
        <input id="loginPw" type="password" placeholder="비밀번호 입력" autocomplete="current-password">
      </div>
      <div class="hint">처음 쓰는 아이디는 바로 생성되며, 기존 아이디는 비밀번호가 맞을 때만 접속됩니다. 개인정보를 받지 않으므로 비밀번호 분실 시 복구할 수 없습니다.</div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button id="guestStartBtn" class="btn ghost" style="color:#475569;border-color:#cbd5e1">아이디 없이 둘러보기</button>
        <button id="loginStartBtn" class="btn primary" style="padding:0 18px">시작하기</button>
      </div>
    </div>
  </div>

  <div id="srchPanel"></div>

  <div id="wrap">
    <div id="map"></div>
    <div id="searchEcho">
      <span class="badge"><span class="cap">도로명</span> <span id="echoRoad">-</span></span>
      <span class="badge"><span class="cap">지번</span> <span id="echoJibun">-</span></span>
    </div>
    <div class="panel" id="info" style="display:none">
      <div class="phdr">
        <b id="infoTitle">정보</b>
        <button id="infoToggle">접기</button>
      </div>
      <div class="pbody" id="infoBody"></div>
    </div>
  </div>

  <div class="toast" id="toast"></div>

  <!-- 즐겨찾기 추가 모달 -->
  <div id="favModalMask" class="modal-mask"></div>
  <div id="favModal" class="modal">
    <h3><span>즐겨찾기 등록</span><button id="favModalClose" class="close-x">×</button></h3>
    <div class="field">
      <label>1. 기관/장소 검색 (카카오)</label>
      <div style="display:flex;gap:6px">
        <input id="favSearchInput" type="text" placeholder="예) 대구동구청, 대구지방법원">
        <button id="favSearchBtn" class="mbtn primary" style="white-space:nowrap">검색</button>
      </div>
      <div id="favSearchResults" class="search-list"></div>
    </div>
    <div id="favFormStep" style="display:none;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:8px">
      <div id="favSelectedSummary" style="background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;padding:9px 12px;border-radius:10px;font-size:13px;font-weight:700;margin-bottom:10px"></div>
      <div class="field">
        <label>분류 (선택)</label>
        <input id="favCategory" type="text" placeholder="예) 구청, 법원, 세무서, 카페">
      </div>
      <div class="field">
        <label>메모 (선택)</label>
        <input id="favMemo" type="text" placeholder="예) 민원실 1층, 주차 1시간 무료">
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button id="favCancelBtn" class="mbtn">취소</button>
        <button id="favSaveBtn" class="mbtn primary">저장</button>
      </div>
    </div>
  </div>

  <!-- 맛집 모달 -->
  <div id="restModalMask" class="modal-mask"></div>
  <div id="restModal" class="modal">
    <h3><span>내 맛집 추가</span><button id="restCloseBtn1" class="close-x">×</button></h3>
    <div id="restStep1">
      <div style="display:flex;gap:6px">
        <input id="restSearchInput" placeholder="식당 이름 검색">
        <button id="restSearchBtn" class="mbtn primary" style="white-space:nowrap">검색</button>
      </div>
      <div id="restSearchResults" class="search-list"></div>
    </div>
    <div id="restStep2" style="display:none;margin-top:12px">
      <div id="restSelectedInfo" style="font-weight:700;margin-bottom:8px;font-size:14px;color:#2563eb"></div>
      <div class="field">
        <select id="restRating">
          <option value="5">5점 · 아주 맛있음</option>
          <option value="4">4점 · 맛있음</option>
          <option value="3">3점 · 보통</option>
          <option value="2">2점 · 별로</option>
          <option value="1">1점 · 최악</option>
        </select>
      </div>
      <div class="field"><input id="restMemo" placeholder="간략한 메모 (예: 가성비 좋음)"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px">
        <button id="restCancelBtn" class="mbtn">다시 검색</button>
        <button id="restSubmitBtn" class="mbtn primary">등록 완료</button>
      </div>
    </div>
  </div>

  <!-- 건의 모달 -->
  <div id="fbModalMask" class="modal-mask"></div>
  <div id="fbModal" class="modal">
    <h3><span>건의 및 제보</span><button id="fbCloseBtn" class="close-x">×</button></h3>
    <div class="field"><input id="fbAuthor" placeholder="작성자 (선택)"></div>
    <div class="field"><textarea id="fbContent" placeholder="개선 사항이나 오류를 적어주세요."></textarea></div>
    <div style="display:flex;justify-content:space-between;align-items:center">
      <span id="fbAdminLink" style="font-size:11px;color:#94a3b8;cursor:pointer">관리자</span>
      <button id="fbSubmitBtn" class="mbtn primary">보내기</button>
    </div>
    <div id="fbAdminView" style="display:none;max-height:240px;overflow-y:auto;border-top:1px solid #e2e8f0;padding-top:10px;margin-top:10px;font-size:12px"></div>
  </div>

  <!-- 안내 모달 -->
  <div id="aboutMask" class="modal-mask"></div>
  <div id="about" class="modal wide">
    <h3><span>안내 · 데이터 출처</span><button id="aboutClose" class="close-x">×</button></h3>
    <ul style="line-height:1.7;margin:0;padding-left:18px;font-size:14px;color:#334155">
      <li><b>주소/좌표</b>: 카카오 로컬 API</li>
      <li><b>행정동 경계</b>: 공개 GeoJSON (전국)</li>
      <li><b>길찾기</b>: 카카오맵·네이버지도 모두 출발지와 목적지가 자동 지정되어 열립니다.</li>
      <li><b>개인화</b>: 아이디별 즐겨찾기와 맛집이 분리 저장되며 CSV로 내려받을 수 있습니다.</li>
    </ul>
  </div>

<script>
(function(){
  const toastEl = document.getElementById('toast');
  function toast(msg, sec){
    toastEl.textContent = msg;
    toastEl.className = 'toast show';
    setTimeout(()=>{ toastEl.className = 'toast'; }, (sec || 2.2) * 1000);
  }
  function escHtml(s){
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function normalizeRoad(s){
    if(!s) return s;
    s = s.replace(/(로)\s+(\d+)(\s*길)/g, '$1$2$3');
    s = s.replace(/(로)\s+(\d+)\s*$/g, '$1$2');
    return s.replace(/\s+/g, ' ').trim();
  }
  function kmDist(a, b){ return Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 88); }

  // 계정 상태
  let currentUser = localStorage.getItem('dc_user') || '';

  // 지도 상태
  let map = null, boundsAll = null;
  let polygons = {}, polygonMeta = {}, selectedDong = null, labelOverlays = {};
  let currentArea = { sido:'', sigungu:'', dong:'' };
  let routeLineCar = null, routeLineWalk = null, routeOverlay = null;
  let startOverlay = null, centerOverlay = null, myLocOverlay = null, hoverOverlay = null;
  let lastSearch = null, lastSearchLabel = null, lastCenter = null, mapShown = false;
  let routeSeq = 0, hoverSeq = 0;

  let favItems = [], checkedFavIds = new Set(), favOverlays = {}, selectedFavDraft = null;

  const BASE_PALETTE = [
    {fill:'#93c5fd', stroke:'#60a5fa', family:'blue'},
    {fill:'#a5b4fc', stroke:'#818cf8', family:'indigo'},
    {fill:'#c4b5fd', stroke:'#a78bfa', family:'violet'},
    {fill:'#f9a8d4', stroke:'#f472b6', family:'pink'},
    {fill:'#fecaca', stroke:'#fda4af', family:'rose'},
    {fill:'#fdba74', stroke:'#fb923c', family:'orange'},
    {fill:'#fde68a', stroke:'#fbbf24', family:'amber'},
    {fill:'#a7f3d0', stroke:'#34d399', family:'emerald'},
    {fill:'#99f6e4', stroke:'#2dd4bf', family:'teal'},
    {fill:'#7dd3fc', stroke:'#38bdf8', family:'sky'},
    {fill:'#fca5a5', stroke:'#f87171', family:'red'},
    {fill:'#86efac', stroke:'#22c55e', family:'green'}
  ];

  const shortCenterLabel = (name) => String(name || '').replace(/\s*행정복지센터/g, '');
  function sanitizePlaceName(name, fallback){
    return encodeURIComponent(String(name || fallback || '위치').replace(/[,/]/g, ' ').trim() || fallback || '위치');
  }

  /* -------------------- 카카오 & 네이버 출발지/목적지 자동 길찾기 URL -------------------- */
  function kakaoRouteURL(mode, start, dest, sLabel, dLabel){
    const isMob = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const byMap = { transit:'PUBLICTRANSIT', walk:'FOOT', car:'CAR' };
    const by = byMap[mode] || 'CAR';
    if(start && isFinite(start.lat) && isFinite(start.lng) && dest && isFinite(dest.lat) && isFinite(dest.lng)){
      if(isMob) return `kakaomap://route?sp=${start.lat},${start.lng}&ep=${dest.lat},${dest.lng}&by=${by}`;
      return `https://map.kakao.com/link/from/${sanitizePlaceName(sLabel,'출발지')},${start.lat},${start.lng}/to/${sanitizePlaceName(dLabel,'도착지')},${dest.lat},${dest.lng}`;
    }
    if(dest && isFinite(dest.lat) && isFinite(dest.lng)){
      return `https://map.kakao.com/link/to/${sanitizePlaceName(dLabel,'도착지')},${dest.lat},${dest.lng}`;
    }
    return `https://map.kakao.com/link/search/${encodeURIComponent(dLabel || '')}`;
  }

  function naverRouteURL(mode, start, dest, sLabel, dLabel){
    const isMob = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const sName = sanitizePlaceName(sLabel, '출발지');
    const dName = sanitizePlaceName(dLabel, '도착지');
    if(start && isFinite(start.lat) && isFinite(start.lng) && dest && isFinite(dest.lat) && isFinite(dest.lng)){
      if(isMob){
        const t = mode === 'transit' ? 'public' : (mode === 'walk' ? 'walk' : 'car');
        return `nmap://route/${t}?slat=${start.lat}&slng=${start.lng}&sname=${sName}&dlat=${dest.lat}&dlng=${dest.lng}&dname=${dName}&appname=dong-center`;
      }
      const w = mode === 'transit' ? 'transit' : (mode === 'walk' ? 'walk' : 'car');
      return `https://map.naver.com/p/directions/${start.lng},${start.lat},${sName},,/${dest.lng},${dest.lat},${dName},,/-/${w}`;
    }
    if(dest && isFinite(dest.lat) && isFinite(dest.lng)){
      if(isMob) return `nmap://place?lat=${dest.lat}&lng=${dest.lng}&name=${dName}&appname=dong-center`;
      return `https://map.naver.com/p/search/${dName}`;
    }
    return `https://map.naver.com/p/search/${encodeURIComponent(dLabel || '')}`;
  }

  function closeHover(){
    hoverSeq++;
    if(hoverOverlay){ try{ hoverOverlay.setMap(null); }catch{} hoverOverlay = null; }
  }

  function updateUserUI(){
    const ub = document.getElementById('userBtn');
    if(ub) ub.textContent = currentUser ? `${currentUser} (전환)` : '로그인';
    const lbl = document.getElementById('favScopeLabel');
    if(lbl) lbl.textContent = currentUser ? `${currentUser}님 전용` : '로그인 필요';
  }

  async function restGeocode(q){
    try{
      const r = await fetch('/api/geocode?query=' + encodeURIComponent(q));
      if(r.ok){ const j = await r.json(); return { lat:j.y, lng:j.x, road:j.road_address_name||'', jibun:j.address_name||'' }; }
    }catch{} return null;
  }
  async function restGeocodeList(q){
    try{ const r = await fetch('/api/geocode-list?query=' + encodeURIComponent(q)); return r.ok ? await r.json() : []; }catch{ return []; }
  }
  async function restKeyword(q, size){
    try{ const r = await fetch('/api/keyword?query=' + encodeURIComponent(q) + '&size=' + (size || 12)); return r.ok ? await r.json() : []; }catch{ return []; }
  }
  async function restCoord2Region(lat, lng){
    try{ const r = await fetch('/api/coord2region?x=' + lng + '&y=' + lat); return r.ok ? await r.json() : null; }catch{ return null; }
  }
  async function getMyLocation(ms){
    const timeout = ms || 6000;
    if(!('geolocation' in navigator)) throw new Error('위치 미지원 브라우저');
    return await new Promise((resolve, reject)=>{
      let done = false;
      const tid = setTimeout(()=>{ if(!done){ done=true; reject(new Error('위치 응답 지연')); } }, timeout);
      navigator.geolocation.getCurrentPosition(
        pos=>{ if(!done){ done=true; clearTimeout(tid); resolve({ lat:pos.coords.latitude, lng:pos.coords.longitude }); } },
        err=>{ if(!done){ done=true; clearTimeout(tid); reject(err); } },
        { enableHighAccuracy:false, maximumAge:45000, timeout }
      );
    });
  }

  function revealMap(){
    if(mapShown) return;
    document.getElementById('wrap').style.display = 'block';
    document.getElementById('welcome').style.display = 'none';
    mapShown = true;
    setTimeout(()=>{ try{ map && map.relayout(); }catch{} }, 60);
  }

  /* -------------------- 즐겨찾기 (개인 전용 + CSV 다운로드) -------------------- */
  function clearFavOverlays(){
    Object.values(favOverlays).forEach(o=>{ try{ o.setMap(null); }catch{} });
    favOverlays = {};
  }

  async function loadFavorites(){
    if(!currentUser){
      favItems = [];
      document.getElementById('favCountBadge').textContent = '';
      renderFavList();
      clearFavOverlays();
      return;
    }
    try{
      const r = await fetch('/api/favorites?ownerId=' + encodeURIComponent(currentUser));
      if(!r.ok) return;
      favItems = await r.json();
      document.getElementById('favCountBadge').textContent = favItems.length ? `(${favItems.length})` : '';
      renderFavList();
      syncFavOverlays();
    }catch{}
  }

  function renderFavList(){
    const box = document.getElementById('favList');
    if(!currentUser){
      box.innerHTML = '<div class="fav-empty">개인 즐겨찾기를 쓰려면 우측 상단 <b>로그인</b>으로 아이디를 입력하세요.</div>';
      return;
    }
    if(!favItems.length){
      box.innerHTML = '<div class="fav-empty">등록된 즐겨찾기가 없습니다.<br>상단 <b>+ 추가</b>로 장소를 등록해 두세요.</div>';
      return;
    }
    box.innerHTML = favItems.map(it=>{
      const checked = checkedFavIds.has(it.id) ? 'checked' : '';
      return `<div class="fav-row" data-id="${escHtml(it.id)}">
        <input type="checkbox" class="fav-chk" data-id="${escHtml(it.id)}" ${checked}>
        <div class="fav-info" data-id="${escHtml(it.id)}">
          <div class="fav-name">${escHtml(it.name)}<span class="fav-tag">${escHtml(it.category || '장소')}</span></div>
          <div class="fav-addr">${escHtml(it.road_address || it.address || '')}</div>
          ${it.memo ? `<div class="fav-memo">${escHtml(it.memo)}</div>` : ''}
        </div>
        <button class="fav-del" data-id="${escHtml(it.id)}" title="삭제">×</button>
      </div>`;
    }).join('');

    box.querySelectorAll('.fav-chk').forEach(chk=>{
      chk.addEventListener('change', ()=>{
        const id = chk.dataset.id;
        const item = favItems.find(x=>x.id===id);
        if(!item) return;
        if(chk.checked){
          checkedFavIds.add(id); revealMap(); showFavOverlay(item); showFavCard(item);
          if(map) map.panTo(new kakao.maps.LatLng(item.lat, item.lng));
        } else {
          checkedFavIds.delete(id);
          if(favOverlays[id]){ favOverlays[id].setMap(null); delete favOverlays[id]; }
        }
      });
    });
    box.querySelectorAll('.fav-info').forEach(el=>{
      el.addEventListener('click', ()=>{
        const id = el.dataset.id;
        const item = favItems.find(x=>x.id===id);
        if(!item) return;
        checkedFavIds.add(id);
        const chk = box.querySelector(`.fav-chk[data-id="${id}"]`);
        if(chk) chk.checked = true;
        revealMap(); showFavOverlay(item); showFavCard(item);
        if(map) map.panTo(new kakao.maps.LatLng(item.lat, item.lng));
      });
    });
    box.querySelectorAll('.fav-del').forEach(btn=>{
      btn.addEventListener('click', async e=>{
        e.stopPropagation();
        if(!confirm('삭제할까요?')) return;
        const r = await fetch(`/api/favorites/${encodeURIComponent(btn.dataset.id)}?ownerId=${encodeURIComponent(currentUser)}`, { method:'DELETE' });
        if(r.ok){
          checkedFavIds.delete(btn.dataset.id);
          if(favOverlays[btn.dataset.id]){ favOverlays[btn.dataset.id].setMap(null); delete favOverlays[btn.dataset.id]; }
          await loadFavorites(); toast('삭제되었습니다.');
        }
      });
    });
  }

  function downloadFavCSV(){
    if(!currentUser){ toast('로그인 후 이용할 수 있습니다.'); return; }
    if(!favItems.length){ toast('다운로드할 즐겨찾기가 없습니다.'); return; }
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    let csv = '\uFEFF이름,분류,도로명주소,지번주소,전화번호,메모,위도,경도,등록일\n';
    favItems.forEach(it=>{
      csv += [it.name, it.category, it.road_address, it.address, it.phone, it.memo, it.lat, it.lng, it.createdAt].map(esc).join(',') + '\n';
    });
    const blob = new Blob([csv], { type:'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `즐겨찾기_${currentUser}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    toast('CSV 다운로드를 시작했습니다.');
  }

  function showFavOverlay(item){
    if(!map) return;
    if(favOverlays[item.id]){ favOverlays[item.id].setMap(map); return; }
    const el = document.createElement('div');
    el.className = 'fav-pin';
    el.innerHTML = `<span class="dot"></span><span>${escHtml(item.name)}</span>`;
    el.addEventListener('click', ()=>showFavCard(item));
    const ov = new kakao.maps.CustomOverlay({ position:new kakao.maps.LatLng(item.lat, item.lng), content:el, yAnchor:1.15, xAnchor:0.5, zIndex:12 });
    ov.setMap(map);
    favOverlays[item.id] = ov;
  }

  function syncFavOverlays(){
    const valid = new Set(favItems.map(i=>i.id));
    Object.keys(favOverlays).forEach(id=>{
      if(!valid.has(id) || !checkedFavIds.has(id)){ try{ favOverlays[id].setMap(null); }catch{} delete favOverlays[id]; }
    });
    favItems.forEach(it=>{ if(checkedFavIds.has(it.id)) showFavOverlay(it); });
  }

  function showFavCard(item){
    if(!map) return;
    closeHover();
    const startPt = lastSearch || null, startNm = lastSearchLabel || '출발지';
    const destPt = { lat:item.lat, lng:item.lng };
    const kUrl = kakaoRouteURL('car', startPt, destPt, startNm, item.name);
    const nUrl = naverRouteURL('car', startPt, destPt, startNm, item.name);
    const addrLine = item.road_address || item.address || '';

    const html = `
      <div style="max-width:320px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 16px 36px rgba(15,23,42,.22);padding:14px;position:relative;color:#0f172a">
        <button id="favCardClose" style="position:absolute;right:8px;top:8px;border:0;background:transparent;color:#64748b;font-size:20px;cursor:pointer">×</button>
        <div style="font-size:11px;font-weight:700;color:#2563eb;margin-bottom:3px">★ 즐겨찾기 · ${escHtml(item.category || '장소')}</div>
        <div style="font-weight:800;font-size:15px;margin-right:24px">${escHtml(item.name)}</div>
        <div style="margin-top:6px;font-size:12px;color:#334155;line-height:1.45">
          ${addrLine ? `<div>${escHtml(addrLine)}</div>` : ''}
          ${item.phone ? `<div>전화: ${escHtml(item.phone)}</div>` : ''}
          ${item.memo ? `<div style="margin-top:5px;background:#f1f5f9;padding:6px 8px;border-radius:7px"><b>메모:</b> ${escHtml(item.memo)}</div>` : ''}
        </div>
        <div style="margin-top:10px;display:flex;gap:5px;flex-wrap:wrap">
          <a target="_blank" href="${kUrl}" class="iconbtn kakao-route"><span class="ico ico-kakao"></span>카카오 길찾기</a>
          <a target="_blank" href="${nUrl}" class="iconbtn naver-route"><span class="ico ico-naver"></span>네이버 길찾기</a>
          <button id="favCardCopy" class="iconbtn">복사</button>
        </div>
      </div>`;
    hoverOverlay = new kakao.maps.CustomOverlay({ position:new kakao.maps.LatLng(item.lat, item.lng), content:html, yAnchor:1.08, xAnchor:0.5, zIndex:10000 });
    hoverOverlay.setMap(map);
    setTimeout(()=>{
      document.getElementById('favCardClose')?.addEventListener('click', closeHover);
      document.getElementById('favCardCopy')?.addEventListener('click', ()=>{ navigator.clipboard.writeText(addrLine || item.name); toast('복사했습니다.'); });
    }, 0);
  }

  /* -------------------- 행정동 경계 -------------------- */
  async function loadSidoGeojson(sido){
    const urls = [
      '/api/geojson/' + encodeURIComponent(sido),
      'https://raw.githubusercontent.com/raqoon886/Local_HangJeongDong/master/hangjeongdong_' + encodeURIComponent(sido) + '.geojson',
      'https://cdn.jsdelivr.net/gh/raqoon886/Local_HangJeongDong/hangjeongdong_' + encodeURIComponent(sido) + '.geojson'
    ];
    for(const u of urls){
      try{ const r = await fetch(u, { cache:'no-store' }); if(r.ok) return await r.json(); }catch{}
    }
    return null;
  }
  function cleanPolygons(){
    Object.values(polygons).forEach(p=>p.setMap(null)); polygons={}; polygonMeta={};
    Object.values(labelOverlays).forEach(o=>o.setMap(null)); labelOverlays={}; selectedDong=null;
  }
  function boundsIntersect(b1, b2){
    const sw1=b1.getSouthWest(), ne1=b1.getNorthEast(), sw2=b2.getSouthWest(), ne2=b2.getNorthEast();
    return !(sw1.getLng()>ne2.getLng() || ne1.getLng()<sw2.getLng() || sw1.getLat()>ne2.getLat() || ne1.getLat()<sw2.getLat());
  }
  function assignColors(names){
    const adj={}; names.forEach(n=>adj[n]=new Set());
    for(let i=0;i<names.length;i++) for(let j=i+1;j<names.length;j++){
      const a=names[i], b=names[j];
      if(polygonMeta[a] && polygonMeta[b] && boundsIntersect(polygonMeta[a].bounds, polygonMeta[b].bounds)){ adj[a].add(b); adj[b].add(a); }
    }
    const chosen={};
    for(const n of names){
      const used=new Set(); adj[n].forEach(m=>{ if(chosen[m]) used.add(chosen[m].family); });
      const pick=BASE_PALETTE.find(c=>!used.has(c.family)) || BASE_PALETTE[0];
      chosen[n]=pick;
      if(polygons[n]){
        polygons[n].setOptions({ strokeColor:pick.stroke, fillColor:pick.fill, strokeWeight:3, strokeStyle:'shortdash', fillOpacity:0.42, zIndex:2 });
        polygonMeta[n].stroke=pick.stroke; polygonMeta[n].fill=pick.fill;
      }
    }
  }
  async function ensurePolygonsFor(sido, sigungu){
    if(polygonMeta.__sido===sido && polygonMeta.__sigungu===sigungu) return true;
    const geo=await loadSidoGeojson(sido); if(!geo){ toast('행정동 경계 로드 실패'); return false; }
    cleanPolygons();
    const prefix = sigungu ? (sido+' '+sigungu+' ') : (sido+' ');
    const feats = geo.features.filter(f=>String(f.properties?.adm_nm||'').startsWith(prefix));
    boundsAll = new kakao.maps.LatLngBounds();
    const names=[];
    for(const feat of feats){
      const name=String(feat.properties.adm_nm).replace(prefix,''); names.push(name);
      const paths=[]; const toPath=ring=>ring.map(c=>new kakao.maps.LatLng(c[1],c[0]));
      if(feat.geometry.type==='Polygon') for(const ring of feat.geometry.coordinates) paths.push(toPath(ring));
      else if(feat.geometry.type==='MultiPolygon') for(const poly of feat.geometry.coordinates) for(const ring of poly) paths.push(toPath(ring));
      const poly=new kakao.maps.Polygon({ map, path:paths, strokeWeight:3, strokeColor:'#94a3b8', strokeOpacity:1, strokeStyle:'shortdash', fillColor:'#e2e8f0', fillOpacity:0.35, zIndex:2 });
      polygons[name]=poly;
      const b=new kakao.maps.LatLngBounds(); paths.forEach(r=>r.forEach(pt=>{ b.extend(pt); boundsAll.extend(pt); }));
      polygonMeta[name]={ bounds:b, paths, fill:'#e2e8f0', stroke:'#94a3b8' };
      const center=(()=>{ let la=0,ln=0,c=0; paths.forEach(r=>r.forEach(pt=>{ la+=pt.getLat(); ln+=pt.getLng(); c++; })); return c?new kakao.maps.LatLng(la/c,ln/c):b.getSouthWest(); })();
      const labelEl=document.createElement('div'); labelEl.className='dong-label'; labelEl.textContent=name;
      labelEl.addEventListener('click', ()=>showHoverCard({ sido, sigungu, dong:name }, center));
      const label=new kakao.maps.CustomOverlay({ position:center, content:labelEl, yAnchor:1, xAnchor:0.5, zIndex:3 });
      label.setMap(document.getElementById('toggleLabels')?.checked ? map : null);
      labelOverlays[name]=label;
      kakao.maps.event.addListener(poly,'mouseover',()=>{ if(selectedDong!==name) poly.setOptions({ strokeWeight:4, fillOpacity:0.5 }); });
      kakao.maps.event.addListener(poly,'mouseout',()=>{ if(selectedDong!==name) poly.setOptions({ strokeWeight:3, fillOpacity:0.42 }); });
      kakao.maps.event.addListener(poly,'click',ev=>showHoverCard({ sido, sigungu, dong:name }, ev?.latLng || center));
    }
    assignColors(names); polygonMeta.__sido=sido; polygonMeta.__sigungu=sigungu; map.setBounds(boundsAll);
    return true;
  }
  function pointInPolygon(lat,lng,paths){
    let inside=false;
    for(const ring of paths) for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const xi=ring[i].getLng(), yi=ring[i].getLat(), xj=ring[j].getLng(), yj=ring[j].getLat();
      if(((yi>lat)!==(yj>lat)) && (lng<(xj-xi)*(lat-yi)/((yj-yi)||1e-12)+xi)) inside=!inside;
    }
    return inside;
  }
  function setHighlight(dongName){
    for(const nm in polygons){
      const m=polygonMeta[nm]; if(!m) continue;
      polygons[nm].setOptions({ strokeWeight:3, strokeColor:m.stroke, strokeStyle:'shortdash', fillColor:m.fill, fillOpacity:0.32, zIndex:2 });
    }
    if(polygons[dongName]){
      polygons[dongName].setOptions({ strokeWeight:4, strokeColor:'#059669', strokeStyle:'solid', fillColor:'#a7f3d0', fillOpacity:0.5, zIndex:5 });
      selectedDong=dongName;
      if(polygonMeta[dongName]) map.setBounds(polygonMeta[dongName].bounds);
    }
  }
  function makeBadgeOverlay(lat,lng,title){
    const html=`<div title="${escHtml(title||'위치')}" style="display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.9);border:1px solid #cbd5e1;padding:6px;border-radius:999px;box-shadow:0 6px 18px rgba(15,23,42,.15)"><span style="width:12px;height:12px;border-radius:999px;background:#059669;box-shadow:0 0 0 4px rgba(5,150,105,.18)"></span></div>`;
    return new kakao.maps.CustomOverlay({ position:new kakao.maps.LatLng(lat,lng), content:html, yAnchor:1, xAnchor:0.5, zIndex:9 });
  }
  function makePulseMarker(lat,lng,label){
    const html=`<div title="${escHtml(label||'위치')}" style="display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.9);border:1px solid #cbd5e1;padding:6px;border-radius:999px;box-shadow:0 6px 18px rgba(15,23,42,.15)"><div style="width:12px;height:12px;border-radius:999px;background:#2563eb;box-shadow:0 0 0 4px rgba(37,99,235,.22)"></div></div>`;
    return new kakao.maps.CustomOverlay({ position:new kakao.maps.LatLng(lat,lng), content:html, yAnchor:1, xAnchor:0.5, zIndex:10 });
  }

  /* -------------------- 동사무소 단일 오버레이 (중복 방지 + 네이버 길찾기) -------------------- */
  async function showHoverCard(area, anchorLatLng){
    closeHover();
    const mySeq = hoverSeq;
    try{
      const rec = await findCenterRecord(area.sido, area.sigungu, area.dong);
      if(mySeq !== hoverSeq) return; // 연속 클릭 시 이전 요청 무시
      const centerName = rec?.name || (area.dong + ' 행정복지센터');
      const baseAddr = rec?.addr || '', phone = rec?.phone || '', homepage = rec?.homepage || '';
      let road='', jibun='', g=null;
      try{ g = await restGeocode(baseAddr || centerName); if(g){ road=g.road||''; jibun=g.jibun||''; } }catch{}
      if(mySeq !== hoverSeq) return;

      const destPt = g ? { lat:g.lat, lng:g.lng } : null;
      const kUrl = kakaoRouteURL('car', lastSearch, destPt, lastSearchLabel || '출발지', centerName);
      const nUrl = naverRouteURL('car', lastSearch, destPt, lastSearchLabel || '출발지', centerName);

      const html = `
        <div style="max-width:320px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 16px 36px rgba(15,23,42,.22);padding:14px;position:relative;color:#0f172a">
          <button id="hoverCloseBtn" style="position:absolute;right:8px;top:8px;border:0;background:transparent;color:#64748b;font-size:20px;cursor:pointer">×</button>
          <div style="font-size:11px;font-weight:700;color:#059669;margin-bottom:2px">${escHtml((area.sigungu||'')+' '+area.dong)}</div>
          <div style="font-weight:800;font-size:15px;margin-right:24px">${escHtml(centerName)}</div>
          <div style="margin-top:6px;font-size:12px;color:#334155;line-height:1.45">
            ${road ? `<div>도로명: ${escHtml(road)}</div>` : ''}
            ${jibun ? `<div>지번: ${escHtml(jibun)}</div>` : ''}
            ${phone ? `<div>전화: ${escHtml(phone)}</div>` : ''}
          </div>
          <div style="margin-top:10px;display:flex;gap:5px;flex-wrap:wrap">
            <a target="_blank" href="${kUrl}" class="iconbtn kakao-route"><span class="ico ico-kakao"></span>카카오 길찾기</a>
            <a target="_blank" href="${nUrl}" class="iconbtn naver-route"><span class="ico ico-naver"></span>네이버 길찾기</a>
            <button class="iconbtn" id="hoverCopyBtn">복사</button>
          </div>
          ${homepage ? `<div style="margin-top:8px"><a target="_blank" href="${escHtml(homepage)}" style="font-size:12px;color:#2563eb;font-weight:600">홈페이지 열기 →</a></div>` : ''}
        </div>`;

      hoverOverlay = new kakao.maps.CustomOverlay({ position:anchorLatLng, content:html, yAnchor:1.05, xAnchor:0.5, zIndex:10000 });
      hoverOverlay.setMap(map);
      setTimeout(()=>{
        document.getElementById('hoverCloseBtn')?.addEventListener('click', closeHover);
        document.getElementById('hoverCopyBtn')?.addEventListener('click', ()=>{ navigator.clipboard.writeText(road || jibun || baseAddr || centerName); toast('주소를 복사했습니다.'); });
      }, 0);
    }catch{}
  }

  function clearRoutes(cancel=true){
    if(cancel) routeSeq++;
    if(routeLineCar){ routeLineCar.setMap(null); routeLineCar=null; }
    if(routeLineWalk){ routeLineWalk.setMap(null); routeLineWalk=null; }
    if(routeOverlay){ routeOverlay.setMap(null); routeOverlay=null; }
  }

  async function drawRoute(start, dest, sNm='출발지', dNm='도착지'){
    const seq = ++routeSeq;
    clearRoutes(false);
    const modes = [{ key:'driving' }, { key:'walking' }];
    const results = [];
    const bounds = new kakao.maps.LatLngBounds();

    for(const m of modes){
      try{
        const resp = await fetch(`https://router.project-osrm.org/route/v1/${m.key}/${start.lng},${start.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`);
        const j = await resp.json();
        if(seq !== routeSeq) return;
        if(j.code==='Ok' && j.routes?.[0]){
          const coords = j.routes[0].geometry.coordinates.map(c=>new kakao.maps.LatLng(c[1],c[0]));
          const line = new kakao.maps.Polyline({
            map: m.key==='driving' ? map : null, path:coords,
            strokeWeight:5, strokeColor:m.key==='driving'?'#2563eb':'#059669',
            strokeOpacity:0.85, strokeStyle:m.key==='driving'?'solid':'shortdash', zIndex:5
          });
          if(m.key==='driving') routeLineCar=line; else routeLineWalk=line;
          coords.forEach(pt=>bounds.extend(pt));
          results.push({ dist:j.routes[0].distance });
        }
      }catch{}
    }
    if(seq !== routeSeq || !results.length) return;
    const km = (results[0].dist / 1000).toFixed(2);
    const box = document.getElementById('routeMetrics'), distTxt = document.getElementById('distTxt');
    if(box && distTxt){ box.style.display='flex'; distTxt.textContent=km+' km'; }

    const kUrl = kakaoRouteURL('car', start, dest, sNm, dNm);
    const nUrl = naverRouteURL('car', start, dest, sNm, dNm);
    const html = `
      <div style="background:rgba(255,255,255,.95);border:1px solid #cbd5e1;padding:6px 10px;border-radius:10px;box-shadow:0 6px 18px rgba(15,23,42,.15);font-size:12px;display:flex;gap:6px;align-items:center;color:#0f172a">
        <span><b>${km} km</b></span>
        <a href="${kUrl}" target="_blank" style="background:#FEE500;color:#191919;text-decoration:none;font-weight:700;padding:3px 7px;border-radius:6px;font-size:11px">카카오</a>
        <a href="${nUrl}" target="_blank" style="background:#03C75A;color:#fff;text-decoration:none;font-weight:700;padding:3px 7px;border-radius:6px;font-size:11px">네이버</a>
      </div>`;
    routeOverlay = new kakao.maps.CustomOverlay({ position:new kakao.maps.LatLng((start.lat+dest.lat)/2, (start.lng+dest.lng)/2), content:html, yAnchor:1.2, xAnchor:0.5, zIndex:6 });
    routeOverlay.setMap(map);
    bounds.extend(new kakao.maps.LatLng(start.lat, start.lng));
    bounds.extend(new kakao.maps.LatLng(dest.lat, dest.lng));
    map.setBounds(bounds);
  }

  function renderInfoPanel(area, center, destPt){
    const panel = document.getElementById('info');
    panel.style.display = 'block';
    panel.classList.remove('collapsed');
    document.getElementById('infoToggle').textContent = '접기';
    document.getElementById('infoTitle').textContent = (area.dong || '행정동') + ' · 관할센터';
    const body = document.getElementById('infoBody');

    const kUrl = kakaoRouteURL('car', lastSearch, destPt, lastSearchLabel || '출발지', center.name);
    const nUrl = naverRouteURL('car', lastSearch, destPt, lastSearchLabel || '출발지', center.name);
    const kTransit = kakaoRouteURL('transit', lastSearch, destPt, lastSearchLabel || '출발지', center.name);
    const nTransit = naverRouteURL('transit', lastSearch, destPt, lastSearchLabel || '출발지', center.name);

    body.innerHTML = `
      <h3 style="margin:0 0 4px;font-size:16px;font-weight:800">${escHtml(center.name || '행정복지센터')}</h3>
      <div class="muted">${escHtml((area.sido||'')+' '+(area.sigungu||'')+' · '+(area.dong||''))}</div>
      <div style="margin-top:8px;font-size:13px;color:#334155;line-height:1.5">
        ${center.road ? `<div><b>도로명</b> ${escHtml(center.road)}</div>` : ''}
        ${center.jibun ? `<div><b>지번</b> ${escHtml(center.jibun)}</div>` : ''}
        ${center.phone ? `<div><b>전화</b> ${escHtml(center.phone)}</div>` : ''}
      </div>
      <div style="margin-top:10px;display:flex;gap:5px;flex-wrap:wrap">
        <a target="_blank" href="${kUrl}" class="iconbtn kakao-route"><span class="ico ico-kakao"></span>카카오 길찾기</a>
        <a target="_blank" href="${nUrl}" class="iconbtn naver-route"><span class="ico ico-naver"></span>네이버 길찾기</a>
        <button id="infoCopyBtn" class="iconbtn">복사</button>
      </div>
      <div style="margin-top:7px;display:flex;gap:5px;flex-wrap:wrap">
        <button id="btnShowCar" class="iconbtn" style="font-size:11px">자동차선</button>
        <button id="btnShowWalk" class="iconbtn" style="font-size:11px">도보선</button>
        <a target="_blank" href="${kTransit}" class="iconbtn" style="font-size:11px;color:#1d4ed8">카카오 대중교통</a>
        <a target="_blank" href="${nTransit}" class="iconbtn" style="font-size:11px;color:#047857">네이버 대중교통</a>
      </div>
      <div id="routeMetrics" class="metric" style="display:none"><span><b>예상 거리</b></span><span id="distTxt" style="margin-left:auto;font-weight:700">-</span></div>
      ${center.homepage ? `<div style="margin-top:8px"><a target="_blank" href="${escHtml(center.homepage)}" style="font-size:12px;color:#2563eb;font-weight:600">홈페이지 열기 →</a></div>` : ''}
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
          <b style="font-size:13px">내 맛집</b>
          <button id="openRestAddBtn" class="iconbtn" style="height:28px;background:#2563eb;border-color:#2563eb;color:#fff;font-size:11px">+ 추가</button>
        </div>
        <div id="restList"></div>
      </div>`;

    document.getElementById('infoCopyBtn')?.addEventListener('click', ()=>{ navigator.clipboard.writeText(center.road || center.jibun || center.addr || ''); toast('복사했습니다.'); });
    document.getElementById('btnShowCar')?.addEventListener('click', ()=>{ if(routeLineCar) routeLineCar.setMap(map); if(routeLineWalk) routeLineWalk.setMap(null); });
    document.getElementById('btnShowWalk')?.addEventListener('click', ()=>{ if(routeLineCar) routeLineCar.setMap(null); if(routeLineWalk) routeLineWalk.setMap(map); });
    document.getElementById('openRestAddBtn')?.addEventListener('click', ()=>{
      if(!currentUser){ toast('맛집을 추가하려면 로그인하세요.'); return; }
      window.__currentDong = area.dong;
      document.getElementById('restSearchInput').value = '';
      document.getElementById('restSearchResults').style.display = 'none';
      document.getElementById('restStep1').style.display = 'block';
      document.getElementById('restStep2').style.display = 'none';
      document.getElementById('restModalMask').style.display = 'block';
      document.getElementById('restModal').style.display = 'block';
    });
    loadMyRestaurants(area.dong);
  }

  async function loadMyRestaurants(dong){
    const box = document.getElementById('restList');
    if(!box) return;
    if(!currentUser){ box.innerHTML = '<div class="muted">로그인하면 내 맛집을 볼 수 있습니다.</div>'; return; }
    try{
      const r = await fetch(`/api/restaurants?dong=${encodeURIComponent(dong)}&ownerId=${encodeURIComponent(currentUser)}`);
      const list = await r.json();
      if(!list.length){ box.innerHTML = '<div class="muted">이 동네에 등록한 내 맛집이 없습니다.</div>'; return; }
      box.innerHTML = list.map(it=>`
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;padding:8px 10px;margin-top:6px;display:flex;justify-content:space-between;align-items:flex-start;gap:6px">
          <div>
            <div style="font-weight:700;font-size:13px;color:#2563eb">${escHtml(it.name)}</div>
            <div style="font-size:11px;color:#475569">${escHtml(it.rating||5)}점${it.memo ? ' · '+escHtml(it.memo) : ''}</div>
          </div>
          <button class="fav-del rest-del" data-id="${escHtml(it.id)}" title="삭제">×</button>
        </div>`).join('');
      box.querySelectorAll('.rest-del').forEach(btn=>{
        btn.addEventListener('click', async ()=>{
          if(!confirm('삭제할까요?')) return;
          await fetch(`/api/restaurants/${encodeURIComponent(btn.dataset.id)}?ownerId=${encodeURIComponent(currentUser)}`, { method:'DELETE' });
          loadMyRestaurants(dong);
        });
      });
    }catch{}
  }

  /* -------------------- 센터 검색 & 주소 검색 -------------------- */
  async function findCenterRecord(sido, sigungu, dongName){
    try{
      const r = await fetch('/data/centers');
      if(r.ok){
        const db = await r.json();
        const sub = db.filter(x=>x.sido===sido && x.sigungu===sigungu);
        let hit = sub.find(x=>x.name.includes(dongName)) || sub.find(x=>x.name.includes(dongName.replace(/제(\d+)동/,'$1동')));
        if(hit) return { sido, sigungu, name:hit.name, addr:hit.addr, phone:hit.tel||hit.phone||'', homepage:hit.homepage||hit.url||'' };
      }
    }catch{}
    const rr = await restKeyword([sigungu||sido, dongName, '행정복지센터'].filter(Boolean).join(' '), 1);
    if(rr[0]) return { sido, sigungu, name:rr[0].place_name || (dongName+' 행정복지센터'), addr:rr[0].road_address_name||rr[0].address_name||'', phone:rr[0].phone||'', homepage:'' };
    return null;
  }

  async function showInfoByDong(area, start){
    currentArea = { sido:area.sido||'', sigungu:area.sigungu||'', dong:area.dong||'' };
    setHighlight(area.dong);
    if(start?.lat && start?.lng){
      if(startOverlay) startOverlay.setMap(null);
      startOverlay = makePulseMarker(start.lat, start.lng, lastSearchLabel || '검색위치');
      startOverlay.setMap(map);
    }
    const centerRec = await findCenterRecord(area.sido, area.sigungu, area.dong);
    if(!centerRec){ toast('관할 행정복지센터를 찾지 못했습니다.'); return; }
    let g = await restGeocode(centerRec.addr || centerRec.name);
    if(!g){
      const alt = await restKeyword(`${centerRec.name} ${area.sigungu||''} 행정복지센터`, 1);
      if(alt[0]) g = { lat:parseFloat(alt[0].y), lng:parseFloat(alt[0].x), road:alt[0].road_address_name||'', jibun:alt[0].address_name||'' };
    }
    const enriched = Object.assign({}, centerRec, { road:g?.road||'', jibun:g?.jibun||'' });
    const destPt = g ? { lat:g.lat, lng:g.lng } : null;
    if(centerOverlay) centerOverlay.setMap(null);
    if(destPt){
      centerOverlay = makeBadgeOverlay(destPt.lat, destPt.lng, shortCenterLabel(centerRec.name));
      centerOverlay.setMap(map);
      lastCenter = { lat:destPt.lat, lng:destPt.lng, name:centerRec.name, addr:centerRec.addr };
    }
    renderInfoPanel(area, enriched, destPt);
    if(start && destPt) await drawRoute(start, destPt, lastSearchLabel || '출발지', centerRec.name);
  }

  async function findDongAndShow(start){
    const r = await restCoord2Region(start.lat, start.lng);
    if(!r?.region_1depth_name){ toast('행정구역 판정 실패'); return; }
    const sido = r.region_1depth_name, sigungu = r.region_2depth_name || '';
    let dong = (r.region_type==='H' && r.region_3depth_name) ? r.region_3depth_name : null;
    await ensurePolygonsFor(sido, sigungu);
    if(!dong){
      for(const name in polygonMeta){
        if(name==='__sido'||name==='__sigungu') continue;
        if(polygonMeta[name] && pointInPolygon(start.lat, start.lng, polygonMeta[name].paths)){ dong=name; break; }
      }
    }
    if(!dong){ toast('행정동 판정 실패'); return; }
    await showInfoByDong({ sido, sigungu, dong }, start);
  }

  const srchPanel = document.getElementById('srchPanel');
  function showCandidates(items, userLoc){
    if(!items?.length){ srchPanel.style.display='none'; return; }
    const normalized = items.map(x=>({
      lat:parseFloat(x.y), lng:parseFloat(x.x),
      name:x.place_name || x.road_address_name || x.address_name || '(후보)',
      road:x.road_address_name||'', addr:x.address_name||'',
      dkm: userLoc ? kmDist({ lat:parseFloat(x.y), lng:parseFloat(x.x) }, userLoc) : null
    })).sort((a,b)=>(a.dkm??9e9)-(b.dkm??9e9));
    srchPanel.innerHTML = '';
    normalized.forEach(obj=>{
      const row = document.createElement('div'); row.className='sitem';
      row.innerHTML = `<div><div class="sname">${escHtml(obj.name)}</div><div class="saddr">${escHtml(obj.road||obj.addr)}</div></div><div class="sdist">${obj.dkm!=null?obj.dkm.toFixed(2)+' km':''}</div>`;
      row.addEventListener('click', async ()=>{
        srchPanel.style.display='none';
        lastSearch={ lat:obj.lat, lng:obj.lng }; lastSearchLabel=obj.name||obj.road||obj.addr||'검색위치';
        revealMap();
        document.getElementById('echoRoad').textContent = obj.road||'-';
        document.getElementById('echoJibun').textContent = obj.addr||'-';
        document.getElementById('searchEcho').style.display = 'flex';
        await findDongAndShow(lastSearch);
      });
      srchPanel.append(row);
    });
    srchPanel.style.display='block';
  }

  async function startSearch(keyword){
    if(!keyword){ toast('주소 또는 건물명을 입력하세요.'); return; }
    clearRoutes(true); closeHover();
    const q = normalizeRoad(keyword);
    const addrList = await restGeocodeList(q);
    if(addrList.length > 1){ let me=null; try{ me=await getMyLocation(1200); }catch{} showCandidates(addrList, me); return; }
    if(addrList.length === 1){
      const c = addrList[0];
      lastSearch={ lat:c.y, lng:c.x }; lastSearchLabel=c.road_address_name||c.address_name||'검색위치';
      revealMap();
      document.getElementById('echoRoad').textContent = c.road_address_name||'-';
      document.getElementById('echoJibun').textContent = c.address_name||'-';
      document.getElementById('searchEcho').style.display = 'flex';
      await findDongAndShow(lastSearch);
      return;
    }
    const kwList = await restKeyword(q, 12);
    let me=null; try{ me=await getMyLocation(1200); }catch{}
    if(kwList.length){ showCandidates(kwList, me); return; }
    toast('검색 결과가 없습니다.');
  }

  /* -------------------- UI 바인딩 -------------------- */
  function wireBasicUI(){
    updateUserUI();

    const doLogin = async () => {
      const userId = document.getElementById('loginId').value.trim();
      const password = document.getElementById('loginPw').value.trim();
      if(!userId || !password){ toast('아이디와 비밀번호를 입력하세요.'); return; }
      const r = await fetch('/api/auth', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ userId, password }) });
      const j = await r.json();
      if(!r.ok){ toast(j.error || '접속 실패'); return; }
      currentUser = j.userId;
      localStorage.setItem('dc_user', currentUser);
      updateUserUI();
      revealMap();
      loadFavorites();
      toast(j.isNew ? `${currentUser} 계정이 생성되었습니다.` : `${currentUser}님 환영합니다.`);
    };
    document.getElementById('loginStartBtn')?.addEventListener('click', doLogin);
    document.getElementById('loginPw')?.addEventListener('keydown', e=>{ if(e.key==='Enter') doLogin(); });
    document.getElementById('guestStartBtn')?.addEventListener('click', ()=>{ revealMap(); loadFavorites(); });
    document.getElementById('userBtn')?.addEventListener('click', ()=>{
      document.getElementById('loginId').value = currentUser;
      document.getElementById('loginPw').value = '';
      document.getElementById('wrap').style.display = 'none';
      document.getElementById('welcome').style.display = 'flex';
      mapShown = false;
    });

    // 드롭다운
    const favMenu = document.getElementById('favMenu'), favWrap = document.getElementById('favWrap');
    const moreMenu = document.getElementById('moreMenu'), moreWrap = document.getElementById('moreWrap');
    document.getElementById('favBtn')?.addEventListener('click', e=>{
      e.stopPropagation(); moreMenu.style.display='none';
      const open = favMenu.style.display==='block'; favMenu.style.display=open?'none':'block';
      if(!open) loadFavorites();
    });
    document.getElementById('moreBtn')?.addEventListener('click', e=>{
      e.stopPropagation(); favMenu.style.display='none';
      moreMenu.style.display = moreMenu.style.display==='block' ? 'none' : 'block';
    });
    document.addEventListener('click', e=>{
      if(favWrap && !favWrap.contains(e.target)) favMenu.style.display='none';
      if(moreWrap && !moreWrap.contains(e.target)) moreMenu.style.display='none';
    });

    document.getElementById('favCsvBtn')?.addEventListener('click', downloadFavCSV);

    // 즐겨찾기 추가 모달
    const favMask = document.getElementById('favModalMask'), favModal = document.getElementById('favModal');
    const closeFav = ()=>{ favMask.style.display='none'; favModal.style.display='none'; };
    document.getElementById('openFavAddBtn')?.addEventListener('click', ()=>{
      if(!currentUser){ toast('로그인 후 즐겨찾기를 추가할 수 있습니다.'); return; }
      favMenu.style.display='none'; selectedFavDraft=null;
      document.getElementById('favSearchInput').value='';
      document.getElementById('favSearchResults').style.display='none';
      document.getElementById('favFormStep').style.display='none';
      document.getElementById('favCategory').value=''; document.getElementById('favMemo').value='';
      favMask.style.display='block'; favModal.style.display='block';
      document.getElementById('favSearchInput').focus();
    });
    document.getElementById('favModalClose')?.addEventListener('click', closeFav);
    document.getElementById('favCancelBtn')?.addEventListener('click', closeFav);
    favMask?.addEventListener('click', closeFav);

    const doFavSearch = async ()=>{
      const q = document.getElementById('favSearchInput').value.trim(); if(!q) return;
      const list = await restKeyword((currentArea.sigungu ? currentArea.sigungu+' ' : '') + q, 10);
      const box = document.getElementById('favSearchResults'); box.style.display='block';
      if(!list.length){ box.innerHTML='<div style="padding:10px;text-align:center;font-size:12px">검색 결과 없음</div>'; return; }
      box.innerHTML = list.map((it,i)=>`<div class="sl-item" data-idx="${i}"><div class="sl-name">${escHtml(it.place_name)}</div><div class="sl-addr">${escHtml(it.road_address_name||it.address_name)}</div></div>`).join('');
      box.querySelectorAll('.sl-item').forEach(el=>{
        el.addEventListener('click', ()=>{
          const it = list[parseInt(el.dataset.idx,10)]; selectedFavDraft=it; box.style.display='none';
          document.getElementById('favSelectedSummary').textContent = it.place_name + ' · ' + (it.road_address_name||it.address_name);
          document.getElementById('favFormStep').style.display='block';
        });
      });
    };
    document.getElementById('favSearchBtn')?.addEventListener('click', doFavSearch);
    document.getElementById('favSearchInput')?.addEventListener('keydown', e=>{ if(e.key==='Enter') doFavSearch(); });
    document.getElementById('favSaveBtn')?.addEventListener('click', async ()=>{
      if(!selectedFavDraft || !currentUser) return;
      const r = await fetch('/api/favorites', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          ownerId:currentUser, name:selectedFavDraft.place_name,
          category:document.getElementById('favCategory').value.trim()||'장소',
          address:selectedFavDraft.address_name||'', road_address:selectedFavDraft.road_address_name||'',
          phone:selectedFavDraft.phone||'', memo:document.getElementById('favMemo').value.trim(),
          lat:selectedFavDraft.y, lng:selectedFavDraft.x, url:selectedFavDraft.place_url||'',
          sido:currentArea.sido, sigungu:currentArea.sigungu, dong:currentArea.dong
        })
      });
      if(r.ok){
        const saved = await r.json(); checkedFavIds.add(saved.id);
        closeFav(); await loadFavorites(); revealMap(); showFavOverlay(saved);
        toast('즐겨찾기에 저장했습니다.');
      }
    });

    // 맛집 모달
    const restMask=document.getElementById('restModalMask'), restModal=document.getElementById('restModal');
    const closeRest=()=>{ restMask.style.display='none'; restModal.style.display='none'; };
    document.getElementById('restCloseBtn1')?.addEventListener('click', closeRest);
    restMask?.addEventListener('click', closeRest);
    document.getElementById('restSearchBtn')?.addEventListener('click', async ()=>{
      const q=document.getElementById('restSearchInput').value.trim(); if(!q) return;
      const list=await restKeyword((window.__currentDong||'')+' '+q, 6);
      const box=document.getElementById('restSearchResults'); box.style.display='block';
      box.innerHTML=list.map((it,i)=>`<div class="sl-item" data-idx="${i}"><div class="sl-name">${escHtml(it.place_name)}</div><div class="sl-addr">${escHtml(it.road_address_name||it.address_name)}</div></div>`).join('');
      box.querySelectorAll('.sl-item').forEach(el=>el.addEventListener('click', ()=>{
        const it=list[parseInt(el.dataset.idx,10)];
        window.__selRest={ name:it.place_name, lat:it.y, lng:it.x, addr:it.road_address_name||it.address_name, url:it.place_url };
        document.getElementById('restStep1').style.display='none'; document.getElementById('restStep2').style.display='block';
        document.getElementById('restSelectedInfo').textContent='선택됨: '+it.place_name;
      }));
    });
    document.getElementById('restCancelBtn')?.addEventListener('click', ()=>{ document.getElementById('restStep1').style.display='block'; document.getElementById('restStep2').style.display='none'; });
    document.getElementById('restSubmitBtn')?.addEventListener('click', async ()=>{
      if(!currentUser || !window.__selRest) return;
      await fetch('/api/restaurants', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          ownerId:currentUser, author:currentUser, dong:window.__currentDong,
          name:window.__selRest.name, lat:window.__selRest.lat, lng:window.__selRest.lng,
          address:window.__selRest.addr, url:window.__selRest.url,
          rating:document.getElementById('restRating').value, memo:document.getElementById('restMemo').value.trim()
        })
      });
      closeRest(); loadMyRestaurants(window.__currentDong); toast('맛집이 등록되었습니다.');
    });

    // 안내 / 건의
    const aboutMask=document.getElementById('aboutMask'), aboutModal=document.getElementById('about');
    document.getElementById('aboutBtn')?.addEventListener('click', ()=>{ moreMenu.style.display='none'; aboutMask.style.display='block'; aboutModal.style.display='block'; });
    document.getElementById('aboutClose')?.addEventListener('click', ()=>{ aboutMask.style.display='none'; aboutModal.style.display='none'; });
    aboutMask?.addEventListener('click', ()=>{ aboutMask.style.display='none'; aboutModal.style.display='none'; });

    const fbMask=document.getElementById('fbModalMask'), fbModal=document.getElementById('fbModal');
    const closeFb=()=>{ fbMask.style.display='none'; fbModal.style.display='none'; };
    document.getElementById('feedbackBtn')?.addEventListener('click', ()=>{ moreMenu.style.display='none'; fbMask.style.display='block'; fbModal.style.display='block'; });
    document.getElementById('fbCloseBtn')?.addEventListener('click', closeFb);
    fbMask?.addEventListener('click', closeFb);
    document.getElementById('fbSubmitBtn')?.addEventListener('click', async ()=>{
      const c=document.getElementById('fbContent').value.trim(); if(!c) return;
      await fetch('/api/feedback',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ author:document.getElementById('fbAuthor').value.trim()||currentUser||'익명', content:c }) });
      document.getElementById('fbContent').value=''; closeFb(); toast('건의가 등록되었습니다.');
    });
  }

  function wireMapUI(){
    const input = document.getElementById('addr');
    document.getElementById('search')?.addEventListener('click', ()=>startSearch(input.value.trim()));
    input?.addEventListener('keydown', e=>{ if(e.key==='Enter') startSearch(input.value.trim()); });
    document.getElementById('infoToggle')?.addEventListener('click', function(){
      const isCol = document.getElementById('info').classList.toggle('collapsed');
      this.textContent = isCol ? '펼치기' : '접기';
    });
    document.getElementById('toggleLabels')?.addEventListener('change', e=>{
      Object.values(labelOverlays).forEach(o=>o.setMap(e.target.checked ? map : null));
    });
    document.getElementById('btnMyLoc')?.addEventListener('click', async ()=>{
      try{
        clearRoutes(true); closeHover();
        const me = await getMyLocation(); revealMap();
        lastSearch={ lat:me.lat, lng:me.lng }; lastSearchLabel='현재위치';
        document.getElementById('echoRoad').textContent='현재위치'; document.getElementById('echoJibun').textContent='현재위치';
        document.getElementById('searchEcho').style.display='flex';
        if(myLocOverlay) myLocOverlay.setMap(null);
        myLocOverlay=makePulseMarker(me.lat, me.lng, '현재위치'); myLocOverlay.setMap(map);
        map.setCenter(new kakao.maps.LatLng(me.lat, me.lng)); map.setLevel(4);
        await findDongAndShow(me);
      }catch(err){ toast('위치 실패: '+(err.message||'권한 확인')); }
    });

    const moreMenu=document.getElementById('moreMenu');
    document.getElementById('moreAddrToCenter')?.addEventListener('click', async ()=>{
      moreMenu.style.display='none';
      if(!lastSearch||!lastCenter){ toast('먼저 주소를 검색하세요.'); return; }
      revealMap(); clearRoutes(false); await drawRoute(lastSearch, lastCenter, lastSearchLabel||'출발지', lastCenter.name);
    });
    document.getElementById('moreToInputAddr')?.addEventListener('click', async ()=>{
      moreMenu.style.display='none'; if(!lastSearch){ toast('먼저 주소를 검색하세요.'); return; }
      try{ const me=await getMyLocation(); revealMap(); clearRoutes(false); await drawRoute(me, lastSearch, '현재위치', lastSearchLabel||'검색위치'); }catch{ toast('위치 실패'); }
    });
    document.getElementById('moreToInputCenter')?.addEventListener('click', async ()=>{
      moreMenu.style.display='none'; if(!lastCenter){ toast('먼저 주소를 검색하세요.'); return; }
      try{ const me=await getMyLocation(); revealMap(); clearRoutes(false); await drawRoute(me, lastCenter, '현재위치', lastCenter.name); }catch{ toast('위치 실패'); }
    });
    document.getElementById('moreToNearest')?.addEventListener('click', async ()=>{
      moreMenu.style.display='none';
      try{
        const me=await getMyLocation(); revealMap(); clearRoutes(false);
        const r=await fetch(`/api/nearest-center?lat=${me.lat}&lng=${me.lng}`); if(!r.ok) return;
        const best=await r.json();
        if(centerOverlay) centerOverlay.setMap(null);
        centerOverlay=makeBadgeOverlay(best.lat, best.lng, shortCenterLabel(best.name)); centerOverlay.setMap(map);
        lastCenter={ lat:best.lat, lng:best.lng, name:best.name, addr:best.addr };
        await drawRoute(me, best, '현재위치', best.name);
      }catch{ toast('위치 실패'); }
    });
    document.getElementById('moreVoice')?.addEventListener('click', ()=>{
      moreMenu.style.display='none';
      const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
      if(!SR){ toast('음성인식 미지원 브라우저입니다.'); return; }
      const recog=new SR(); recog.lang='ko-KR';
      recog.onresult=ev=>{ const t=ev.results[0][0].transcript; input.value=t; startSearch(t); };
      recog.start(); toast('말씀하세요…', 1.3);
    });
    document.getElementById('resetView')?.addEventListener('click', ()=>{
      moreMenu.style.display='none'; clearRoutes(true); closeHover(); clearFavOverlays(); checkedFavIds.clear();
      if(startOverlay){ startOverlay.setMap(null); startOverlay=null; }
      if(centerOverlay){ centerOverlay.setMap(null); centerOverlay=null; }
      if(myLocOverlay){ myLocOverlay.setMap(null); myLocOverlay=null; }
      cleanPolygons(); currentArea={ sido:'', sigungu:'', dong:'' };
      document.getElementById('info').style.display='none';
      document.getElementById('searchEcho').style.display='none';
      lastSearch=null; lastCenter=null; lastSearchLabel=null;
    });
  }

  function bootMap(){
    map = new kakao.maps.Map(document.getElementById('map'), { center:new kakao.maps.LatLng(36.5, 127.8), level:13 });
    map.addControl(new kakao.maps.MapTypeControl(), kakao.maps.ControlPosition.BOTTOMRIGHT);
    map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    wireMapUI();
    if(currentUser){ revealMap(); loadFavorites(); }
  }

  window.addEventListener('DOMContentLoaded', ()=>{
    wireBasicUI();
    if(typeof kakao === 'undefined' || !kakao.maps){ toast('카카오 SDK 로드 실패'); return; }
    kakao.maps.load(()=>bootMap());
  });
})();
</script>
</body>
</html>
