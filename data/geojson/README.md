# 로컬 행정동 GeoJSON 오버라이드 안내

1. **시도별 전체 교체:**
   - `data/geojson/<시도코드>.geojson` 파일(예: `daegu.geojson`, `seoul.geojson`)을 넣어두면 외부 GitHub/jsDelivr 대신 **이 로컬 파일을 최우선**으로 불러옵니다.
   - 지원 시도코드: `seoul`, `busan`, `daegu`, `incheon`, `gwangju`, `daejeon`, `ulsan`, `sejong`, `gyeonggi`, `gangwon`, `chungbuk`, `chungnam`, `jeonbuk`, `jeonnam`, `gyeongbuk`, `gyeongnam`, `jeju`

2. **특정 행정동만 부분 수정:**
   - `data/polygons_override.json` 파일에 수정할 Feature(`adm_cd` 또는 `adm_nm` 일치)만 넣어두면 서버가 기존 GeoJSON 위에 자동으로 덮어씁니다.
   - 예시 파일: `data/polygons_override.example.json`
