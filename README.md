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
