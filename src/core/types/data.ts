/**
 * src/data/ 以下の JSON の形（スキーマ）。
 * 大会・記録会のデータはすべてこの型に従う。時間はすべて「秒」、距離は「km」。
 * 固有名詞（大会名・中継所名・会場名）はコードではなく JSON 側に書く。
 * 実在の選手名は書かない。
 */

/** 出典。checkedAt は確認した日（YYYY-MM-DD） */
export interface DataSource {
  url: string;
  checkedAt: string;
  note?: string;
}

/** 例年の気候（その大会・区間が走られる時間帯の値） */
export interface ClimateNormal {
  tempC: { mean: number; sd: number };
  /** 湿度 % */
  humidity: { mean: number; sd: number };
  /** 風速 m/s */
  windMs: { mean: number; sd: number };
  /** 風が「吹いてくる」方角（北=0, 東=90, 南=180, 西=270）。不明なら省略 */
  prevailingWindFromDeg?: number;
  /** 雨の確率 0〜1 */
  rainChance?: number;
  isNight?: boolean;
}

/** 区間（またはコース）の始点を 0km とした標高 */
export interface ElevationPoint {
  km: number;
  /** 標高 m */
  altitude: number;
}

/** 回数の数え方：開催年（暦年）が baseYear のとき第 baseEdition 回 */
export interface EditionRule {
  baseEdition: number;
  baseYear: number;
}

export interface DateRule {
  month: number;
  day?: number;
  /** 育成モードでのターン：その月の前半(0)か後半(1)。day があればそこから決める */
  half?: 0 | 1;
  /** 人が読む説明（例「1月2日・3日」「10月第2月曜（スポーツの日）」） */
  rule: string;
}

export interface Names {
  official: string;
  short: string;
  organizer: string;
}

// ---------------------------------------------------------------- 駅伝本戦

export interface SectionReference {
  /** 区間記録（秒）。選手名は書かない */
  recordS?: number;
  recordYear?: number;
  /** 直近の区間賞タイム */
  recentWinnersS: { edition: number; year: number; timeS: number }[];
  /** 区間の中央値の目安（わかれば） */
  medianS?: number;
  medianNote?: string;
}

/**
 * 沿道の様子（3D観戦の景色に使う）。city 都心のビル街／town 住宅・商店／field 畑・田んぼ／mountain 山道・林
 * coast 海沿い／lake 湖のほとり／airfield 飛行場の滑走路（開けた平地）／park 公園（芝生と木）
 */
export type SceneryKind = 'city' | 'town' | 'field' | 'mountain' | 'coast' | 'lake' | 'airfield' | 'park';

export interface SceneryZone {
  /** この区間（コース）の何 km から。次の zone の fromKm まで続く */
  fromKm: number;
  kind: SceneryKind;
  /** 海・湖が、走る向きに対して左右どちらにあるか（coast・lake のとき） */
  waterSide?: 'left' | 'right';
}

export interface SectionData {
  no: number;
  distanceKm: number;
  /** スタート地点・中継所の名前 */
  startPoint: string;
  endPoint: string;
  surface: 'road' | 'track';
  /** 区間全体のおおよその進行方向（北=0, 東=90） */
  headingDeg: number;
  /** 1km ごと（0km〜終点）。終点の km は distanceKm と一致させる */
  elevation: ElevationPoint[];
  /** 公式の資料ではなく地形などから推定した場合 true */
  elevationEstimated: boolean;
  climate: ClimateNormal;
  reference: SectionReference;
  /** 沿道の様子（なければ標高などから自動で決める） */
  scenery?: SceneryZone[];
}

export interface RaceDayData {
  id: string;
  label: string;
  /** "08:00" */
  startTime: string;
  sectionNos: number[];
}

export interface RuleSetField {
  totalTeams: number;
  seeds: number;
  qualifiers: number;
  /** 関東学生連合・選抜チームなど。ranked=false はオープン参加（順位がつかない） */
  selectTeam?: { name: string; ranked: boolean };
  /** 出雲・全日本の地区枠 */
  regionalSlots?: { region: string; count: number; note?: string }[];
  invited?: { name: string; count: number }[];
  note?: string;
}

/** 留学生の決まり（spec 6-25） */
export interface InternationalRule {
  /** 登録（チームエントリー）できる人数 */
  entryMax: number;
  /** 1回のレースで走れる人数 */
  runMax: number;
  /** 走れる区間の番号（無ければどの区間でもよい。ニューイヤー駅伝は決まった区間だけ） */
  sections?: number[];
}

export interface RuleSetEntry {
  /** 留学生の決まり（無ければ制限なし） */
  international?: InternationalRule;
  teamEntryMax: number;
  teamEntryMin?: number;
  /** 区間エントリーの補欠人数 */
  reserves: number;
  /** 当日変更の最大人数（全体） */
  maxSameDayChanges: number;
  /** 1日あたりの上限（箱根など） */
  maxSameDayChangesPerDay?: number;
  note?: string;
}

export interface KuriageRule {
  /** この区間の終わりの中継所で */
  afterSection: number;
  /** トップの通過から何分遅れたら繰り上げ */
  minutesBehindLeader: number;
}

export interface RuleSetData {
  id: string;
  editionFrom: number;
  /** この回まで（含む）。省略なら以後ずっと */
  editionTo?: number;
  field: RuleSetField;
  entry: RuleSetEntry;
  kuriage: KuriageRule[];
  /** 2日目（箱根の復路）のスタート方式 */
  secondDay?: { gapStart: boolean; simultaneousStartIfBehindMin: number };
  /** 何位までが次回シード */
  nextSeeds: number;
  /** "overall" | "day1" | "day2" | "section" */
  awards: string[];
  note?: string;
}

export interface EkidenData {
  id: string;
  kind: 'ekiden';
  names: Names;
  editionRule: EditionRule;
  dateRule: DateRule;
  days: RaceDayData[];
  sections: SectionData[];
  ruleSets: RuleSetData[];
  history: {
    overallRecordS?: number;
    overallRecordYear?: number;
    recentWinningTimesS: { edition: number; year: number; timeS: number }[];
  };
  sources: DataSource[];
  /** 推測で決めた項目（パスと理由） */
  estimated: string[];
}

// ---------------------------------------------------------------- 予選会・選考会

export type EventId = 'm5000' | 'm10000' | 'half';

export interface CourseData {
  distanceKm: number;
  elevation: ElevationPoint[];
  elevationEstimated: boolean;
  description: string;
  headingDeg?: number;
  /** 沿道の様子（なければ標高などから自動で決める） */
  scenery?: SceneryZone[];
}

export interface QualifierData {
  id: string;
  kind: 'qualifier';
  forRace: string;
  names: Names;
  /** 予選会自体の回数と開催暦年 */
  editionRule: EditionRule;
  dateRule: DateRule;
  event: EventId;
  venue: { name: string; surface: 'road' | 'track' | 'mixed' };
  course?: CourseData;
  format: {
    maxEntriesPerTeam: number;
    maxStartersPerTeam: number;
    minStartersPerTeam?: number;
    /** 合計タイムに数える人数 */
    countedTop: number;
    /** 組分け（全日本の関東地区選考会：4組×各校2人） */
    heats?: {
      count: number;
      runnersPerTeamPerHeat: number;
      labels?: string[];
      /**
       * 組ごとの前半の様子見（ペースを落とす割合。−0.05 = 5%）。実際は下の組ほどチームで固まって走るため遅い。
       * ない組は一斉スタートの標準（balance の massStartPacingShift）
       */
      pacingShift?: number[];
    };
    scoring: 'sum-time';
  };
  entryStandard?: { event: EventId; maxS: number; note?: string };
  /**
   * 関東以外の地区の選考会として使うときの名前（{region} が地区名になる）。
   * 全日本の関東地区選考会だけが持つ。育成・監督で関東以外の大学を選んだとき、同じ形式で自分の地区の選考会を走る
   */
  regionalNames?: Names;
  /** 関東以外の地区の選考会の時期（無ければ dateRule と同じ） */
  regionalDateRule?: DateRule;
  ruleSets: {
    id: string;
    editionFrom: number;
    editionTo?: number;
    passingTeams: number;
    eligibleRegion: string;
    /** 留学生の決まり（無ければ制限なし） */
    international?: InternationalRule;
    note?: string;
  }[];
  climate: ClimateNormal;
  reference: {
    year: number;
    topTeamTotalS?: number;
    lastPassingTeamTotalS?: number;
    individualWinnerS?: number;
    teamsEntered?: number;
    note?: string;
  }[];
  sources: DataSource[];
  estimated: string[];
}

// ---------------------------------------------------------------- 世界大会（日本代表）

/** 世界大会に出る国（チームとして扱う）。選手は架空の名前で毎回作る */
export interface WorldCountryData {
  id: string;
  name: string;
  color: string;
  /** 選手の能力の平均（0〜100）。調整は scripts/calibrate-world.ts で実際のタイムに合わせる */
  level: number;
  /** 出る人数 */
  runners: number;
  /** 名前を取る名前の組（namePools のキー） */
  names: string;
}

/** 代表に選ばれる基準（どれか 1 つを満たせば選ばれる） */
export type WorldCriterionData =
  | { kind: 'pb'; event: EventId; maxS: number; label: string }
  /** 記録会のいちばん速い組で maxPlace 着以内（決める日から withinTurns ターン以内） */
  | { kind: 'meetPlace'; meetId: string; maxPlace: number; withinTurns: number; label: string }
  /** 大会の区間賞（withinTurns ターン以内） */
  | { kind: 'sectionAward'; races: string[]; withinTurns: number; label: string }
  /** 別の世界大会で maxPlace 位以内 */
  | { kind: 'worldPlace'; raceId: string; maxPlace: number; label: string };

/**
 * 世界大会（世界学生大会のハーフ・世界選手権の 10000m）。予選会と同じ一斉スタートの形で、国をチームとして走る。
 * 大会名は一般名にする（実在の大会のロゴや愛称は使わない）
 */
export interface WorldRaceData extends QualifierData {
  stage: 'student' | 'senior';
  /** 号砲の時刻（観戦の時計） */
  clockStart: string;
  /** 日本チーム。自分のほかに mates 人の架空の日本代表が走る */
  japan: { id: string; name: string; color: string; mates: number; mateLevel: number; mateFrom: string };
  countries: WorldCountryData[];
  /** 育成で自分が留学生のとき、日本のかわりに代表になる国（countries の id） */
  intlHome?: string;
  /** 架空の名前の組。familyFirst = 姓を先に書く（中国・韓国など）。ほかは「名・姓」 */
  namePools: Record<string, { surnames: string[]; givenNames: string[]; familyFirst?: boolean }>;
  selection: {
    /** 在学中の大会：出られる学年。なし＝卒業後 */
    grades?: number[];
    /** 代表を決めるターン（年度の何ターン目。0 = 4月前半）。卒業後の大会は 4 年間が終わったとき */
    decideTurnInYear?: number;
    criteria: WorldCriterionData[];
  };
}

// ---------------------------------------------------------------- 記録会

export interface MeetHeatData {
  event: EventId;
  /** 「最終組」など */
  label: string;
  /** その組のトップ層が出す目安タイム（秒）。強い組ほど速い */
  targetTimeS: number;
  /** 1組の人数 */
  fieldSize: number;
  /** この組に入るのに必要な持ちタイム（秒） */
  minPbS?: number;
}

export interface MeetOccurrence {
  month: number;
  weekOfMonth?: number;
  label?: string;
  startTimeNote?: string;
  isNight: boolean;
  climate: ClimateNormal;
}

export interface MeetData {
  id: string;
  kind: 'meet';
  names: Names;
  occurrences: MeetOccurrence[];
  events: EventId[];
  venue: { name: string; surface: 'track' | 'road'; city?: string };
  course?: CourseData;
  heats: MeetHeatData[];
  entry: {
    standard?: { event: EventId; maxS: number };
    maxPerTeam?: number;
    note?: string;
    /** この地区の大学だけが出られる（地区の対校戦）。無ければ誰でも出られる */
    region?: string;
    /** 地区の対校戦（地区インカレ）。種目の優勝者は、全国の対校戦にその種目で標準記録なしで出られる */
    regionalChampionship?: boolean;
    /** 地区の対校戦の優勝者は、標準記録に届いていなくても出られる（全国の対校戦のC資格） */
    championPass?: boolean;
  };
  sources: DataSource[];
  estimated: string[];
}
