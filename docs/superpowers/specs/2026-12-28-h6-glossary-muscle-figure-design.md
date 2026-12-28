# H6. 용어 설명 + 근육 위치 — 설계

작성: 2026-12-28 · 고침: 2026-12-28 (Claude 검토 1차 반영) · 로드맵: [`docs/ROADMAP.md`](../../ROADMAP.md) H6 · 의도: [`docs/intent/h6-glossary-muscle-figure.md`](../../intent/h6-glossary-muscle-figure.md) · 다음 버전: **pp-v32** (`js/app.js`의 `BUILD`와 `sw.js`의 `VERSION`을 함께 올립니다)

## 왜
테스터가 RIR, 세트 종류·슈퍼세트, 기록·성장 탭 용어(추정 1RM, 볼륨, 디로드), 운동이 쓰는 부위를 헷갈려 했습니다. 앱을 나가 검색하지 않고 그 자리에서 알 수 있게 합니다.

## 사용자와 정한 것 (2026-12-28 인터뷰)
| 질문 | 결정 |
|---|---|
| 설명할 용어 | RIR, 워밍업·드롭·실패 세트, 슈퍼세트, 추정 1RM, 볼륨, 디로드 |
| 여는 방법 | 용어 옆 (i)를 누름 |
| 몸 그림 위치 | 운동 화면의 "자세 가이드"를 펼친 안, 맨 위. 주 근육은 진하게, 보조 근육은 연하게 |
| 제약 | 오프라인, 한국어·영어, 테마 4개, 세트 입력을 방해하지 않음 |

## 1. 용어 글
`js/app.js`에 `TERMS` 상수 하나를 둡니다: `{ id: { t: 제목, p: [문단…] } }`. 글은 `tr()`로 감싼 고정 글이고, 영어는 `js/i18n-en.js`의 `EN_DICT`에 넣습니다. 새 파일이 없으므로 `sw.js`의 `SHELL` 목록은 그대로입니다.

| id | 제목 | 글 (한국어) | 맞춰야 할 코드 |
|---|---|---|---|
| `rir` | RIR (여유 반복) | "세트를 끝냈을 때 몇 회 더 할 수 있었는지예요. 2는 '2회쯤 더 할 수 있었다', 0은 '더는 못 했다'는 뜻이에요." / "숫자가 미리 골라져 있으면 누르지 않아도 그 값이 기록돼요(보통 목표 RIR). 실제와 다르면 바꿔 주세요. 증량 제안을 켠 운동은 이 값을 봐요." / "버티는 운동은 '몇 초 더 버틸 수 있었는지'를 느낌으로 골라 주세요. 세트 줄의 @2는 RIR 2예요." | `buildExercise`(목표 RIR을 미리 넣음), `insertWarmups`(비워 둠), `addSet`(마지막 본 세트 값을 복사), `suggest`, `setCur` |
| `warmup` | 워밍업 세트 (W) | "본 세트 전에 가볍게 몸을 푸는 세트예요. 운동 기록의 볼륨, 완료 세트 수, 신기록에는 들어가지 않아요. 운동 중 진행 표시(예: 1/6세트)에는 들어가요." | `isCounted`, `isMain`, `doneSets`·`totalSets` |
| `drop` | 드롭 세트 (D) | "앞 세트를 끝내고 무게를 낮춰 쉬지 않고 바로 이어서 하는 세트예요. 볼륨과 세트 수에는 들어가고, 신기록과 증량 제안에는 들어가지 않아요." | `afterSet`, `isCounted`, `isMain` |
| `failure` | 실패 세트 (F) | "더는 못 할 때까지 하는 세트예요. RIR은 0으로 기록되고, 볼륨과 신기록에 모두 들어가요." | `setType`, `isMain` |
| `superset` | 슈퍼세트 | "두 운동을 번갈아 하는 방법이에요. 첫 운동 세트 뒤에는 쉬지 않고 둘째 운동으로 넘어가고, 둘째 운동 뒤에 쉬어요." | `afterSet` |
| `e1rm` | 추정 1RM | "딱 한 번 들 수 있는 최대 무게를 계산으로 추정한 값이에요. 직접 들어 본 기록이 아니에요." / "무게 × (1 + 반복 ÷ 30)으로 계산해요. 예: 60kg × 10회 → 80kg. 12회를 넘는 세트는 정확하지 않아 계산하지 않아요." / "덤벨은 한 손 무게로, 맨몸 운동은 체중을 빼고 추가한 무게로만 계산해요. 추가한 무게가 없으면 표에는 '–'로 나오고 그래프에는 0으로 그려져요. 보조 무게를 쓰는 어시스트 머신에서는 맞지 않으니 참고하지 마세요." | `e1rm`, `MODES`, `assist` |
| `volume` | 볼륨 | "무게 × 반복을 모두 더한 값이에요. 60kg × 10회를 3세트 하면 1,800kg이에요." / "덤벨처럼 한 손 무게로 적는 운동은 양손을 더해 2배로 세요. 맨몸 운동은 기록한 체중을 더해요. 시간·스프링 운동과 워밍업 세트는 들어가지 않아요. 보조 무게를 쓰는 어시스트 머신은 보조 무게로 계산되니 참고하지 마세요." | `setVolume`, `isCounted` |
| `deload` | 디로드 | "피로를 풀려고 며칠에서 한 주쯤 일부러 가볍게 하는 기간이에요. 평소보다 무게나 세트 수를 줄여요." / "최근 피로·컨디션·만족도 기록이나 몇 주 연속으로 운동했는지를 보고 제안해요. 꼭 따라야 하는 건 아니에요." | `recoveryAdvice` |

### 영어 글
앱에 이미 있는 말("Est. 1RM", "Total volume", "reps left", "Deload suggested")에 맞춥니다.

| id | 제목 | 글 |
|---|---|---|
| `rir` | RIR (reps left) | "How many more reps you could have done when the set ended. 2 means about two more; 0 means none." / "If a number is already picked, it is saved even if you don't tap it (usually your target RIR). Change it if it felt different. Exercises with weight suggestions use this number." / "For timed holds, pick by feel how much longer you could have held. @2 in a set row means RIR 2." |
| `warmup` | Warm-up set (W) | "A light set to get ready before your work sets. It doesn't count toward volume, completed sets or records in your log. It does count in the progress shown during a workout (like 1/6 sets)." |
| `drop` | Drop set (D) | "Right after a set, lower the weight and keep going without rest. It counts toward volume and sets, but not toward records or weight suggestions." |
| `failure` | Failure set (F) | "A set you do until you can't do another rep. RIR is saved as 0. It counts toward both volume and records." |
| `superset` | Superset | "Two exercises done back to back. After a set of the first, go straight to the second; rest after the second." |
| `e1rm` | Est. 1RM | "An estimate of the most you could lift once. It is calculated, not something you lifted." / "Weight × (1 + reps ÷ 30). Example: 60kg × 10 reps → 80kg. Sets over 12 reps are left out because the estimate gets unreliable." / "Dumbbells use the weight in one hand. Bodyweight exercises use only the weight you add, not your body; with none added, tables show '–' and the chart shows 0. Ignore it on assisted machines, where the number is the help you get." |
| `volume` | Volume | "Weight × reps, added up. 60kg × 10 reps for 3 sets is 1,800kg." / "Exercises logged per hand, like dumbbells, count both hands (×2). Bodyweight exercises add your logged body weight. Timed and spring exercises and warm-up sets are not included. Ignore it on assisted machines, where it adds up the help you get." |
| `deload` | Deload | "A few days to a week of deliberately lighter training to shed fatigue: less weight or fewer sets than usual." / "It's suggested from your recent fatigue, condition and satisfaction ratings, or from many weeks of training in a row. You don't have to follow it." |

글과 계산이 어긋나지 않게, 테스트가 `e1rm(60, 10) === 80`과 볼륨 예시 1,800을 실제 함수로 확인합니다.

## 2. 여는 방법: 화면에서는 시트, 시트 안에서는 접이식
이미 열린 시트에서 새 시트를 열면 앞 시트가 사라지고, 입력 중인 값도 잃습니다(`renderSheet`는 시트 하나만 그림). 그래서 둘로 나눕니다.

### 2-1. 화면(`#app`)의 (i) → 새 시트 `term`
- 버튼: `<button class="tb" data-a="term" data-id="rir">글자 + icon('info')</button>`. 여러 용어는 `data-id="e1rm,volume"`처럼 쉼표로 잇습니다. 용어 글자까지 버튼이어서 누르기 쉽습니다. `aria-label`은 "RIR 설명"처럼 읽힙니다.
- 동작: `A.term(id, el)`이 `TERMS`에 있는 id만 골라 `ui.sheet = { type: 'term', ids }`로 두고 `renderSheet()`만 부릅니다. `render()`는 부르지 않아 입력 칸과 스크롤이 그대로입니다. 아는 id가 하나도 없으면 아무 일도 하지 않습니다.
- 시트: 제목(용어가 하나면 그 이름, 여럿이면 "용어 설명"), 용어마다 소제목과 문단, [확인] 버튼.
- 포커스 되돌리기: iPhone Safari는 누른 버튼에 포커스를 주지 않아 `document.activeElement`로는 연 버튼을 알 수 없습니다. 무게 칸에 포커스가 남아 있으면 닫을 때 그 칸으로 돌아가 키보드가 뜰 수도 있습니다. 그래서 `openRanks`(REV-F-002)처럼 `renderSheet()` 뒤에 `opener = el`, `openerKey = [data-a="term"][data-id="…"]`(`CSS.escape` 사용)를 직접 넣습니다.
- 오늘·성장·기록 상세의 `.week` 칸 안에서는 `align-self: flex-start; text-align: left`와 옆 이름표와 같은 글자 크기·굵기를 씁니다. 버튼 기본값은 가운데 정렬이라 옆 칸과 어긋나기 때문입니다.

| 곳 | 용어 |
|---|---|
| 운동 화면 세트 입력의 RIR 이름표(일반·실패 세트 모두) | `rir` |
| 오늘 탭 "디로드 제안" 제목 (`level === 'deload'`일 때만) | `deload` |
| 오늘 탭·성장 탭·기록 상세의 "총 볼륨" 칸 | `volume` |
| 성장 탭 "운동별 추이" 제목 옆 (kg 방식 운동을 골랐을 때만) | `e1rm,volume` |
| 기록 상세 요약 아래 "용어 설명 (i)" 버튼 하나 | `rir,e1rm,warmup,drop,failure` |

- 기록 상세의 표는 운동마다 있고 열이 5개라 좁습니다. 열 제목마다 (i)를 넣지 않고 위에 버튼 하나만 둡니다.
- 성장 탭의 "추정 1RM"·"볼륨" 선택은 이미 버튼이라 그 안에 (i)를 넣을 수 없습니다. 그래서 제목 옆에 둡니다.

### 2-2. 시트 안 → `<details class="tip" data-i="tip">`
시트를 다시 그리지 않고 그 자리에서 펼칩니다. 입력 중인 값이 남습니다.

| 시트 | 줄 제목 | 용어 |
|---|---|---|
| 세트 종류(`setType`) | "세트 종류 설명" | `warmup`, `drop`, `failure` |
| 운동 순서(`exlist`) | "슈퍼세트가 뭔가요?" | `superset` |
| 루틴 항목(`item`), 운동 정보(`exedit`)의 목표 RIR이 든 `.grid2`가 닫힌 바로 뒤(`label` 밖) | "RIR이 뭔가요?" | `rir` |

- `exlist`는 ↔를 누를 때마다 다시 그려져 접힙니다. `exedit`도 중량 기준을 바꾸면 다시 그려집니다. 기존 `toggle` 처리(`app.js:1564`)에 `if (ev.target.dataset?.i === 'tip' && ui.sheet) ui.sheet.tip = ev.target.open`을 더하고, 네 시트 모두 다시 그릴 때 `open`을 붙입니다. `ui.sheet`는 저장하지 않으므로 저장 데이터는 바뀌지 않습니다.
- 위치: `setType`은 종류 목록 아래, `exlist`는 기존 안내 문장 아래입니다.
- 키보드: 시트의 Tab 가두기 목록(`app.js:1567`)에 `summary`가 없어, 마지막 버튼 뒤의 설명에 닿지 못합니다. 목록에 `summary`를 더합니다.
- 운동 마무리·완료 시트의 "볼륨"에는 넣지 않습니다. 같은 말이 오늘·성장·기록 상세에 있고, 마무리 시트에는 메모 입력이 있습니다.
- "세트 완료 · 슈퍼세트" 버튼에도 넣지 않습니다. 슈퍼세트는 운동 순서 시트에서만 묶을 수 있어, 묶는 자리에서 설명합니다.

### 2-3. RIR 이름표의 모양
- `css/apple.css:71`은 `.rir > button.chip:first-of-type`으로 첫 숫자 칸의 모서리를 둥글게 합니다. `.rir` 바로 아래에 다른 `button`이 먼저 오면 이 규칙이 깨집니다. 그래서 **`<span class="rirlab">` 안에** 버튼을 넣고, `span`은 그대로 둡니다.
- 이름표 폭(50px)과 숫자 칸 크기는 그대로입니다. "RIR" 옆에 11px쯤의 작은 아이콘을 붙입니다.
- 실패 세트에는 숫자 칸이 없어 줄 높이가 약 25px로 줄어듭니다. `.panel .rir`에 `min-height`(기본 36px, IRON 38px)를 주어 일반 세트와 높이를 맞춥니다.
- 버튼은 그 줄 높이를 채우고, 보이지 않는 `::after`로 위아래 빈 간격까지만 넓힙니다. **이웃 버튼을 덮지 않는 것이 44px보다 먼저입니다.**

## 3. 쓰는 근육 그림
- 위치: `guideHTML(e)`의 맨 위. 자세 가이드는 기본으로 접혀 있고 `ui.guideOpen`이 펼침을 기억하므로, 운동 화면 길이는 펼쳤을 때만 늘어납니다.
- 근육: `L.muscleCredits(e)`를 다시 씁니다. 1이면 주, 0.5면 보조입니다. 중복, 모르는 이름, 목록이 아닌 값을 이미 걸러 줍니다. 결과가 비면 그림을 넣지 않습니다.
- 가이드의 다른 글처럼 운동 라이브러리의 값을 씁니다. 운동이 라이브러리에서 지워졌으면 지금처럼 "운동 정보가 삭제되었습니다"만 나옵니다.
- 그리기: H4의 `BODY`, `BODY_SIL`, `RR`, `MIR`을 다시 씁니다. 몸 윤곽을 그리는 부분과 근육 하나의 `path`를 만드는 부분만 작은 함수로 빼서 `recFigure`와 함께 씁니다. **회복 지도의 HTML 결과는 한 글자도 바뀌지 않아야 합니다.**
- 앞·뒤를 늘 함께 보여 줍니다. 누를 수 없는 그림입니다: `role="img"`, `aria-label`은 "쓰는 근육 (앞): 가슴, 어깨"이고, 그 면에 칠한 근육이 없으면 "쓰는 근육 (앞): 없음"입니다.
- 그림 아래에 글로도 적습니다: "■ 주 근육: 가슴 · □ 보조 근육: 어깨, 삼두". 보조가 없으면 그 부분은 뺍니다. 색을 구분하지 못해도 알 수 있게 하기 위해서입니다.
- 클래스는 새로 `.mfig`, `.mf`, `.mf.sub`를 씁니다. `.rm`(누르는 모양)과 회복 색(`--rec-*`)은 쓰지 않습니다. 회복 상태로 잘못 읽히지 않게 하기 위해서입니다.
- 색: 주 근육은 `--amber`로 꽉 채웁니다. 보조 근육은 같은 색 35% 채움에 **`--amber` 테두리**를 둡니다. 옅은 채움만으로는 몸 윤곽(`--line`)과의 대비가 1.6~1.7이라 부족합니다. 테두리 색과 윤곽의 대비는 기본·IRON 4.34, 라이트 3.52, 핑크 3.48로 모두 3 이상입니다.
- 폭: 그림 하나에 최대 110px. 회복 지도(150px)보다 작게 해서 자세 글이 바로 이어 보이게 합니다.

## 4. 바꾸는 파일
| 파일 | 내용 |
|---|---|
| `js/app.js` | `TERMS`, `termBtn`·`termTip` 도우미, `term` 시트와 동작, 위 표의 자리, `muscleFigure`, `toggle` 처리, Tab 목록의 `summary`, `BUILD` |
| `js/i18n-en.js` | 새 글의 영어 |
| `css/app.css` | `.tb`, `.tip`, `.mfig`, `.mf`, `.panel .rir`의 `min-height`. 필요하면 `light.css:61`의 글자색 목록에 추가 |
| `sw.js` | `VERSION` |
| `package.json`, `tests/terms.mjs` | 새 화면 테스트와 `verify`에 추가 |

저장 데이터, 백업, 마이그레이션은 바꾸지 않습니다. `js/logic.js`와 `js/session.js`도 바꾸지 않습니다.

## 5. 테스트
새 `tests/terms.mjs` (다른 테스트와 겹치지 않는 포트 4209):
1. 운동 화면의 RIR을 누르면 설명이 나오고, 닫으면 입력하던 무게·반복·RIR과 스크롤이 그대로이며 포커스가 그 버튼으로 돌아옵니다.
2. 실패 세트에서도 RIR 설명이 열립니다.
3. 버튼을 넣은 뒤에도 RIR 숫자 칸 5개의 폭·높이가 서로 같고, 첫 칸의 왼쪽 모서리와 마지막 칸의 오른쪽 모서리가 둥급니다(기본 테마).
4. 세트 종류 시트에서 설명을 펼친 뒤에도 종류를 고를 수 있습니다.
5. 운동 순서 시트에서 설명을 펼치고 ↔를 눌러도 펼친 채로 있습니다.
6. 루틴 항목 시트에서 숫자를 고친 뒤 설명을 펼쳐도 고친 값이 남고 저장됩니다. 운동 정보 시트도 같습니다.
7. 디로드 제안이 있을 때만 `deload` 버튼이 있고, 휴식 제안에는 없습니다.
8. 총 볼륨 (i)가 오늘·성장·기록 상세에서 열립니다. 성장 탭에서 시간·스프링 운동을 고르면 `e1rm,volume` 버튼이 없습니다.
9. 근육 그림: 주·보조 근육에 맞는 영역만 칠하고, 앞·뒤에 모두 있는 근육(전완, 종아리)은 두 그림에 나옵니다. 같은 근육이 주·보조에 모두 있으면 주로 칠합니다. 근육이 없거나 이상한 값이면 그림이 없고 오류도 없습니다.
10. 영어 320px에서 `.week`의 세 숫자 위치(top)가 같습니다. 폭 320px과 390px에서 가로 스크롤이 생기지 않습니다. 한국어·영어, 테마 4개에서 봅니다.
11. 예시 숫자: `e1rm(60, 10)`은 80, 60kg × 10회 × 3세트 볼륨은 1,800입니다. 맨몸 +10kg × 5회의 추정 1RM은 11.67이고, 추가 무게가 없으면 0입니다.
12. 없는 용어 id로 `A.term`을 불러도 시트가 열리지 않습니다.
13. 무게 칸에 포커스를 둔 채 `A.term(id, el)`을 부르고 닫으면 포커스가 (i) 버튼에 있습니다(iPhone Safari 상황).
14. 테마 4개 × (일반, 실패, 버티는 운동의 실패, 완료한 실패)에서 RIR 버튼과 이웃한 버튼의 가장자리 안쪽 1px을 누르면 그 이웃 버튼이 잡힙니다(`elementFromPoint`).
15. 네 시트 모두 Tab과 Shift+Tab으로 설명 줄에 닿고 Enter로 펼쳐집니다.
16. 회복 지도: `recFigure`를 고치기 **전에** 고정 시각·고정 데이터로 `.recfig`의 `innerHTML`을 떠 두고, 고친 뒤와 똑같은지 비교합니다.

기존 테스트: `tests/i18n.mjs`에 새 시트와 펼친 설명의 한글 누출 검사를 더합니다. `tests/recovery.mjs`는 고치지 않고 그대로 통과해야 합니다. 다만 이 테스트는 그림 모양까지 비교하지 않으므로, 그림이 안 바뀐 증거는 16번입니다. 마지막에 `npm run verify` 전체를 통과시킵니다.

## 6. 완료 확인
- `npm run verify` 통과, 테마 4개 × 한국어·영어 캡처로 눈으로 확인
- iPhone에서 (i) 누르기 쉬움, 그림 크기, 라이트·핑크 테마의 주·보조 구분 확인
- 헷갈려 했던 테스터에게 다시 보여 주고 네 가지를 알 수 있는지 묻기

## Out of scope
- 자세 이미지·GIF, 분할 선택, 새 근육 종류, 회복 계산 변경
- 운동 목록이나 운동 화면에 항상 보이는 그림, 운동 정보 편집 시트의 그림
- 용어 검색·용어집 화면, 사용자가 설명을 고치는 기능

## Claude 검토 1차 반영 (판정 REVISE, 2026-12-28)
사용자 결정으로 이번 spec 검토는 Codex 대신 새 Claude 검토자(읽기 전용)가 봤습니다. spec도 Claude가 썼으므로 같은 회사 모델의 검토이며, Codex 교차 승인이 아닙니다. 지적 11개(높음 0, 보통 6, 낮음 5)를 모두 받아들였습니다. 반영한 뒤의 spec은 다시 검토하지 않았습니다.

| 번호 | 지적 | 처리 |
|---|---|---|
| C1-01 (medium) | 추정 1RM 설명이 맨몸·덤벨·어시스트 머신에서 틀림 | §1에 문단 추가, 테스트 11 |
| C1-02 (medium) | "누르지 않으면 목표 RIR이 기록"이 워밍업 계산·세트 추가에서 틀림 | §1 글 고침 |
| C1-03 (medium) | 워밍업이 운동 중 진행 표시에는 들어감 | §1 글 고침 |
| C1-04 (medium) | iPhone Safari에서 닫을 때 포커스가 무게 칸으로 갈 수 있음 | §2-1, 테스트 13 |
| C1-05 (medium) | 실패 세트 줄이 낮아 넓힌 영역이 이웃 버튼을 덮음 | §2-3, 테스트 14 |
| C1-06 (medium) | 키보드로 시트 안 설명에 닿지 못할 수 있음 | §2-2, 테스트 15 |
| C1-07 (low) | 목표 RIR 설명의 위치가 모호함 | §2-2 |
| C1-08 (low) | 기존 회복 테스트는 그림이 같다는 증거가 아님 | 테스트 16 |
| C1-09 (low) | 요약 칸 안 버튼의 정렬·줄바꿈 | §2-1, 테스트 10 |
| C1-10 (low) | 펼침 상태 저장에 확인 조건이 없음 | §2-2 |
| C1-11 (low) | 영어 글이 없음 | §1 영어 글 |

## 구현하며 정한 것 (2026-12-28)
- `.week`는 칸 전체가 누르는 영역입니다. 이름표는 늘 한 줄입니다. 화면 폭 389px 이하에서는 칸의 좌우 여백을 8px로, 350px 이하에서는 이름표를 11px로 줄여 세 숫자의 높이를 맞춥니다.
- 영어 오늘 탭의 "Workouts this week"는 옆 칸과 겹치거나 두 줄이 되어 성장 탭과 같은 "Workouts"로 줄였습니다.
- 시트를 열자마자 Shift+Tab을 누르면 포커스가 시트 밖으로 나가던 원래 문제를 같은 줄에서 고쳤습니다(테스트 15가 요구).
- 성장 탭 버튼은 제목 오른쪽에 "추정 1RM · 볼륨 (i)"로 보입니다.

## 검사 안내 (spec 항목 → 구현 위치)
| spec | 구현 | 테스트 |
|---|---|---|
| §1 용어 글 | `js/app.js` `TERMS`, `js/i18n-en.js` 끝의 H6 묶음 | `terms.mjs` 숫자 예시, `i18n.mjs` |
| §2-1 화면의 (i) | `termBtn`, `rirLab`, `A.term`, `SHEETS.term`, `.tb` | G1~G4, G9~G11 |
| §2-2 시트 안 설명 | `termTip`, `toggle` 처리, Tab 가두기, `.tip` | G6~G8 |
| §2-3 RIR 모양 | `rirLab`, `.panel .rir`(app.css, apple.css), `.rirlab .tb` | G5 |
| §3 근육 그림 | `muscleFigure`, `bodySil`, `musPaths`, `guideHTML`, `.mfig`·`.mf` | G12, G13 |
| §3 회복 지도 불변 | `recFigure` | `tests/fixtures/recfig-v31.json`(고치기 전 pp-v31에서 뜬 값) |
| §5-10 좁은 화면 | `.week`의 `@media (max-width: 389px)`, `350px` | G14 |

## Claude 코드 검사 1차 (판정 REVISE, 2026-12-28)
사용자 결정으로 새 Claude 검토자(읽기 전용)가 봤습니다. Codex 교차 승인이 아닙니다. 4개를 모두 고쳤습니다. WebKit이 없어 실제 iPhone Safari는 확인하지 못했습니다.

| 번호 | 지적 | 처리 |
|---|---|---|
| H6-CR-01 (medium) | 영어 351~376px에서 "Total volume (i)"가 두 줄이 되어 숫자 높이가 어긋남 | 이름표를 늘 한 줄로, 389px 이하 여백 줄임, 테스트 폭에 351·375px 추가 |
| H6-CR-02 (low) | 추가 무게 없는 맨몸 운동은 그래프에 '–'가 아니라 0으로 나옴 | 설명 글 고침 |
| H6-CR-03 (low) | 볼륨 설명에 어시스트 머신 예외가 없음 | 설명 글 고침 |
| H6-CR-04 (low) | 영어 "This week"로는 운동 횟수인지 알 수 없음 | "Workouts"로 바꿈 |
