# 행정동 경계·관할 아파트·주요시설 지도 서버 (v6.4.2)

## 주요 수정 사항
1. **구문 오류 및 인코딩 깨짐 수정**
   - `kakaoRouteURL()` 내부 `const mode` 중복 선언(SyntaxError) 해결
   - 중복/잘린 코드 및 깨진 이스케이프 문자 제거
2. **이모지 전면 제거**
   - UI 버튼·배지·마커에서 이모지를 빼고 미니멀 SVG 라인 아이콘과 컬러 배지 적용
3. **POI 검색 정확도 강화**
   - `gov`(시청/구청)에서 `행정복지센터` 분리
   - 의회, 보건소, 출장소, 주차장, 지구대/파출소, 의용소방대, 우편취급국, 세무사/법무사 사무소 등 비관련 항목 필터링
4. **로컬 폴리곤 오버라이드 지원 (`/api/geojson/:sido`)**
   - `data/geojson/<시도코드>.geojson` 또는 `data/polygons_override.json`을 두면 외부 GitHub보다 우선 적용

## 실행 방법
```bash
npm install
cp .env.example .env   # Windows: copy .env.example .env
# .env 파일에 KAKAO_JS_KEY 입력
npm run check          # 문법 검사
npm start              # http://localhost:3000 실행
```
