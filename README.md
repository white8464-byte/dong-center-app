# 전국 관할 행정복지센터 · v1.10

## 주요 변경 (v1.00 -> v1.10)
1. **공식 행정동 경계 전환 준비**: `data/geojson/{시도}.geojson`에 공식 경계(EPSG:4326 GeoJSON)를 넣으면 서버가 우선 반환합니다.
2. **SHP → 시도별 GeoJSON 변환 스크립트 추가**: `scripts/convert_shp_to_geojson.py`
3. **관할 아파트 조회 로직 분리**: 행정동 폴리곤 내부 포함(`pointInPolygon`) 필터링 대신 주소 문자열(시군구·동) 기준 필터링 및 중복 제거를 적용했습니다.

## 공식 행정동 경계 변환 및 적용 순서
1. 브이월드(V-World) 또는 공공데이터포털에서 `(센서스경계)행정동경계` SHP 압축파일을 다운로드하고 압축을 풉니다.
2. 파이썬 환경에 변환 패키지를 설치합니다:
   ```bash
   pip install geopandas pyogrio shapely
   ```
3. 변환 스크립트를 실행합니다:
   ```bash
   python scripts/convert_shp_to_geojson.py --input "경로/bnd_dong_00_2025_2Q.shp" --out "data/geojson"
   ```
4. 생성된 `data/geojson/{시도명}.geojson` 파일들을 확인하고 서버를 재시작합니다.

## 최근 변경 (v1.1.16 -> v1.1.23)
- 상단 툴바 정리 및 `초기화` -> `리셋` 라벨 변경
- 로그인 상태에서 아이디 클릭 시 계정관리 모달 연결
- `juso.go.kr` 후보 스트립을 `#srchPanel`에 통합하고, 기존 후보 목록(`.sitem`)이 떠 있을 때 중복 패널이 쌓이지 않도록 보완
- 닫기(`✕`) 및 재검색 시 `lastQuery` 캐시 초기화
- v1.1.24: `#srchPanel`을 `juso.go.kr` 중심 단일 후보 패널로 전환하고, 항목 클릭 시 카카오 지오코딩으로 지도 이동 및 관할 행정복지센터 매칭을 연동
- v1.1.25: `juso.go.kr` 후보 클릭 시 카카오 마커 표시 및 `/api/addr`·`/api/keyword` 좌표 폴백 추가, 후보별 `★ 추가` 즐겨찾기 버튼 연동
- v1.1.26: 관할 아파트 클릭 시 카카오맵 타일이 비어 보이던 현상을 `revealMap()` + `map.relayout()` + `setLevel(4)` + `panTo`로 보완
- v1.1.27: `/api/apartments-in-bounds`에 행정동 GeoJSON 폴리곤(`pointInGeometry`) 기반 필터링 추가(좌표 미일치·타 행정동 혼입 완화)
- v1.1.28: `server.js` `/api/apartments-in-bounds`의 `return const __geom` 문법 오류 수정
- v1.1.29: `/api/apartments-in-bounds`에서 `[]`로 덮어쓰던 버그 제거 및 응답 구조(`{ ok, source, count, items }`) 복구
- v1.1.30: `/api/apartments-in-bounds`에 폴리곤 우선 + `coord2regioncode` 행정동 코드 검증(타 행정동 제외 및 경계선 단지 구제) 적용
- v1.1.31: 관할 아파트 클릭 시 지도 마커 + 펄스 오버레이 표시 및 닫기 시 정리 추가


## v2.3.1 변경사항 (2027-01-02)
- 계정 삭제 시 `dc_guide_user_data`(개인 매뉴얼/수수료 변경본)가 함께 삭제된다는 안내 문구 및 `purgeData` 체크 시 전체 삭제 대상(즐겨찾기·맛집·관할 아파트 추가/수정/숨김·민원서류 안내 수정 이력) 경고 강화 및 2중 확인창 적용


## v2.3.3 변경사항 (2027-01-02)
- 가입 승인제 ON/OFF 토글 및 승인 대기 목록 UI 복구 점검
- 복구 코드 기반 비밀번호 찾기/재설정 (`POST /api/auth/reset-password`, `supabase_schema.sql` `recovery_code_hash` 컬럼 추가)
- 맛집 리스트 UI 개선('전체보기' 모달, 메모칸 초기화) 및 Enter 키 일괄 제출 연결
- 작은 모니터(공공기관 민원대 1280px~1920px·반 분할 화면) 잘림 방지 (`flex-wrap`, `예상 거리` `km` 단위 보정)

## v2.3.14 변경사항
- 즐겨찾기 기관 검색 결과를 최대 15개까지 표시
- 관리자 회원·승인 버튼을 상단에 노출하고, Render 환경변수의 관리자 ID를 관리자 개인 저장 데이터 ID로 사용
- 가입 및 비밀번호 변경/재설정 때 서버에서 복구 코드를 발급하고 해시로 저장; 새 코드는 발급 시에만 화면에 표시
- 관리자 인증은 Render 환경변수로 유지하며, 토큰 미설정 시 관리자 ID/비밀번호에서 서버 측 토큰을 도출하고 하드코딩된 기본 토큰은 사용하지 않음
- 관리자 회원 현황에서 가입일과 마지막 활동 시각을 확인하고, 전체 가입 회원 목록을 10명씩 페이지로 탐색하거나 CSV로 내려받을 수 있음

## 즐겨찾기 그룹 기능
- 즐겨찾기 등록/수정에서 그룹명을 추가하고, 만든 그룹을 즐겨찾기에 지정할 수 있습니다. 검색 결과는 여러 장소를 한 번에 선택해 같은 분류·그룹으로 등록할 수 있습니다.
- 즐겨찾기 메뉴의 **그룹 선택**에서 목록을 그룹별로 필터링하고, 선택한 그룹의 QR 시트를 A4로 출력할 수 있습니다. QR 시트는 페이지마다 최대 8곳씩 출력되며, 한 페이지에 들어가는 경우 QR 개수에 맞춰 칸 크기를 조정합니다.
- Supabase 사용 환경에서는 최신 `supabase_schema.sql`을 실행해 `dc_favorites.group_name` 및 `dc_favorite_groups` 테이블·서버 권한을 적용해야 합니다. Render의 `SUPABASE_SERVICE_ROLE_KEY`에는 Supabase 서버용 service-role 비밀 키를 설정합니다(anon/publishable 키는 사용하지 마세요). 키를 클라이언트나 채팅에 공개하지 마세요. 로컬 JSON 저장 환경은 별도 작업 없이 새 파일을 생성합니다.
- 가입 승인 설정 저장 권한도 `supabase_schema.sql`에 포함되어 있습니다. `permission denied for table dc_app_settings`가 발생하면 Render의 `SUPABASE_SERVICE_ROLE_KEY`가 Supabase 서버용 `service_role` 비밀 키인지 확인하고, 기존 Supabase DB의 SQL Editor에서 `grant select, insert, update, delete on public.dc_app_settings to service_role;`을 실행하세요. anon/publishable 키에 이 권한을 부여하지 마세요.
