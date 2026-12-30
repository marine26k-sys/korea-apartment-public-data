# Korea Apartment Public Data

국토교통부 실거래, 청약 공고, 한국부동산원 가격·지수, LH 분양 공고, 입주물량 공개 데이터를 정기적으로 수집해 JSON 파일로 제공하는 저장소입니다.

## 데이터

- `data/analyze/<지역코드>/<YYYYMM>.json`: 아파트 매매 실거래
- `data/presale/<지역코드>/<YYYYMM>.json`: 아파트 분양권 실거래
- `data/rent/<지역코드>/<YYYYMM>.json`: 아파트 전월세 실거래
- `data/cheongyak.json`: 청약 공고
- `data/reb-apartment-prices.json`: 한국부동산원 아파트 평균·중위가격
- `data/reb-weekly-index.json`: 한국부동산원 아파트 매매가격지수
- `data/lh-sale.json`: LH 분양주택 공고
- `data/move-in.json`: 입주예정물량과 준공 이력
- `data/trade-batch-status.json`: 최근 실거래 수집 상태
- `data/manifest.json`: 데이터 파일 수와 갱신 시각

지원 지역은 서울·경기·인천·부산의 98개 지역입니다. 실거래는 최근 73개월을 보관하고, 최근 4개월은 정기 실행마다 다시 확인합니다. 매주 월요일(한국시간 04:07)에는 늦게 등기된 매매 거래의 동(aptDong)까지 반영하도록 매매 최근 12개월을 한 번 더 확인합니다.

## 출처

- 국토교통부 실거래가 공개시스템 Open API
- 청약홈 분양정보
- 한국부동산원 부동산통계정보시스템(R-ONE) Open API
- 한국토지주택공사 LH청약플러스 공공데이터 API
- 한국부동산원·부동산R114 공동주택 입주예정물량, 국토교통부 주택건설실적통계

각 데이터의 원본 값은 출처 기관의 공개 내용을 기준으로 합니다. 분양권 면적은 원본 값을 그대로 저장합니다.

## 수집

일부 수집에는 인증키가 필요합니다. GitHub Actions에서는 저장소 secret `DATA_GO_KR_KEY`, `REB_RONE_API_KEY`, `LH_DATA_GO_KR_KEY`를 사용합니다.

```sh
DATA_GO_KR_KEY=... node scripts/collect-trades.mjs
python3 scripts/collect-cheongyak.py
REB_RONE_API_KEY=... node scripts/collect-reb-apartment-prices.mjs
REB_RONE_API_KEY=... node scripts/collect-reb-weekly-index.mjs
LH_DATA_GO_KR_KEY=... python3 scripts/collect-lh-sale.py
node scripts/collect-move-in.mjs
node scripts/collect-move-in-history.mjs
node scripts/build-manifest.mjs
node scripts/check-public-boundary.mjs
```

## 범위

이 저장소는 공공데이터 원본 수집만 담당합니다. 파생 통계나 별도 서비스 화면은 포함하지 않습니다.
