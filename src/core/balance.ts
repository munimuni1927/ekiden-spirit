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
    firstLegPacingShift: -0.025,
    /** 様子見はレースのこの進み具合まで（そのあとは勝負） */
    tacticalUntilProgress: 0.85,
    firstLegFollowChance: 0.95,

    /** その日の出来（安定感が低いほどばらつく） */
    dayFormSdBase: 0.006,
    dayFormSdScale: 0.014,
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

  // ---------------------------------------------------------------- チーム生成
  teams: {
    /** 大学の強さ(0〜100) → 選手の能力の平均 = abilityBase + abilityPerStrength × 強さ */
    abilityBase: 44,
    abilityPerStrength: 0.4,
    abilitySd: 6,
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
    } as Record<string, number>,
    /** 体力の回復量 */
    staminaRecover: 30,
    /** 怪我の回復を何週早めるか */
    injuryWeeksReduce: 1,
    /** 記録会の結果画面での経験点ボーナス（各経験点に足す） */
    meetBonusExp: 15,
    /** 連続で見るときの間隔（秒） */
    cooldownS: 30,
  },
} as const;

export type Balance = typeof BALANCE;
