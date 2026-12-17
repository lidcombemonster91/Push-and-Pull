// Built-in exercise library and default routines. Everything here is copied into user data
// on first launch and is then fully editable.
const DEF = {
  push: { breath: '내릴 때 들이마시고, 밀어 올릴 때 내쉽니다.', tempo: '내리기 2~3초 · 올리기 1~2초 · 반동 없이' },
  pull: { breath: '당길 때 내쉬고, 돌아올 때 들이마십니다.', tempo: '당기기 1~2초 · 이완 2~3초 · 반동 없이' },
  legs: { breath: '내려갈 때 들이마시고, 올라올 때 내쉽니다.', tempo: '내리기 2~3초 · 올리기 1~2초' },
  iso: { breath: '힘을 주는 구간에서 내쉬고, 돌아올 때 들이마십니다.', tempo: '올리기 1~2초 · 내리기 2~3초 · 정점에서 잠깐 멈춤' },
  hold: { breath: '버티는 동안 짧게 계속 숨을 쉽니다. 숨을 참지 않습니다.', tempo: '자세를 만든 뒤 정해진 시간 동안 움직이지 않고 버팁니다.' }, // H5 timed holds
};
const X = (id, ko, name, o) => {
  const d = DEF[o.kind || 'push'];
  return {
    id, name, ko, primary: o.p, secondary: o.s || [], equipment: o.eq, mode: o.mode,
    sets: o.n, repMin: o.r[0], repMax: o.r[1], rir: o.rir ?? 2, rest: o.rest, inc: o.inc,
    setup: o.setup, form: o.form, breath: o.breath || d.breath, tempo: o.tempo || d.tempo, mistakes: o.mis,
    alts: o.alts || [], custom: false, ...(o.assist ? { assist: true } : {}), ...(o.rule ? { rule: o.rule } : {}),
  };
};

export const DEFAULT_EXERCISES = [
  // ---------- Push ----------
  X('incline-db-press', '인클라인 덤벨 프레스', 'Incline Dumbbell Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '덤벨', mode: 'perHand', n: 4, r: [8, 10], rest: 120, inc: 2, rir: 2,
    setup: '벤치 각도를 30°(낮은 인클라인)로 세팅. 덤벨을 무릎 위에 올려 앉은 뒤 킥하듯 가슴 옆으로 올립니다.',
    form: '견갑을 모아 내리고 가슴을 살짝 펴세요. 팔꿈치는 몸통에서 약 45~60° 벌립니다. 손목은 팔뚝 위에 수직으로 유지하고, 위에서 덤벨이 가슴 위에 오도록 모읍니다.',
    mis: '벤치 각도를 너무 높여 어깨 운동이 됨 · 팔꿈치를 90°로 과하게 벌림 · 바닥 구간에서 반동 · 엉덩이가 들림',
    alts: ['machine-incline-press', 'flat-db-press', 'push-up'] }),
  X('machine-chest-press', '머신 체스트 프레스', 'Machine Chest Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '머신', mode: 'machine', n: 3, r: [10, 12], rest: 90, inc: 5,
    setup: '손잡이가 가슴 중간 높이에 오도록 시트 높이 조절. 등을 패드에 붙이고 어깨를 내립니다.',
    form: '견갑을 뒤로 당겨 고정하고 가슴으로 밀어냅니다. 팔을 끝까지 잠그지 말고 살짝 여유를 남깁니다.',
    mis: '어깨가 말려 올라감 · 등이 패드에서 떨어짐 · 팔꿈치 완전 잠금 · 너무 빠른 복귀',
    alts: ['flat-db-press', 'pec-deck', 'push-up'] }),
  X('cable-fly', '케이블 플라이', 'Cable Fly', { p: ['가슴'], s: ['어깨'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso',
    setup: '풀리를 가슴~어깨 높이로 맞추고 한 발 앞으로 내딛어 안정적인 자세를 만듭니다.',
    form: '팔꿈치를 살짝 굽힌 각도를 유지한 채 큰 원을 그리듯 가슴 앞으로 모읍니다. 모을 때 가슴 수축을 느끼고 천천히 벌립니다.',
    mis: '팔을 굽혔다 폈다 하며 프레스처럼 사용 · 어깨가 앞으로 말림 · 몸통 반동',
    alts: ['pec-deck', 'push-up'] }),
  X('shoulder-press', '숄더 프레스', 'Shoulder Press', { p: ['어깨'], s: ['삼두'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2,
    setup: '벤치 등받이를 70~80°로 세팅. 덤벨을 귀 높이에서 시작합니다.',
    form: '갈비뼈를 닫고 복부에 힘을 준 채 머리 위로 밀어 올립니다. 팔꿈치는 몸통 앞 30~45° 방향에 둡니다.',
    mis: '허리를 과하게 꺾음 · 덤벨을 너무 뒤로 보냄 · 어깨를 귀 쪽으로 으쓱함',
    alts: ['machine-shoulder-press', 'cable-lateral-raise'] }),
  X('lateral-raise', '레터럴 레이즈', 'Lateral Raise', { p: ['어깨'], eq: '덤벨', mode: 'perHand', n: 4, r: [12, 15], rest: 60, inc: 1, kind: 'iso', rir: 1,
    setup: '가벼운 덤벨을 몸 옆에 두고 상체를 약간 앞으로 기울입니다.',
    form: '팔꿈치를 살짝 굽히고 팔꿈치를 이끌 듯 어깨 높이까지 올립니다. 새끼손가락이 엄지보다 살짝 높게.',
    mis: '몸을 흔들어 반동 사용 · 승모근으로 으쓱 · 어깨 위로 과하게 올림',
    alts: ['cable-lateral-raise'] }),
  X('rope-pushdown', '로프 푸시다운', 'Rope Pushdown', { p: ['삼두'], eq: '케이블', mode: 'machine', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'iso',
    setup: '풀리를 가장 높은 위치에 두고 로프를 잡습니다. 상체를 약간 앞으로 숙입니다.',
    form: '팔꿈치를 옆구리에 고정하고 아래로 누른 뒤 끝에서 로프를 양옆으로 벌려 수축합니다.',
    mis: '팔꿈치가 앞뒤로 움직임 · 상체로 체중을 실어 누름 · 팔을 끝까지 올리지 않음',
    alts: ['straight-bar-pushdown'] }),
  X('overhead-cable-ext', '오버헤드 케이블 익스텐션', 'Overhead Cable Extension', { p: ['삼두'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso',
    setup: '풀리를 낮은 위치에 두고 등을 돌려 로프를 머리 뒤에서 잡습니다. 한 발을 앞으로.',
    form: '팔꿈치를 귀 옆에 고정하고 앞쪽 위로 펴냅니다. 늘어나는 구간에서 삼두 스트레치를 충분히 느낍니다.',
    mis: '팔꿈치가 벌어짐 · 허리 과신전 · 반동으로 던지듯 폄',
    alts: ['db-overhead-ext', 'rope-pushdown'] }),
  // Push alternatives
  X('machine-incline-press', '머신 인클라인 프레스', 'Machine Incline Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 90, inc: 5, setup: '손잡이가 윗가슴 높이에 오도록 시트 조절.', form: '견갑 고정 후 윗가슴 방향으로 밀어냅니다.', mis: '어깨 말림 · 반동' }),
  X('flat-db-press', '플랫 덤벨 프레스', 'Flat Dumbbell Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, setup: '평평한 벤치에 눕고 견갑을 모아 고정.', form: '팔꿈치 45~60°, 가슴 중간까지 내렸다 밀어 올립니다.', mis: '팔꿈치 과하게 벌림 · 엉덩이 들림' }),
  X('pec-deck', '펙덱 플라이', 'Pec Deck Fly', { p: ['가슴'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '팔꿈치 높이가 어깨 높이가 되게 시트 조절.', form: '가슴을 펴고 팔꿈치로 밀듯 모읍니다.', mis: '어깨 말림 · 손으로만 당김' }),
  X('push-up', '푸시업', 'Push-up', { p: ['가슴'], s: ['어깨', '삼두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 20], rest: 60, inc: 2.5, rir: 2, setup: '손을 어깨너비보다 약간 넓게, 몸을 일직선으로.', form: '코어를 조이고 가슴이 바닥에 닿기 직전까지 내립니다.', mis: '허리 처짐 · 목 앞으로 빼기' }),
  X('machine-shoulder-press', '머신 숄더 프레스', 'Machine Shoulder Press', { p: ['어깨'], s: ['삼두'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 90, inc: 5, setup: '손잡이가 어깨 높이에 오도록 시트 조절.', form: '등을 패드에 붙이고 위로 밀어 올립니다.', mis: '허리 꺾임 · 어깨 으쓱' }),
  X('cable-lateral-raise', '케이블 레터럴 레이즈', 'Cable Lateral Raise', { p: ['어깨'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 1.25, kind: 'iso', setup: '풀리를 가장 낮게, 먼 손으로 핸들을 잡습니다.', form: '팔꿈치를 이끌며 어깨 높이까지 올립니다.', mis: '몸통 반동 · 으쓱' }),
  X('straight-bar-pushdown', '스트레이트 바 푸시다운', 'Straight-Bar Pushdown', { p: ['삼두'], eq: '케이블', mode: 'machine', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '풀리 높게, 바를 어깨너비로 잡습니다.', form: '팔꿈치 고정, 끝까지 눌러 수축.', mis: '팔꿈치 움직임 · 체중 실어 누름' }),
  X('db-overhead-ext', '덤벨 오버헤드 익스텐션', 'Dumbbell Overhead Extension', { p: ['삼두'], eq: '덤벨', mode: 'total', n: 3, r: [10, 15], rest: 60, inc: 2, kind: 'iso', setup: '덤벨 하나를 양손으로 받쳐 머리 위로.', form: '팔꿈치를 모은 채 머리 뒤로 내리고 폅니다.', mis: '팔꿈치 벌어짐 · 허리 꺾임' }),
  // ---------- Pull ----------
  X('lat-pulldown', '랫 풀다운', 'Lat Pulldown', { p: ['등'], s: ['이두', '후면삼각근'], eq: '케이블', mode: 'machine', n: 4, r: [8, 12], rest: 90, inc: 2.5, kind: 'pull',
    setup: '허벅지 패드를 단단히 고정하고 바를 어깨너비보다 약간 넓게 잡습니다.',
    form: '가슴을 펴고 어깨를 내린 뒤 팔꿈치를 바닥으로 끌어내리듯 쇄골 아래까지 당깁니다.',
    mis: '상체를 뒤로 젖혀 반동 사용 · 목 뒤로 당김 · 팔로만 당김 · 어깨 으쓱',
    alts: ['assisted-pull-up', 'pull-up', 'machine-row'] }),
  X('chest-supported-row', '체스트 서포티드 로우', 'Chest-Supported Row', { p: ['등'], s: ['후면삼각근', '이두'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 90, inc: 2.5, kind: 'pull',
    setup: '가슴 패드 높이를 조절해 손잡이를 잡았을 때 팔이 완전히 펴지도록 합니다.',
    form: '가슴을 패드에 붙이고 팔꿈치를 몸 뒤로 보내며 견갑을 모읍니다. 정점에서 1초 멈춤.',
    mis: '가슴이 패드에서 떨어짐 · 어깨 으쓱 · 목 앞으로 내밀기',
    alts: ['one-arm-db-row', 'seated-cable-row', 'machine-row'] }),
  X('seated-cable-row', '시티드 케이블 로우', 'Seated Cable Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '케이블', mode: 'machine', n: 3, r: [10, 12], rest: 75, inc: 2.5, kind: 'pull',
    setup: '발판에 발을 고정하고 무릎을 살짝 굽혀 상체를 곧게 세웁니다.',
    form: '팔꿈치를 옆구리를 스치듯 뒤로 당기고 견갑을 모읍니다. 돌아올 때 등이 늘어나는 느낌을 유지.',
    mis: '상체를 앞뒤로 흔듦 · 허리 둥글게 말림 · 어깨 으쓱',
    alts: ['chest-supported-row', 'machine-row'] }),
  X('reverse-pec-deck', '리버스 펙덱', 'Reverse Pec Deck', { p: ['후면삼각근'], s: ['등'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso',
    setup: '가슴을 패드에 붙이고 손잡이를 어깨 높이로 맞춥니다.',
    form: '팔을 거의 편 채 팔꿈치로 큰 원을 그리듯 뒤로 엽니다.',
    mis: '팔로 당김 · 어깨 으쓱 · 반동', alts: ['face-pull'] }),
  X('ez-bar-curl', 'EZ바 컬', 'EZ-Bar Curl', { p: ['이두'], s: ['전완'], eq: '바벨', mode: 'total', n: 3, r: [8, 12], rest: 75, inc: 2.5, kind: 'pull', rir: 1,
    setup: 'EZ바 안쪽 그립으로 어깨너비로 잡고 팔꿈치를 옆구리에 둡니다.',
    form: '팔꿈치를 고정한 채 말아 올리고 천천히 완전히 펴며 내립니다.',
    mis: '허리 반동 · 팔꿈치가 앞으로 나감 · 내릴 때 힘을 뺌', alts: ['db-curl', 'cable-curl'] }),
  X('hammer-curl', '해머 컬', 'Hammer Curl', { p: ['이두', '전완'], eq: '덤벨', mode: 'perHand', n: 3, r: [10, 12], rest: 60, inc: 2, kind: 'pull', rir: 1,
    setup: '덤벨을 중립 그립(엄지가 위)으로 잡고 몸 옆에 둡니다.',
    form: '팔꿈치를 고정하고 어깨 쪽으로 말아 올립니다.', mis: '몸 흔들기 · 손목 꺾임', alts: ['cable-curl', 'db-curl'] }),
  // Pull alternatives
  X('pull-up', '풀업', 'Pull-up', { p: ['등'], s: ['이두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [5, 10], rest: 120, inc: 2.5, kind: 'pull', setup: '어깨너비보다 넓게 오버핸드 그립.', form: '가슴을 바에 가져가듯 당깁니다.', mis: '반동(키핑) · 반만 내려옴' }),
  X('assisted-pull-up', '어시스티드 풀업', 'Assisted Pull-up', { p: ['등'], s: ['이두'], eq: '머신', mode: 'machine', assist: true, n: 3, r: [8, 12], rest: 90, inc: 2.5, kind: 'pull', setup: '표시 중량은 보조 무게(낮을수록 어려움). 무릎 패드에 올라섭니다.', form: '어깨를 내리고 가슴을 바에 가져가듯 당깁니다.', mis: '반동 · 어깨 으쓱' }),
  X('one-arm-db-row', '원암 덤벨 로우', 'One-Arm Dumbbell Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, kind: 'pull', setup: '벤치에 한 손과 무릎을 올리고 등을 평평하게.', form: '팔꿈치를 엉덩이 쪽으로 당깁니다.', mis: '몸통 회전 · 반동' }),
  X('machine-row', '머신 로우', 'Machine Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 90, inc: 2.5, kind: 'pull', setup: '가슴 패드와 손잡이 위치를 조절.', form: '견갑을 모으며 당깁니다.', mis: '상체 반동 · 어깨 으쓱' }),
  X('face-pull', '페이스 풀', 'Face Pull', { p: ['후면삼각근'], s: ['등'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'pull', setup: '풀리를 얼굴 높이에 두고 로프를 잡습니다.', form: '로프를 이마 양옆으로 당기며 팔꿈치를 높게 벌립니다.', mis: '너무 무겁게 해서 상체 반동' }),
  X('db-curl', '덤벨 컬', 'Dumbbell Curl', { p: ['이두'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 75, inc: 2, kind: 'pull', setup: '덤벨을 손바닥이 앞으로 향하게 잡습니다.', form: '팔꿈치 고정, 올리며 손목을 살짝 회전.', mis: '반동 · 팔꿈치 전진' }),
  X('cable-curl', '케이블 컬', 'Cable Curl', { p: ['이두'], eq: '케이블', mode: 'machine', n: 3, r: [10, 12], rest: 60, inc: 2.5, kind: 'pull', setup: '풀리를 낮게 두고 바를 잡습니다.', form: '팔꿈치를 고정하고 말아 올립니다.', mis: '상체 젖히기' }),
  // ---------- Legs ----------
  X('leg-press', '레그 프레스', 'Leg Press', { p: ['대퇴사두', '둔근'], s: ['햄스트링'], eq: '머신', mode: 'machine', n: 4, r: [10, 12], rest: 120, inc: 5, kind: 'legs',
    setup: '등과 엉덩이를 패드에 붙이고 발을 어깨너비로 플레이트 중앙에 둡니다.',
    form: '무릎이 발끝 방향을 따라가게 하며 엉덩이가 들리지 않는 깊이까지 내렸다 밉니다. 끝에서 무릎을 완전히 잠그지 않습니다.',
    mis: '엉덩이가 패드에서 들림(골반 말림) · 무릎 안쪽 모임 · 무릎 완전 잠금 · 반만 내려감',
    alts: ['hack-squat', 'goblet-squat', 'barbell-squat'] }),
  X('romanian-deadlift', '루마니안 데드리프트', 'Romanian Deadlift', { p: ['햄스트링', '둔근'], s: ['등'], eq: '바벨', mode: 'total', n: 3, r: [8, 10], rest: 120, inc: 2.5, kind: 'legs',
    setup: '바를 허벅지 앞에 두고 어깨너비로 잡습니다. 무릎은 살짝만 굽힙니다.',
    form: '엉덩이를 뒤로 밀며 바를 다리에 붙여 내리고, 햄스트링이 당겨지는 지점에서 엉덩이를 앞으로 밀어 올라옵니다. 등은 중립 유지.',
    mis: '허리를 둥글게 말음 · 바가 몸에서 멀어짐 · 스쿼트처럼 무릎을 과하게 굽힘',
    alts: ['lying-leg-curl', 'hip-thrust'] }),
  X('leg-extension', '레그 익스텐션', 'Leg Extension', { p: ['대퇴사두'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '무릎 축이 머신 회전축과 맞도록 시트 조절, 패드는 발목 위.', form: '끝에서 1초 수축 후 천천히 내립니다.', mis: '반동으로 차올림 · 엉덩이 들림' }),
  X('seated-leg-curl', '시티드 레그 컬', 'Seated Leg Curl', { p: ['햄스트링'], eq: '머신', mode: 'machine', n: 3, r: [10, 12], rest: 60, inc: 2.5, kind: 'iso', setup: '무릎 축을 머신 축에 맞추고 허벅지 패드를 고정.', form: '발뒤꿈치를 엉덩이 방향으로 당기고 천천히 돌아옵니다.', mis: '상체 젖힘 · 반동' }),
  X('standing-calf-raise', '스탠딩 카프 레이즈', 'Standing Calf Raise', { p: ['종아리'], eq: '머신', mode: 'machine', n: 4, r: [10, 15], rest: 60, inc: 5, kind: 'iso', setup: '발볼을 발판 끝에 올립니다.', form: '발뒤꿈치를 최대한 내려 스트레치하고 최대한 높이 올려 1초 정지.', mis: '반동 · 가동범위 짧음', alts: ['seated-calf-raise'] }),
  X('cable-crunch', '케이블 크런치', 'Cable Crunch', { p: ['복근'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '무릎 꿇고 로프를 머리 양옆에 고정.', form: '고관절이 아니라 척추를 말아 팔꿈치를 무릎으로 가져갑니다.', mis: '엉덩이를 뒤로 빼며 상체만 숙임', alts: ['machine-crunch', 'decline-crunch'] }),
  // Legs alternatives
  X('hack-squat', '핵 스쿼트', 'Hack Squat', { p: ['대퇴사두'], s: ['둔근'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 120, inc: 5, kind: 'legs', setup: '등을 패드에 붙이고 발은 어깨너비.', form: '무릎이 발끝 방향으로 나가게 깊게 앉았다 일어섭니다.', mis: '발뒤꿈치 들림 · 반만 앉음' }),
  X('goblet-squat', '고블릿 스쿼트', 'Goblet Squat', { p: ['대퇴사두', '둔근'], eq: '덤벨', mode: 'total', n: 3, r: [10, 12], rest: 90, inc: 2, kind: 'legs', setup: '덤벨을 가슴 앞에 세로로 듭니다.', form: '가슴을 세운 채 깊게 앉습니다.', mis: '상체가 앞으로 무너짐' }),
  X('barbell-squat', '바벨 스쿼트', 'Barbell Back Squat', { p: ['대퇴사두', '둔근'], s: ['햄스트링'], eq: '바벨', mode: 'total', n: 4, r: [5, 8], rest: 150, inc: 2.5, kind: 'legs', setup: '바를 승모근 상부에 얹고 어깨너비~약간 넓게 서 세이프티 바를 세팅합니다.', form: '복압을 잡고 앉았다 일어섭니다.', mis: '무릎 안쪽 모임 · 허리 말림 · 세이프티 없이 시도' }),
  X('lying-leg-curl', '라잉 레그 컬', 'Lying Leg Curl', { p: ['햄스트링'], eq: '머신', mode: 'machine', n: 3, r: [10, 12], rest: 60, inc: 2.5, kind: 'iso', setup: '패드를 종아리 아래쪽에 맞춥니다.', form: '엉덩이가 뜨지 않게 말아 올립니다.', mis: '엉덩이 들림' }),
  X('hip-thrust', '힙 쓰러스트', 'Hip Thrust', { p: ['둔근'], s: ['햄스트링'], eq: '바벨', mode: 'total', n: 3, r: [8, 12], rest: 90, inc: 5, kind: 'legs', setup: '벤치에 어깨뼈 하단을 기대고 바를 골반 위에.', form: '턱을 당기고 엉덩이를 완전히 수축합니다.', mis: '허리 과신전' }),
  X('seated-calf-raise', '시티드 카프 레이즈', 'Seated Calf Raise', { p: ['종아리'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '무릎 패드를 허벅지 위에 고정.', form: '끝까지 내렸다 최대한 올립니다.', mis: '반동' }),
  // Abs (add-on session)
  X('hanging-leg-raise', '행잉 레그 레이즈', 'Hanging Leg Raise', { p: ['복근'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '바에 어깨너비로 매달려 어깨를 살짝 끌어내립니다.', form: '골반을 말아 올리듯 다리를 들어 올리고, 흔들림 없이 천천히 내립니다.', mis: '몸을 흔들어 반동 · 다리만 들고 골반은 그대로', alts: ['captains-chair-knee-raise', 'reverse-crunch'] }),
  X('ab-wheel-rollout', '앱 롤아웃', 'Ab Wheel Rollout', { p: ['복근'], eq: '기타', mode: 'bodyweight', n: 3, r: [8, 12], rest: 60, inc: 2.5, kind: 'iso', setup: '무릎을 매트에 대고 휠을 어깨 아래에 둡니다.', form: '복부를 조여 허리가 꺾이지 않는 범위까지 굴려 나갔다 복근 힘으로 돌아옵니다.', mis: '허리가 처짐 · 엉덩이로 당겨 돌아옴', alts: ['decline-crunch', 'machine-crunch'] }),
  X('reverse-crunch', '리버스 크런치', 'Reverse Crunch', { p: ['복근'], eq: '맨몸', mode: 'bodyweight', n: 2, r: [12, 15], rest: 45, inc: 2.5, kind: 'iso', setup: '바닥에 누워 무릎을 90°로 들고 손은 몸 옆에 둡니다.', form: '골반을 바닥에서 말아 올려 무릎을 가슴 쪽으로 가져오고 천천히 내립니다.', mis: '다리를 던지듯 반동 · 목에 힘 줌', alts: ['captains-chair-knee-raise', 'hanging-leg-raise'] }),
  // ---------- More exercises (pp-v19): barbell basics, machine/cable, forearms·traps·rear delts·glutes ----------
  X('barbell-bench-press', '바벨 벤치 프레스', 'Barbell Bench Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '바벨', mode: 'total', n: 4, r: [6, 8], rest: 150, inc: 2.5, setup: '벤치에 누워 눈이 바 바로 아래에 오게 합니다. 견갑을 모아 내리고 발을 바닥에 단단히 둡니다.', form: '바를 가슴 아래쪽(명치 위)까지 천천히 내리고, 팔꿈치는 몸통에서 45~60°. 바를 살짝 머리 쪽 위로 밀어 올립니다.', mis: '바를 가슴에 튕김 · 엉덩이가 벤치에서 뜸 · 팔꿈치 90° 벌림 · 손목이 뒤로 꺾임', alts: ['flat-db-press', 'machine-chest-press', 'push-up'] }),
  X('incline-barbell-press', '인클라인 바벨 프레스', 'Incline Barbell Press', { p: ['가슴'], s: ['어깨', '삼두'], eq: '바벨', mode: 'total', n: 3, r: [6, 10], rest: 120, inc: 2.5, setup: '벤치를 30° 안팎으로 세우고 바를 어깨너비보다 약간 넓게 잡습니다.', form: '견갑을 고정한 채 바를 쇄골 바로 아래 윗가슴까지 내렸다가 밀어 올립니다.', mis: '벤치 각도가 너무 높음 · 바를 목 쪽으로 내림 · 허리를 과하게 띄움', alts: ['incline-db-press', 'machine-incline-press'] }),
  X('overhead-press', '바벨 오버헤드 프레스', 'Barbell Overhead Press', { p: ['어깨'], s: ['삼두'], eq: '바벨', mode: 'total', n: 3, r: [6, 8], rest: 120, inc: 2.5, setup: '서서 바를 쇄골 위에 얹고 어깨너비로 잡습니다. 엉덩이와 복부에 힘을 줍니다.', form: '턱을 살짝 뒤로 빼고 바를 얼굴 앞으로 곧게 밀어 올린 뒤, 바가 머리 위를 지나면 머리를 앞으로 넣습니다.', mis: '허리를 뒤로 크게 젖힘 · 무릎 반동 · 바가 몸 앞으로 멀어짐', alts: ['shoulder-press', 'machine-shoulder-press'] }),
  X('close-grip-bench', '클로즈그립 벤치 프레스', 'Close-Grip Bench Press', { p: ['삼두'], s: ['가슴', '어깨'], eq: '바벨', mode: 'total', n: 3, r: [8, 10], rest: 90, inc: 2.5, setup: '바를 어깨너비 정도(너무 좁지 않게)로 잡고 벤치에 눕습니다.', form: '팔꿈치를 몸통에 가깝게 붙여 가슴 아래쪽까지 내리고, 삼두로 밀어 올립니다.', mis: '그립이 너무 좁아 손목 통증 · 팔꿈치가 벌어짐 · 바를 튕김', alts: ['rope-pushdown', 'straight-bar-pushdown'] }),
  X('conventional-deadlift', '컨벤셔널 데드리프트', 'Conventional Deadlift', { p: ['둔근', '햄스트링'], s: ['등', '대퇴사두', '전완'], eq: '바벨', mode: 'total', n: 3, r: [3, 6], rest: 180, inc: 2.5, kind: 'legs', setup: '발을 엉덩이너비로, 바가 발 중앙 위에 오게 섭니다. 정강이가 바에 닿을 때까지 무릎을 굽히고 어깨너비로 잡습니다.', form: '숨을 크게 들이마셔 몸통을 단단히 하고, 바를 다리에 붙인 채 바닥을 밀어내듯 일어섭니다. 위에서 엉덩이를 끝까지 펴고, 같은 길로 내려놓습니다.', mis: '허리가 둥글게 말림 · 바가 몸에서 멀어짐 · 엉덩이가 먼저 솟음 · 위에서 허리를 뒤로 젖힘', alts: ['romanian-deadlift', 'hip-thrust'] }),
  X('barbell-row', '바벨 로우', 'Barbell Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '바벨', mode: 'total', n: 3, r: [8, 10], rest: 90, inc: 2.5, kind: 'pull', setup: '바를 어깨너비로 잡고 무릎을 살짝 굽힌 채 상체를 45° 안팎으로 숙입니다. 등은 중립.', form: '팔꿈치를 뒤로 보내며 바를 배꼽 쪽으로 당기고 견갑을 모읍니다. 천천히 내립니다.', mis: '상체를 일으키며 반동 · 허리가 말림 · 어깨 으쓱', alts: ['chest-supported-row', 'one-arm-db-row', 'machine-row'] }),
  X('smith-squat', '스미스 머신 스쿼트', 'Smith Machine Squat', { p: ['대퇴사두', '둔근'], s: ['햄스트링'], eq: '머신', mode: 'machine', n: 3, r: [8, 12], rest: 120, inc: 5, kind: 'legs', setup: '바를 승모근 위에 얹고, 발을 몸보다 약간 앞에 어깨너비로 둡니다. 안전 걸쇠 높이를 먼저 맞춥니다.', form: '무릎이 발끝 방향을 따라가게 하며 허벅지가 바닥과 평행할 때까지 앉았다가 발 전체로 밀어 일어섭니다.', mis: '무릎이 안으로 모임 · 뒤꿈치가 뜸 · 반만 앉음', alts: ['hack-squat', 'leg-press', 'barbell-squat'] }),
  X('hip-abduction', '힙 어브덕션', 'Hip Abduction Machine', { p: ['둔근'], eq: '머신', mode: 'machine', n: 3, r: [12, 20], rest: 60, inc: 5, kind: 'iso', setup: '시트에 앉아 패드를 무릎 바깥쪽에 댑니다. 상체를 살짝 앞으로 숙이면 엉덩이에 더 잘 들어옵니다.', form: '무릎을 바깥으로 밀어 벌리고 끝에서 1초 멈춘 뒤 천천히 모읍니다.', mis: '반동으로 튕김 · 무게판이 부딪힐 만큼 빠르게 복귀 · 범위가 너무 짧음', alts: ['cable-kickback', 'hip-thrust'] }),
  X('cable-kickback', '케이블 글루트 킥백', 'Cable Glute Kickback', { p: ['둔근'], s: ['햄스트링'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 45, inc: 2.5, kind: 'iso', setup: '풀리를 가장 낮게 두고 발목 스트랩을 찹니다. 기둥을 잡고 상체를 살짝 숙입니다.', form: '허리를 고정한 채 다리를 뒤로 밀어 엉덩이를 조이고, 천천히 돌아옵니다. 한쪽을 다 하고 반대쪽.', mis: '허리를 꺾어 다리를 높이 올림 · 몸통 회전 · 반동', alts: ['hip-abduction', 'hip-thrust'] }),
  X('straight-arm-pulldown', '스트레이트 암 풀다운', 'Straight-Arm Pulldown', { p: ['등'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '풀리를 높게 두고 바나 로프를 어깨너비로 잡습니다. 한 걸음 물러나 상체를 살짝 숙입니다.', form: '팔꿈치를 거의 편 채 바를 허벅지 쪽으로 큰 원을 그리며 내립니다. 광배가 수축하는 느낌을 유지.', mis: '팔꿈치를 굽혀 삼두 푸시다운처럼 됨 · 상체를 흔듦 · 어깨 으쓱', alts: ['lat-pulldown'] }),
  X('cable-rear-delt-fly', '케이블 리어 델트 플라이', 'Cable Rear Delt Fly', { p: ['후면삼각근'], s: ['등'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 1.25, kind: 'iso', setup: '두 풀리를 어깨 높이에 두고, 케이블을 교차해 반대쪽 손으로 잡습니다.', form: '팔을 거의 편 채 양옆 뒤로 넓게 벌리고, 천천히 돌아옵니다.', mis: '견갑을 너무 모아 등 운동이 됨 · 어깨 으쓱 · 반동', alts: ['reverse-pec-deck', 'face-pull'] }),
  X('preacher-curl', '프리처 컬', 'Preacher Curl', { p: ['이두'], eq: '바벨', mode: 'total', n: 3, r: [8, 12], rest: 60, inc: 2.5, kind: 'iso', rir: 1, setup: '패드 윗부분이 겨드랑이에 닿게 앉고 EZ바를 어깨너비 언더그립으로 잡습니다.', form: '팔 뒤쪽을 패드에 붙인 채 말아 올리고, 팔이 거의 펴질 때까지 천천히 내립니다.', mis: '내릴 때 힘을 빼고 떨어뜨림 · 엉덩이를 들어 반동 · 팔꿈치가 패드에서 뜸', alts: ['ez-bar-curl', 'cable-curl', 'db-curl'] }),
  X('reverse-curl', '리버스 컬', 'Reverse Curl', { p: ['전완'], s: ['이두'], eq: '바벨', mode: 'total', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'iso', rir: 1, setup: 'EZ바를 어깨너비 오버그립(손등이 위)으로 잡습니다.', form: '팔꿈치를 옆구리에 고정하고 손목을 곧게 둔 채 말아 올렸다가 천천히 내립니다.', mis: '손목이 꺾임 · 몸 흔들기 · 너무 무거운 무게', alts: ['hammer-curl', 'wrist-curl'] }),
  X('wrist-curl', '덤벨 리스트 컬', 'Dumbbell Wrist Curl', { p: ['전완'], eq: '덤벨', mode: 'perHand', n: 3, r: [12, 20], rest: 45, inc: 1, kind: 'iso', rir: 1, setup: '벤치에 앉아 팔뚝을 허벅지에 올리고 손목만 무릎 밖으로 냅니다. 손바닥이 위.', form: '손목만 움직여 덤벨을 끝까지 말아 올리고, 손가락 쪽으로 천천히 내립니다.', mis: '팔뚝이 허벅지에서 뜸 · 범위가 짧음 · 빠르게 튕김', alts: ['reverse-curl', 'hammer-curl'] }),
  X('db-shrug', '덤벨 슈러그', 'Dumbbell Shrug', { p: ['등'], s: ['전완'], eq: '덤벨', mode: 'perHand', n: 3, r: [10, 15], rest: 60, inc: 2, kind: 'iso', setup: '덤벨을 몸 옆에 들고 곧게 섭니다. 승모근(목과 어깨 사이)을 쓰는 운동입니다.', form: '어깨를 귀 쪽으로 곧게 끌어올려 1초 멈춘 뒤 천천히 내립니다.', mis: '어깨를 빙빙 돌림 · 팔꿈치를 굽혀 당김 · 목을 앞으로 내밂', alts: ['face-pull'] }),
  X('front-squat', '프론트 스쿼트', 'Front Squat', { p: ['대퇴사두'], s: ['둔근', '복근'], eq: '바벨', mode: 'total', n: 3, r: [5, 8], rest: 150, inc: 2.5, kind: 'legs', setup: '바를 쇄골과 어깨 앞쪽에 얹고 손가락으로 가볍게 받칩니다. 팔꿈치를 앞으로 높이 듭니다.', form: '상체를 세운 채 무릎을 앞으로 보내며 깊게 앉았다가 팔꿈치를 높게 유지하며 일어납니다.', mis: '팔꿈치가 떨어져 바가 앞으로 굴러감 · 상체가 앞으로 숙여짐 · 뒤꿈치가 뜸', alts: ['barbell-squat', 'goblet-squat', 'hack-squat'] }),
  X('bulgarian-split-squat', '불가리안 스플릿 스쿼트', 'Bulgarian Split Squat', { p: ['대퇴사두', '둔근'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, kind: 'legs', setup: '벤치 앞에 서서 뒷발 발등을 벤치에 올리고, 덤벨을 양손에 듭니다. 앞발은 크게 한 걸음 앞.', form: '뒷무릎을 바닥 쪽으로 곧게 내렸다가 앞발 전체로 밀어 올라옵니다. 한쪽을 다 하고 반대쪽.', mis: '앞무릎이 안쪽으로 모임 · 앞발이 너무 가까움 · 뒷다리로 밀어 올림', alts: ['walking-lunge', 'goblet-squat'] }),
  X('back-extension', '백 익스텐션', 'Back Extension', { p: ['둔근', '햄스트링'], s: ['등'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'legs', setup: '45° 백 익스텐션 기구에 골반 바로 아래가 패드 끝에 오게 섭니다. 팔은 가슴 앞에 모읍니다.', form: '엉덩이를 접어 내려갔다가 엉덩이를 조이며 몸이 일직선이 될 때까지 올라옵니다. 무게를 더하려면 원판을 가슴에 안습니다.', mis: '위에서 허리를 뒤로 꺾음 · 반동으로 튕김 · 등을 둥글게 말아 내려감', alts: ['romanian-deadlift', 'hip-thrust'] }),
  X('leg-press-calf-raise', '레그 프레스 카프 레이즈', 'Leg Press Calf Raise', { p: ['종아리'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 5, kind: 'iso', setup: '레그 프레스에 앉아 발볼만 발판 아래쪽 끝에 걸칩니다. 무릎은 펴되 잠그지 않습니다.', form: '발목만 움직여 발판을 끝까지 밀고 1초 멈춘 뒤, 뒤꿈치를 충분히 내려 종아리를 늘입니다.', mis: '무릎을 굽혔다 폈다 함 · 범위가 짧음 · 빠르게 튕김', alts: ['standing-calf-raise', 'seated-calf-raise'] }),
  X('t-bar-row', '티바 로우', 'T-Bar Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '머신', mode: 'machine', n: 3, r: [8, 10], rest: 90, inc: 2.5, kind: 'pull', setup: '티바 로우 머신(또는 랜드마인)에 올라서서 무릎을 살짝 굽히고 상체를 45° 안팎으로 숙입니다. 등은 중립. 무게는 끼운 원판 합계로 적습니다.', form: '팔꿈치를 몸 뒤로 보내며 손잡이를 가슴 아래쪽까지 당기고 견갑을 모읍니다.', mis: '상체를 일으키며 반동 · 허리가 말림 · 어깨 으쓱', alts: ['barbell-row', 'chest-supported-row'] }),
  X('low-to-high-cable-fly', '로우 투 하이 케이블 플라이', 'Low-to-High Cable Fly', { p: ['가슴'], s: ['어깨'], eq: '케이블', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '두 풀리를 가장 낮게 두고 한 발 앞으로 나와 섭니다. 윗가슴을 노리는 플라이입니다.', form: '팔꿈치를 살짝 굽힌 채 아래에서 위로, 턱 높이까지 손잡이를 모읍니다. 천천히 내립니다.', mis: '어깨로 들어 올림 · 팔을 굽혔다 폄 · 상체를 뒤로 젖힘', alts: ['cable-fly', 'pec-deck'] }),
  X('dips', '딥스', 'Dips', { p: ['가슴', '삼두'], s: ['어깨'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [6, 12], rest: 90, inc: 2.5, setup: '평행봉을 잡고 팔을 펴 몸을 띄웁니다. 어려우면 어시스트 딥스 머신을 씁니다.', form: '상체를 살짝 앞으로 숙이고 어깨가 팔꿈치 높이쯤 올 때까지 내려갔다가 밀어 올라옵니다.', mis: '너무 깊게 내려가 어깨에 무리 · 어깨 으쓱 · 다리 반동', alts: ['close-grip-bench', 'push-up'] }),
  X('machine-lateral-raise', '머신 레터럴 레이즈', 'Machine Lateral Raise', { p: ['어깨'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', rir: 1, setup: '어깨 관절이 머신 회전축과 맞도록 시트 높이를 맞추고, 패드를 팔꿈치 바깥에 댑니다.', form: '팔꿈치로 패드를 밀어 어깨 높이까지 올리고 천천히 내립니다.', mis: '승모근으로 으쓱 · 무게를 떨어뜨리듯 내림 · 몸을 기울여 반동', alts: ['lateral-raise', 'cable-lateral-raise'] }),
  X('skull-crusher', '라잉 트라이셉스 익스텐션', 'Skull Crusher', { p: ['삼두'], eq: '바벨', mode: 'total', n: 3, r: [8, 12], rest: 75, inc: 2.5, kind: 'iso', setup: '벤치에 누워 EZ바를 어깨너비로 잡고 팔을 가슴 위로 폅니다.', form: '팔꿈치 위치를 고정한 채 바를 이마 위~머리 뒤로 천천히 내렸다가 삼두로 펴 올립니다.', mis: '팔꿈치가 벌어짐 · 팔꿈치가 앞뒤로 움직여 프레스가 됨 · 바를 빠르게 떨어뜨림', alts: ['overhead-cable-ext', 'rope-pushdown'] }),
  X('incline-db-curl', '인클라인 덤벨 컬', 'Incline Dumbbell Curl', { p: ['이두'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 60, inc: 2, kind: 'iso', rir: 1, setup: '벤치를 45~60°로 세우고 등을 붙여 앉아 팔을 몸 뒤로 늘어뜨립니다.', form: '팔꿈치를 뒤에 둔 채 말아 올리고, 이두가 늘어나는 느낌으로 끝까지 천천히 내립니다.', mis: '팔꿈치가 앞으로 나옴 · 어깨가 들림 · 너무 무거운 무게', alts: ['db-curl', 'preacher-curl'] }),
  // Abs alternatives
  X('machine-crunch', '머신 크런치', 'Machine Crunch', { p: ['복근'], eq: '머신', mode: 'machine', n: 3, r: [12, 15], rest: 60, inc: 2.5, kind: 'iso', setup: '시트 높이를 맞춰 패드가 가슴 위(또는 손잡이가 어깨 옆)에 오게 앉습니다.', form: '팔이 아니라 배로 척추를 말아 상체를 무릎 쪽으로 숙이고, 천천히 돌아옵니다.', mis: '팔로 당김 · 엉덩이가 들림 · 무게를 떨어뜨림', alts: ['cable-crunch', 'decline-crunch'] }),
  X('decline-crunch', '디클라인 크런치', 'Decline Crunch', { p: ['복근'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [12, 15], rest: 45, inc: 2.5, kind: 'iso', setup: '디클라인 벤치에 발을 걸고 눕습니다. 손은 가슴 앞에 모읍니다(어려우면 원판을 안음).', form: '턱을 살짝 당기고 등을 위에서부터 둥글게 말아 올라온 뒤 천천히 내려갑니다.', mis: '손으로 목을 당김 · 허리를 곧게 편 채 고관절로만 일어남 · 반동', alts: ['cable-crunch', 'machine-crunch'] }),
  X('captains-chair-knee-raise', '캡틴스 체어 니 레이즈', "Captain's Chair Knee Raise", { p: ['복근'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 15], rest: 45, inc: 2.5, kind: 'iso', setup: '캡틴스 체어(팔꿈치 받침대)에 팔뚝을 올리고 등을 패드에 붙입니다.', form: '무릎을 가슴 쪽으로 올리며 골반을 말아 올리고, 다리를 천천히 내립니다.', mis: '다리를 흔들어 반동 · 골반을 말지 않고 다리만 듦 · 어깨 으쓱', alts: ['hanging-leg-raise', 'reverse-crunch'] }),
  X('walking-lunge', '워킹 런지', 'Walking Lunge', { p: ['대퇴사두', '둔근'], eq: '덤벨', mode: 'perHand', n: 3, r: [10, 12], rest: 90, inc: 2, kind: 'legs', setup: '덤벨을 양손에 들고 곧게 섭니다.', form: '보폭을 크게, 뒷무릎이 바닥에 닿기 직전까지.', mis: '상체 숙임 · 보폭이 짧음' }),
  // ---------- Home (pp-v31, H5): bodyweight, pull-up bar, dumbbells (no bench), reformer ----------
  X('bw-squat', '맨몸 스쿼트', 'Bodyweight Squat', { p: ['대퇴사두', '둔근'], s: ['햄스트링'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [15, 25], rest: 60, inc: 2.5, kind: 'legs', setup: '발을 어깨너비로 벌리고 발끝을 살짝 바깥으로 둡니다. 팔은 앞으로 뻗거나 가슴 앞에 모읍니다.', form: '엉덩이를 뒤로 빼며 허벅지가 바닥과 평행할 때까지 앉았다가 발 전체로 밀어 일어섭니다.', mis: '무릎이 안으로 모임 · 뒤꿈치가 뜸 · 반만 앉음', alts: ['goblet-squat', 'reverse-lunge'] }),
  X('reverse-lunge', '리버스 런지', 'Reverse Lunge', { p: ['대퇴사두', '둔근'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'legs', setup: '곧게 서서 손을 허리에 둡니다. 횟수는 한쪽 기준입니다.', form: '한 발을 크게 뒤로 내디뎌 뒷무릎이 바닥에 닿기 직전까지 내려갔다가 앞발로 밀어 돌아옵니다. 한쪽을 다 하고 반대쪽.', mis: '앞무릎이 안으로 모임 · 상체가 앞으로 숙여짐 · 보폭이 짧음', alts: ['bw-squat'] }),
  X('glute-bridge', '글루트 브리지', 'Glute Bridge', { p: ['둔근'], s: ['햄스트링'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [15, 20], rest: 60, inc: 2.5, kind: 'legs', setup: '바닥에 누워 무릎을 세우고 발을 엉덩이 가까이 엉덩이너비로 둡니다.', form: '뒤꿈치로 바닥을 밀어 엉덩이를 어깨~무릎이 일직선이 될 때까지 올리고 1초 조인 뒤 천천히 내립니다.', mis: '허리를 꺾어 올림 · 발끝으로 밈 · 위에서 조이지 않음', alts: ['single-leg-glute-bridge'] }),
  X('single-leg-glute-bridge', '싱글 레그 글루트 브리지', 'Single-Leg Glute Bridge', { p: ['둔근'], s: ['햄스트링'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 15], rest: 60, inc: 2.5, kind: 'legs', setup: '글루트 브리지 자세에서 한 다리를 들어 무릎을 가슴 쪽으로 당기거나 곧게 뻗습니다. 횟수는 한쪽 기준입니다.', form: '바닥에 둔 발의 뒤꿈치로 밀어 골반을 수평으로 유지한 채 올리고 천천히 내립니다. 한쪽을 다 하고 반대쪽.', mis: '골반이 한쪽으로 기울어짐 · 허리를 꺾음', alts: ['glute-bridge'] }),
  X('knee-push-up', '무릎 푸시업', 'Knee Push-up', { p: ['가슴'], s: ['어깨', '삼두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [10, 20], rest: 60, inc: 2.5, setup: '무릎을 바닥에 대고 손을 어깨너비보다 약간 넓게 짚습니다. 머리부터 무릎까지 일직선.', form: '코어를 조인 채 가슴이 바닥에 닿기 직전까지 내렸다가 밀어 올립니다.', mis: '엉덩이가 뒤로 빠짐 · 허리 처짐 · 팔꿈치를 90°로 벌림', alts: ['push-up'] }),
  X('pike-push-up', '파이크 푸시업', 'Pike Push-up', { p: ['어깨'], s: ['삼두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [6, 12], rest: 75, inc: 2.5, setup: '푸시업 자세에서 엉덩이를 높이 들어 몸을 거꾸로 된 V자로 만듭니다.', form: '팔꿈치를 굽혀 정수리가 손 사이 바닥 쪽으로 내려가게 했다가 밀어 올립니다.', mis: '엉덩이가 내려가 일반 푸시업이 됨 · 팔꿈치가 옆으로 벌어짐 · 머리를 바닥에 부딪힘', alts: ['knee-push-up'] }),
  X('plank', '플랭크', 'Plank', { p: ['복근'], eq: '맨몸', mode: 'time', n: 3, r: [30, 60], rest: 60, inc: 5, kind: 'hold', setup: '팔꿈치를 어깨 바로 아래에 대고 엎드려 발끝으로 몸을 띄웁니다.', form: '머리부터 발뒤꿈치까지 일직선을 만들고 배와 엉덩이에 힘을 준 채 버팁니다.', mis: '허리가 처짐 · 엉덩이가 너무 높음 · 숨을 참음', alts: ['hollow-hold', 'side-plank'] }),
  X('side-plank', '사이드 플랭크', 'Side Plank', { p: ['복근'], eq: '맨몸', mode: 'time', n: 2, r: [20, 40], rest: 45, inc: 5, kind: 'hold', setup: '옆으로 누워 아래쪽 팔꿈치를 어깨 바로 아래에 대고 다리를 포갭니다. 시간은 한쪽 기준입니다.', form: '골반을 들어 머리부터 발까지 일직선으로 만들고 버팁니다. 한쪽을 다 하고 반대쪽.', mis: '골반이 처짐 · 몸이 앞뒤로 기울어짐', alts: ['plank'] }),
  X('hollow-hold', '할로우 홀드', 'Hollow Hold', { p: ['복근'], eq: '맨몸', mode: 'time', n: 2, r: [20, 40], rest: 45, inc: 5, kind: 'hold', setup: '바닥에 누워 허리를 바닥에 붙이고 팔을 머리 위로 뻗습니다.', form: '어깨와 다리를 바닥에서 살짝 들어 몸을 바나나 모양으로 만들고, 허리가 뜨지 않게 버팁니다. 어려우면 무릎을 굽힙니다.', mis: '허리가 바닥에서 뜸 · 목에 힘이 들어감', alts: ['plank'] }),
  X('chin-up', '친업', 'Chin-up', { p: ['등', '이두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [5, 10], rest: 120, inc: 2.5, kind: 'pull', setup: '턱걸이 바를 어깨너비 언더그립(손바닥이 몸 쪽)으로 잡고 매달립니다.', form: '어깨를 끌어내린 뒤 가슴을 바 쪽으로 당겨 턱이 바 위로 올라가게 하고 천천히 내려옵니다.', mis: '몸을 흔들어 반동 · 반만 내려옴 · 어깨 으쓱', alts: ['pull-up', 'negative-pull-up'] }),
  X('negative-pull-up', '네거티브 풀업', 'Negative Pull-up', { p: ['등'], s: ['이두'], eq: '맨몸', mode: 'bodyweight', n: 3, r: [3, 6], rest: 120, inc: 2.5, kind: 'pull', setup: '의자나 점프로 턱이 바 위에 있는 맨 위 자세에서 시작합니다. 반복은 내려오는 횟수입니다.', form: '3~5초 동안 천천히 팔이 다 펴질 때까지 내려옵니다. 다시 의자로 올라가 반복합니다.', mis: '한 번에 툭 떨어짐 · 맨 아래에서 어깨 힘이 풀림', alts: ['pull-up', 'chin-up'] }),
  X('dead-hang', '데드 행', 'Dead Hang', { p: ['전완'], s: ['등'], eq: '맨몸', mode: 'time', n: 2, r: [20, 45], rest: 60, inc: 5, kind: 'hold', setup: '턱걸이 바를 어깨너비 오버그립으로 잡습니다.', form: '발을 바닥에서 떼고 팔을 편 채 매달려 버팁니다. 어깨는 귀 쪽으로 말려 올라가지 않게 살짝 끌어내립니다.', mis: '몸을 흔듦 · 손을 자주 고쳐 잡음 · 숨을 참음', alts: ['negative-pull-up'] }),
  X('db-floor-press', '덤벨 플로어 프레스', 'Dumbbell Floor Press', { p: ['가슴'], s: ['삼두', '어깨'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, setup: '바닥에 누워 무릎을 세우고 덤벨을 가슴 옆에 듭니다. 벤치 없이 하는 프레스입니다.', form: '팔꿈치를 몸통에서 45° 안팎으로 두고 위로 밀어 올린 뒤, 위팔이 바닥에 살짝 닿을 때까지 천천히 내립니다.', mis: '팔꿈치를 바닥에 튕김 · 팔꿈치를 90°로 벌림 · 엉덩이가 들림', alts: ['knee-push-up', 'push-up'] }),
  X('db-romanian-deadlift', '덤벨 루마니안 데드리프트', 'Dumbbell Romanian Deadlift', { p: ['햄스트링', '둔근'], s: ['등'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, kind: 'legs', setup: '덤벨을 양손에 들고 허벅지 앞에 둔 채 엉덩이너비로 섭니다. 무릎은 살짝 굽힙니다.', form: '등을 곧게 유지한 채 엉덩이를 뒤로 빼며 덤벨을 다리를 따라 정강이 중간까지 내렸다가, 엉덩이를 앞으로 밀어 일어섭니다.', mis: '등이 둥글게 말림 · 무릎을 너무 굽혀 스쿼트가 됨 · 덤벨이 몸에서 멀어짐', alts: ['glute-bridge'] }),
  X('db-bent-over-row', '덤벨 벤트오버 로우', 'Dumbbell Bent-Over Row', { p: ['등'], s: ['이두', '후면삼각근'], eq: '덤벨', mode: 'perHand', n: 3, r: [8, 12], rest: 90, inc: 2, kind: 'pull', setup: '덤벨을 양손에 들고 무릎을 살짝 굽힌 채 상체를 45° 안팎으로 숙입니다. 벤치 없이 서서 합니다.', form: '팔꿈치를 엉덩이 쪽으로 당겨 덤벨을 옆구리까지 올리고 견갑을 모은 뒤 천천히 내립니다.', mis: '상체를 일으키며 반동 · 허리가 말림 · 어깨 으쓱', alts: ['negative-pull-up'] }),
  X('db-reverse-fly', '덤벨 리버스 플라이', 'Dumbbell Reverse Fly', { p: ['후면삼각근'], s: ['등'], eq: '덤벨', mode: 'perHand', n: 3, r: [12, 15], rest: 60, inc: 1, kind: 'iso', rir: 1, setup: '가벼운 덤벨을 들고 무릎을 살짝 굽혀 상체를 거의 바닥과 평행하게 숙입니다. 손바닥이 서로 마주 봅니다.', form: '팔꿈치를 살짝 굽힌 채 양팔을 옆으로 크게 벌려 어깨 높이까지 올리고 천천히 내립니다.', mis: '견갑을 너무 모아 등 운동이 됨 · 상체를 일으키며 반동 · 너무 무거운 무게', alts: ['db-bent-over-row'] }),
  X('reformer-footwork', '리포머 풋워크', 'Reformer Footwork', { p: ['대퇴사두'], s: ['종아리', '둔근'], eq: '리포머', mode: 'spring', n: 3, r: [10, 15], rest: 45, inc: 1, rule: 'manual', kind: 'legs', setup: '캐리지에 누워 어깨를 어깨 받침에 대고 발을 풋바에 올립니다. 스프링 개수를 무게 칸에 적습니다.', form: '골반을 중립으로 둔 채 다리를 끝까지 밀어 펴고, 캐리지가 부딪히지 않게 천천히 돌아옵니다.', mis: '무릎을 끝까지 잠금 · 캐리지가 쾅 돌아옴 · 허리가 뜸', alts: ['bw-squat'] }),
  X('reformer-bridge', '리포머 브리지', 'Reformer Bridge', { p: ['둔근'], s: ['햄스트링'], eq: '리포머', mode: 'spring', n: 3, r: [10, 12], rest: 45, inc: 1, rule: 'manual', kind: 'legs', setup: '캐리지에 누워 발을 풋바에 올리고 무릎을 세웁니다. 스프링 개수를 무게 칸에 적습니다.', form: '엉덩이를 들어 어깨~무릎이 일직선이 되게 하고, 그 자세로 캐리지를 밀었다 당깁니다.', mis: '허리를 꺾어 올림 · 골반이 처짐', alts: ['glute-bridge'] }),
  X('reformer-row', '리포머 로우', 'Reformer Row', { p: ['등'], s: ['후면삼각근', '이두'], eq: '리포머', mode: 'spring', n: 3, r: [10, 12], rest: 45, inc: 1, rule: 'manual', kind: 'pull', setup: '박스 위에 풋바를 마주 보고 앉아 스트랩을 잡습니다. 스프링 개수를 무게 칸에 적습니다.', form: '허리를 세운 채 팔꿈치를 뒤로 당겨 견갑을 모으고 천천히 돌아옵니다.', mis: '상체를 뒤로 젖혀 당김 · 어깨 으쓱', alts: ['db-bent-over-row'] }),
  X('reformer-knee-stretch', '리포머 니 스트레치', 'Reformer Knee Stretch', { p: ['복근'], s: ['어깨'], eq: '리포머', mode: 'spring', n: 3, r: [10, 12], rest: 45, inc: 1, rule: 'manual', kind: 'iso', setup: '캐리지에 무릎을 꿇고 손으로 풋바를 잡습니다. 발은 어깨 받침에 댑니다. 스프링 개수를 무게 칸에 적습니다.', form: '등을 둥글게 말고 배에 힘을 준 채 무릎으로 캐리지를 뒤로 밀었다 당깁니다. 상체는 움직이지 않습니다.', mis: '허리가 처짐 · 상체가 함께 움직임 · 반동', alts: ['plank'] }),
];
/** H5 next steps: built-in source → harder exercise. Kept here, never stored on an exercise (Codex H5-12). */
export const PROGRESSION = { 'knee-push-up': 'push-up', 'negative-pull-up': 'pull-up', 'glute-bridge': 'single-leg-glute-bridge' };

const item = (exerciseId, sets, repMin, repMax, rest, rir = 2) => ({ exerciseId, sets, repMin, repMax, rest, rir });
export const DEFAULT_ROUTINES = [
  { id: 'r-push', name: 'Push Day', desc: '가슴 · 어깨 · 삼두', items: [
    item('incline-db-press', 4, 8, 10, 120), item('machine-chest-press', 3, 10, 12, 90), item('cable-fly', 3, 12, 15, 60),
    item('shoulder-press', 3, 8, 12, 90), item('lateral-raise', 4, 12, 15, 60, 1), item('rope-pushdown', 3, 10, 15, 60), item('overhead-cable-ext', 3, 12, 15, 60)] },
  { id: 'r-pull', name: 'Pull Day', desc: '등 · 후면 어깨 · 이두', items: [
    item('lat-pulldown', 4, 8, 12, 90), item('chest-supported-row', 3, 8, 12, 90), item('seated-cable-row', 3, 10, 12, 75),
    item('reverse-pec-deck', 3, 12, 15, 60), item('ez-bar-curl', 3, 8, 12, 75, 1), item('hammer-curl', 3, 10, 12, 60, 1)] },
  { id: 'r-legs', name: 'Legs Day', desc: '하체 · 종아리 · 복근', items: [
    item('leg-press', 4, 10, 12, 120), item('romanian-deadlift', 3, 8, 10, 120), item('leg-extension', 3, 12, 15, 60),
    item('seated-leg-curl', 3, 10, 12, 60), item('standing-calf-raise', 4, 10, 15, 60), item('cable-crunch', 3, 12, 15, 60)] },
  { id: 'r-full', name: 'Full Body', desc: '전신 · 주 2~3회용', items: [
    item('leg-press', 3, 10, 12, 120), item('machine-chest-press', 3, 10, 12, 90), item('lat-pulldown', 3, 8, 12, 90),
    item('romanian-deadlift', 3, 8, 10, 120), item('shoulder-press', 2, 8, 12, 90), item('seated-cable-row', 2, 10, 12, 75), item('cable-crunch', 2, 12, 15, 60)] },
];

export const ADDON_ROUTINES = ['r-abs'];
DEFAULT_ROUTINES.push({ id: 'r-abs', name: 'Abs', desc: '복근 · 추가 세션', addon: true, items: [
  item('cable-crunch', 3, 12, 15, 60), item('hanging-leg-raise', 3, 10, 15, 60), item('ab-wheel-rollout', 3, 8, 12, 60), item('reverse-crunch', 2, 12, 15, 45)] });
// H5 home routines (place: 'home'); timed items hold their seconds in repMin / repMax
DEFAULT_ROUTINES.push(
  { id: 'r-home-a', name: 'Home Full Body A', desc: '맨몸 · 턱걸이 바', place: 'home', items: [
    item('bw-squat', 3, 15, 25, 60), item('knee-push-up', 3, 10, 20, 60), item('negative-pull-up', 3, 3, 6, 120), item('glute-bridge', 3, 15, 20, 60), item('plank', 3, 30, 60, 60)] },
  { id: 'r-home-b', name: 'Home Full Body B', desc: '맨몸 · 턱걸이 바', place: 'home', items: [
    item('reverse-lunge', 3, 10, 15, 60), item('pike-push-up', 3, 6, 12, 75), item('chin-up', 3, 5, 10, 120), item('single-leg-glute-bridge', 3, 10, 15, 60), item('side-plank', 2, 20, 40, 45), item('dead-hang', 2, 20, 45, 60)] },
  { id: 'r-home-db', name: 'Home Dumbbells', desc: '전신 · 덤벨', place: 'home', items: [
    item('goblet-squat', 3, 10, 12, 90), item('db-floor-press', 3, 8, 12, 90), item('db-bent-over-row', 3, 8, 12, 90), item('db-romanian-deadlift', 3, 8, 12, 90), item('db-reverse-fly', 2, 12, 15, 60, 1), item('hollow-hold', 2, 20, 40, 45)] },
  { id: 'r-home-reformer', name: 'Reformer Full Body', desc: '리포머 · 필라테스', place: 'home', items: [
    item('reformer-footwork', 3, 10, 15, 45), item('reformer-bridge', 3, 10, 12, 45), item('reformer-row', 3, 10, 12, 45), item('reformer-knee-stretch', 3, 10, 12, 45), item('plank', 2, 30, 60, 60)] },
);
export const HOME_ROUTINES = ['r-home-a', 'r-home-b', 'r-home-db', 'r-home-reformer'];
export const NEW_V31 = ['bw-squat', 'reverse-lunge', 'glute-bridge', 'single-leg-glute-bridge', 'knee-push-up', 'pike-push-up', 'plank', 'side-plank', 'hollow-hold', 'chin-up', 'negative-pull-up', 'dead-hang',
  'db-floor-press', 'db-romanian-deadlift', 'db-bent-over-row', 'db-reverse-fly', 'reformer-footwork', 'reformer-bridge', 'reformer-row', 'reformer-knee-stretch'];

export const MUSCLES = ['가슴', '등', '어깨', '후면삼각근', '이두', '삼두', '전완', '대퇴사두', '햄스트링', '둔근', '종아리', '복근'];
export const EQUIPMENT = ['덤벨', '바벨', '머신', '케이블', '맨몸', '리포머', '기타'];
