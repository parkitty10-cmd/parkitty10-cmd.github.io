# 우리 동네 밥집과 새 가게

20개 지역의 착한가격업소 밥집과 새 가게, 그리고 밥집만 있는 27개 지역(`BAP_REGIONS`)을 10곳씩 보여 주고 토스 미니앱으로 안내합니다.
즐거운 하루 일과 카드 10장을 소개하는 `joy.html`과 액자 크기 선택을 돕는 `frame.html`을 포함해 HTML 70개를 만듭니다.
`frame.html`에서는 다섯 크기의 가로·세로·넓이와 A4 대비 배수, A4 종이로 벽에서 크기를 가늠하는 순서를 안내합니다.
Node.js 22 이상만 필요하며 패키지 설치는 없습니다.

```sh
node --test
SITE_URL=https://parkitty10-cmd.github.io/ NEW_DATA_URL=https://parkitty10-cmd.github.io/dongne-saegage-data/data/ node build.mjs
```

결과는 `site/`에 생기며 업로드 파일에서 제외합니다. 새 가게 자료는 메모리에서만 처리합니다.
`NEW_DATA_URL`이 없으면 제작 폴더의 두 단계 위 `동네새가게_토스/public/data`를 읽습니다.
지역 자료 누락·다운로드 실패·기준일이 한국시간 오늘보다 10일 넘게 오래된 경우 제작을 중단해 이전 게시본을 유지합니다.

밥집 원본이 두 단계 위 `싼밥집_토스/public/data`에 있을 때 `node build.mjs --refresh-bap`으로
47개 지역의 food 자료만 담은 `bap.json`을 갱신합니다. 원본은 수정하지 않습니다.
PC 원본 대조 시험은 원본 폴더가 있을 때만 실행하고, 고정 자료 시험은 항상 실행합니다.

이 폴더의 여섯 파일을 저장소 루트에 올립니다(`.github/workflows/site.yml` 경로 유지, `site/` 제외).
저장소 Settings → Pages → Source를 GitHub Actions로 설정합니다.
main push·수동 실행·매일 한국시간 06:10에 시험 후 제작하고 게시합니다. 예약 실행은 지연될 수 있습니다.
Settings → Secrets and variables → Actions → Variables에서 선택적으로 `NAVER_VERIFY`, `GOOGLE_VERIFY`를 설정하면
첫 페이지에 검색엔진 확인 meta가 들어갑니다.
