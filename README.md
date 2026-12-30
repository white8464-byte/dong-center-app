# 행정동 경계·관할 아파트·주요시설 지도 서버 (v6.4.2)

## 주요 반영 사항
1. **구문 오류 및 인코딩 깨짐 수정**
   - `kakaoRouteURL()` 중복 선언 및 깨진 공백/중복 모달 제거
   - 전체 기능(관할 센터 검색, 관할 아파트 전체 조회 및 CSV 다운로드, 길찾기, POI 16종, 우리동네 맛집 CRUD, 건의/제보, 음성검색) 유지
2. **이모지 전면 제거**
   - UI 버튼, 드롭다운, 지도 마커, 모달, 별점, 토스트에서 이모지를 제거하고 텍스트/약어 배지로 통일
3. **POI 검색 정확도 강화**
   - `gov`(시청/구청)에서 `행정복지센터` 분리
   - 의회, 보건소, 출장소, 주차장, 지구대/파출소, 의용소방대, 우편취급국, 세무사/법무사 사무소 등 비관련 항목 필터링
4. **로컬 폴리곤 오버라이드 지원 (`/api/geojson/:sido`)**
   - `data/geojson/<시도명>.geojson` 또는 `data/polygons_override.json`이 있으면 외부 GitHub보다 우선 적용

## 파일 구성
- `server.js` : 단일 통합 서버 (백엔드 API + 프론트엔드 UI)
- `package.json` : 실행/문법 검사 스크립트 및 의존성
- `.env.example` : 환경변수 예시 파일 (복사 후 `.env`로 사용)
- `render.yaml` : Render 배포 설정 파일
- `data/restaurants.json` : 우리동네 맛집 저장소
- `data/feedback.json` : 건의 및 제보 저장소
- `data/geojson/` : 로컬 시도별 GeoJSON 오버라이드 폴더
- `data/polygons_override.example.json` : 통합 오버라이드 예시

## 실행 방법
```bash
npm install
cp .env.example .env   # Windows: copy .env.example .env
# .env 파일에 KAKAO_REST_KEY, KAKAO_JS_KEY 입력
npm run check          # 문법 검사
npm start              # http://localhost:3000 실행
```

## GitHub / Render 배포
1. 이 ZIP 파일의 내용을 `dong-center-app` 저장소 루트에 업로드(덮어쓰기) 후 커밋합니다.
2. Render에서 자동 재배포되거나 수동 배포를 실행합니다.
3. 배포 완료 후 브라우저에서 `Ctrl + Shift + R`(강력 새로고침)로 확인합니다.
