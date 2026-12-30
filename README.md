# 전국 관할 행정복지센터 (v6.7.0)

GitHub에 압축을 풀어 바로 `npm install && npm start`로 실행할 수 있도록 구성했습니다.

## 주요 반영 사항
- **공용 계정 & 중복 안내**: 아이디 소문자 정규화, 직렬화 큐 + 원자적 파일 저장(`users.json.tmp` → `renameSync`), 중복 가입 시 안내(409), **계정관리**에서 비밀번호 변경(`PATCH /api/auth/password`) 및 계정·데이터 삭제(`DELETE /api/auth`).
- **앱 미설치 대비 QR**: QR은 `https://map.naver.com/p/search/...` 웹 주소로 생성되므로 네이버지도/카카오맵 앱이 없어도 모바일 브라우저에서 열립니다.
- **편집형 A4 QR 시트**: 104×104px QR, 3단 카드형 안내문, 폰트 선택(프리텐다드/노토산스/명조체), 상단 로고·안내문 삽화·QR 칸별 사진 업로드, QR 칸 추가/삭제를 지원합니다.
- **즐겨찾기·맛집 수정 & 도배 방지**: `PATCH /api/favorites/:id`, `PATCH /api/restaurants/:id`, 건의 60초 쿨타임·중복 차단 및 Resend HTTPS 메일 연동(선택).
