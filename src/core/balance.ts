/**
 * バランス調整用の数値はすべてここに置く。
 * ロジック側には「数字の意味」だけを書き、値の変更はこのファイルだけで済むようにする。
 */

export const BALANCE = {
  // ---------------------------------------------------------------- 能力・ランク
  stat: { min: 1, max: 100 },
  /** ランクの下限値（これ以上ならそのランク） */
  rankThresholds: [
    ['S', 90],
    ['A', 80],
    ['B', 70],
    ['C', 60],
    ['D', 50],
    ['E', 40],
    ['F', 20],
    ['G', 0],
  ] as const,

  // ---------------------------------------------------------------- 走力モデル
  performance: {
    /** 5000m の基準タイム（秒）= time5000Base - time5000PerSpeed × スピード */
    time5000Base: 968,
    time5000PerSpeed: 1.8,
    /**
     * 距離が伸びたときの落ち方（リーゲルの式 T2 = T1 × (D2/D1)^k の k）
     * k = riegelBase - riegelPerStamina × スタミナ
     */
    riegelBase: 1.12,
    riegelPerStamina: 0.0008,
    /**
     * 5000m より短い距離（1500m・3000m。オンラインの個人種目）：スピードが効くように指数を別にする。
     * k = shortRiegelBase + shortRiegelPerGap × (スタミナ − スピード)。5000m ではどの k でも同じタイムなので、5000m 以上は変わらない
     */
    shortRiegelBase: 1.08,
    shortRiegelPerGap: -0.0004,
    /**
     * longFromKm より長い距離（マラソン）：後半の落ち込み。駅伝の区間（最長 23km ほど）には効かない。
     * 倍率 = 1 + (marathonFadeBase + marathonFadePerLowStamina × max(0, marathonFadeFrom − スタミナ)) × (距離 − longFromKm) ÷ (42.195 − longFromKm)
     */
    longFromKm: 25,
    marathonFadeBase: 0.035,
    marathonFadePerLowStamina: 0.0016,
    marathonFadeFrom: 85,
    /**
     * 3000m障害の遅れ = steepleSlowBase − steepleSlowPerSkill × (越えるうまさ − 75)（下限 steepleSlowMin）。
     * 日本記録で 3000m 7:38.98 と 3000m障害 8:03.43 の差が約5.3%。能力がすべて100の選手（3000m は日本記録くらい）が
     * 3000m障害でも日本記録くらいになるよう、越えるうまさ100で約6.5%（前は3.5%で、世界記録 7:52.11 より速かった。2026-12-25）
     */
    steepleSlowBase: 0.075,
    steepleSlowPerSkill: 0.0004,
    steepleSlowMin: 0.06,
    /**
     * 特殊能力が同時にいくつも効くときの重なり方：よい効果（速くなる・余力が減りにくい）は大きい順に並べ、
     * 1つ目はそのまま、2つ目は stackDecay 倍、3つ目は stackDecay² 倍…と小さくして足す（悪い効果はそのまま掛ける）。
     * 特殊能力を集めるほど速くはなるが、全部持っても現実の世界記録を大きくは超えないように（2026-12-25）
     */
    stackDecay: 0.4,
    /**
     * 「残り◯m で効く」特殊能力（ラストスパート・異次元の加速）は、短い種目では残り距離の spurtMaxShare（全体の割合）までにする。
     * 1500m で「残り1000m」はレースの3分の2になってしまうため。5km 以上（駅伝の区間すべて）は変わらない
     */
    spurtMaxShare: 0.25,
    /** 調子（絶好調 2 〜 絶不調 -2）の速度補正 */
    conditionSpeed: { 2: 1.015, 1: 1.007, 0: 1, [-1]: 0.99, [-2]: 0.975 } as Record<number, number>,
  },

  // ---------------------------------------------------------------- レースシミュレーション
  sim: {
    /** 1ティックの秒数（1秒刻み。理由は src/core/sim/engine.ts の冒頭） */
    dtS: 1,
    /** 勾配テーブルの刻み（m） */
    gradeStepM: 100,

    /** 余力：均等なペースで走ると、ゴールでこの分だけ使い切る */
    energyBudget: 0.8,
    /** 余力がこれを下回ると失速が始まる */
    fatigueThreshold: 0.2,
    /** 余力が 0 のときの最大の失速率（根性で軽くなる） */
    fatigueMaxSlow: 0.16,
    /** 根性による失速の軽減：倍率 = gutsFatigueBase - gutsFatigueScale × 根性/100 */
    gutsFatigueBase: 1.3,
    gutsFatigueScale: 0.6,
    /** ペースを上げたときの余力の減り方（effort^p） */
    effortExponent: 3,
    /** 1回の速度変化の上限（極端なペース変動を防ぐ） */
    effortMin: 0.85,
    effortMax: 1.12,

    /** ペース配分の誤差（判断力が低いほど大きい） */
    pacingBiasMean: 0.008,
    pacingBiasSdBase: 0.004,
    pacingBiasSdScale: 0.03,
    /** 駅伝の1区は様子見の集団走になりやすい（前半のペースを落とす） */
    firstLegPacingShift: -0.035,
    /** 様子見はレースのこの進み具合まで（そのあとは勝負） */
    tacticalUntilProgress: 0.85,
    firstLegFollowChance: 0.95,
    /** 一斉スタート（予選会・選考会・記録会）も前半は集団で様子見する */
    massStartPacingShift: -0.008,
    massStartFollowChance: 0.85,
    /** 様子見のあいだ、集団の先頭は後ろの選手よりこの割合だけ速いペースにとどめる（最大で packLeadMaxSlow まで落とす） */
    packLeadWait: 0.003,
    packLeadMaxSlow: 0.04,

    /** その日の出来（安定感が低いほどばらつく） */
    dayFormSdBase: 0.006,
    dayFormSdScale: 0.01,
    /** 走っている途中の小さな揺らぎ */
    noiseSdBase: 0.002,
    noiseSdScale: 0.006,
    noisePhi: 0.995,

    /** 坂：上り 1（=100%勾配）あたりの減速率。上り適性で ×(upAbilityBase - upAbilityScale×適性/100) */
    uphillCoef: 4.6,
    upAbilityBase: 1.25,
    upAbilityScale: 0.5,
    /** 下り：1 あたりの加速率（勾配の上限 downhillCap まで） */
    downhillCoef: 1.4,
    downhillCap: 0.07,
    downAbilityBase: 0.75,
    downAbilityScale: 0.5,

    /** 暑さ：体感温度が heatStartC を超えた分 1℃ あたりの減速 */
    heatStartC: 14,
    heatCoef: 0.0035,
    humidityStart: 60,
    humidityToTemp: 0.05,
    /** 寒さ：coldStartC を下回った分 1℃ あたりの減速 */
    coldStartC: 2,
    coldCoef: 0.003,
    /** 耐性による補正：倍率 = tolBase - tolScale × 耐性/100 */
    tolBase: 1.5,
    tolScale: 1.0,
    /** 暑さは余力の減りも増やす（減速率 × この値） */
    heatEnergyFactor: 1.2,
    /** 風：向かい風 1m/s あたりの減速、追い風 1m/s あたりの加速 */
    headwindCoef: 0.008,
    tailwindCoef: 0.004,
    /** トラック（向きが一周で変わる）での風 1m/s あたりの減速 */
    trackWindCoef: 0.002,
    rainPenalty: 0.005,

    /** 集団：前後この距離（m）にいる選手を同じ集団とみなす */
    packRangeM: 15,
    /** 風よけ：前の選手との差がこの範囲なら風の影響が減る */
    draftMinM: 0.5,
    draftMaxM: 6,
    draftWindReduce: 0.5,
    draftEnergySave: 0.03,

    /** 前の選手について行く判定の距離 */
    followRangeM: 12,
    /** ついて行ける速度差 = followTolBase + followTolGuts × 根性/100 */
    followTolBase: 0.01,
    followTolGuts: 0.035,
    /** ついて行こうとする確率 = followChanceBase + followChanceGuts × 根性/100 */
    followChanceBase: 0.35,
    followChanceGuts: 0.55,
    /** これを下回るとついて行くのをやめる余力 */
    followEnergyFloor: 0.22,

    /** ラストスパートを始める残り距離（m） */
    spurtStartM: 1000,
    spurtStartTrackM: 400,
    spurtBoost: 0.03,

    /** ブレーキ（失速）の基本確率（1区間あたり） */
    brakeBase: 0.012,
    /** 安定感による倍率 = brakeStabBase - brakeStabScale × 安定感/100 */
    brakeStabBase: 2.0,
    brakeStabScale: 1.6,
    brakeHeatPerC: 0.08,
    brakeCondition: { 2: 0.6, 1: 0.8, 0: 1, [-1]: 1.3, [-2]: 1.8 } as Record<number, number>,
    brakeSlowMin: 0.06,
    brakeSlowMax: 0.2,

    /** 監督の指示：1区間に出せる回数と効果 */
    directivesPerSection: 3,
    directivePushEffort: 0.04,
    directiveHoldEffort: -0.03,
    directiveChaseEffort: 0.02,
    directiveDurationM: 1000,
    directiveChaseDurationM: 2000,
    /** 予選会の通過順位の速報を出す地点（km） */
    qualifierSplitsKm: [5, 10, 15, 17.4],
  },

  // ---------------------------------------------------------------- 自分で走る（育成モードの大会で、自分の選手を操作する）
  control: {
    /** ペース：抑える −1 ／ 攻める +1 のときに足す力の入れ具合（effort） */
    paceEffort: 0.03,
    /** 気力のはじめの値 = spiritBase + spiritPerGuts × 根性（最大100） */
    spiritBase: 40,
    spiritPerGuts: 0.4,
    /** 1km 走るごとに戻る気力。ペースを抑えると多く戻り、攻めると少ない（抑える／普通／攻める） */
    spiritRegenPerKm: 6,
    spiritRegenPaceMul: [1.8, 1, 0.3] as readonly [number, number, number],
    /** 抜いたとき・抜かれたときの気力の増減 */
    spiritOnPass: 4,
    spiritOnPassed: 6,
    /** 気力がこれより低いと、気持ちが切れて少しペースが落ちる（自分で操作している選手だけ） */
    spiritLow: 15,
    spiritLowEffort: -0.02,
    /** 仕掛ける：短い間ペースを大きく上げる。気力で走るので、余力（体力）はふだんどおりしか減らない */
    attackCost: 30,
    attackEffort: 0.07,
    attackDurationM: 400,
    /** ついていく：前の選手に必ずついていこうとし、ついて行ける速度差が広がる */
    followCost: 20,
    followRangeM: 120,
    followTolAdd: 0.03,
    followDurationM: 2000,
    /** スパート：残りがこれより短いときだけ出せる。早すぎると余力が切れて失速する */
    spurtCost: 25,
    spurtMaxRemainingM: 3000,
    /** 自分で出すスパートは、ふつうのスパートよりこれだけ強い（余力はその分多く減る） */
    spurtExtraEffort: 0.03,
    /** 絆リレー：絆の段階（1〜3）ごとの、タスキを受けた区間の速さの増え方と気力 */
    bondBoostPerStage: 0.006,
    bondSpiritPerStage: 10,
  },

  // ---------------------------------------------------------------- チーム生成
  teams: {
    /** 大学の強さ(0〜100) → 選手の能力の平均 = abilityBase + abilityPerStrength × 強さ */
    abilityBase: 44,
    abilityPerStrength: 0.4,
    abilitySd: 6,
    /** チームの平均が強さから決まる平均からずれたとき、この割合だけ戻す（たまたま強すぎる大学ができて大差がつかないように） */
    rosterNormalize: 0.85,
    /** エース（チームに1〜2人）の上乗せ */
    aceBonus: 8,
    rosterSize: 20,
    /** 学年ごとの能力の上乗せ（1年〜4年） */
    gradeSpread: [-4, -1, 1, 3] as const,
    /** 上り・下り・暑さ・寒さ適性は個人差が大きい */
    terrainSd: 11,
    /** 特殊能力が付く確率（1人あたり、青は最大2個） */
    blueChance: 0.35,
    redChance: 0.15,
    goldChanceAce: 0.12,
    /** 持ちタイムのばらつき（予想タイムに対して） */
    pbSd: 0.012,
  },

  // ---------------------------------------------------------------- 留学生（spec 6-25）
  international: {
    /**
     * 走力の平均 = base + perStrength × (大学の強さ − 70)。日本人の部員（強さ80の大学の平均は 76、エースは 84〜90）より高く、
     * 大学の強さにあまり左右されない（力のある留学生が中堅校にもいるため）。10000m で 27分20秒〜28分10秒くらい
     */
    base: 87,
    perStrength: 0.06,
    /** 選手どうしのばらつき（全体の出来・速さと持久力の型） */
    sd: 3,
    typeSd: 2.5,
    /** 学年の差（日本人より小さい。来日したときから強い） */
    gradeSpread: [-1.5, -0.5, 0.5, 1.5] as const,
    /** 能力ごとのかたより：平らな道の速さが武器。坂や細かい展開は日本のエースと同じくらい、寒さは少し苦手 */
    shift: { speed: 3, stamina: 0, guts: -4, uphill: -13, downhill: -13, stability: -6, judgment: -10, heatTolerance: -4, coldTolerance: -14 },
  },

  // ---------------------------------------------------------------- 大会運営
  race: {
    /** 区間エントリー：補欠を含めて何人を選ぶかはルールセット。オーダーを考えるときの区間の重み */
    orderGradeWeight: 15,
    /** 2日制の大会で、何日目の区間を重視するか（実際の大学は往路にエースを置くことが多い） */
    orderDayWeights: [1.25, 1] as readonly number[],
    /** 連合・選抜チームの人数と、1校から選べる人数 */
    selectTeamSize: 16,
    selectTeamPerSchool: 1,
    /** 地区代表を決めるときの強さのばらつき */
    regionalNoise: 6,
  },

  // ---------------------------------------------------------------- 育成モード（サクセス）
  /** 監督モード（docs/spec.md 6-3） */
  manager: {
    /** はじめの部員の数（学年ごとに同じ数）と、毎年入る新入生の数 */
    rosterSize: 24,
    freshmenPerYear: 6,
    /** グループ分けの目安：強い順に A（主力）が何人、B（中堅）が何人。残りは C（育成） */
    groupA: 8,
    groupB: 8,
    /** 練習の経験点（育成モードの trainings.exp）を能力の伸びに直す割合。1年でふつうに練習して、主な能力が +2.5〜4 くらい（AI の大学の学年ごとの差と同じくらい） */
    expToAbility: 0.045,
    /** 高い能力ほど伸びにくい：伸び ÷ (1 + max(0, 値 - hardFrom) / hardWidth) × (1 + max(0, 値 - topFrom) / topWidth)^2 */
    hardFrom: 60,
    hardWidth: 20,
    topFrom: 85,
    topWidth: 5,
    /** 伸びのばらつき（0.3 = ±30%） */
    gainSpread: 0.3,
    /** 体力がこれより低いと、伸びが半分 */
    tiredLine: 30,
    /** 練習しないで休むターン（怪我など）に戻る体力 */
    restRecover: 10,
    /** 記録会：タイムのばらつき（割合の標準偏差）、調子1段階で速くなる割合、使う体力 */
    meetSd: 0.012,
    meetCondition: 0.004,
    meetStamina: 15,
    /** 評判 0〜100：はじめは大学の強さと同じ。大会ごとに少し上下し、年度末に「箱根の順位から決まる値」へ repPull の割合だけ近づく */
    repWin: 2,
    repTop3: 1,
    repTop10: 0.5,
    repOutside: -0.5,
    repPass: 0.5,
    repFail: -2,
    /** 箱根の順位 r から決まる評判 = 100 - repPerRank × r。出られなかった年は repNoHakone */
    repPull: 0.3,
    repPerRank: 3.5,
    repNoHakone: 30,
    /** 年の目標を達成した／できなかったときの評判と、達成したときの予算の上乗せ（万円） */
    goalRep: 3,
    goalFailRep: -3,
    goalBudget: 200,
    /** 予算（万円）= budgetBase + budgetPerRep × 評判。毎年4月に入る（使い切らなかったぶんは持ちこす） */
    budgetBase: 300,
    budgetPerRep: 6,
    /** 持ちこせる予算の上限（1年に入る額の何年分） */
    budgetCapYears: 2,
    /** 夏合宿の費用（万円）。合宿の月（8月）は練習の伸びが合宿地の倍率になる */
    campCost: 250,
    /** スカウト：候補が出る期間（その年の何ターン目から何ターン目まで。10 = 9月前半）、返事が出るターン（20 = 2月前半）、候補の人数、勧誘できる人数、1人の費用（万円） */
    scoutFrom: 10,
    scoutTo: 19,
    scoutDecide: 20,
    scoutCandidates: 12,
    scoutMaxAsk: 8,
    scoutCost: 40,
    /** 候補の能力：強さ scoutStrength の大学の1年生と同じ平均に、有望さ（★3 が基準）1つにつき scoutStarStep を足す */
    scoutStrength: 72,
    scoutStarStep: 4,
    /** 来てくれる見込み = scoutChanceBase - scoutChancePerStar × ★ + scoutChancePerRep × (評判 - 50)。scoutChanceMin〜Max */
    scoutChanceBase: 0.95,
    scoutChancePerStar: 0.14,
    scoutChancePerRep: 0.012,
    scoutChanceMin: 0.05,
    scoutChanceMax: 0.95,
    /** スカウトで足りない人数は一般入部で埋める。その能力は大学の1年生の平均よりこれだけ低い */
    walkOnPenalty: 3,
    /** 信頼 0〜100：はじめの値、毎ターン下がる量と下限 */
    trustStart: 40,
    trustDecay: 0.5,
    trustFloor: 20,
    /** レース中の指示の数：信頼が trustDirective[0] 未満なら1回、[1] 未満なら2回、それ以上は区間ごとの上限（3回） */
    trustDirective: [35, 70],
    /** 1ターンに声をかけられる人数（1人に1回まで） */
    talksPerTurn: 2,
    /** 励ます：調子が上がる見込み = talkCheerChance + talkChancePerTrust × 信頼。信頼 +talkCheerTrust */
    talkCheerChance: 0.35,
    talkCheerTrust: 3,
    /** 話を聞く：信頼 +talkListenTrust。体力も少し戻る */
    talkListenTrust: 8,
    talkListenStamina: 5,
    /** コツを教える：特殊能力（青）を覚える見込み = talkHintChance + talkChancePerTrust × 信頼。失敗しても信頼 +talkHintTrust */
    talkHintChance: 0.05,
    talkHintTrust: 2,
    talkChancePerTrust: 0.005,
    /** 相談イベント：1ターンに出る確率、答えずに進めたときの信頼の減り、選択肢の成功の見込みに足す（信頼 × これ） */
    consultChance: 0.35,
    consultIgnoreTrust: -5,
    consultChancePerTrust: 0.004,
  },
  success: {
    /** 1年のターン数（1ターン＝半月。4月前半が 0） */
    turnsPerYear: 24,
    years: 4,
    /** 入学時の自分の能力の平均（大学の強さで少し変える：平均 = base + perStrength × 強さ） */
    playerAbilityBase: 46,
    playerAbilityPerStrength: 0.08,
    playerAbilitySd: 3,
    /** 体力 0〜100 */
    staminaMax: 100,
    /** 練習メニュー：経験点（speed=スピード点, endurance=持久点, technique=技術点, mental=精神点）と体力の消費 */
    trainings: {
      jog: { exp: { speed: 4, endurance: 10, technique: 2, mental: 4 }, stamina: -8, injury: 0.3 },
      pace: { exp: { speed: 10, endurance: 12, technique: 3, mental: 3 }, stamina: -18, injury: 0.8 },
      interval: { exp: { speed: 22, endurance: 4, technique: 3, mental: 5 }, stamina: -24, injury: 1.2 },
      hill: { exp: { speed: 6, endurance: 8, technique: 16, mental: 6 }, stamina: -22, injury: 1.1 },
      long: { exp: { speed: 2, endurance: 22, technique: 2, mental: 8 }, stamina: -26, injury: 1.0 },
      strength: { exp: { speed: 6, endurance: 4, technique: 10, mental: 12 }, stamina: -14, injury: 0.6 },
      rest: { exp: { speed: 0, endurance: 0, technique: 0, mental: 2 }, stamina: 50, injury: 0 },
    } as Record<string, { exp: { speed: number; endurance: number; technique: number; mental: number }; stamina: number; injury: number }>,
    /** 練習レベル：同じ練習を trainingLevelEvery 回やるごとに1上がる（最大 trainingLevelMax）。1上がるごとに経験点 +trainingLevelBonus */
    trainingLevelEvery: 4,
    trainingLevelMax: 5,
    trainingLevelBonus: 0.08,
    /** 練習・大会でもらう経験点の全体の倍率（バランス調整用のつまみ） */
    expScale: 0.6,
    /** 調子（やる気）による練習の効率 */
    conditionTrainMul: { 2: 1.25, 1: 1.12, 0: 1, [-1]: 0.88, [-2]: 0.75 } as Record<number, number>,
    /** 仲間1人と一緒に練習したときの経験点の上乗せ（友情ボーナス）と、絆の上がり方 */
    companionExpBonus: 0.2,
    /** 絆が高い（companionBondHigh 以上）仲間はさらに上乗せ */
    companionBondHigh: 80,
    companionHighBonus: 0.15,
    companionBondGain: 6,
    /** 記録会で同じ組を走るチームメイトの最大人数 */
    meetMatesMax: 3,
    /** 同じ組にチームメイトが1人いるごとに、自分のスピード・スタミナに足す値（一緒に走ると記録が出やすい） */
    meetMateBonus: 0.7,
    /** コンボ（練習の組み合わせ）がそろったとき、実際に発動する確率 */
    comboChance: 0.5,
    /** 伸び方ごとの、学年（1〜4年）別の練習の経験点の倍率 */
    growthExpMul: {
      early: [1.6, 1.25, 0.8, 0.55],
      normal: [1, 1, 1, 1],
      late: [0.6, 0.85, 1.35, 1.7],
    } as Record<'early' | 'normal' | 'late', readonly number[]>,
    /** 伸び方ごとの、チームメイトの年ごとの成長の倍率（teammateGrowthPerYear に掛ける。学年別） */
    growthTeammateMul: {
      early: [1.7, 1.0, 0.4, 0],
      normal: [1, 1, 1, 1],
      late: [0.4, 0.9, 1.6, 1.8],
    } as Record<'early' | 'normal' | 'late', readonly number[]>,
    /** 伸び方の出やすさ（早熟・普通・晩成） */
    growthWeights: { early: 0.25, normal: 0.5, late: 0.25 } as Record<'early' | 'normal' | 'late', number>,
    /**
     * 経歴ごとの違い
     * - weight：出やすさ / abilityBonus：入学時の能力の平均への足し算
     * - expMul：練習の経験点の倍率（伸びしろ） / coachEval：監督の評価のはじめの足し算
     * - growth：伸び方の出やすさを上書き（無ければ growthWeights）
     * - shift：能力ごとの足し算（転向組はスピードが高くスタミナが低い）
     * - rarity：経歴ガチャのレア度（SSR・SR・R・N。spec 6-17）。weight の合計が 1 になるようにする（SSR 8%・SR 25%・R 30%・N 37%）
     * - special：入学したときから持っている特殊能力（高校時代に身につけたもの）
     */
    backgrounds: {
      ihChamp: { rarity: 'SSR', weight: 0.05, abilityBonus: 13, expMul: 0.9, coachEval: 15, special: 'last_spurt', growth: { early: 0.55, normal: 0.35, late: 0.1 } },
      ekidenAce: {
        rarity: 'SSR',
        weight: 0.03,
        abilityBonus: 10,
        expMul: 0.95,
        coachEval: 12,
        special: 'road_master',
        shift: { stamina: 3, stability: 4 },
        growth: { early: 0.35, normal: 0.45, late: 0.2 },
      },
      national: { rarity: 'SR', weight: 0.17, abilityBonus: 6, expMul: 1, coachEval: 5 },
      mountain: {
        rarity: 'SR',
        weight: 0.08,
        abilityBonus: 1,
        expMul: 1.05,
        coachEval: 0,
        special: 'hill_climber',
        shift: { uphill: 12, downhill: 4, coldTolerance: 5 },
        growth: { early: 0.15, normal: 0.45, late: 0.4 },
      },
      convert: { rarity: 'R', weight: 0.07, abilityBonus: -4, expMul: 1.1, coachEval: 0, shift: { speed: 6, stamina: -8, guts: 3 }, growth: { early: 0.15, normal: 0.45, late: 0.4 } },
      unknown: { rarity: 'R', weight: 0.2, abilityBonus: -7, expMul: 1.12, coachEval: -5, growth: { early: 0.1, normal: 0.4, late: 0.5 } },
      prefecture: { rarity: 'N', weight: 0.37, abilityBonus: 0, expMul: 1, coachEval: 0 },
      // 留学生（spec 6-25）：入学時からいちばん速いが、伸びしろは小さい。大会ではチーム1人の枠で走る
      overseas: {
        rarity: 'SSR',
        weight: 0.03,
        abilityBonus: 12,
        expMul: 0.85,
        coachEval: 10,
        shift: { speed: 6, stamina: 3, heatTolerance: 6, coldTolerance: -6 },
        growth: { early: 0.45, normal: 0.45, late: 0.1 },
      },
    } as Record<
      'ihChamp' | 'ekidenAce' | 'national' | 'mountain' | 'convert' | 'unknown' | 'prefecture' | 'overseas',
      {
        rarity: 'SSR' | 'SR' | 'R' | 'N';
        weight: number;
        abilityBonus: number;
        expMul: number;
        coachEval: number;
        special?: string;
        growth?: Record<'early' | 'normal' | 'late', number>;
        shift?: Partial<Record<'speed' | 'stamina' | 'guts' | 'uphill' | 'downhill' | 'stability' | 'judgment' | 'heatTolerance' | 'coldTolerance', number>>;
      }
    >,
    /** 経歴ガチャ：育成を始めるときに無料で引ける回数（広告を見ると1回ずつ増える。ads.dailyLimit.profile_draw） */
    profileFreeDraws: 2,
    /** 絆の段階の境目（画面の表示用。これ以上で 1・2・3 段階目） */
    bondStages: [20, 50, 80] as readonly number[],
    /** 1ターンに練習へ顔を出す仲間の数 */
    companionsPerTurn: 3,
    /**
     * 怪我の確率（%）= injuryBase × 練習の injury × 体力による倍率
     * 体力による倍率 = 1 + max(0, injuryStaminaLine - 体力) × injuryPerStamina
     */
    injuryBase: 1.2,
    /** 怪我の危険度の表示：この確率（%）以上で「注意」「危険」 */
    injuryRiskLevels: [3, 8] as readonly number[],
    injuryStaminaLine: 50,
    injuryPerStamina: 0.12,
    /** 怪我の重さ：軽い（1〜2ターン休み）／重い（3〜5ターン） */
    injuryHeavyChance: 0.25,
    injuryLightTurns: [1, 2] as readonly [number, number],
    injuryHeavyTurns: [3, 5] as readonly [number, number],
    /** 練習のあと調子が変わる確率（休養のあとは上がりやすい） */
    conditionUpChanceRest: 0.35,
    conditionDownChanceTired: 0.25,
    conditionDriftChance: 0.12,
    /** 体力がこれより少ないと「疲れている」（調子が下がりやすい） */
    tiredLine: 30,
    /** 夏合宿：練習の経験点の倍率 */
    campMulDefault: 1.4,
    /**
     * 能力1上げるのに必要な経験点 = abilityCostBase × (1 + max(0, 今の値 - abilityCostFrom) / abilityCostSlope)
     * 値が高いほど上げにくい
     */
    abilityCostBase: 7,
    abilityCostFrom: 45,
    abilityCostSlope: 14,
    /**
     * 上のほうはさらに上げにくくする：× (1 + ((今の値 - abilityCostSteepFrom) / abilityCostSteepWidth)^2)
     * スピード100（5000m 13分08秒＝日本記録くらい）にはなかなか届かないようにする
     */
    abilityCostSteepFrom: 70,
    abilityCostSteepWidth: 7,
    /** 能力ごとに使う経験点（割合） */
    abilityExp: {
      speed: { speed: 1 },
      stamina: { endurance: 1 },
      guts: { mental: 0.7, endurance: 0.3 },
      uphill: { technique: 0.7, endurance: 0.3 },
      downhill: { technique: 0.7, speed: 0.3 },
      stability: { mental: 1 },
      judgment: { technique: 0.6, mental: 0.4 },
      heatTolerance: { endurance: 0.5, mental: 0.5 },
      coldTolerance: { endurance: 0.5, mental: 0.5 },
    } as Record<string, Partial<Record<'speed' | 'endurance' | 'technique' | 'mental', number>>>,
    /** 特殊能力（青）の取得に使う経験点（技術点・精神点を半分ずつ）。ヒントを持っていると安くなる */
    specialCost: 120,
    specialHintDiscount: 0.5,
    /** 赤特（悪い特殊能力）を消すのに使う経験点 */
    removeRedCost: 90,
    /** 記録会・大会のあとの経験点（順位が良いほど多い）。各経験点に足す */
    raceExpBase: 12,
    raceExpTop: 30,
    /** 大会・記録会に出ると体力が減る */
    raceStamina: -20,
    /** 区間賞・区間新・PB 更新でもらえる経験点 */
    sectionAwardExp: 25,
    sectionRecordExp: 40,
    /** 学生記録・日本記録を破ったときの経験点（全部の種類に） */
    recordExpStudent: 50,
    recordExpNational: 80,
    /** 記録を破ったときの監督の評価 */
    coachEvalRecord: 8,
    pbExp: 10,
    /** 部内選考の評価：持ちタイムが能力の予想より速いと加点（1% ごと）、監督の評価（0〜100）の重み */
    selectionPbWeight: 0.5,
    selectionCoachWeight: 0.02,
    /** 選考レース：予想タイムのばらつき（割合の標準偏差）と、調子1段階で速くなる割合。下剋上が起きるくらいに */
    selectionTrialSd: 0.008,
    selectionTrialCondition: 0.004,
    /** 大抜擢：起きる確率、候補は定員のすぐ外の何人まで、自分が候補のとき監督の評価（50より上）1点で足す確率 */
    selectionBakutekiChance: 0.3,
    selectionBakutekiRange: 4,
    selectionBakutekiCoach: 0.01,
    /** 駅伝の出走メンバー（区間）：選考レースの出来をこの倍で効かせて、登録メンバーから入れかえる。区間への大抜擢の確率 */
    orderTrialWeight: 1.5,
    orderBakutekiChance: 0.25,
    /** 監督の評価の上がり方 */
    coachEvalRaceTop: 6,
    coachEvalPb: 3,
    coachEvalStart: 40,
    /** チームメイト（AI）の1年の成長（主な能力に足す） */
    teammateGrowthPerYear: [3, 2.5, 2, 0] as readonly number[],
    /** 毎年4月に入ってくる新入生の人数 */
    freshmenPerYear: 5,
    /** 最後の評価：総合力 × 1 ＋ 特殊能力（金 30・青 12・赤 -10）＋ 実績 */
    scoreGold: 30,
    scoreBlue: 12,
    scoreRed: -10,
    scorePerAchievement: 8,
    /** 総合評価のランクの下限（点） */
    scoreRanks: [
      ['S', 1050],
      ['A', 900],
      ['B', 780],
      ['C', 660],
      ['D', 540],
      ['E', 420],
      ['F', 250],
      ['G', 0],
    ] as const,
  },

  // ---------------------------------------------------------------- 広告（リワード）
  ads: {
    /** 経験点ボーナスの倍率 */
    expBoostMultiplier: 1.5,
    /** 1日に見られる回数の上限（種類ごと） */
    dailyLimit: {
      exp_boost: 5,
      stamina_recover: 3,
      meet_bonus: 3,
      ending_bonus: 1,
      /** 経歴ガチャをもう1回引く */
      profile_draw: 5,
      /** スカウト（常設のガチャ）を1回引く */
      runner_draw: 3,
    } as Record<string, number>,
    /** 体力の回復量 */
    staminaRecover: 30,
    /** 怪我の回復を何週早めるか */
    injuryWeeksReduce: 1,
    /** 記録会の結果画面での経験点ボーナス（各経験点に足す） */
    meetBonusExp: 15,
    /** 連続で見るときの間隔（秒） */
    cooldownS: 30,
    /**
     * インタースティシャル広告（大会の結果画面を出るときの、ごほうびの無い広告。spec 6-12）。
     * 出しすぎると遊びにくく、ストアの評価や AdMob の方針でも不利なので、間をあける
     */
    interstitial: {
      /** 前のインタースティシャルから、次を出せるまでの間（秒） */
      minIntervalS: 180,
      /** アプリ・ページを開いてから、はじめて出せるまでの間（秒） */
      afterLaunchS: 180,
      /** リワード広告を見たあと、インタースティシャルを出さない間（秒） */
      afterRewardedS: 180,
    },
  },
  /** 世界大会（日本代表）。国ごとの強さ（level）は大会の JSON に置く */
  /** OB駅伝のお試し（カードが足りないときに、見本のOBチームで1回走ってみる） */
  obTrial: {
    /** 見本チームの強さ（大学と同じものさし。実業団の真ん中くらい＝80） */
    strength: 80,
    /** 見本チームの人数（区間の7人＋補欠） */
    size: 10,
  },
  /** オンライン駅伝（spec 6-9）：週替わりの大会で、ほかの人が登録したOBチームと走る */
  online: {
    /** 登録できる選手カードの枚数（ニューイヤー駅伝の7区間〜補欠を入れて12人。OB駅伝と同じ） */
    minRunners: 7,
    maxRunners: 12,
    /** チーム名の長さ（字） */
    teamNameMax: 10,
    /** 選手名の長さ（字。育成モードで付けられる長さと同じ） */
    runnerNameMax: 12,
    /** 1人が持てる特殊能力の数の上限（形の確かめ用。ふつうはずっと少ない） */
    specialsMax: 24,
    /** 1回のレースで相手にするほかの人のチームの数（残りは架空の実業団で埋めて40チーム） */
    opponents: 15,
    /** 相手を選ぶとき、強さ（7人の総合の平均）がこの差までのチームから選ぶ。足りなければ広げる */
    strengthWindow: 6,
    /** 相手の候補をサーバーから何チームまで見るか */
    candidates: 120,
    /** 1日（日本時間）に走れる公式のレースの回数 */
    runsPerDay: 20,
    /** 出走券の使える時間（時間）。1倍速で観ても間に合う長さ */
    ticketHours: 24,
    /** 通報がこの人数分たまったチームは相手に選ばれず、ランキングにも出ない */
    reportsToHide: 3,
    /** ランキングに出す数 */
    rankingTop: 50,
    /** 週の記録をサーバーに残す日数（そのあと消える） */
    keepCupDays: 63,
    /** 個人種目（1500m〜マラソン。spec 6-10） */
    solo: {
      /** 1レースの人数（自分＋ほかの人の選手＋架空の選手） */
      field: { m1500: 12, m3000: 14, m3000sc: 14, m5000: 20, m10000: 24, half: 30, marathon: 30, yama: 20 } as Record<string, number>,
      /** 相手にするほかの人の選手の数の上限（残りは架空の選手） */
      opponents: 9,
      /** 架空の選手の能力の目安（いちばん強い人〜いちばん弱い人。間は等しく分ける） */
      fieldTop: 90,
      fieldBottom: 72,
      /**
       * 架空の選手の上位集団：人数の何割を、いちばん強い人から topBand だけ弱い人までの狭い幅に集めるか
       * （1人だけ飛びぬけて独走しないように。2026-12-13）
       */
      topShare: 0.35,
      topBand: 3,
      /** 上位集団の目安のタイムの幅（いちばん速い人との差の割合。0.006 = 0.6%。10000m なら約10秒） */
      topTimeBand: 0.006,
      /** レースの走り方：その日の出来のばらつきの倍率（駅伝は 1）。小さいほど実力どおりで、1人だけの独走が起きにくい */
      dayFormScale: 0.35,
      /**
       * 種目ごとの「速さと持久力のどちらが効くか」（持久力の割合。2026-12-13）。
       * その種目の力 = 速さ × (1 − 重み) + 持久力 × 重み。短い種目はスピード型、長い種目はスタミナ型が強くなり、
       * 持っているカードの中で種目ごとに出番が変わる（駅伝の計算は今までどおり）
       */
      staminaWeight: { m1500: 0.1, m3000: 0.25, m3000sc: 0.3, m5000: 0.4, m10000: 0.55, half: 0.7, marathon: 0.85, yama: 0.7 } as Record<string, number>,
      /** 前の選手について行こうとする確率（一斉スタートのふつうは sim.massStartFollowChance） */
      followChance: 0.95,
      /** 架空の選手の走力（速さと持久力の平均）のばらつき。小さいほど狙った強さに近い */
      invitedSd: 0.8,
      /** 架空の選手の速さと持久力の差の上限（スピード型・スタミナ型の個性は残すが、極端にしない） */
      invitedTypeGap: 8,
      /** 種目ごとの架空の選手の強さのずらし（道路は大きな集団で風よけしながら走れて速くなりやすいので下げる） */
      fieldShift: { half: -2, marathon: -1 } as Record<string, number>,
      /** 1日（日本時間）に走れる個人種目の公式のレースの回数（駅伝とは別） */
      runsPerDay: 30,
      /** 天気の平年値：トラック（春〜秋の夕方）と道路（冬の朝） */
      climateTrack: { tempC: { mean: 18, sd: 3 }, humidity: { mean: 60, sd: 10 }, windMs: { mean: 1.5, sd: 0.8 }, rainChance: 0.15, isNight: true },
      climateRoad: { tempC: { mean: 8, sd: 3 }, humidity: { mean: 50, sd: 10 }, windMs: { mean: 2.5, sd: 1.2 }, rainChance: 0.15, isNight: false },
      /** 号砲の時刻（観戦の時計）：トラック・道路 */
      clockTrack: '19:00',
      clockRoad: '09:00',
      /** 山上り（新春イベント）の号砲：箱嶺の1日目の山上りの区間がはじまるころ */
      clockHill: '11:20',
    },
  },
  /** 選手の「特徴」の札（一覧で選ぶときの目安。自分の平均よりこれだけ高い能力を得意とみなす） */
  traits: {
    /** 9つの能力の平均より、これ以上高ければ得意 */
    above: 6,
    /** そのうえで、能力値がこれ以上あること（低い選手に「得意」を出さない） */
    min: 55,
    /** 札の数の上限 */
    max: 2,
  },
  world: {
    /** 国の 2 人目・3 人目は 1 人目より level をこれだけ下げる */
    countrySpread: 2.5,
    /** 架空の日本代表どうしの差（mateLevel がいちばん下の人） */
    mateSpread: 1.5,
    /** 代表に選ばれたときの経験点（全部の種類に） */
    selectedExp: 20,
    /** 世界大会でメダル（3位以内）を取ったときの経験点 */
    medalExp: 40,
  },
  /**
   * スカウト（選手ガチャ。spec 6-19）：遊ぶとたまるスカウトpt（と広告・券）で引く。引いた選手はふつうの選手カードになる
   * - 常設の「スカウトガチャ」と、期間限定のガチャ（src/data/scout/banners.json）。限定は1回の値段が高い
   * - rarity：weight の合計を 1 に。mean は主な能力（スピード・スタミナ）の平均。育成でよく育てた選手（総合 85〜90）より少し下にして、育成の意味を残す
   * - blue / goldChance：青特がつく数と金特の確率。types：選手のタイプ（能力のかたより。山上り型は上りが得意）
   */
  scout: {
    rarity: {
      SSR: { weight: 0.05, mean: 84, blue: 2, goldChance: 0.6 },
      SR: { weight: 0.2, mean: 79, blue: 2, goldChance: 0.15 },
      R: { weight: 0.35, mean: 74, blue: 1, goldChance: 0 },
      N: { weight: 0.4, mean: 69, blue: 1, goldChance: 0 },
    } as Record<'SSR' | 'SR' | 'R' | 'N', { weight: number; mean: number; blue: number; goldChance: number }>,
    /** 青特が1つつく確率（blue の数だけくり返す） */
    blueChance: 0.6,
    /** 能力のばらつき（標準偏差） */
    sd: 2.5,
    types: {
      climber: { weight: 0.3, shift: { uphill: 10, downhill: 2, speed: -1 } },
      speed: { weight: 0.25, shift: { speed: 3, stamina: -2, downhill: 3 } },
      stamina: { weight: 0.25, shift: { stamina: 3, speed: -2, guts: 3 } },
      balance: { weight: 0.2, shift: { stability: 4, judgment: 4 } },
    } as Record<'climber' | 'speed' | 'stamina' | 'balance', { weight: number; shift: Partial<Record<'speed' | 'stamina' | 'guts' | 'uphill' | 'downhill' | 'stability' | 'judgment', number>> }>,
    /** 1回の値段（スカウトpt）：常設・常設の特別なスカウト（留学生）・期間限定 */
    cost: { normal: 100, special: 300, limited: 150 },
    /** 10回まとめて引くと、この回数ぶん安い（10連 = 9回分の値段） */
    tenDiscount: 1,
    /** 10回まとめて引くと、このレア度以上が1人は必ず出る */
    tenMin: 'SR' as 'SSR' | 'SR' | 'R' | 'N',
    /** はじめての人は、10回まとめてが1回だけ無料（常設のガチャ） */
    firstTenFree: true,
    /** 留学生スカウトと期間限定のガチャの天井：この回数引くと、目玉の SSR を1人もらえる */
    pity: 50,
    /** 持てる選手カードの上限（セーブと引き継ぎコードが大きくなりすぎないように） */
    cardLimit: 200,
    /** 選手を引退させる（カードを消す）ともどるスカウトpt */
    retireRefund: 10,
    /** スカウトpt のもらい方 */
    points: {
      /** ログインボーナス（日本時間で1日1回）：1〜7日目。0 の日は経歴ガチャの券1枚（＝スカウト1回券）。7日でひとまわり。休んでもリセットしない */
      login: [30, 30, 50, 30, 30, 50, 0] as readonly number[],
      /** 実績を1つ達成：ふつう・かくし（1.5 にする前に達成していたぶんも、はじめにまとめてもらえる） */
      achievement: 50,
      achievementHidden: 150,
      /** 育成を終えたとき（評価のランク → pt。無いランクは other） */
      successEnd: { S: 300, A: 250, B: 200, C: 150, other: 100 } as Record<string, number>,
      /** 監督モードの1年を終えた（ふり返りを閉じた）とき */
      managerYear: 100,
      /** オンラインで公式記録を送ったとき（1日 onlinePerDay 回まで） */
      online: 20,
      onlinePerDay: 3,
      /** OB駅伝を走ったとき（1日 obPerDay 回まで） */
      ob: 30,
      obPerDay: 1,
    },
  },
  /**
   * 期間限定のイベント（spec 6-18）。時刻は日本時間。来年も開くときは、ここの日付と id を変える
   */
  events: {
    /** 新春イベント：山上りタイムアタック・箱嶺の順位予想・お年玉 */
    newyear: {
      /** イベントの ID（セーブと、山上りのランキングの名前に使う） */
      id: '2027ny',
      /** イベントの年度（4月始まり。2026 = 2027年1月）。山上りタイムアタックのレースの年度に使う */
      season: 2026,
      /** 山上りタイムアタックを走れる期間（to の時刻になったら終わり） */
      yamaFrom: '2026-12-26T00:00:00+09:00',
      yamaTo: '2027-01-15T00:00:00+09:00',
      /** 山上りの期間のランキングを見られる最後（期間が終わってから2週間） */
      yamaShowUntil: '2027-01-29T00:00:00+09:00',
      /** 順位予想の締め切り（箱嶺の1日目のスタート） */
      predictClose: '2027-01-02T08:00:00+09:00',
      /** 順位予想の答え合わせ（2日目が終わるころ） */
      predictReveal: '2027-01-03T14:00:00+09:00',
      /** 答え合わせを見られる最後 */
      predictShowUntil: '2027-01-31T00:00:00+09:00',
      /** お年玉を受け取れる期間（1日1回） */
      otoshidamaFrom: '2027-01-01T00:00:00+09:00',
      otoshidamaTo: '2027-01-08T00:00:00+09:00',
      /** お年玉でもらえる経歴ガチャの券（1日目＝元日・2日目…）。足りない日は最後の数 */
      otoshidamaTickets: [3, 1, 1, 1, 1, 1, 1],
      /**
       * 順位予想のごほうび（スカウト万能券＝どのスカウトでも1回引ける券）。
       * 予想は「1〜3位」と、続けて選べば「総合順位ぜんぶ（20校）」。
       * - predictPlaceWild：1位・2位・3位がそれぞれ当たったときの枚数（当たった分を足す）
       * - predictPerfectWild：1〜3位が3つとも順番どおり当たったときに、さらに足す枚数（1〜3位だけで最大 3+2+2+3 = 10枚）
       * - predictAllWild：総合順位を20校ぜんぶ当てたときの合計の枚数（1〜3位の分も入れて20枚）
       */
      predictPlaceWild: [3, 2, 2],
      predictPerfectWild: 3,
      predictAllWild: 20,
    },
  },
} as const;

export type Balance = typeof BALANCE;
