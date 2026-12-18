# Korea Apartment Public Data

국토교통부 실거래 공개 데이터와 청약홈 공고 데이터를 정기적으로 수집해 JSON 파일로 제공하는 저장소입니다.

## 데이터

- `data/analyze/<지역코드>/<YYYYMM>.json`: 아파트 매매 실거래
- `data/presale/<지역코드>/<YYYYMM>.json`: 아파트 분양권 실거래
- `data/rent/<지역코드>/<YYYYMM>.json`: 아파트 전월세 실거래
- `data/cheongyak.json`: 청약 공고
- `data/trade-batch-status.json`: 최근 실거래 수집 상태
- `data/manifest.json`: 데이터 파일 수와 갱신 시각

지원 지역은 서울·경기·인천·부산의 98개 지역입니다. 실거래는 최근 73개월을 보관하고, 최근 4개월은 정기 실행마다 다시 확인합니다.

## 출처

- 국토교통부 실거래가 공개시스템 Open API
- 청약홈 분양정보

각 데이터의 원본 값은 출처 기관의 공개 내용을 기준으로 합니다. 분양권 면적은 원본 값을 그대로 저장합니다.

## 수집

실거래 수집에는 공공데이터포털 인증키가 필요합니다. GitHub Actions에서는 저장소 secret `DATA_GO_KR_KEY`를 사용합니다.

```sh
DATA_GO_KR_KEY=... node scripts/collect-trades.mjs
python3 scripts/collect-cheongyak.py
node scripts/build-manifest.mjs
node scripts/check-public-boundary.mjs
```

## 범위

이 저장소는 실거래와 청약 공고 원본 수집만 담당합니다. 파생 통계나 별도 서비스 화면은 포함하지 않습니다.
