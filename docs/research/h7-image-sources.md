# H7 그림 자료 조사 (2026-12-31)

의도: [h7-form-images-muscle-figure.md](../intent/h7-form-images-muscle-figure.md). 후보 그림을 실제로 받아 눈으로 비교했습니다. 앱에는 아직 넣지 않았습니다.

## 쓸 자료
| 용도 | 자료 | 라이선스 | 근거 |
|---|---|---|---|
| 자세 그림 | [everkinetic/data](https://github.com/everkinetic/data) 커밋 `446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6` (원작 Greg Priday, Everkinetic) | CC BY-SA 4.0 | LICENSE.md. 관리자가 [상업적 사용 가능, 출처 표시, 고친 그림만 같은 라이선스로 공개](https://github.com/everkinetic/data/issues/7)라고 답함 |
| 근육 그림·회복 지도 | [Jsplice/MuscleMap](https://github.com/Jsplice/MuscleMap) 커밋 `170cfacda79376dd59ac0cf2f7dfab8ff9f4443a`의 `male-front.ts`, `male-back.ts` | MIT | ASSET_PROVENANCE.md에 직접 따라 그린 원본 벡터라고 적혀 있음 |

그림은 고치지 않고 쓰는 것이 기본입니다. 자르기·색 바꾸기·선 고치기를 하면 바꿨다고 적고, 고친 그림은 CC BY-SA 4.0으로 둡니다. 법률 검토는 받지 않았습니다.

## 쓰지 않을 자료
- [free-exercise-db](https://github.com/yuhonas/free-exercise-db): README가 그림을 공개 자료로 여기지 말라고 하고, 관리자도 출처를 모름
- [react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter): 코드는 MIT지만 몸 그림의 출처를 묻는 #102, #111에 답이 없음
- wger의 사용자 업로드 그림: 다른 회사 로고가 보이는 것이 있어 출처를 믿기 어려움

## 22개 운동
| 운동 id | Everkinetic (시작 → 끝) | 판정 |
|---|---|---|
| incline-db-press | 0061 relaxation → tension | 맞음 |
| machine-chest-press | 0066 relaxation → tension | 맞음 |
| cable-fly | 0048 relaxation → tension | 비슷함: 그림은 상체를 많이 숙임 |
| shoulder-press | images-web dumbbell-shoulder-press 1 → 2 (PNG만 있음) | 맞음 |
| lateral-raise | 0018 relaxation → tension | 맞음 |
| rope-pushdown | 0206 relaxation → tension | 맞음 |
| lat-pulldown | images-web wide-grip-lat-pull-down 2 → 1 (PNG만 있음, 순서 반대) | 맞음 |
| seated-cable-row | 0025 relaxation → tension | 맞음 |
| ez-bar-curl | 0226 relaxation → tension | 맞음 |
| hammer-curl | 0227 relaxation → tension | 맞음 |
| leg-press | 0127: 앱 설명의 시작 자세에 맞춰 순서 확인 | 맞음 |
| romanian-deadlift | 0118 tension → relaxation (순서 반대) | 비슷함: 무릎과 상체를 많이 굽힘. 사용자 확인 필요 |
| leg-extension | 0142 relaxation → tension | 맞음 |
| seated-leg-curl | 0119 relaxation → tension | 맞음 |
| standing-calf-raise | 0282 relaxation → tension | 맞음 |
| reverse-crunch | 0287 relaxation → tension | 맞음 |
| cable-crunch | 0288 | **다름**: 앉아서 함(앱은 무릎 꿇기) |
| ab-wheel-rollout | 0286 | **다름**: 휠 대신 바벨(움직임은 같음) |
| overhead-cable-ext | 없음 | **빠짐**: 바벨·덤벨로 서서 하는 그림만 있음 |
| chest-supported-row | 없음 | **빠짐**: 가슴 패드 없는 T바 로우만 있음 |
| reverse-pec-deck | 없음 | **빠짐**: 앞으로 모으는 버터플라이만 있음 |
| hanging-leg-raise | 없음 | **빠짐**: wger에 CC BY-SA 4.0 AI 그림 1장. 그림체가 다름 |

바로 쓸 수 있음 16개(그중 2개는 자세 확인 필요), 빈자리 6개.

## 용량
SVG 한 장이 압축 전 약 20KB. 44장이면 압축 전 1MB 안쪽으로 추정. PNG만 있는 2개는 한 장에 약 220~280KB라 줄여야 함.
