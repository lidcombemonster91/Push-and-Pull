# H7. 자세 그림 + 더 자세한 근육 그림: 설계 (pp-v35)

작성: 2026-12-31 · 의도: [`h7-form-images-muscle-figure.md`](../../intent/h7-form-images-muscle-figure.md) · 그림 조사: [`h7-image-sources.md`](../../research/h7-image-sources.md) · 시안: [`F4.png`](../../research/h7-drafts/F4.png)

## 왜
테스터가 처음 보는 운동에서 무슨 운동인지, 어떻게 움직이는지 몰라 막혔습니다.

## 범위
- 헬스장 기본 루틴 22개 운동의 시작·끝 자세 그림
- 근육 그림과 회복 지도를 새 몸 그림으로 교체
- 하지 않음: 나머지 운동의 그림, GIF, 직접 만든 운동에 그림 넣기, 눌러서 확대하기

## 1. 자세 그림 파일
`img/form/<운동 id>-1.*`(시작), `-2.*`(끝). 운동마다 따로 있어 나중에 하나씩 바꿀 수 있습니다. 사용자 저장 데이터와 백업에는 넣지 않습니다.

| 종류 | 운동 | 형식 |
|---|---|---|
| Everkinetic SVG 그대로 (14개) | incline-db-press(0061), machine-chest-press(0066), cable-fly(0048), lateral-raise(0018), rope-pushdown(0206), seated-cable-row(0025), ez-bar-curl(0226), hammer-curl(0227), leg-press(0127), romanian-deadlift(0118), leg-extension(0142), seated-leg-curl(0119), standing-calf-raise(0282), reverse-crunch(0287) | SVG, 장당 약 23KB |
| Everkinetic PNG를 줄임 (2개) | shoulder-press, lat-pulldown | 긴 변 480px PNG, 장당 약 80KB |
| 고친 그림 (6개) | ab-wheel-rollout, overhead-cable-ext, cable-crunch, hanging-leg-raise, chest-supported-row, reverse-pec-deck | 긴 변 480px PNG |

- 순서: lat-pulldown은 원본 2 → 1, romanian-deadlift와 leg-press는 tension → relaxation(편 자세에서 시작해 내림). 나머지는 relaxation → tension.
- 총용량 상한 **3MB**. 예상은 약 2MB입니다.
- 어느 운동에 그림이 있는지는 `js/data.js`가 아니라 새 파일 `js/form-images.js`의 `{ id: [파일1, 파일2] }` 목록이 정합니다. 목록에 없으면 지금처럼 글만 나옵니다.

## 2. 화면
자세 가이드를 펼치면: **자세 그림(시작 · 끝, 나란히)** → 근육 그림 → 글.
- 지금 가이드는 운동 화면에만 있습니다. 라이브러리에서 운동을 누르면 열리는 **편집 화면 맨 위에 접힌 "자세 가이드"를 새로 넣고**, 같은 `guideHTML`을 씁니다(저장된 값 기준). 새 운동 만들기에는 넣지 않습니다. 펼치고 닫아도 입력 중인 값은 그대로입니다.
- 그림은 선 그림이라 어두운 테마에서도 **흰 카드** 위에 둡니다. 색 반전은 하지 않습니다.
- `alt`는 "{운동 이름} 시작 자세 / 끝 자세"(영어 포함), 아래에 "시작", "끝".
- 가이드를 펼치기 전에는 받지 않습니다(`loading="lazy"`).
- 그림을 못 받으면 그림 칸만 숨기고 글은 그대로 둡니다.

## 3. 저장과 오프라인 (`sw.js`)
- `img/form/` 요청은 앱 파일 묶음(`SHELL`)이 아닌 **`pp-img-1`** 캐시에서 먼저 찾고, 없으면 받아서 넣습니다. 그림 하나가 실패해도 앱 설치와 업데이트는 그대로 됩니다.
- 워커의 `message` 처리기는 받기 전체(캐시에 쓰는 것까지)를 `event.waitUntil`에 겁니다. 그래야 중간에 워커가 꺼지지 않습니다. 그림 하나가 실패해도 다음 그림으로 넘어갑니다.
- **미리 받기:** 앱이 뜨면 `navigator.serviceWorker.ready` 뒤에 그림 목록을 워커에 `postMessage`로 보내고, **워커가** 캐시에 없는 것만 하나씩 받습니다. 첫 방문에서 페이지가 아직 워커의 통제를 받지 않아도 캐시에 들어갑니다. 실패는 무시하고 다음에 열 때 다시 시도합니다.
- 캐시를 채울 때는 `cache: 'reload'`로 받아 브라우저의 HTTP 캐시(10분)에 남은 옛 그림을 넣지 않고, **성공한 응답만** 넣습니다.
- **그림을 바꿀 때는 `pp-img-2`처럼 번호를 올립니다.** 활성화 때 옛 `pp-img-*`를 지웁니다. 바꾼 직후 미리 받기 전에 연결이 끊기면 그동안 글만 나옵니다.
- `js/form-images.js`와 `js/body-paths.js`를 `SHELL`에 넣습니다. 그림 캐시가 비어 있어도 오프라인에서 앱과 글은 열립니다.
- `img/`를 배포 복사 목록(`.github/workflows`)에 넣습니다.

## 4. 근육 그림과 회복 지도
- 새 파일 `js/body-paths.js`: MuscleMap `male-front.ts`, `male-back.ts`의 경로를 앱 근육 이름으로 묶습니다. MIT 고지를 파일 머리에 둡니다. 압축 기준 약 50KB.
- `BODY`, `BODY_SIL`, `RR`, `MIR`을 이것으로 바꿉니다. `muscleFigure`와 `recFigure`의 색, 누르기(`recMuscle`), 근육 계산(`muscleCredits`, `muscleRecovery`)은 바꾸지 않습니다.
- 새 경로의 좌표계는 `0 0 1024 1536`이므로 `muscleFigure`와 `recFigure`의 `viewBox`(지금 `0 0 100 192`)를 함께 바꿉니다. 선 굵기와 선택·키보드 초점 테두리는 `vector-effect: non-scaling-stroke`로 화면 픽셀 기준이 되게 하고, 휴대폰 너비에서 몸 전체와 테두리가 보이는지 확인합니다.

| 앱 근육 | 앞 | 뒤 |
|---|---|---|
| 가슴 | CHEST | |
| 어깨 | SHOULDER_FRONT, SHOULDER_SIDE | SHOULDER_SIDE |
| 후면삼각근 | | SHOULDER_REAR |
| 등 | | LATISSIMUS, RHOMBOID, TRAPEZIUS, LOWER_BACK |
| 이두 / 삼두 | BICEPS / TRICEPS | TRICEPS |
| 전완 | FOREARM | FOREARM |
| 복근 | CORE, OBLIQUE | OBLIQUE |
| 대퇴사두 / 햄스트링 | QUADRICEPS | HAMSTRINGS |
| 둔근 | | GLUTEUS, ABDUCTOR |
| 종아리 | CALVES | CALVES |

나머지(ADDUCTOR, 앞의 ABDUCTOR와 TRAPEZIUS)는 색을 칠하지 않는 몸 바탕입니다.

## 5. 출처 표시
- 설정 화면에 "자세 그림: Everkinetic (CC BY-SA 4.0), 일부 수정 · 근육 그림: MuscleMap (MIT)"와 링크(영어 포함).
- `img/form/LICENSE.md`: 파일마다 원본 번호와 커밋, 바꾼 내용. 고친 그림도 CC BY-SA 4.0입니다.

## 6. 확인
- `tests/shell.test.mjs`(npm test): 목록의 파일이 모두 있고, `img/form`의 그림이 모두 목록과 LICENSE에 있고, 총 3MB 이하이며, `img/`가 배포 목록에 있음
- 단위 테스트: 앱 근육 12개가 모두 새 몸 그림에 있음, 기본 헬스장 루틴의 모든 운동에 그림이 있음
- 새 `tests/form.mjs`(브라우저): 그림 2장과 글, 그림 차단 시 글만, 직접 만든 운동은 글만, 라이브러리에서 가이드를 열고 편집 중인 값 유지, **첫 방문에서 새로 고침 없이** 미리 받은 뒤 오프라인에서 안 열어 본 가이드 열기, `pp-img` 번호를 올리고 같은 주소의 그림이 바뀌면 오프라인에서 새 그림, 그림 캐시가 빈 상태의 오프라인 시작, 테마 4개, 한·영
- 새 몸 그림에 맞춰 기존 테스트를 바꿈: `tests/terms.mjs`의 pp-v31 모양 비교는 앱 근육 × 앞·뒤 짝의 확인으로, `tests/recovery.mjs`의 누를 수 있는 묶음 14개는 **17개**(어깨·삼두·복근·전완·종아리가 앞뒤)로. 번역된 이름, 회복 색, 키보드 초점, 양쪽에서 선택은 계속 확인
- `tests/terms.mjs`의 운동 가이드 근육 그림 확인도 새 짝(어깨·삼두·복근의 앞뒤, 그에 맞는 이름)으로 바꾸고, 순서는 자세 그림 → 근육 그림 → 글로 확인. 주·보조 모양과 눌리지 않는 확인은 그대로
- `npm run verify`
- **iPhone(사용자):** 22개 자세가 맞는지, 근육 그림이 전보다 알아보기 쉬운지, 비행기 모드에서 그림이 보이는지
- **처음 보는 사람 확인(배포 뒤):** 테스터 한 명이 처음 보는 기본 운동을 검색 없이 앱 안 설명만으로 시작하는지 지켜보고, 막힌 그림이나 문장을 적음

## 알고 있는 한계
- cable-crunch(허리·바지 선이 거침)와 reverse-pec-deck(시작 자세의 팔이 흐림)은 품질이 낮습니다. 이후 직접 그린 그림으로 바꿀 첫 후보입니다.
- cable-fly(상체를 많이 숙임), romanian-deadlift(무릎을 많이 굽힘)는 앱 글과 자세가 조금 다릅니다. iPhone 확인 때 판정합니다.
- 라이선스는 문서를 읽고 판단했고 법률 검토는 받지 않았습니다.

## Codex 검토 1차 반영 (gpt-6.2-astra, REVISE)
| 번호 | 지적 | 처리 |
|---|---|---|
| H7-01 (높음) | 첫 방문에서 미리 받은 그림이 캐시에 안 들어갈 수 있음 | 받아들임: 워커가 받음 (3절) |
| H7-02 | 캐시 번호를 올려도 HTTP 캐시의 옛 그림이 들어감 | 받아들임: `cache: 'reload'`, 성공 응답만 (3절) |
| H7-03 | 라이브러리에는 가이드가 없음 | 받아들임: 편집 화면에 가이드 추가 (2절) |
| H7-04 | `form-images.js`가 `SHELL`에 빠짐 | 받아들임 (3절) |
| H7-05 | 기존 근육 그림 테스트가 새 그림과 충돌 | 받아들임 (6절) |
| H7-06 | 테스터가 검색 없이 시작하는지 확인이 없음 | 받아들임 (6절) |

## Codex 검토 2차 반영 (REVISE)
| 번호 | 지적 | 처리 |
|---|---|---|
| H7-07 (높음) | 새 그림의 좌표계가 달라 몸이 화면 밖에 그려지고 테두리가 안 보임 | 받아들임 (4절) |
| H7-08 | 운동 가이드의 기존 근육 그림 테스트 4가지가 새 그림과 충돌 | 받아들임 (6절) |
| H7-09 | 워커가 그림을 받다가 중간에 꺼질 수 있음 | 받아들임 (3절) |

## Codex 검토 3차 (APPROVED)
새 지적 없음. H7-01~09가 해결된 것으로 확인. 그림 내용, 오프라인 동작, iPhone 표시는 구현 뒤 확인 대상. (이 기록은 승인 뒤에 덧붙임.)

## 코드 검사 1차 반영 (2026-12-31)
Codex 검사는 사용률 90%로 중단(지적 없음, 통과 아님). 사용자 결정으로 새 Claude 검토자가 검사: REVISE(보통 2, 낮음 2).

| 지적 | 처리 |
|---|---|
| (보통) 그림 하나가 응답이 없으면 다음 앱 업데이트가 대기 | 고침: 그림당 8초 제한, 새 버전이 있으면 받기 중단. `tests/form.mjs`에 재현 테스트 |
| (보통) chest-supported-row 그림에서 패드가 가슴에 닿지 않아 글과 반대 자세 | 사용자 결정(2026-12-31): 그림을 빼고 글만 표시. 그림은 21개 운동, 42장. 패드에 가슴을 붙인 그림을 구하거나 그리면 다시 넣음 |
| (낮음) reverse-pec-deck 시작 자세의 팔이 흐림 | 알고 있는 한계. iPhone에서 판정 |
| (낮음) 선택 테두리가 가는 근육의 회복 색을 가림 | 고침: 2.2px → 1.4px |
