/**
 * 3D観戦（フェーズ4-3）。道は区間の向きと標高から作り（path.ts）、選手は箱と球を組み合わせた自作の人形。
 * 走っている選手の位置は 2D のコース図と同じ live（CanvasLive）を毎フレーム読む。
 * 重くならないよう、選手・木・観客は InstancedMesh（同じ形をまとめて描く）で、カメラの近くだけ置く。
 */
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import type { LiveStanding, ViewCourse } from "../../core/race/viewer";
import type { Weather } from "../../core/types/race";
import type { CanvasLive } from "../canvas/CourseCanvas";
import type { TeamInfo } from "../lib/teams";
import { formatTime } from "../../core/runner/performance";
import type { SceneryKind } from "../../core/types/data";
import {
  buildPath,
  hash01,
  laneOf,
  pointAt,
  type CoursePath,
  type PathPoint,
} from "./path";
import {
  BREATH_RUNNERS,
  BREATH_TEMP_C,
  CARS_OFF_AFTER_GATE_M,
  CARS_OFF_BEFORE_GATE_M,
  COACH_BEHIND_M,
  TV_AHEAD_M,
  makeBreath,
  makeConvoy,
  makeShadows,
  makeWeatherFx,
  sunAt,
} from "./extras";
import type { Directive } from "../../core/types/race";

export interface Race3DProps {
  course: ViewCourse;
  live: MutableRefObject<CanvasLive>;
  myTeamId: string | null;
  /** 育成モードで自分が走るとき：自チームのカメラはこの選手を追う（走っている間） */
  myRunnerId?: string | null;
  teamInfo: (id: string) => TeamInfo;
  weather: Weather | null;
  ariaLabel: string;
  /** 駅伝ならタスキをかける（予選会・選考会はかけない） */
  sash: boolean;
  /** 先頭がゴールしたときの大きな字幕（往路優勝・総合優勝・優勝・トップでゴール） */
  winTitle?: string;
  /** スタートの時刻（"08:00"）。日ざしの向き・影の長さに使う */
  clockStart?: string | null;
}

type Target = "my" | "top";
type CamMode = "auto" | "back" | "side";
/** 実際に撮っているカメラ（gate＝中継所・ゴールの据え置き、front＝前から顔を映す中継車、heli＝上空のヘリ） */
type Shot = "back" | "side" | "gate" | "front" | "heli" | "coach";
/**
 * 選手の姿勢：run 走る／brake ブレーキ／wait 中継所で後ろを向いて待つ／reach 走りだしながら左手を後ろに出す（受け取る）
 * hand 右手でタスキを前に差し出す（渡す）／walk 渡したあと歩く／bow 渡したあと頭を下げる／stand 立つ
 * cheer 両手を上げてゴールする／jump 両手を上げて跳ぶ（ゴールで迎える仲間）
 */
type Pose =
  | "run"
  | "brake"
  | "wait"
  | "reach"
  | "hand"
  | "walk"
  | "bow"
  | "stand"
  | "cheer"
  | "jump";
/** おまかせ：中継所・ゴールの手前・後で据え置きにする距離（m）と、後ろ⇔横を切り替えるまで待つ時間（ms） */
const GATE_CAM_BEFORE_M = 250;
const GATE_CAM_AFTER_M = 10;
const AUTO_HOLD_MS = 2500;
/** おまかせカメラのテレビ中継：後ろから TV_BACK_MS 映したら、前（中継車）か上空（ヘリ）を TV_SHOT_MS 映す（交互） */
const TV_BACK_MS = 16000;
const TV_SHOT_MS = 6500;
/** 前から映すカメラ：中継車がいないとき、選手の何m前・高さ・画面の縦に映す高さ（m） */
const FRONT_AHEAD_M = 9;
const FRONT_VIEW_M = 3.4;
/** ヘリ：選手の何m後ろ・横・上から、画角 */
const HELI_BACK_M = 36;
const HELI_SIDE_M = 24;
const HELI_UP_M = 48;
const HELI_FOV = 32;
/** 抜いた字幕：近くで抜いたとき（この距離以内）だけ。自チームが関わらない字幕は、この間隔をあける */
const PASS_NEAR_M = 15;
const PASS_GAP_MS = 7000;
/** 同じ2チームの抜いた・抜かれたは、レースの時間でこの秒数のあいだ1回だけ（並んで抜きつ抜かれつのときに何度も出さない） */
const PASS_PAIR_COOLDOWN_S = 90;
/** 抜いた字幕を出す順位（これより上の争いと、自チーム） */
const PASS_TOP = 3;
/** 抜いた側が、これだけ前に出たら（m） */
const PASS_AHEAD_M = 1;
/** 並走の印：この距離以内に別のチームの選手が1人だけいて（集団の中では出さない）、レースの時間でこの秒数つづいたら。
 *  まわり SIDE_ALONE_M に、ほかの選手がいないときだけ。出してから SIDE_SHOW_S 秒たったら、相手が変わるまで消す */
const SIDE_BY_SIDE_M = 1.6;
const SIDE_ALONE_M = 8;
const SIDE_BY_SIDE_S = 4;
const SIDE_SHOW_S = 25;
/** 監督の声のとき（おまかせ）：監督の車の何m後ろ・高さから、車と選手をいっしょに映す */
const COACH_CAM_BACK_M = 9;
const COACH_CAM_UP_M = 4.5;
/** 監督の声のふきだしを出す時間 */
const VOICE_MS = 3200;
const VOICE_TEXT: Record<Directive, string> = {
  push: "行け！ここで前に出ろ！",
  hold: "抑えろ、まだ我慢だ",
  chase: "前を追え！差は詰まってるぞ",
};
/** 中継所で次の走者が待ちはじめる距離（走ってくる選手が手前何 m に来たら, m） */
const WAIT_SHOW_M = 400;
/** タスキ渡し：差し出しはじめる距離、次の走者が走りだす距離（中継所の手前, m） */
const HAND_M = 20;
const TAKEOVER_M = 15;
/** 次の走者：呼ばれて道に出はじめる・出終わる距離（走ってくる選手が中継所の手前何 m, m） */
const CALL_M = 100;
const CALL_IN_M = 45;
/** 待つ列：中継所の先の何 m から、何 m おきに並ぶか。道のはしから内側へ何 m */
const WAIT_LINE_FROM_M = 4;
const WAIT_LINE_GAP_M = 1.1;
const WAIT_SIDE_IN_M = 0.5;
/** 受け取る人は、渡す人の右にこれだけずれる（m。右手のタスキを左手で受け取る） */
const HAND_LAT_M = 0.6;
/** 走りだしてから受け取るまでに進む距離（m） */
const TAKEOVER_RUN_M = 2.5;
/** 中継所の据え置きカメラが、見る先を移すなめらかさ（1/秒） */
const GATE_LOOK_RATE = 4;
/** 渡し終えた選手：止まるまでの減速（m/秒²）、頭を下げる長さ・消えるまで（レース内の秒） */
const GHOST_DECEL = 1.0;
const GHOST_BOW_S = 4;
const GHOST_LIFE_S = 30;
/** ゴールの先にのばす道の長さ（m） */
/** トラックの横からのカメラ：選手より前（m）、外側のレーンの外（m） */
const TRACK_SIDE_AHEAD_M = 11;
const TRACK_SIDE_OUT_M = 3;
const TRACK_SIDE_VIEW_M = 7;
/** 遠くの平らな地面の高さ：カメラの前後この範囲（m）の道でいちばん低い所より下（長い下り坂の先の道が地面に隠れないよう、前を広く見る） */
const FAR_BEHIND_M = 600;
const FAR_AHEAD_M = 1500;
/** カメラは真下の道（地面）からこの高さ（m）より下に行かない */
const CAM_MIN_ABOVE_M = 1.2;
const GROUND_PAST_GOAL_M = 150;
/** ゴールの据え置きカメラを置く、ゴールの先の距離（m） */
const GOAL_CAM_AHEAD_M = 30;
/** ゴールした直後：選手のまわりを画面の縦に何 m ぶん映すか（寄る）、カメラを少し下に向けて選手を画面の上寄りに映す（ラジアン。下の字幕にかからない） */
const GOAL_HOLD_VIEW_M = 8;
const GOAL_HOLD_PITCH = -0.045;
/** 中継所の据え置きカメラを置く、中継所の先の距離（m）。少し離れた前から望遠で撮る */
const RELAY_CAM_AHEAD_M = 24;
/** 据え置きカメラの寄り：選手の位置で画面の縦に映す高さ（m）、いちばん寄ったときの画角（度）、寄るなめらかさ（1/秒） */
const ZOOM_VIEW_M = 14;
const ZOOM_MIN_FOV = 22;
const ZOOM_RATE = 3;
/** ゴール：大きな字幕（優勝・順位／大学名／区・名字・タイム）を出す長さ（ms）、両手を上げる長さ（レース内の秒） */
const WIN_MS = 5000;
const GOAL_CHEER_S = 4;
/** ゴールで迎える仲間：人数、並ぶ場所（ゴールの先 m）、並びはじめる距離（アンカーがゴールの手前 m）、跳ぶ長さ・消えるまで（レース内の秒） */
const MATES = 5;
const MATES_AT_M = 14;
const MATES_SHOW_M = 600;
const MATES_JUMP_S = 8;
const MATES_LIFE_S = 40;
/** 自チーム・先頭がゴールしたあと、ゴールを映し続ける長さ（ms） */
const GOAL_HOLD_MS = 5000;
/** 渡し終えた選手・ゴールした選手を一度に出す数の上限 */
const MAX_GHOSTS = 40;
/** タスキリレーの字幕を出す長さ（ms） */
const CAPTION_MS = 4500;
/** ワイプ（小窓）：メインの選手とこれ以上離れているときだけ出す（m） */
const WIPE_MIN_GAP_M = 80;

/** 重さの見張り：始めてから見はじめるまで（ms）、平均をとる長さ（ms）、遅いとみなす1コマの時間（ms）、描く細かさの下限 */
const PERF_WARMUP_MS = 3000;
const PERF_WINDOW_MS = 2000;
const PERF_SLOW_FRAME_MS = 26;
const PERF_MIN_RATIO = 0.75;

/**
 * 先頭を追うカメラ：先頭が入れ替わっても、新しい先頭がこの距離（m）以上前に出て、それがレースの時間でこの秒数続くまでは前の先頭を追う
 * （抜きつ抜かれつのたびにカメラが行き来しない）。LEAD_SWITCH_FAR_M 以上離れたらすぐ移る
 */
const LEAD_SWITCH_M = 3;
const LEAD_SWITCH_S = 15;
const LEAD_SWITCH_FAR_M = 25;
/** 追う選手が変わっても、近い（この距離 m 以内）ならカメラは切らずに、すべるように移る。移る速さ（1/秒） */
const GLIDE_MAX_M = 60;
const GLIDE_RATE = 2.5;

/** 一度に描く選手の最大数 */
const MAX_RUNNERS = 120;
/** 選手を描く範囲（カメラが追う選手から後ろ・前, m） */
const SHOW_BEHIND_M = 80;
const SHOW_AHEAD_M = 450;
/** 名前の札と頭のすき間（px） */
const LABEL_GAP_PX = 6;
/** 名前の札の数 */
const LABELS = 8;
/** 進み具合の帯に出す点の数 */
const DOTS = 30;
const ROAD_HALF = 4;
const LANE_HALF = 2.6;
/**
 * 集団の並び：前の選手から順に、横の場所（列）を選ぶ。その列で前の選手と PACK_GAP_M より近いなら、少し後ろに下げて見せる
 * （エンジンでは集団の全員がほぼ同じ位置にいるため。表示だけで、順位・タイムは変えない）。
 * 列は道なら真ん中の数列、トラックは内側から。外に出るほど LAT_COST（横1m あたり、後ろに何 m 下がるのと同じか）がかかる
 */
const PACK_GAP_M = 1.3;
const PACK_MAX_BACK_M = 30;
const ROAD_SLOTS = [0, -0.8, 0.8, -1.6, 1.6, -2.4, 2.4];
const LAT_COST_ROAD = 1.0;
const LAT_COST_TRACK = 1.8;
const ROAD_PREF_HALF = 0.7;
/** トラック：レーンの幅（m）と数。0 = レーンの真ん中の線。内側（左）が1レーン */
const TRACK_LANE_W = 1.22;
const TRACK_LANES = 8;
const TRACK_IN = -(TRACK_LANE_W * TRACK_LANES) / 2;
/** 1レーンで選手が走る位置（内側の線から 0.4m）と、外へ出るときの間隔 */
const TRACK_LINE_LAT = TRACK_IN + 0.4;
const TRACK_SLOTS = [0, 0.8, 1.6, 2.4].map((d) => TRACK_LINE_LAT + d);
/** スタート：横いっぱい（トラックは8レーン）に並び、この距離（m）までに集団の並びに移る */
const START_SLOTS_TRACK = Array.from(
  { length: TRACK_LANES },
  (_, i) => TRACK_IN + TRACK_LANE_W * (i + 0.5),
);
const START_SLOTS_ROAD = [-2.6, -1.75, -0.9, 0, 0.9, 1.75, 2.6];
const START_SPREAD_M = 120;
/** 時差スタートを待つ選手：スタートの線のこれだけ後ろ（m）から並ぶ */
const START_WAIT_FROM_M = 3;
/** スタートの線の曲がり（トラックのウォーターフォールスタート）：いちばん外が内より前に出る長さ（m） */
const WATERFALL_M = 3;
function waterfallAt(lat: number): number {
  const u = (lat - TRACK_IN) / (TRACK_LANE_W * TRACK_LANES);
  return WATERFALL_M * u * u;
}
const SKY: Record<Weather["sky"], number> = {
  sunny: 0x9fd8ff,
  cloudy: 0xc3ccd6,
  rain: 0x8d98a3,
  snow: 0xdfe6ec,
};

/**
 * 表示する位置。レースの時計（小数）が進んだぶんだけ、今のペースで前に進める。
 * 1秒ごとに届く本当の位置とのずれは、少しずつ吸収する（速く再生しても、なめらかで遅れない）
 */
interface Smoothed {
  m: number;
  lat: number;
  /** 走るレーン（タスキを受けた直後は、受け取った位置から少しずつここへ寄る） */
  latTo: number;
  /** 今の速さ（m/秒） */
  speed: number;
  phase: number;
  seen: number;
  /** エンジンの位置（m）。表示の m は、集団の並びで後ろに下げたぶん（back）だけ小さい */
  eng: number;
  back: number;
  backTo: number;
}

/** タスキを渡し終えた選手（少し走って止まり、頭を下げる） */
interface Ghost {
  teamId: string;
  m: number;
  lat: number;
  v: number;
  phase: number;
  t0: number;
  stopAt: number;
  /** タスキをかけたまま（ゴールしたアンカー） */
  sash: boolean;
  /** この時刻（レース内の秒）まで両手を上げる（先頭・自チームのゴール） */
  cheerUntil?: number;
}

/** 名字だけ（字幕が選手にかぶらないよう短く） */
function familyName(x: string): string {
  return x.split(/[ 　]/)[0];
}

/** 秒を「+1:39」の形に */
function gapText(s: number): string {
  const v = Math.max(0, Math.round(s));
  return `+${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`;
}

export function Race3D(props: Race3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const hlRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const voiceRef = useRef<HTMLDivElement>(null);
  const restRef = useRef<HTMLSpanElement>(null);
  const relayRef = useRef<HTMLDivElement>(null);
  const winRefEl = useRef<HTMLDivElement>(null);
  const wipeRef = useRef<HTMLButtonElement>(null);
  const wipeLabelRef = useRef<HTMLSpanElement>(null);
  /** ワイプに映っているもの（押したらメインをそちらに） */
  const wipeKind = useRef<"top" | "my" | "second" | null>(null);
  const [target, setTarget] = useState<Target>("my");
  const [cam, setCam] = useState<CamMode>("auto");
  const [failed, setFailed] = useState(false);
  const opt = useRef({ target, cam });
  opt.current = { target, cam };
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let renderer: THREE.WebGLRenderer;
    try {
      // 画面の細かいスマホ（2倍以上）は、ふちのギザギザが目立たないので、軽くするため AA（ふちをなめらかにする処理）を切る
      renderer = new THREE.WebGLRenderer({
        antialias: (window.devicePixelRatio || 1) < 2,
        powerPreference: "high-performance",
      });
    } catch {
      setFailed(true);
      return;
    }
    // 描く細かさ（画面の画素の何倍か）。重い端末では下で自動的に下げる
    let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pixelRatio);
    wrap.prepend(renderer.domElement);
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", propsRef.current.ariaLabel);

    const { course, weather } = propsRef.current;
    const path = buildPath(course, ALT_SCALE);
    const scene = new THREE.Scene();
    const skyColor = SKY[weather?.sky ?? "sunny"] ?? SKY.sunny;
    scene.background = new THREE.Color(skyColor);
    scene.fog = new THREE.Fog(
      skyColor,
      90,
      weather?.sky === "rain" ? 420 : 700,
    );
    const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 1500);
    const wipeCam = new THREE.PerspectiveCamera(50, 1.6, 0.3, 1500);
    scene.add(
      new THREE.HemisphereLight(
        0xffffff,
        0x5a7a4a,
        weather?.sky === "sunny" ? 1.9 : 1.6,
      ),
    );
    const sun = new THREE.DirectionalLight(
      0xffffff,
      weather?.sky === "sunny" ? 1.4 : 0.7,
    );
    sun.position.set(-60, 120, 40);
    scene.add(sun);
    scene.add(sun.target);

    const disposables: { dispose(): void }[] = [];
    const keep = <T extends { dispose(): void }>(x: T): T => {
      disposables.push(x);
      return x;
    };

    buildGround(scene, path, course, keep);
    buildGates(scene, path, course, keep);
    const tape = path.track ? null : buildGoalTape(scene, path, course, keep);
    const water = path.track ? null : buildWater(scene, path, course, keep);
    const confetti = makeConfetti(scene, keep);
    const runners = makeRunnerMeshes(scene, keep, propsRef.current.sash);
    const scenery = makeScenery(scene, keep, path.track);
    const backdrop = makeBackdrop(
      scene,
      keep,
      weather?.sky ?? "sunny",
      skyColor,
    );
    // 駅伝らしさ（4-9）：車列・雨や雪・白い息・日ざしの影
    const convoy = makeConvoy(scene, keep);
    const wfx = makeWeatherFx(scene, keep, weather?.sky ?? "sunny");
    const breath =
      (weather?.tempC ?? 99) <= BREATH_TEMP_C ? makeBreath(scene, keep) : null;
    const shadows = makeShadows(scene, keep);
    const shadowStrength =
      weather?.sky === "sunny" || !weather
        ? 1
        : weather.sky === "cloudy"
          ? 0.45
          : 0.25;
    let sunBucket = -1;
    const sunDir = new THREE.Vector3();
    const baseSun = sun.intensity;
    // 遠くの地面：道のまわりの草地の外に見える、大きな平らな地面。カメラについて動き、近くの道でいちばん低い高さに置く
    const far = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(4000, 4000)),
      keep(new THREE.MeshLambertMaterial({ color: 0x6f9f55 })),
    );
    far.rotation.x = -Math.PI / 2;
    far.visible = !path.track;
    scene.add(far);
    // ワイプのまわりの遠くの地面
    const far2 = far.clone();
    scene.add(far2);
    const markerGeo = keep(new THREE.ConeGeometry(0.28, 0.5, 4));
    markerGeo.rotateX(Math.PI);
    const marker = new THREE.InstancedMesh(
      markerGeo,
      keep(new THREE.MeshBasicMaterial({ color: 0xffd23f })),
      8,
    );
    marker.frustumCulled = false;
    scene.add(marker);

    // ---- 大きさ
    const resize = () => {
      const w = wrap.clientWidth || 1;
      const h = wrap.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    // ---- 毎フレーム
    const smooth = new Map<string, Smoothed>();
    let lastSnap = -1;
    let last = performance.now();
    let frame = 0;
    let camPos: THREE.Vector3 | null = null;
    let lastFocus = "";
    /** 先頭カメラが追っている選手と、新しい先頭が前に出はじめた時刻 */
    let leadKey = "";
    let leadChallenger = "";
    let leadSince = 0;
    /** すべるように移るときの、カメラの位置のずれ（距離・横） */
    let glideM = 0;
    let glideLat = 0;
    let lastRunnerKey = "";
    let lastShot: Shot | "" = "";
    let lastCamM = 0;
    let lastCamLat = 0;
    let lastSimT = 0;
    let camY: number | null = null;
    let camFov = 50;
    let autoShot: Shot = "back";
    let autoGate = 0;
    let autoSince = 0;
    /** テレビ中継の切り替え（おまかせのとき） */
    let tvMode: Shot = "back";
    let tvSwitchAt = performance.now() + TV_BACK_MS;
    let tvAlt = 0;
    /** 抜いた字幕：2チームの組ごとの、前にいるチーム。最後に出した時刻 */
    const passOrder = new Map<string, string>();
    let passShownAt = -1e9;
    const passPairAt = new Map<string, number>();
    /** 並走：相手と、並びはじめた時刻 */
    let sideKey = "";
    let sideSince = 0;
    /** 監督の声：自チームの前の指示と、ふきだしを出す期限 */
    let prevDir: Directive | null = null;
    let voiceUntil = 0;
    const gatesM = course.segments.map(
      (sg) => (sg.startKm + sg.distanceKm) * 1000,
    );
    const lastGateM = gatesM[gatesM.length - 1];
    /** チームごとの今の走者（タスキ渡しを見つけるため） */
    const teamCur = new Map<
      string,
      { key: string; name: string; sectionNo: number | null }
    >();
    /** 中継所で待つ次の走者の位置（受け取った走者をここから走らせる） */
    const waitPos = new Map<string, { m: number; lat: number }>();
    let ghosts: Ghost[] = [];
    let captionUntil = 0;
    let captionMine = false;
    /** 自チーム・先頭がゴールしたあと、おまかせカメラでゴールを映し続ける（ms と、映すゴールした選手） */
    let goalHoldUntil = 0;
    let goalGhost: Ghost | null = null;
    let wipeAspect = 0;
    // 据え置きカメラを置く場所：駅伝は中継所とゴール、予選会・選考会はゴールだけ
    const camGates = props.sash ? gatesM : [lastGateM];
    const camLook = new THREE.Vector3();
    let sceneryBucket = Number.NaN;
    let raf = 0;
    // 重さの見張り：PERF_WINDOW_MS ごとに1コマの平均時間を見て、遅ければ描く細かさを下げる（上げ直しはしない）
    let perfFrom = performance.now() + PERF_WARMUP_MS;
    let perfFrames = 0;
    const v = new THREE.Vector3();

    let finished = new Set<string>();
    /** ゴールで迎える仲間：チーム → ゴールした時刻（レース内の秒。まだなら -1） */
    const celebrate = new Map<string, number>();
    let winUntil = 0;
    /** 大きな字幕（ゴールのとき、画面の上のまん中） */
    const showWin = (
      title: string,
      sub: string,
      sub2: string,
      teamId: string,
      top: boolean,
    ) => {
      const el = winRefEl.current;
      if (!el) return;
      const [a, b, c] = Array.from(el.children) as HTMLElement[];
      a.textContent = title;
      b.textContent = sub;
      c.textContent = sub2;
      el.style.setProperty("--team", propsRef.current.teamInfo(teamId).color);
      el.classList.toggle("is-top", top);
      el.classList.remove("is-on");
      void el.offsetWidth;
      el.classList.add("is-on");
      winUntil = performance.now() + WIN_MS;
    };
    /** ゴールの字幕を出したチーム */
    let finishedTeams = new Set<string>();
    /** 字幕（タスキリレー・ゴール）。自チームの字幕は、出ているあいだ先頭の字幕で上書きしない */
    const showCaption = (
      title: string,
      line1: string,
      line2: string,
      teamId: string,
      isMine: boolean,
    ) => {
      const el = relayRef.current;
      const now = performance.now();
      if (!el || (!isMine && captionMine && now <= captionUntil)) return;
      const [a, b, c] = Array.from(el.children) as HTMLElement[];
      a.textContent = title;
      b.textContent = line1;
      c.textContent = line2;
      el.style.setProperty("--team", propsRef.current.teamInfo(teamId).color);
      el.classList.toggle("is-mine", isMine);
      el.classList.remove("is-on");
      void el.offsetWidth;
      el.classList.add("is-on");
      captionUntil = now + CAPTION_MS;
      captionMine = isMine;
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      frame++;
      const P = propsRef.current;
      const L = P.live.current;
      const snap = L.snapId !== lastSnap;
      lastSnap = L.snapId;
      const rows = L.standings.filter((s) => !s.finished);
      const keyOf = (s: LiveStanding) => s.runnerId ?? s.teamId;

      // 位置（スキップしたとき・大きく飛んだときは置き直す）
      const simT = L.simT ?? L.t ?? 0;
      const frac = Math.max(0, Math.min(1, simT - (L.t ?? simT)));
      const dSim = Math.max(0, Math.min(10, simT - lastSimT));
      lastSimT = simT;
      const kCorr = 1 - Math.exp(-dt * 6);
      if (snap) {
        teamCur.clear();
        ghosts = [];
        finished = new Set(L.standings.filter((s) => s.finished).map(keyOf));
        finishedTeams = new Set(
          L.standings.filter((s) => s.finished).map((s) => s.teamId),
        );
      }
      // ゴール：先頭がゴールしたらテープを切る。ゴールした選手は少し走って止まり、頭を下げる
      if (tape) tape.set(L.standings.some((s) => s.finished));
      for (const s of L.standings) {
        if (!s.finished || finished.has(keyOf(s))) continue;
        finished.add(keyOf(s));
        // ゴールしたチームは走者が空になるので、最後に走っていた選手を探す
        const tc = teamCur.get(s.teamId);
        const last = s.runnerId
          ? {
              key: s.runnerId,
              name: s.runnerName,
              sectionNo: s.sectionNo ?? tc?.sectionNo ?? null,
            }
          : tc;
        const key = last?.key ?? s.teamId;
        const o = smooth.get(key);
        if (!o || path.track || Math.abs(o.m - lastGateM) > 150) continue;
        smooth.delete(key);
        ghosts.push({
          teamId: s.teamId,
          m: Math.min(o.m, lastGateM),
          lat: o.lat,
          v: o.speed || 5,
          phase: o.phase,
          t0: simT,
          stopAt: -1,
          sash: P.sash,
        });
        if (ghosts.length > MAX_GHOSTS) ghosts.shift();
        const isMine = s.teamId === P.myTeamId;
        // 字幕は1チーム1回（予選会は1チームに何人もゴールするので、最初の1人だけ）
        if ((isMine || s.rank === 1) && !finishedTeams.has(s.teamId)) {
          goalHoldUntil = now + GOAL_HOLD_MS;
          goalGhost = ghosts[ghosts.length - 1];
          finishedTeams.add(s.teamId);
          goalGhost.cheerUntil = simT + GOAL_CHEER_S;
          const tS = L.finishS?.get(s.teamId);
          celebrate.set(s.teamId, simT);
          // 大きな字幕：1位は「往路優勝」など、自チームは「ゴール」と順位
          showWin(
            s.rank === 1 ? (P.winTitle ?? "優勝") : `ゴール　${s.rank}位`,
            P.teamInfo(s.teamId).name,
            `${last?.sectionNo != null ? `${last.sectionNo}区 ` : ""}${familyName(last?.name ?? "")}${tS !== undefined ? `　${formatTime(tS)}` : ""}`,
            s.teamId,
            s.rank === 1,
          );
          // 1位は紙吹雪
          if (s.rank === 1) confetti.burst(pointAt(path, lastGateM), now);
        }
      }
      // タスキ渡し：チームの走者が中継所で変わったら、前の走者を「渡し終えた選手」に、次の走者を待っていた位置から走らせる
      for (const s of rows) {
        const key = keyOf(s);
        const cur = teamCur.get(s.teamId);
        teamCur.set(s.teamId, {
          key,
          name: s.runnerName,
          sectionNo: s.sectionNo,
        });
        if (!cur || cur.key === key || !P.sash || path.track) continue;
        const old = smooth.get(cur.key);
        const gi = old ? gatesM.findIndex((g) => Math.abs(g - old.m) < 60) : -1;
        if (!old || gi < 0 || gatesM[gi] === lastGateM) continue;
        ghosts.push({
          teamId: s.teamId,
          m: old.m,
          lat: old.lat,
          v: old.speed || 5,
          phase: old.phase,
          t0: simT,
          stopAt: -1,
          sash: false,
        });
        smooth.delete(cur.key);
        const wp = waitPos.get(s.teamId);
        smooth.set(key, {
          m: wp?.m ?? gatesM[gi],
          lat: wp?.lat ?? old.lat,
          latTo: laneOf(key, ROAD_PREF_HALF),
          speed: s.paceSPerKm ? 1000 / s.paceSPerKm : 0,
          phase: 0,
          seen: frame,
          eng: gatesM[gi],
          back: 0,
          backTo: 0,
        });
        // 自チーム・先頭は字幕を出す（自チームを優先）
        const isMine = s.teamId === P.myTeamId;
        if (isMine || s.rank === 1) {
          showCaption(
            `タスキリレー　${course.segments[gi].endPoint}`,
            `${P.teamInfo(s.teamId).name}　${s.rank}位`,
            `${s.sectionNo !== null ? `${s.sectionNo - 1}区 ` : ""}${familyName(cur.name)} → ${s.sectionNo !== null ? `${s.sectionNo}区 ` : ""}${familyName(s.runnerName)}`,
            s.teamId,
            isMine,
          );
        }
      }
      // 抜いた瞬間（駅伝だけ）：自チームと上位（PASS_TOP 位まで）の選手どうしで、走っている位置の前後が入れかわり、
      // PASS_AHEAD_M 以上前に出たら字幕（順位は速報地点でしか変わらないので、位置で見る）。
      // 同じ2チームは間をあけ、自チームが関わらない字幕どうしも間をあける
      if (snap) passOrder.clear();
      if (P.sash && !path.track && dSim > 0) {
        const cand = rows.filter(
          (r) => !r.finished && (r.teamId === P.myTeamId || r.rank <= PASS_TOP),
        );
        for (let i = 0; i < cand.length; i++) {
          for (let j = i + 1; j < cand.length; j++) {
            const x = cand[i];
            const y = cand[j];
            const ox = smooth.get(keyOf(x));
            const oy = smooth.get(keyOf(y));
            if (!ox || !oy) continue;
            const d = ox.eng - oy.eng;
            const pair =
              x.teamId < y.teamId
                ? `${x.teamId}|${y.teamId}`
                : `${y.teamId}|${x.teamId}`;
            if (Math.abs(d) > PASS_NEAR_M) {
              passOrder.delete(pair);
              continue;
            }
            const ahead =
              Math.abs(d) < PASS_AHEAD_M ? "" : d > 0 ? x.teamId : y.teamId;
            if (!ahead) continue;
            const before = passOrder.get(pair);
            passOrder.set(pair, ahead);
            if (before === undefined || before === ahead) continue;
            const [s, passed, o] = ahead === x.teamId ? [x, y, ox] : [y, x, oy];
            // 走りはじめ・中継所のまわり（タスキ渡しで入れかわる所）は出さない
            if (o.eng < 1000 || gatesM.some((g) => Math.abs(g - o.eng) < 80))
              continue;
            if (simT - (passPairAt.get(pair) ?? -1e9) < PASS_PAIR_COOLDOWN_S)
              continue;
            const mineIn =
              s.teamId === P.myTeamId || passed.teamId === P.myTeamId;
            if (!mineIn && now - passShownAt < PASS_GAP_MS) continue;
            passShownAt = now;
            passPairAt.set(pair, simT);
            // 位置での順位（その場で何番目か）
            const posRank =
              1 +
              rows.filter((r) => (smooth.get(keyOf(r))?.eng ?? -1) > o.eng)
                .length;
            const ia = P.teamInfo(s.teamId);
            const ib = P.teamInfo(passed.teamId);
            showCaption(
              s.teamId === P.myTeamId
                ? `${posRank}位に浮上！`
                : passed.teamId === P.myTeamId
                  ? `${posRank + 1}位に後退`
                  : `${posRank}位に浮上`,
              `${ia.short}が${ib.short}をとらえた！`,
              `${s.sectionNo !== null ? `${s.sectionNo}区 ` : ""}${familyName(s.runnerName)}`,
              s.teamId,
              mineIn,
            );
          }
        }
      }
      if (relayRef.current && now > captionUntil)
        relayRef.current.classList.remove("is-on");
      if (winRefEl.current && now > winUntil)
        winRefEl.current.classList.remove("is-on");
      if (snap) {
        celebrate.clear();
        winRefEl.current?.classList.remove("is-on");
      }
      confetti.update(now, dt);
      for (const s of rows) {
        const key = keyOf(s);
        const speed = s.paceSPerKm ? 1000 / s.paceSPerKm : 0;
        const posM = s.posKm * 1000 + speed * frac;
        const o = smooth.get(key);
        // 集団の並びで後ろに下げるぶん。トラックのスタート直後は曲がったスタートの線に合わせて外ほど前
        const startAdj =
          path.track && posM < START_SPREAD_M
            ? waterfallAt(o?.lat ?? 0) * (1 - posM / START_SPREAD_M)
            : 0;
        const target = posM - (o?.back ?? 0) + startAdj;
        if (!o || snap || Math.abs(o.m - target) > 300) {
          const lane = path.track
            ? TRACK_LINE_LAT
            : laneOf(key, ROAD_PREF_HALF);
          smooth.set(key, {
            m: target,
            lat: lane,
            latTo: lane,
            speed,
            phase: hash01(key) * 6.28,
            seen: frame,
            eng: posM,
            back: 0,
            backTo: 0,
          });
          continue;
        }
        o.speed = speed;
        o.eng = posM;
        o.back += (o.backTo - o.back) * (1 - Math.exp(-dSim * 0.8));
        o.lat += (o.latTo - o.lat) * (1 - Math.exp(-dSim * 0.8));
        o.m += speed * dSim;
        o.m += (target - o.m) * kCorr;
        // 止まっている（一時停止中）ときは、足も止める
        if (dSim > 0) o.phase += dt * 2 * Math.PI * 1.45;
        o.seen = frame;
      }
      if (frame % 120 === 0)
        for (const [key, o] of smooth)
          if (o.seen < frame - 60) smooth.delete(key);
      // 集団の並び：エンジンの位置の前から順に、列を選ぶ（前が詰まっていれば、少し後ろに下がるか外の列へ）
      {
        const order = rows
          .map((s) => ({ key: keyOf(s), o: smooth.get(keyOf(s)) }))
          .filter((x): x is { key: string; o: Smoothed } => !!x.o)
          .sort((a, b) => b.o.eng - a.o.eng);
        // 列ごとの、いちばん後ろの選手の表示の位置
        const lastIn = new Map<number, number>();
        let waiting = 0;
        // だれかが走り出してから（スタート前は全員が線に並ぶ）
        const anyMoving = order.some((x) => x.o.speed > 0);
        for (const { key, o } of order) {
          // 時差スタートを待つチーム（スタート地点で止まっている）は、道の右はしにスタートの線の後ろから並ぶ
          if (!path.track && anyMoving && o.speed === 0 && o.eng < 1) {
            o.latTo = ROAD_HALF - WAIT_SIDE_IN_M;
            o.backTo = START_WAIT_FROM_M + waiting * WAIT_LINE_GAP_M;
            waiting++;
            continue;
          }
          const start =
            o.eng < START_SPREAD_M &&
            (path.track || o.eng < course.segments[0].distanceKm * 1000);
          const slots =
            start && o.eng < 30
              ? path.track
                ? START_SLOTS_TRACK
                : START_SLOTS_ROAD
              : path.track
                ? TRACK_SLOTS
                : ROAD_SLOTS;
          const pref = path.track
            ? TRACK_LINE_LAT
            : laneOf(key, ROAD_PREF_HALF);
          const latCost = start
            ? 0.15
            : path.track
              ? LAT_COST_TRACK
              : LAT_COST_ROAD;
          let bestLat = pref;
          let bestM = o.eng;
          let bestScore = -Infinity;
          for (const lat of slots) {
            const id = Math.round(lat * 10);
            const last = lastIn.get(id);
            const m =
              last === undefined ? o.eng : Math.min(o.eng, last - PACK_GAP_M);
            const score =
              m -
              latCost * Math.abs(lat - pref) -
              0.3 * Math.abs(lat - o.latTo);
            if (score > bestScore) {
              bestScore = score;
              bestLat = lat;
              bestM = m;
            }
          }
          lastIn.set(Math.round(bestLat * 10), bestM);
          o.latTo = bestLat;
          o.backTo = Math.min(PACK_MAX_BACK_M, o.eng - bestM);
        }
      }
      // 渡し終えた選手：速さを落として道のはしへ寄り、止まったら頭を下げる
      for (const g of ghosts) {
        if (dSim <= 0) continue;
        g.m += g.v * dSim;
        g.v = Math.max(0, g.v - GHOST_DECEL * dSim);
        // 渡し終えた人は左（待つ列・受け取った人の反対）へ寄る。ゴールした人は右へ
        const toLat = g.sash ? ROAD_HALF - 0.8 : -(ROAD_HALF - 0.8);
        g.lat += (toLat - g.lat) * (1 - Math.exp(-dSim * 0.5));
        if (g.v > 0) g.phase += dt * 2 * Math.PI * (g.v > 2.5 ? 1.45 : 0.9);
        else if (g.stopAt < 0) g.stopAt = simT;
      }
      ghosts = ghosts.filter((g) => simT >= g.t0 && simT - g.t0 < GHOST_LIFE_S);

      // カメラが追う選手
      const want = opt.current.target;
      const me = P.myRunnerId
        ? rows.find((s) => s.runnerId === P.myRunnerId && !s.finished)
        : undefined;
      const mine =
        me ??
        rows
          .filter((s) => s.teamId === P.myTeamId)
          .sort((a, b) => a.rank - b.rank)[0];
      const lead = [...rows].sort((a, b) => a.rank - b.rank)[0];
      // 先頭カメラは、入れ替わりがはっきりするまで前の先頭を追う
      let camLead = lead;
      if (lead) {
        const cur = rows.find((r) => keyOf(r) === leadKey);
        const lm = smooth.get(keyOf(lead))?.m ?? 0;
        const cm = cur ? (smooth.get(leadKey)?.m ?? 0) : -Infinity;
        if (!cur || snap || keyOf(lead) === leadKey) {
          leadKey = keyOf(lead);
          leadChallenger = "";
        } else if (lm - cm >= LEAD_SWITCH_M) {
          if (leadChallenger !== keyOf(lead)) {
            leadChallenger = keyOf(lead);
            leadSince = simT;
          }
          if (
            simT - leadSince >= LEAD_SWITCH_S ||
            lm - cm > LEAD_SWITCH_FAR_M
          ) {
            leadKey = keyOf(lead);
            leadChallenger = "";
          }
        } else {
          leadChallenger = "";
        }
        camLead = rows.find((r) => keyOf(r) === leadKey) ?? lead;
      }
      const baseFocus = (want === "my" ? mine : undefined) ?? camLead;
      // 車列（4-9）：先頭の前に白バイと中継車、自チームの後ろに監督の車。中継所・ゴールの近くとスタート直後は道から外れる
      const nearGate = (m: number) => {
        const next = gatesM.find((g) => g >= m);
        const prev = [...gatesM].reverse().find((g) => g < m);
        return (
          (next !== undefined && next - m < CARS_OFF_BEFORE_GATE_M) ||
          (prev !== undefined && m - prev < CARS_OFF_AFTER_GATE_M) ||
          m < 300
        );
      };
      const leadO = !path.track && lead ? smooth.get(keyOf(lead)) : undefined;
      const convoyLead = leadO && !nearGate(leadO.m) ? leadO : null;
      const mineO =
        P.sash && !path.track && mine ? smooth.get(keyOf(mine)) : undefined;
      // 監督の車は、すぐ後ろに別の選手がいるときは出さない（車と人が重ならないように）
      const coachO =
        mineO &&
        !nearGate(mineO.m) &&
        !rows.some(
          (r) =>
            r !== mine &&
            (() => {
              const o = smooth.get(keyOf(r));
              return (
                !!o && o.m < mineO.m - 2 && o.m > mineO.m - COACH_BEHIND_M - 6
              );
            })(),
        )
          ? mineO
          : null;
      convoy.place(
        path,
        convoyLead ? { m: convoyLead.m, lat: convoyLead.lat } : null,
        coachO && mine
          ? {
              m: coachO.m,
              lat: coachO.lat,
              color: P.teamInfo(mine.teamId).color,
            }
          : null,
        now,
      );
      // タスキリレー・ゴールの中継：おまかせカメラでは、自チームか先頭が中継所・ゴールに近づいたら、メインをそこにする
      // （両方なら先に中継所に着くほう）。ふだん追っている選手は、ワイプで走りを映す
      let relaySubject: LiveStanding | undefined;
      if (opt.current.cam === "auto" && !path.track) {
        let best = Infinity;
        for (const c of [mine, camLead]) {
          if (!c) continue;
          const m = smooth.get(keyOf(c))?.m;
          if (m === undefined) continue;
          for (const g of camGates) {
            const left = g - m;
            if (
              left <= GATE_CAM_BEFORE_M &&
              left >= -GATE_CAM_AFTER_M &&
              left < best
            ) {
              best = left;
              relaySubject = c;
            }
          }
        }
      }
      const focus = relaySubject ?? baseFocus;
      const fs = focus ? smooth.get(keyOf(focus)) : undefined;
      // ゴールした直後は、ゴールの据え置きのまま、止まって頭を下げる選手を映す（ワイプはふだん追う選手）
      const goalHold =
        opt.current.cam === "auto" &&
        !!goalGhost &&
        now < goalHoldUntil &&
        ghosts.includes(goalGhost);
      const fm = goalHold && goalGhost ? goalGhost.m : (fs?.m ?? 0);
      const flat = goalHold && goalGhost ? goalGhost.lat : (fs?.lat ?? 0);

      // おまかせカメラ：中継所・ゴールの前後は据え置きのカメラ、見どころ（抜いた・抜かれたなど）は横、ふだんは後ろ
      let shot: Shot = opt.current.cam === "side" ? "side" : "back";
      let shotGate = 0;
      if (opt.current.cam === "auto" && focus) {
        let want: Shot = L.highlight ? "side" : "back";
        let gate = 0;
        if (!path.track) {
          const next = camGates.find((g) => g >= fm);
          const prev = [...camGates].reverse().find((g) => g < fm && g > 0);
          if (next !== undefined && next - fm <= GATE_CAM_BEFORE_M) gate = next;
          else if (prev !== undefined && fm - prev <= GATE_CAM_AFTER_M)
            gate = prev;
        }
        if (gate > 0) want = "gate";
        // 監督の声のあいだは、監督の車の後ろから（車が出ていて、自チームを追っているとき）
        const coachShot =
          want === "back" &&
          now < voiceUntil &&
          !!coachO &&
          !!mine &&
          keyOf(focus) === keyOf(mine);
        // テレビ中継：ふだん（後ろ）は、ときどき前（中継車）か上空（ヘリ）に切り替える。見どころ・据え置きのあとは後ろから始め直す
        if (want === "back") {
          if (now >= tvSwitchAt) {
            if (tvMode === "back") {
              tvMode = tvAlt++ % 2 === 0 ? "front" : "heli";
              tvSwitchAt = now + TV_SHOT_MS;
            } else {
              tvMode = "back";
              tvSwitchAt = now + TV_BACK_MS;
            }
          }
          want = coachShot ? "coach" : tvMode;
        } else {
          tvMode = "back";
          tvSwitchAt = now + TV_BACK_MS;
        }
        // 据え置きにはすぐ切り替える。ほかは、ころころ変わらないよう少し待つ
        if (
          want === "gate"
            ? autoShot !== "gate" || autoGate !== gate
            : want !== autoShot &&
              (now - autoSince > AUTO_HOLD_MS ||
                want === tvMode ||
                want === "coach")
        ) {
          autoShot = want;
          autoGate = gate;
          autoSince = now;
        }
        shot = autoShot;
        shotGate = autoGate;
      }
      // 据え置きのあいだは、タスキを渡しても（追う選手が変わっても）カメラを切らない
      if (goalHold) {
        shot = "gate";
        shotGate = lastGateM;
        autoShot = "gate";
        autoGate = lastGateM;
      }
      let focusKey = focus
        ? shot === "gate"
          ? `gate:${shotGate}`
          : `${keyOf(focus)}:${shot}`
        : "";
      const runnerKey = focus ? keyOf(focus) : "";
      if (
        focus &&
        shot !== "gate" &&
        camPos &&
        !snap &&
        shot === lastShot &&
        runnerKey !== lastRunnerKey &&
        Math.abs(lastCamM - fm) <= GLIDE_MAX_M
      ) {
        // 近くの選手へ移るときは切らずに、今のカメラの位置からすべらせる
        glideM = lastCamM - fm;
        glideLat = lastCamLat - flat;
        lastFocus = focusKey;
      } else if (focusKey !== lastFocus) {
        glideM = 0;
        glideLat = 0;
      }
      const kGlide = Math.exp(-dt * GLIDE_RATE);
      glideM *= kGlide;
      glideLat *= kGlide;
      if (Math.abs(glideM) < 0.01) glideM = 0;
      lastRunnerKey = runnerKey;
      // 今のカメラ（確かめる用。画面には出さない）
      if (shot !== lastShot) wrap.dataset.shot = shot;
      lastShot = shot;
      // カメラが撮る場所（すべらせている間は少しずれる）
      const cm = fm + glideM;
      const clat = flat + glideLat;
      lastCamM = cm;
      lastCamLat = clat;

      // カメラ
      let desired: THREE.Vector3;
      let look: THREE.Vector3;
      if (shot === "gate") {
        // 中継所の少し先の歩道から、走ってくる選手を迎える
        // 道のはし（観客より内側）の少し高いところに置く
        // ゴールは、テープを切って止まるまでが入るように、もっと先から撮る
        const p = pointAt(
          path,
          shotGate +
            (shotGate === lastGateM ? GOAL_CAM_AHEAD_M : RELAY_CAM_AHEAD_M),
          -(ROAD_HALF - 0.6),
        );
        const t = pointAt(path, fm, flat);
        desired = new THREE.Vector3(p.x, p.y + 3.0, p.z);
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else if (shot === "side" && path.track) {
        // トラック：外側のレーンの外、少し前から、斜めに走ってくる選手を撮る（テレビの中継のように）
        const p = pointAt(
          path,
          cm + TRACK_SIDE_AHEAD_M,
          TRACK_IN + TRACK_LANE_W * TRACK_LANES + TRACK_SIDE_OUT_M,
        );
        const t = pointAt(path, cm + 1, clat);
        desired = new THREE.Vector3(p.x, p.y + 2.2, p.z);
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else if (shot === "front") {
        // 前から顔を映す：先頭は中継車（荷台のカメラ）から望遠で、ほかは少し前の道の上から
        const onTruck = !!convoyLead && !!lead && keyOf(focus) === keyOf(lead);
        const p = onTruck
          ? pointAt(path, cm + TV_AHEAD_M - 1, 0.3)
          : pointAt(path, cm + FRONT_AHEAD_M, clat * 0.5 + 0.8);
        const t = pointAt(path, cm, clat);
        desired = new THREE.Vector3(p.x, p.y + (onTruck ? 2.2 : 1.5), p.z);
        look = new THREE.Vector3(t.x, t.y + 1.15, t.z);
      } else if (shot === "coach") {
        // 監督の車の斜め後ろ上から、車と前を走る選手をいっしょに
        const p = pointAt(
          path,
          cm - COACH_BEHIND_M - COACH_CAM_BACK_M,
          clat * 0.5 - 1.2,
        );
        const t = pointAt(path, cm - COACH_BEHIND_M * 0.45, clat * 0.5);
        desired = new THREE.Vector3(
          p.x,
          Math.max(p.y, t.y) + COACH_CAM_UP_M,
          p.z,
        );
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else if (shot === "heli") {
        // 上空のヘリから、斜め後ろ上より選手と車列を映す
        const p = pointAt(path, cm - HELI_BACK_M, clat + HELI_SIDE_M);
        const t = pointAt(path, cm + 10, clat);
        desired = new THREE.Vector3(p.x, Math.max(p.y, t.y) + HELI_UP_M, p.z);
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else if (shot === "side") {
        // 歩道（観客より道の側）から、少し前で選手を迎えるように撮る
        const p = pointAt(path, cm + 6, -(ROAD_HALF + 0.4));
        const t = pointAt(path, cm + 1, clat);
        desired = new THREE.Vector3(p.x, p.y + 1.7, p.z);
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else {
        const p = pointAt(path, cm - 8, clat * 0.6);
        const t = pointAt(path, cm + 14, clat * 0.3);
        const f = pointAt(path, cm, clat);
        desired = new THREE.Vector3(p.x, Math.max(p.y, f.y) + 3.0, p.z);
        look = new THREE.Vector3(t.x, (t.y + f.y) / 2 + 1.0, t.z);
      }
      // 追う選手・カメラを変えたとき、離れすぎたときは、すぐ切り替える（カメラが飛んでいくと分かりにくい）
      // カメラは選手にぴったりつける（追いかけて遅れると、速いときにガタつく）。高さだけ少しなめらかに
      const cut = !camPos || snap || focusKey !== lastFocus;
      lastFocus = focusKey;
      // 高さは「追う選手の足もとからの高さ」をなめらかにする（標高そのものをなめらかにすると、
      // 速く再生したときに上り坂で追いつかず、カメラが地面にめり込む）
      const footY = shot === "gate" ? 0 : pointAt(path, fm, flat).y;
      if (cut || camY === null) camY = desired.y - footY;
      else camY += (desired.y - footY - camY) * (1 - Math.exp(-dt * 6));
      camPos = desired.setY(footY + camY);
      // カメラの真下の地面より、いつも少し上に
      if (shot !== "gate") {
        const under = pointAt(
          path,
          shot === "side"
            ? cm + 6
            : shot === "front"
              ? cm + FRONT_AHEAD_M
              : shot === "heli"
                ? cm - HELI_BACK_M
                : shot === "coach"
                  ? cm - COACH_BEHIND_M - COACH_CAM_BACK_M
                  : cm - 8,
        ).y;
        if (camPos.y < under + CAM_MIN_ABOVE_M)
          camPos.y = under + CAM_MIN_ABOVE_M;
      }
      if (cut || shot !== "gate") camLook.copy(look);
      else camLook.lerp(look, 1 - Math.exp(-dt * GATE_LOOK_RATE));
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      // ゴールの据え置きは望遠（遠くから来る選手も大きく映す）
      // 据え置き（中継所・ゴール）は、テレビのカメラマンのように選手との距離に合わせて寄る（画面の縦に ZOOM_VIEW_M ぶん映す）
      let fov = 50;
      if (shot === "side" && path.track) {
        // トラックの横は望遠で（画面の縦に TRACK_SIDE_VIEW_M ぶん）
        const dist = Math.max(1, camPos.distanceTo(camLook));
        fov = Math.max(
          ZOOM_MIN_FOV,
          Math.min(
            50,
            (2 * Math.atan(TRACK_SIDE_VIEW_M / 2 / dist) * 180) / Math.PI,
          ),
        );
      } else if (shot === "front") {
        // 前からは、上半身が大きく映るよう望遠で（画面の縦に FRONT_VIEW_M ぶん）
        const dist = Math.max(1, camPos.distanceTo(camLook));
        fov = Math.max(
          ZOOM_MIN_FOV,
          Math.min(
            50,
            (2 * Math.atan(FRONT_VIEW_M / 2 / dist) * 180) / Math.PI,
          ),
        );
      } else if (shot === "coach") {
        // 監督の車の斜め後ろ上から、車と前を走る選手をいっしょに
        const p = pointAt(
          path,
          cm - COACH_BEHIND_M - COACH_CAM_BACK_M,
          clat * 0.5 - 1.2,
        );
        const t = pointAt(path, cm - COACH_BEHIND_M * 0.45, clat * 0.5);
        desired = new THREE.Vector3(
          p.x,
          Math.max(p.y, t.y) + COACH_CAM_UP_M,
          p.z,
        );
        look = new THREE.Vector3(t.x, t.y + 1.0, t.z);
      } else if (shot === "heli") {
        fov = HELI_FOV;
      } else if (shot === "gate") {
        const dist = Math.max(1, camPos.distanceTo(camLook));
        const view = goalHold ? GOAL_HOLD_VIEW_M : ZOOM_VIEW_M;
        fov = Math.max(
          goalHold ? 8 : ZOOM_MIN_FOV,
          Math.min(50, (2 * Math.atan(view / 2 / dist) * 180) / Math.PI),
        );
      }
      if (cut) camFov = fov;
      else camFov += (fov - camFov) * (1 - Math.exp(-dt * ZOOM_RATE));
      if (Math.abs(camera.fov - camFov) > 0.01) {
        camera.fov = camFov;
        camera.updateProjectionMatrix();
      }
      if (goalHold) camera.rotateX(GOAL_HOLD_PITCH);
      // ワイプ：中継所を映しているときは、ふだん追っている選手。ほかは、メインが先頭でなければ先頭、メインが先頭なら自チーム（自チームが先頭なら2位）
      let wsub: LiveStanding | undefined;
      let wkind: "top" | "my" | "second" | null = null;
      if (baseFocus && (focus !== baseFocus || goalHold)) {
        // 中継所を映しているあいだは、ふだん追っている選手の走り
        wsub = baseFocus;
        wkind = baseFocus === mine ? "my" : "top";
      } else if (focus && camLead && focus !== camLead) {
        wsub = camLead;
        wkind = "top";
      } else if (mine && focus !== mine) {
        wsub = mine;
        wkind = "my";
      } else {
        wsub = [...rows].sort((a, b) => a.rank - b.rank)[1];
        wkind = "second";
      }
      const ws = wsub ? smooth.get(keyOf(wsub)) : undefined;
      const wipeEl = wipeRef.current;
      const showWipe =
        !goalHold &&
        !!ws &&
        !path.track &&
        !!wipeEl &&
        Math.abs(ws.m - fm) > WIPE_MIN_GAP_M;
      const wm = ws?.m ?? 0;
      wipeKind.current = showWipe ? wkind : null;
      const inView = (m: number) =>
        path.track ||
        (m >= fm - SHOW_BEHIND_M && m <= fm + SHOW_AHEAD_M) ||
        (showWipe && m >= wm - 40 && m <= wm + 160);
      // 日ざし：スタートの時刻からの時刻で、太陽の高さ・方角と光の色を決める（30秒ごと）。影は太陽の反対へ伸びる
      const sb = Math.floor(simT / 30);
      if (sb !== sunBucket) {
        sunBucket = sb;
        const su = sunAt(P.clockStart ?? null, simT);
        // 北=−z、東=+x
        sunDir.set(
          Math.sin(su.azim) * Math.cos(su.elev),
          Math.sin(su.elev),
          -Math.cos(su.azim) * Math.cos(su.elev),
        );
        sun.color.setRGB(1, 1 - 0.12 * su.warm, 1 - 0.3 * su.warm);
        sun.intensity = baseSun * (0.75 + 0.25 * Math.min(1, su.elev / 0.4));
        shadows.setSun(su.elev, su.azim, shadowStrength);
      }
      sun.position.set(
        camPos.x + sunDir.x * 150,
        camPos.y + sunDir.y * 150,
        camPos.z + sunDir.z * 150,
      );
      sun.target.position.set(camPos.x, camPos.y, camPos.z);
      wfx?.update(camera.position, dSim > 0 ? dt : 0, now);

      // 選手（追う選手の近くだけ）
      const vis = rows
        .map((s) => ({ s, o: smooth.get(keyOf(s))! }))
        .filter(({ o }) => o && inView(o.m))
        .sort((a, b) => Math.abs(a.o.m - fm) - Math.abs(b.o.m - fm))
        .slice(0, MAX_RUNNERS);
      let markers = 0;
      runners.begin();
      shadows.begin();
      breath?.begin();
      let breaths = 0;
      for (const { s, o } of vis) {
        const p = pointAt(path, o.m, o.lat);
        const info = P.teamInfo(s.teamId);
        const moving = !s.finished;
        // 中継所の手前では、右手でタスキを前に差し出す
        const ng =
          P.sash && !path.track ? gatesM.find((g) => g > o.m) : undefined;
        const handing =
          ng !== undefined && ng !== lastGateM && ng - o.m < HAND_M;
        const slope =
          (pointAt(path, o.m + 4).y - pointAt(path, o.m - 4).y) / 8 / ALT_SCALE;
        runners.put(
          p.x,
          p.y,
          p.z,
          p.heading,
          moving ? o.phase : 0,
          info.color,
          o.speed === 0 && !s.finished && o.eng < 1 && simT > 0
            ? "stand"
            : handing
              ? "hand"
              : s.braking
                ? "brake"
                : "run",
          true,
          slope,
        );
        shadows.put(p.x, p.y, p.z);
        // 寒い日は白い息（カメラに近い選手だけ）
        if (
          breath &&
          moving &&
          o.speed > 0 &&
          breaths < BREATH_RUNNERS &&
          (p.x - camPos.x) ** 2 + (p.z - camPos.z) ** 2 > 16
        ) {
          breath.put(path, o.m, o.lat, o.speed, keyOf(s), simT);
          breaths++;
        }
        // 自分が走るとき（育成モード）は、印は自分だけ
        if (
          (me ? s.runnerId === me.runnerId : s.teamId === P.myTeamId) &&
          markers < 8
        ) {
          const bob = Math.sin(now / 250) * 0.08;
          mtx.makeTranslation(p.x, p.y + 2.25 + bob, p.z);
          marker.setMatrixAt(markers++, mtx);
        }
      }
      // 中継所で待つ次の走者（駅伝だけ）
      // ・走ってくる選手が遠いうちは、中継所の先の道のはし（右側）に、着く順に1列に並んで待つ
      // ・手前 CALL_M に来たら呼ばれて道の中へ出て、走ってくる選手の少し右（渡す右手の側）で後ろを向いて待つ
      // ・手前 TAKEOVER_M に来たら前を向いて走りだし、左手を後ろに出して受け取る
      waitPos.clear();
      if (P.sash && !path.track) {
        const waiting: {
          s: LiveStanding;
          o: Smoothed;
          next: number;
          d: number;
        }[] = [];
        for (const s of rows) {
          const o = smooth.get(keyOf(s));
          if (!o) continue;
          const next = gatesM.find((g) => g > o.m);
          if (
            next === undefined ||
            next === lastGateM ||
            next - o.m > WAIT_SHOW_M
          )
            continue;
          waiting.push({ s, o, next, d: next - o.m });
        }
        waiting.sort((a, b) => a.d - b.d);
        const slotAt = new Map<number, number>();
        for (const { s, o, next, d } of waiting) {
          const sideLat = ROAD_HALF - WAIT_SIDE_IN_M;
          const handLat =
            Math.max(-LANE_HALF, Math.min(LANE_HALF, o.lat)) + HAND_LAT_M;
          let m: number;
          let lat: number;
          let pose: Pose;
          let back = true;
          if (d > CALL_M) {
            // 道のはしの列（呼ばれていない人だけで数える）
            const slot = slotAt.get(next) ?? 0;
            slotAt.set(next, slot + 1);
            m = next + WAIT_LINE_FROM_M + slot * WAIT_LINE_GAP_M;
            lat = sideLat;
            pose = "stand";
          } else if (d > TAKEOVER_M) {
            // 呼ばれて道の中へ（CALL_M〜CALL_IN_M のあいだに歩いて出る）
            const k = Math.max(
              0,
              Math.min(1, (CALL_M - d) / (CALL_M - CALL_IN_M)),
            );
            m = next + 1;
            lat = sideLat + (handLat - sideLat) * k;
            pose = k < 1 ? "walk" : "wait";
            back = k >= 1;
          } else {
            // 走りだす：少しずつ速くなり、渡すときにちょうど右前に並ぶ
            const go = (TAKEOVER_M - d) / TAKEOVER_M;
            m = next + 1 + go * go * TAKEOVER_RUN_M;
            lat = handLat;
            pose = "reach";
            back = false;
          }
          waitPos.set(s.teamId, { m, lat });
          if (!inView(m)) continue;
          const p = pointAt(path, m, lat);
          const color = P.teamInfo(s.teamId).color;
          const ph = hash01(s.teamId) * 6;
          const heading = back
            ? p.heading + Math.PI
            : pose === "walk"
              ? p.heading - Math.PI / 2
              : p.heading;
          const speedPh = pose === "reach" ? 190 : pose === "walk" ? 320 : 260;
          runners.put(
            p.x,
            p.y,
            p.z,
            heading,
            now / speedPh + ph,
            color,
            pose,
            false,
          );
          shadows.put(p.x, p.y, p.z);
          if (s.teamId === P.myTeamId && markers < 8) {
            mtx.makeTranslation(
              p.x,
              p.y + 2.25 + Math.sin(now / 250) * 0.08,
              p.z,
            );
            marker.setMatrixAt(markers++, mtx);
          }
        }
      }
      // ゴールの先で迎える仲間（駅伝だけ）：先頭と自チームのアンカーがゴールに近づいたら並び、ゴールしたら跳んで喜ぶ
      if (P.sash && !path.track) {
        const teams: string[] = [];
        for (const c of [camLead, mine]) {
          if (!c || teams.includes(c.teamId)) continue;
          const m = smooth.get(keyOf(c))?.m;
          if (
            m !== undefined &&
            lastGateM - m < MATES_SHOW_M &&
            !celebrate.has(c.teamId)
          )
            celebrate.set(c.teamId, -1);
        }
        for (const [teamId, t] of celebrate) {
          if (t >= 0 && simT - t > MATES_LIFE_S) continue;
          teams.push(teamId);
        }
        teams.slice(0, 2).forEach((teamId, gi) => {
          const t = celebrate.get(teamId) ?? -1;
          const color = P.teamInfo(teamId).color;
          for (let i = 0; i < MATES; i++) {
            const m = lastGateM + MATES_AT_M + gi * 3 + (i % 2) * 0.8;
            const lat = 1.4 + i * 0.7;
            if (!inView(m)) continue;
            const p = pointAt(path, m, lat);
            const ph = hash01(teamId + i) * 6;
            const jumping = t >= 0 && simT - t < MATES_JUMP_S;
            runners.put(
              p.x,
              p.y,
              p.z,
              p.heading + Math.PI,
              now / (jumping ? 160 : 400) + ph,
              color,
              jumping ? "jump" : "stand",
              false,
            );
            shadows.put(p.x, p.y, p.z);
          }
        });
      }
      for (const g of ghosts) {
        if (!inView(g.m)) continue;
        const p = pointAt(path, g.m, g.lat);
        const cheering = g.cheerUntil !== undefined && simT < g.cheerUntil;
        const pose: Pose =
          cheering && g.v > 0
            ? "cheer"
            : g.v > 2.5
              ? "run"
              : g.v > 0
                ? "walk"
                : simT - g.stopAt < GHOST_BOW_S
                  ? "bow"
                  : "stand";
        runners.put(
          p.x,
          p.y,
          p.z,
          p.heading,
          g.phase,
          P.teamInfo(g.teamId).color,
          pose,
          g.sash,
        );
        shadows.put(p.x, p.y, p.z);
      }
      runners.end();
      shadows.end();
      breath?.end();
      marker.count = markers;
      marker.instanceMatrix.needsUpdate = true;

      // 木・観客（カメラの近くだけ。25m 進むごとに置き直す）
      const bucket =
        Math.floor(fm / 25) * 100000 + (showWipe ? Math.floor(wm / 25) + 1 : 0);
      if (bucket !== sceneryBucket) {
        sceneryBucket = bucket;
        scenery.place(path, showWipe ? [fm, wm] : [fm], course);
        if (showWipe) {
          const c = pointAt(path, wm);
          let low = Infinity;
          for (let m = wm - FAR_BEHIND_M; m <= wm + FAR_AHEAD_M; m += 50)
            low = Math.min(low, pointAt(path, m).y);
          far2.position.set(c.x, low - 4, c.z);
        }
        if (!path.track) {
          let low = Infinity;
          for (let m = fm - FAR_BEHIND_M; m <= fm + FAR_AHEAD_M; m += 50)
            low = Math.min(low, pointAt(path, m).y);
          const c = pointAt(path, fm);
          far.position.set(c.x, low - 4, c.z);
          water?.follow(fm);
        }
      }
      scenery.animate(now);

      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!document.hidden && now > perfFrom) {
        perfFrames++;
        if (now - perfFrom > PERF_WINDOW_MS) {
          const avg = (now - perfFrom) / perfFrames;
          if (avg > PERF_SLOW_FRAME_MS && pixelRatio > PERF_MIN_RATIO) {
            pixelRatio = Math.max(PERF_MIN_RATIO, pixelRatio - 0.25);
            renderer.setPixelRatio(pixelRatio);
            resize();
          }
          perfFrom = now;
          perfFrames = 0;
        }
      } else if (document.hidden) {
        perfFrom = now + PERF_WARMUP_MS;
        perfFrames = 0;
      }
      backdrop.at(
        camera.position.x,
        camera.position.z,
        path.track ? 0 : far.position.y,
      );
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      // 遠くの平らな地面は、メイン用とワイプ用を描くときだけ出す（高さがちがうので、もう一方の画面では道を隠してしまう）
      far.visible = !path.track;
      far2.visible = false;
      renderer.render(scene, camera);
      // ワイプ（小窓）：映す選手の少し後ろから
      let wr: { x: number; y: number; w: number; h: number } | null = null;
      if (wipeEl) wipeEl.classList.toggle("is-on", showWipe);
      if (showWipe && ws && wsub && wipeEl) {
        const b = 2;
        wr = {
          x: wipeEl.offsetLeft,
          y: wipeEl.offsetTop,
          w: wipeEl.offsetWidth,
          h: wipeEl.offsetHeight,
        };
        const vw = wr.w - b * 2;
        const vh = wr.h - b * 2;
        if (vw > 10 && vh > 10) {
          if (Math.abs(wipeAspect - vw / vh) > 0.01) {
            wipeAspect = vw / vh;
            wipeCam.aspect = wipeAspect;
            wipeCam.updateProjectionMatrix();
          }
          const a = pointAt(path, wm - 6, ws.lat * 0.6);
          const t = pointAt(path, wm + 10, ws.lat * 0.3);
          const f = pointAt(path, wm, ws.lat);
          wipeCam.position.set(a.x, Math.max(a.y, f.y) + 2.4, a.z);
          wipeCam.lookAt(t.x, (t.y + f.y) / 2 + 1.0, t.z);
          const x = wr.x + b;
          const y = h - (wr.y + b) - vh;
          renderer.setScissorTest(true);
          renderer.setScissor(x, y, vw, vh);
          renderer.setViewport(x, y, vw, vh);
          backdrop.at(wipeCam.position.x, wipeCam.position.z, far2.position.y);
          far.visible = false;
          far2.visible = true;
          renderer.render(scene, wipeCam);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
        }
        const info = P.teamInfo(wsub.teamId);
        const text =
          wkind === "top"
            ? wsub.rank === 1
              ? `先頭 ${info.short}`
              : `${wsub.rank}位 ${info.short} ${gapText(wsub.gapS)}`
            : wkind === "my"
              ? `自チーム ${wsub.rank}位`
              : `2位 ${info.short} ${gapText(wsub.gapS)}`;
        if (wipeLabelRef.current && wipeLabelRef.current.textContent !== text)
          wipeLabelRef.current.textContent = text;
        wipeEl.style.setProperty("--team", info.color);
      }

      // 名前の札（追う選手の近い順）
      // 自チームを先に。重なる札は出さない
      const isMe = (x: { s: LiveStanding }) =>
        !!P.myRunnerId && x.s.runnerId === P.myRunnerId;
      // 自分（育成モード）を最初に
      const order = [...vis].sort(
        (x, y) =>
          Number(isMe(y)) - Number(isMe(x)) ||
          Number(y.s.teamId === P.myTeamId) - Number(x.s.teamId === P.myTeamId),
      );
      const placed: { x: number; y: number; w: number }[] = [];
      let li = 0;
      for (const item of order) {
        if (li >= LABELS) break;
        const p = pointAt(path, item.o.m, item.o.lat);
        // 頭の上（画面で少し上）に置く。遠くても望遠でも選手にかぶらない
        v.set(p.x, p.y + 1.85, p.z).project(camera);
        if (v.z > 1 || v.x < -1.05 || v.x > 1.05 || v.y < -1.05 || v.y > 1.05)
          continue;
        const info = P.teamInfo(item.s.teamId);
        const text = isMe(item)
          ? `${item.s.rank} あなた`
          : `${item.s.rank} ${info.short}`;
        const sx = ((v.x + 1) / 2) * w;
        const sy = ((1 - v.y) / 2) * h - LABEL_GAP_PX;
        const lw = text.length * 11 + 14;
        if (
          placed.some(
            (q) =>
              Math.abs(q.x - sx) < (q.w + lw) / 2 && Math.abs(q.y - sy) < 17,
          )
        )
          continue;
        // ワイプに重なる札は出さない
        if (
          wr &&
          sx > wr.x - lw / 2 &&
          sx < wr.x + wr.w + lw / 2 &&
          sy > wr.y &&
          sy < wr.y + wr.h + 20
        )
          continue;
        placed.push({ x: sx, y: sy, w: lw });
        const el = labelRefs.current[li++];
        if (!el) continue;
        el.style.display = "";
        el.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
        el.style.setProperty("--team", info.color);
        el.classList.toggle("is-mine", item.s.teamId === P.myTeamId);
        if (el.textContent !== text) el.textContent = text;
      }
      for (; li < LABELS; li++) {
        const el = labelRefs.current[li];
        if (el) el.style.display = "none";
      }

      // コース全体の進み具合（下の帯）。駅伝は全チーム、予選会・選考会は先頭と自チーム
      const totalM = path.totalM;
      const dotRows = P.sash
        ? rows
        : rows.filter((s) => s === lead || s.teamId === P.myTeamId);
      let di = 0;
      for (const s of dotRows) {
        if (di >= DOTS) break;
        const el = dotRefs.current[di++];
        if (!el) continue;
        const o = smooth.get(keyOf(s));
        const m = o ? o.m : s.posKm * 1000;
        el.style.display = "";
        el.style.left = `${(Math.min(1, m / totalM) * 100).toFixed(2)}%`;
        el.style.setProperty("--team", P.teamInfo(s.teamId).color);
        el.classList.toggle("is-mine", s.teamId === P.myTeamId);
        el.classList.toggle("is-focus", s === focus);
      }
      for (; di < DOTS; di++) {
        const el = dotRefs.current[di];
        if (el) el.style.display = "none";
      }
      if (restRef.current) {
        const rest = focus ? Math.max(0, totalM - fm) / 1000 : null;
        const text = rest === null ? "" : `ゴールまで ${rest.toFixed(1)}km`;
        if (restRef.current.textContent !== text)
          restRef.current.textContent = text;
      }
      hlRef.current?.classList.toggle("is-on", !!L.highlight);
      // 並走：追う選手のすぐ横（SIDE_BY_SIDE_M 以内）に別のチームの選手が SIDE_BY_SIDE_S 秒いたら印
      let sideWith: LiveStanding | null = null;
      if (fs && focus && !path.track) {
        let near = 0;
        for (const r of rows) {
          if (r === focus || r.finished) continue;
          const o = smooth.get(keyOf(r));
          if (!o) continue;
          const d = Math.abs(o.m - fs.m);
          if (d < SIDE_ALONE_M) near++;
          if (d < SIDE_BY_SIDE_M && r.teamId !== focus.teamId) sideWith = r;
        }
        if (near !== 1) sideWith = null;
      }
      const sk = sideWith && focus ? `${focus.teamId}|${sideWith.teamId}` : "";
      if (sk !== sideKey) {
        sideKey = sk;
        sideSince = simT;
      }
      const sideEl = sideRef.current;
      if (sideEl) {
        const on =
          !!sideWith &&
          simT - sideSince >= SIDE_BY_SIDE_S &&
          simT - sideSince < SIDE_BY_SIDE_S + SIDE_SHOW_S &&
          !goalHold;
        sideEl.classList.toggle("is-on", on);
        if (on && sideWith && focus) {
          const text = `並走　${P.teamInfo(focus.teamId).short}・${P.teamInfo(sideWith.teamId).short}`;
          if (sideEl.textContent !== text) sideEl.textContent = text;
        }
      }
      // 監督の声：自チームに指示を出したら、監督の車からふきだし（車が見えないときは左上）
      const dirNow = mine?.activeDirective ?? null;
      const voiceEl = voiceRef.current;
      if (snap) prevDir = dirNow;
      if (dirNow && dirNow !== prevDir && voiceEl) {
        const tEl = voiceEl.lastElementChild as HTMLElement | null;
        if (tEl) tEl.textContent = VOICE_TEXT[dirNow];
        voiceEl.style.setProperty("--team", P.teamInfo(mine!.teamId).color);
        voiceUntil = now + VOICE_MS;
      }
      prevDir = dirNow;
      if (voiceEl) {
        const on = now < voiceUntil;
        voiceEl.classList.toggle("is-on", on);
        if (on) {
          const top = convoy.coachTop();
          let docked = true;
          if (top) {
            v.copy(top).project(camera);
            if (v.z < 1 && Math.abs(v.x) < 0.85 && v.y < 0.85 && v.y > -0.7) {
              docked = false;
              voiceEl.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
            }
          }
          voiceEl.classList.toggle("is-docked", docked);
          if (docked) voiceEl.style.transform = "";
        }
      }
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) {
    return (
      <div className="race3d race3d--failed">
        <p>
          この端末では3Dで表示できません。「全体」か「付近」で見てください。
        </p>
      </div>
    );
  }
  return (
    <div ref={wrapRef} className="race3d">
      <div ref={winRefEl} className="race3d__win" aria-live="polite">
        <b />
        <span />
        <span />
      </div>
      <div ref={relayRef} className="race3d__relay" aria-live="polite">
        <b />
        <span />
        <span />
      </div>
      <button
        ref={wipeRef}
        type="button"
        className="race3d__wipe"
        aria-label="ワイプ。押すとこの選手をメインで見る"
        onClick={() => {
          const k = wipeKind.current;
          if (k === "top") setTarget("top");
          else if (k === "my") setTarget("my");
        }}
      >
        <span ref={wipeLabelRef} className="race3d__wipelabel" />
      </button>
      <div ref={hlRef} className="race3d__hl" aria-hidden="true">
        見どころ
      </div>
      <div ref={sideRef} className="race3d__side" aria-hidden="true" />
      <div ref={voiceRef} className="race3d__voice" aria-live="polite">
        <b>監督</b>
        <span />
      </div>
      <div className="race3d__bar" aria-hidden="true">
        <div className="race3d__track">
          {props.course.segments.slice(0, -1).map((s) => (
            <i
              key={s.label}
              className="race3d__tick"
              style={{
                left: `${(((s.startKm + s.distanceKm) / props.course.totalKm) * 100).toFixed(2)}%`,
              }}
            />
          ))}
          {Array.from({ length: DOTS }, (_, i) => (
            <span
              key={i}
              className="race3d__dot"
              style={{ display: "none" }}
              ref={(el) => {
                dotRefs.current[i] = el;
              }}
            />
          ))}
        </div>
        <span ref={restRef} className="race3d__rest" />
      </div>
      <div className="race3d__labels" aria-hidden="true">
        {Array.from({ length: LABELS }, (_, i) => (
          <div
            key={i}
            className="race3d__label"
            ref={(el) => {
              labelRefs.current[i] = el;
            }}
            style={{ display: "none" }}
          />
        ))}
      </div>
      <div className="race3d__ctl">
        <div className="race3d__seg" role="group" aria-label="カメラが追う選手">
          {(
            [
              ["my", "自チーム"],
              ["top", "先頭"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={target === id ? "is-on" : ""}
              aria-pressed={target === id}
              onClick={() => setTarget(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="race3d__seg" role="group" aria-label="カメラの位置">
          {(
            [
              ["auto", "おまかせ"],
              ["back", "後ろ"],
              ["side", "横"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={cam === id ? "is-on" : ""}
              aria-pressed={cam === id}
              onClick={() => setCam(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 地面・道

/** トラックを横切る線（m の位置から、横の位置ごとに forward(lat) だけ前にずらす） */
function acrossLine(
  path: CoursePath,
  m: number,
  forward: (lat: number) => number,
  width: number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 24;
  const w = TRACK_LANE_W * TRACK_LANES;
  for (let k = 0; k <= n; k++) {
    const lat = TRACK_IN + (w * k) / n;
    const a = pointAt(path, m + forward(lat), lat);
    const b = pointAt(path, m + forward(lat) + width, lat);
    pos.push(a.x, a.y + 0.07, a.z, b.x, b.y + 0.07, b.z);
    if (k > 0) {
      const i = k * 2;
      idx.push(i - 2, i, i - 1, i - 1, i, i + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const mtx = new THREE.Matrix4();

function ribbon(
  path: CoursePath,
  from: number,
  to: number,
  stepM: number,
  left: number,
  right: number,
  dy: number,
  flatY?: number,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  let n = 0;
  for (let m = from; m <= to + 1e-6; m += stepM) {
    const a = pointAt(path, Math.min(m, to), left);
    const b = pointAt(path, Math.min(m, to), right);
    const ya = flatY ?? a.y + dy;
    const yb = flatY ?? b.y + dy;
    pos.push(a.x, ya, a.z, b.x, yb, b.z);
    if (n > 0) {
      const i = n * 2;
      idx.push(i - 2, i - 1, i, i - 1, i + 1, i);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildGround(
  scene: THREE.Scene,
  path: CoursePath,
  course: ViewCourse,
  keep: <T extends { dispose(): void }>(x: T) => T,
): void {
  const lam = (color: number) =>
    keep(new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  if (path.track) {
    const ground = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(1600, 1600)),
      lam(0x6fae5a),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.3;
    scene.add(ground);
    // 8レーン（1.22m）の全天候トラック。遠くでちらつかないよう、地面との高さの差をとる
    const out = TRACK_IN + TRACK_LANE_W * TRACK_LANES;
    scene.add(
      new THREE.Mesh(
        keep(ribbon(path, 0, 400, 2, TRACK_IN - 0.3, out + 0.5, 0.03)),
        lam(0xc0573c),
      ),
    );
    const white = lam(0xffffff);
    for (let k = 0; k <= TRACK_LANES; k++) {
      const off = TRACK_IN + k * TRACK_LANE_W;
      scene.add(
        new THREE.Mesh(
          keep(ribbon(path, 0, 400, 2, off - 0.025, off + 0.025, 0.06)),
          white,
        ),
      );
    }
    // 内側の縁石
    scene.add(
      new THREE.Mesh(
        keep(ribbon(path, 0, 400, 2, TRACK_IN - 0.45, TRACK_IN - 0.3, 0.08)),
        white,
      ),
    );
    // フィニッシュの線（ホームストレートの終わり）と、スタートの曲がった線
    const finishM = path.totalM;
    scene.add(
      new THREE.Mesh(keep(acrossLine(path, finishM, () => 0, 0.3)), white),
    );
    scene.add(
      new THREE.Mesh(keep(acrossLine(path, 0, waterfallAt, 0.1)), white),
    );
    // スタンド
    const stand = new THREE.Mesh(
      keep(new THREE.BoxGeometry(110, 8, 14)),
      lam(0x8a93a0),
    );
    // ホームストレートの外側（スタンドは観客の後ろ）
    stand.position.set(0, 4, 60);
    scene.add(stand);
    return;
  }
  // ゴールの先も少し道をのばす
  const end = path.totalM + GROUND_PAST_GOAL_M;
  // 草地は道の左右に分けて作る（1枚で道の下を通すと、坂やカーブで三角形の高さが道とずれて、道の上に草が出る）
  const grass = lam(0x7db35e);
  // 海・湖の側は、水ぎわ（道の外 SHORE_M）までにする（水面のほうが低いので、草が水を隠さないように）
  const water = waterRanges(path, course);
  for (const side of [-1, 1] as const) {
    let m0 = 0;
    const cuts = water
      .filter((r) => r.side === side)
      .map((r) => ({
        from: Math.max(0, r.from - 20),
        to: r.to >= path.totalM - 1 ? end : r.to + 20,
      }));
    const add = (from: number, to: number, far: number) => {
      if (to - from < 1) return;
      const a = side * (ROAD_HALF + 1);
      const b = side * far;
      scene.add(
        new THREE.Mesh(
          keep(
            ribbon(path, from, to, 10, Math.min(a, b), Math.max(a, b), -0.06),
          ),
          grass,
        ),
      );
    };
    for (const c of cuts) {
      add(m0, c.from, 160);
      add(c.from, c.to, ROAD_HALF + SHORE_M);
      m0 = c.to;
    }
    add(m0, end, 160);
  }
  scene.add(
    new THREE.Mesh(
      keep(ribbon(path, 0, end, 10, -ROAD_HALF - 1.2, -ROAD_HALF, -0.02)),
      lam(0xc9c3b4),
    ),
  );
  scene.add(
    new THREE.Mesh(
      keep(ribbon(path, 0, end, 10, ROAD_HALF, ROAD_HALF + 1.2, -0.02)),
      lam(0xc9c3b4),
    ),
  );
  scene.add(
    new THREE.Mesh(
      keep(ribbon(path, 0, end, 10, -ROAD_HALF, ROAD_HALF, 0)),
      lam(0x5d6066),
    ),
  );
  for (const off of [-ROAD_HALF + 0.25, ROAD_HALF - 0.25])
    scene.add(
      new THREE.Mesh(
        keep(ribbon(path, 0, end, 10, off - 0.08, off + 0.08, 0.02)),
        lam(0xf4f4f4),
      ),
    );
}

/** 文字の看板（キャンバスに書いて板に貼る） */
function banner(
  text: string,
  keep: <T extends { dispose(): void }>(x: T) => T,
  w = 7,
  h = 1.1,
): THREE.Mesh {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 80;
  const c = cv.getContext("2d")!;
  c.fillStyle = "#1a1e2c";
  c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = "#ffffff";
  c.font = "bold 44px sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(text, cv.width / 2, cv.height / 2, cv.width - 24);
  const tex = keep(new THREE.CanvasTexture(cv));
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    keep(new THREE.PlaneGeometry(w, h)),
    keep(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })),
  );
}

/** 紙吹雪（1位がゴールしたとき、ゴールの上から降る） */
const CONFETTI = 220;
const CONFETTI_COLORS = [
  0xffd23f, 0xe6463c, 0x2f6fd6, 0xffffff, 0x2fa65a, 0xf08a24,
];
const CONFETTI_MS = 9000;
function makeConfetti(
  scene: THREE.Scene,
  keep: <T extends { dispose(): void }>(x: T) => T,
): {
  burst(at: PathPoint, now: number): void;
  update(now: number, dt: number): void;
} {
  const im = new THREE.InstancedMesh(
    keep(new THREE.PlaneGeometry(0.3, 0.2)),
    keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
    CONFETTI,
  );
  im.frustumCulled = false;
  im.count = 0;
  scene.add(im);
  const c = new THREE.Color();
  const bits = Array.from({ length: CONFETTI }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vy: 0,
    rx: 0,
    ry: 0,
    sp: 0,
    ph: 0,
  }));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const ps = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  let until = 0;
  return {
    burst(at, now) {
      bits.forEach((b, i) => {
        const h = (k: string) => hash01(`cf${i}:${k}`);
        // ゴールの手前5m〜先11m・道幅いっぱいに、高さ 3〜10m から
        const along = (h("a") - 0.3) * 16;
        const across = (h("b") - 0.5) * 12;
        b.x =
          at.x + Math.sin(at.heading) * along + Math.cos(at.heading) * across;
        b.z =
          at.z - Math.cos(at.heading) * along + Math.sin(at.heading) * across;
        b.y = at.y + 3 + h("c") * 7;
        b.vy = 0.9 + h("d") * 0.8;
        b.rx = h("e") * 6;
        b.ry = h("f") * 6;
        b.sp = 2 + h("g") * 5;
        b.ph = h("h") * 6;
        im.setColorAt(i, c.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]));
      });
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.count = CONFETTI;
      until = now + CONFETTI_MS;
    },
    update(now, dt) {
      if (im.count === 0) return;
      if (now > until) {
        im.count = 0;
        return;
      }
      for (let i = 0; i < CONFETTI; i++) {
        const b = bits[i];
        // ひらひら落ちる（左右にゆれ、くるくる回る）
        b.y = Math.max(b.y - b.vy * dt, -50);
        b.rx += b.sp * dt;
        b.ry += b.sp * 0.7 * dt;
        const sway = Math.sin(now / 400 + b.ph) * 0.4;
        m4.compose(
          ps.set(b.x + sway, b.y, b.z),
          q.setFromEuler(e.set(b.rx, b.ry, 0)),
          one,
        );
        im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * 海・湖。道の横 SHORE_M から WATER_NEAR_M までは道に沿った水面（海は手前に砂浜）を最初に作る。
 * その外は、カメラの近くの水の側に大きな水面の板を置く（道に沿った帯を広げすぎると、カーブで折れ重なるため）
 */
/** 海・湖のある区間（コースの m）と、水のある側・水面の高さ */
function waterRanges(
  path: CoursePath,
  course: ViewCourse,
): { from: number; to: number; side: -1 | 1; lake: boolean; level: number }[] {
  const ranges: {
    from: number;
    to: number;
    side: -1 | 1;
    lake: boolean;
    level: number;
  }[] = [];
  for (const seg of course.segments) {
    const zs = seg.scenery ?? [];
    zs.forEach((z, i) => {
      if ((z.kind !== "coast" && z.kind !== "lake") || !z.waterSide) return;
      const from = (seg.startKm + z.fromKm) * 1000;
      const to = (seg.startKm + (zs[i + 1]?.fromKm ?? seg.distanceKm)) * 1000;
      // 水面の高さ：そのあいだの道でいちばん低いところより少し下（湖は平ら。道が上っても水面は上がらない）
      let low = Infinity;
      for (let m = from - 600; m <= to + 600; m += 20)
        low = Math.min(low, pointAt(path, m).y);
      ranges.push({
        from,
        to,
        side: z.waterSide === "left" ? -1 : 1,
        lake: z.kind === "lake",
        level: low - 0.3,
      });
    });
  }
  return ranges;
}

function buildWater(
  scene: THREE.Scene,
  path: CoursePath,
  course: ViewCourse,
  keep: <T extends { dispose(): void }>(x: T) => T,
): { follow(m: number): void } {
  const ranges = waterRanges(path, course);
  const mat = (color: number) =>
    keep(new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  const sea = mat(SEA_COLOR);
  const lake = mat(LAKE_COLOR);
  const sand = mat(SAND_COLOR);
  for (const r of ranges) {
    // 境目は少し重ねる。ゴールの先も道をのばしたぶん続ける
    const from = Math.max(0, r.from - 20);
    const to =
      r.to >= path.totalM - 1 ? path.totalM + GROUND_PAST_GOAL_M : r.to + 20;
    // 湖は草のふちの下から（道が上って水面より高くなっても、すき間ができないように）
    const a = r.side * (r.lake ? ROAD_HALF + 1 : ROAD_HALF + SHORE_M);
    const b = r.side * WATER_NEAR_M;
    scene.add(
      new THREE.Mesh(
        keep(
          ribbon(
            path,
            from,
            to,
            20,
            Math.min(a, b),
            Math.max(a, b),
            -0.04,
            r.lake ? r.level : undefined,
          ),
        ),
        r.lake ? lake : sea,
      ),
    );
    if (!r.lake) {
      const c0 = r.side * (ROAD_HALF + 1.2);
      scene.add(
        new THREE.Mesh(
          keep(
            ribbon(path, from, to, 10, Math.min(a, c0), Math.max(a, c0), -0.03),
          ),
          sand,
        ),
      );
    }
  }
  const big = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2)),
    sea,
  );
  big.visible = false;
  scene.add(big);
  return {
    follow(m) {
      const r = ranges.find((x) => m >= x.from - 600 && m <= x.to + 600);
      big.visible = !!r;
      if (!r) return;
      big.material = r.lake ? lake : sea;
      // 道に沿う水面の外側（WATER_NEAR_M）から外へ広がるように。道より少し低く（道に重なっても道が上に見える）
      const p = pointAt(path, m, r.side * (WATER_NEAR_M - 20 + 1500));
      // 高さはその水辺でいちばん低い道より下（カメラの所の道の高さにすると、下り坂の先の道や選手が水に隠れる）
      big.position.set(p.x, r.level - 0.2, p.z);
      big.rotation.y = -p.heading;
    },
  };
}

/** ゴールテープ。先頭がゴールしたら、切れて両はしから垂れ下がる */
function buildGoalTape(
  scene: THREE.Scene,
  path: CoursePath,
  course: ViewCourse,
  keep: <T extends { dispose(): void }>(x: T) => T,
): { set(cut: boolean): void } {
  const p = pointAt(path, course.totalKm * 1000);
  const mat = keep(
    new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  const span = (ROAD_HALF + 0.6) * 2;
  const grp = new THREE.Group();
  const whole = new THREE.Mesh(
    keep(new THREE.BoxGeometry(span, 0.13, 0.02)),
    mat,
  );
  whole.position.set(0, 1.15, 0);
  grp.add(whole);
  const half = keep(
    new THREE.BoxGeometry(1.6, 0.13, 0.02).translate(0.8, 0, 0),
  );
  const pieces: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(half, mat);
    m.position.set(side * (span / 2), 1.15, 0);
    // 柱から道の内側へ、下向きに垂れる
    m.rotation.set(0, side > 0 ? Math.PI : 0, -1.2);
    m.visible = false;
    grp.add(m);
    pieces.push(m);
  }
  grp.position.set(p.x, p.y, p.z);
  grp.rotation.y = -p.heading;
  scene.add(grp);
  return {
    set(cut) {
      whole.visible = !cut;
      for (const m of pieces) m.visible = cut;
    },
  };
}

/** スタート・中継所・ゴールのゲート */
function buildGates(
  scene: THREE.Scene,
  path: CoursePath,
  course: ViewCourse,
  keep: <T extends { dispose(): void }>(x: T) => T,
): void {
  if (path.track) return;
  const post = keep(new THREE.BoxGeometry(0.3, 4.2, 0.3));
  const postMat = keep(new THREE.MeshLambertMaterial({ color: 0xf26b1d }));
  const gates: { m: number; text: string }[] = [
    { m: 0, text: course.segments[0]?.startPoint || "スタート" },
  ];
  course.segments.forEach((s, i) => {
    const last = i === course.segments.length - 1;
    gates.push({
      m: (s.startKm + s.distanceKm) * 1000,
      text: last ? `ゴール ${s.endPoint}` : s.endPoint,
    });
  });
  for (const g of gates) {
    const p = pointAt(path, g.m);
    const grp = new THREE.Group();
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(post, postMat);
      m.position.set(side * (ROAD_HALF + 0.6), 2.1, 0);
      grp.add(m);
    }
    // 看板は表と裏の両方に（据え置きカメラは中継所の先から振り返って撮るので、裏から見ても読めるように）
    for (const back of [false, true]) {
      const b = banner(g.text, keep, (ROAD_HALF + 0.6) * 2 + 0.3);
      b.position.set(0, 3.8, back ? -0.06 : 0.06);
      if (back) b.rotation.y = Math.PI;
      grp.add(b);
    }
    grp.position.set(p.x, p.y, p.z);
    grp.rotation.y = -p.heading;
    scene.add(grp);
  }
}

// ------------------------------------------------------------------ 選手（自作の人形）

interface RunnerMeshes {
  begin(): void;
  /** slope：その場所の勾配（0.05 = 5%上り）。上りは前に傾けて歩幅を小さく、下りは体を起こす */
  put(
    x: number,
    y: number,
    z: number,
    heading: number,
    phase: number,
    color: string,
    pose: Pose,
    sashOn?: boolean,
    slope?: number,
  ): void;
  end(): void;
}

function makeRunnerMeshes(
  scene: THREE.Scene,
  keep: <T extends { dispose(): void }>(x: T) => T,
  withSash: boolean,
): RunnerMeshes {
  const mat = () => keep(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const mk = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    const im = new THREE.InstancedMesh(keep(geo), m, MAX_RUNNERS);
    im.frustumCulled = false;
    im.count = 0;
    scene.add(im);
    return im;
  };
  // 腕・脚は付け根（上の端）を回転の中心にする
  const limb = (w: number, len: number) =>
    new THREE.BoxGeometry(w, len, w).translate(0, -len / 2, 0);
  const torso = mk(new THREE.BoxGeometry(0.42, 0.56, 0.24), mat());
  const shorts = mk(
    new THREE.BoxGeometry(0.4, 0.2, 0.25),
    keep(new THREE.MeshLambertMaterial({ color: 0x23262e })),
  );
  const head = mk(
    new THREE.SphereGeometry(0.14, 10, 8),
    keep(new THREE.MeshLambertMaterial({ color: 0xe9b48c })),
  );
  const hair = mk(
    new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    keep(new THREE.MeshLambertMaterial({ color: 0x1d1a18 })),
  );
  // 脚は太もも・すね、腕は上腕・前腕に分ける（ひざ・ひじを曲げて走る）
  const skin = keep(new THREE.MeshLambertMaterial({ color: 0xe0a77d }));
  const legL = mk(limb(0.14, THIGH_M), skin);
  const legR = mk(limb(0.14, THIGH_M), skin);
  const shinL = mk(limb(0.11, SHIN_M), skin);
  const shinR = mk(limb(0.11, SHIN_M), skin);
  const armL = mk(limb(0.09, UPPER_ARM_M), mat());
  const armR = mk(limb(0.09, UPPER_ARM_M), armL.material as THREE.Material);
  const foreL = mk(limb(0.08, FOREARM_M), skin);
  const foreR = mk(limb(0.08, FOREARM_M), skin);
  const sash = mk(
    new THREE.BoxGeometry(0.08, 0.7, 0.27),
    keep(new THREE.MeshLambertMaterial({ color: 0xf5f1e6 })),
  );
  const parts = [
    torso,
    shorts,
    head,
    hair,
    legL,
    legR,
    shinL,
    shinR,
    armL,
    armR,
    foreL,
    foreR,
    ...(withSash ? [sash] : []),
  ];
  sash.visible = withSash;

  const base = new THREE.Matrix4();
  const local = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  const tmp = new THREE.Matrix4();
  const out = new THREE.Matrix4();
  const color = new THREE.Color();
  let n = 0;
  const set = (im: THREE.InstancedMesh, l: THREE.Matrix4) => {
    out.multiplyMatrices(base, l);
    im.setMatrixAt(n, out);
  };
  const at = (x: number, y: number, z: number) =>
    local.makeTranslation(x, y, z);
  return {
    begin() {
      n = 0;
    },
    put(x, y, z, heading, phase, c, pose, sashOn = true, slope = 0) {
      if (n >= MAX_RUNNERS) return;
      base.makeRotationY(-heading).setPosition(x, y, z);
      // 姿勢ごとの 脚の振り・上下・前への傾き（負が前）
      const [amp0, bob, lean0] = POSE_SHAPE[pose];
      const running =
        pose === "run" ||
        pose === "hand" ||
        pose === "brake" ||
        pose === "reach";
      // 坂：上りは前に傾けて歩幅を小さく、下りは体を起こして歩幅を大きく
      const g = running ? Math.max(-0.1, Math.min(0.1, slope)) : 0;
      const amp = amp0 * (1 - g * 2.5);
      const lean = lean0 - g * 2.2;
      const swing = Math.sin(phase) * amp;
      // 上下の弾みは1歩ごと（1周期に2回）。着地の少しあとがいちばん低い
      const bounce = Math.abs(Math.cos(phase)) * bob;
      base.multiply(local.makeTranslation(0, bounce, 0));
      // 体は少し前に傾ける（前は −z。ぶら下がる腕・脚は回転が正で前へ出る）
      set(torso, at(0, 1.15, 0).multiply(rot.makeRotationX(lean)));
      if (!sashOn) set(sash, at(0, -50, 0));
      else if (pose === "hand") set(sash, at(0.3, 1.0, -0.62));
      else
        set(
          sash,
          at(0, 1.15, 0)
            .multiply(rot.makeRotationX(lean))
            .multiply(rot.makeRotationZ(0.62)),
        );
      set(shorts, at(0, 0.83, 0));
      // 頭は体の傾きについていく
      set(head, at(0, 1.58 + lean * 0.12, -0.03 + lean * 0.45));
      set(hair, at(0, 1.6 + lean * 0.12, -0.02 + lean * 0.45));
      // 脚：太ももは前に大きく・後ろに小さく振る。ひざは脚を後ろから前へ戻すときに大きく曲がる（かかとが上がる）
      for (const side of [-1, 1] as const) {
        const ph = side < 0 ? phase : phase + Math.PI;
        const thigh =
          running || pose === "walk" || pose === "wait" || pose === "cheer"
            ? FORWARD_BIAS * (amp / 0.6) + Math.sin(ph) * amp
            : Math.sin(ph) * amp;
        const knee = running
          ? KNEE_BASE +
            KNEE_KICK * (amp / 0.6) * Math.max(0, Math.cos(ph + Math.PI / 4))
          : pose === "walk"
            ? 0.1 + 0.4 * Math.max(0, Math.cos(ph + Math.PI / 4))
            : pose === "jump"
              ? 0.6 * bounceOf(phase)
              : 0;
        tmp.copy(at(side * 0.1, 0.9, 0)).multiply(rot.makeRotationX(thigh));
        set(side < 0 ? legL : legR, tmp);
        // すねはひざから後ろへ曲げる
        tmp
          .multiply(local.makeTranslation(0, -THIGH_M, 0))
          .multiply(rot.makeRotationX(-knee));
        set(side < 0 ? shinL : shinR, tmp);
      }
      // 両手を上げる：腕を前から頭の上まで回す（少し揺らす）
      const up =
        pose === "cheer" || pose === "jump"
          ? Math.PI - 0.35 + Math.sin(phase * 2) * 0.12
          : null;
      const armL0 =
        up ??
        (pose === "reach"
          ? -1.0
          : pose === "bow" || pose === "stand"
            ? 0
            : -swing * 0.9 - 0.5);
      const armR0 =
        up ??
        (pose === "hand"
          ? 1.3
          : pose === "bow" || pose === "stand"
            ? 0
            : swing * 0.9 - 0.5);
      // 腕：走るときはひじを約90度曲げて、脚と逆に振る。手を伸ばす・上げるときはまっすぐ
      const bent =
        (running && pose !== "reach") || pose === "walk" || pose === "wait";
      for (const side of [-1, 1] as const) {
        let a0 = side < 0 ? armL0 : armR0;
        if (bent) a0 = a0 * 0.75 + 0.35;
        const elbow = bent && !(pose === "hand" && side > 0) ? ELBOW_BEND : 0;
        tmp.copy(at(side * 0.28, 1.38, 0)).multiply(rot.makeRotationX(a0));
        set(side < 0 ? armL : armR, tmp);
        tmp
          .multiply(local.makeTranslation(0, -UPPER_ARM_M, 0))
          .multiply(rot.makeRotationX(elbow));
        set(side < 0 ? foreL : foreR, tmp);
      }
      color.set(c);
      torso.setColorAt(n, color);
      armL.setColorAt(n, color);
      armR.setColorAt(n, color);
      n++;
    },
    end() {
      for (const p of parts) {
        p.count = n;
        p.instanceMatrix.needsUpdate = true;
        if (p.instanceColor) p.instanceColor.needsUpdate = true;
      }
    },
  };
}

/** 手足の長さ（m） */
const THIGH_M = 0.45;
const SHIN_M = 0.45;
const UPPER_ARM_M = 0.3;
const FOREARM_M = 0.28;
/** 走るとき：太ももは少し前寄りに振る（ラジアン）、ひざの曲げ（いつも少し＋後ろから戻すとき大きく）、ひじの曲げ */
const FORWARD_BIAS = 0.15;
const KNEE_BASE = 0.2;
const KNEE_KICK = 1.3;
const ELBOW_BEND = 1.5;
function bounceOf(phase: number): number {
  return Math.abs(Math.cos(phase));
}

/** 姿勢ごとの [脚の振りの大きさ, 上下の弾み, 前への傾き（負が前）] */
const POSE_SHAPE: Record<Pose, [number, number, number]> = {
  run: [0.55, 0.07, -0.14],
  hand: [0.55, 0.07, -0.14],
  brake: [0.35, 0.05, -0.02],
  reach: [0.35, 0.03, -0.08],
  wait: [0.15, 0.02, 0],
  walk: [0.3, 0.02, -0.03],
  bow: [0, 0, -0.6],
  stand: [0, 0, 0],
  cheer: [0.45, 0.04, 0.05],
  jump: [0, 0.3, 0],
};

// ------------------------------------------------------------------ 木・観客・家

interface Scenery {
  /** 景色を置く。at はカメラの位置（メインとワイプ）。最初のほうを優先して数の上限まで置く */
  place(path: CoursePath, at: number[], course: ViewCourse): void;
  animate(now: number): void;
}

const MAX_TREES = 260;
const MAX_FANS = 260;
const MAX_HOUSES = 40;
const MAX_BUILDINGS = 50;
const MAX_POLES = 40;
const FAN_COLORS = [
  0xe6463c, 0x2f6fd6, 0xf2c230, 0xffffff, 0x2fa65a, 0xf08a24, 0x7a4fd1,
  0x222831,
];
const HOUSE_COLORS = [0xe9dfcf, 0xd6c3a5, 0xbfc7cf, 0xf1ece4, 0xc9a98a];
const BUILDING_COLORS = [
  0xd9d4cc, 0xb9c0c8, 0xcfc2ae, 0x9aa5b1, 0xe4e0d8, 0xa79a8a,
];
/** 小旗の色（白地が多い。沿道で振る旗のイメージ） */
const FLAG_COLORS = [
  0xffffff, 0xffffff, 0xffffff, 0xe6463c, 0x2f6fd6, 0xf2c230,
];
/** 観客のうち小旗を持つ割合 */
const FLAG_RATE = 0.6;
/** 土地の様子：この標高（m）より上は山、町かどうかはこの長さ（m）ごとに決める */
const MOUNTAIN_ALT_M = 180;
/** 坂を分かりやすくするため、高さをこの倍率で見せる（スタート地点の高さを基準に。レースの計算には使わない） */
const ALT_SCALE = 1.6;
const ZONE_BLOCK_M = 700;

/** その場所の土地の様子と、海・湖の側（左 −1／右 1／なし 0） */
interface Zone {
  kind: SceneryKind;
  water: -1 | 0 | 1;
}

/**
 * その場所の土地の様子。大会データに沿道の様子（scenery）があればそれを使い、
 * なければ標高と、中継所に近いか、場所ごとの決まった乱数で決める
 */
function zoneAt(
  path: CoursePath,
  course: ViewCourse,
  m: number,
  gatesM: number[],
): Zone {
  const seg =
    course.segments.find((sg) => m < (sg.startKm + sg.distanceKm) * 1000) ??
    course.segments[course.segments.length - 1];
  if (seg?.scenery && seg.scenery.length > 0) {
    const km = m / 1000 - seg.startKm;
    let z = seg.scenery[0];
    for (const c of seg.scenery) if (c.fromKm <= km) z = c;
    return {
      kind: z.kind,
      water: z.waterSide === "left" ? -1 : z.waterSide === "right" ? 1 : 0,
    };
  }
  if (pointAt(path, m).y / ALT_SCALE > MOUNTAIN_ALT_M)
    return { kind: "mountain", water: 0 };
  if (gatesM.some((g) => Math.abs(g - m) < 900))
    return { kind: "town", water: 0 };
  return {
    kind: hash01("z" + Math.floor(m / ZONE_BLOCK_M)) < 0.55 ? "town" : "field",
    water: 0,
  };
}

/** 土地の様子ごとの数：木が生える割合、観客の割合 */
const TREE_RATE: Record<SceneryKind, number> = {
  city: 0,
  town: 0.06,
  field: 0.3,
  mountain: 0.85,
  coast: 0.45,
  lake: 0.8,
  airfield: 0,
  park: 0.55,
};
const FAN_RATE: Record<SceneryKind, number> = {
  city: 0.55,
  town: 0.4,
  field: 0.22,
  mountain: 0.1,
  coast: 0.3,
  lake: 0.2,
  airfield: 0.06,
  park: 0.3,
};
/** 海・湖：道のはしから水ぎわまで（m）、道に沿う水面の幅（m）。その外は大きな水面の板 */
const SHORE_M = 16;
const WATER_NEAR_M = 300;
const SEA_COLOR = 0x3f7fb0;
const LAKE_COLOR = 0x4f8aa8;
const SAND_COLOR = 0xe3d3a5;

function makeScenery(
  scene: THREE.Scene,
  keep: <T extends { dispose(): void }>(x: T) => T,
  track: boolean,
): Scenery {
  const mk = (
    geo: THREE.BufferGeometry,
    color: number,
    cap: number,
    side: THREE.Side = THREE.FrontSide,
  ) => {
    const im = new THREE.InstancedMesh(
      keep(geo),
      keep(new THREE.MeshLambertMaterial({ color, side })),
      cap,
    );
    im.frustumCulled = false;
    im.count = 0;
    scene.add(im);
    return im;
  };
  const trunk = mk(
    new THREE.CylinderGeometry(0.18, 0.25, 2, 6).translate(0, 1, 0),
    0x6b4a2f,
    MAX_TREES,
  );
  const leaves = mk(
    new THREE.ConeGeometry(1.8, 4.6, 7).translate(0, 4.2, 0),
    0xffffff,
    MAX_TREES,
  );
  const fanBody = mk(
    new THREE.BoxGeometry(0.45, 0.75, 0.3).translate(0, 1.0, 0),
    0xffffff,
    MAX_FANS,
  );
  const fanHead = mk(
    new THREE.SphereGeometry(0.13, 8, 6).translate(0, 1.55, 0),
    0xe9b48c,
    MAX_FANS,
  );
  const fanLegs = mk(
    new THREE.BoxGeometry(0.36, 0.62, 0.22).translate(0, 0.31, 0),
    0x2c3038,
    MAX_FANS,
  );
  // 小旗：棒の下が手（原点）。旗は棒の上の右側につく
  const flagStick = mk(
    new THREE.BoxGeometry(0.025, 0.5, 0.025).translate(0, 0.25, 0),
    0x8a6a45,
    MAX_FANS,
  );
  const flag = mk(
    new THREE.PlaneGeometry(0.34, 0.22).translate(0.17, 0.39, 0),
    0xffffff,
    MAX_FANS,
    THREE.DoubleSide,
  );
  const house = mk(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    0xffffff,
    MAX_HOUSES,
  );
  const roof = mk(
    new THREE.ConeGeometry(0.78, 0.5, 4)
      .rotateY(Math.PI / 4)
      .translate(0, 0.25, 0),
    0x8c3b2e,
    MAX_HOUSES,
  );
  const building = mk(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    0xffffff,
    MAX_BUILDINGS,
  );
  const pole = mk(
    new THREE.CylinderGeometry(0.11, 0.14, 8, 6).translate(0, 4, 0),
    0x8f8a80,
    MAX_POLES,
  );
  const poleBar = mk(
    new THREE.BoxGeometry(1.4, 0.08, 0.08).translate(0, 7.4, 0),
    0x6c675f,
    MAX_POLES,
  );
  const c = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const m5 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const ps = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(0, 0, 1);
  const one = new THREE.Vector3(1, 1, 1);
  const fans: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    ph: number;
    flag: boolean;
  }[] = [];

  /** 範囲 [from, to] の番号を、いくつかの中心ぶん重ならないように並べる */
  const ids = (ats: number[], back: number, ahead: number, step: number) => {
    const out = new Set<number>();
    for (const a of ats)
      for (
        let i = Math.floor((a - back) / step);
        i <= Math.floor((a + ahead) / step);
        i++
      )
        out.add(i);
    return out;
  };
  const place = (path: CoursePath, at: number[], course: ViewCourse) => {
    if (track) {
      // トラック：スタンドの前に観客を並べる
      fans.length = 0;
      for (let i = 0; i < 180; i++) {
        const row = Math.floor(i / 60);
        fans.push({
          x: -50 + (i % 60) * 1.7,
          y: 0.6 + row * 1.2,
          z: 46 + row * 1.4,
          yaw: 0,
          ph: hash01("tf" + i) * 6,
          flag: hash01("tff" + i) < 0.3,
        });
      }
      writeFans();
      return;
    }
    const gatesM = [
      0,
      ...course.segments.map((s) => (s.startKm + s.distanceKm) * 1000),
    ];
    const nearGate = (m: number) => gatesM.some((g) => Math.abs(g - m) < 250);
    const zoneCache = new Map<number, Zone>();
    const zone = (m: number): Zone => {
      const k = Math.floor(m / 50);
      let z = zoneCache.get(k);
      if (!z) {
        z = zoneAt(path, course, k * 50, gatesM);
        zoneCache.set(k, z);
      }
      return z;
    };
    // 木：山は道のすぐそばまで杉が茂る。町は少なめ
    let n = 0;
    for (const i of ids(at, 120, 700, 8)) {
      if (n >= MAX_TREES) break;
      for (const side of [-1, 1]) {
        const h = hash01(`t${i}:${side}`);
        const m = i * 8 + h * 6;
        if (m < 0 || m > path.totalM || nearGate(m) || n >= MAX_TREES) continue;
        const z = zone(m);
        const rate = TREE_RATE[z.kind];
        // 海・湖の側には生えない
        if (h > rate || z.water === side) continue;
        // 山・湖は杉（細く高い）、海沿いは松（低く横に広い）、公園は広葉樹（明るく丸い）
        const cedar = z.kind === "mountain" || z.kind === "lake";
        const d = cedar
          ? 3.2 + hash01(`td${i}:${side}`) * 30
          : 4 + (h * 40) / rate;
        const p = pointAt(path, m, side * (ROAD_HALF + d));
        const s = cedar
          ? 0.9 + hash01(`ts${i}:${side}`) * 0.9
          : 0.7 + hash01(`ts${i}:${side}`) * 0.8;
        const [sx, sy] = cedar
          ? [0.7, 1.5]
          : z.kind === "coast"
            ? [1.2, 0.75]
            : z.kind === "park"
              ? [1.35, 0.7]
              : [1, 1];
        m4.compose(
          ps.set(p.x, p.y, p.z),
          q.setFromAxisAngle(up, h * 6),
          sc.set(s * sx, s * sy, s * sx),
        );
        trunk.setMatrixAt(n, m4);
        leaves.setMatrixAt(n, m4);
        if (cedar)
          leaves.setColorAt(n, c.setHSL(0.33 + h * 0.05, 0.4, 0.2 + h * 0.08));
        else if (z.kind === "coast")
          leaves.setColorAt(n, c.setHSL(0.36, 0.35, 0.2 + h * 0.06));
        else if (z.kind === "park")
          leaves.setColorAt(n, c.setHSL(0.25 + h * 0.06, 0.5, 0.36 + h * 0.1));
        else
          leaves.setColorAt(
            n,
            c.setHSL(0.27 + h * 0.08, 0.45, 0.28 + h * 0.15),
          );
        n++;
      }
    }
    trunk.count = n;
    leaves.count = n;
    trunk.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    // 家（畑のあたり）とビル（町）
    let hn = 0;
    let bn = 0;
    for (const i of ids(at, 150, 700, 22)) {
      if (hn >= MAX_HOUSES && bn >= MAX_BUILDINGS) break;
      for (const side of [-1, 1]) {
        const m = i * 22;
        if (m < 0 || m > path.totalM) continue;
        const h = hash01(`h${i}:${side}`);
        const z = zone(m);
        if (z.water === side) continue;
        if (z.kind === "city" || z.kind === "town") {
          if (h > (z.kind === "city" ? 0.92 : 0.75) || bn >= MAX_BUILDINGS)
            continue;
          // 都心：歩道のすぐ外に高いビル。町：低めの家や店
          const city = z.kind === "city";
          const p = pointAt(
            path,
            m,
            side * (ROAD_HALF + (city ? 7 : 8) + h * 4),
          );
          const w = 9 + h * 8;
          const ht = city
            ? 18 + hash01(`bh${i}:${side}`) * 40
            : 5 + hash01(`bh${i}:${side}`) * 9;
          m4.compose(
            ps.set(p.x, p.y - 0.5, p.z),
            q.setFromAxisAngle(up, -p.heading),
            sc.set(w, ht, 12),
          );
          building.setMatrixAt(bn, m4);
          building.setColorAt(
            bn,
            c.setHex(
              BUILDING_COLORS[Math.floor(h * 1000) % BUILDING_COLORS.length],
            ),
          );
          bn++;
        } else if (z.kind === "field" || z.kind === "coast") {
          if (h > 0.18 || hn >= MAX_HOUSES) continue;
          const p = pointAt(path, m, side * (ROAD_HALF + 14 + h * 120));
          const w = 6 + h * 25;
          const ht = 4 + hash01(`hh${i}`) * 5;
          m4.compose(
            ps.set(p.x, p.y, p.z),
            q.setFromAxisAngle(up, -p.heading),
            sc.set(w, ht, w * 0.8),
          );
          house.setMatrixAt(hn, m4);
          house.setColorAt(
            hn,
            c.setHex(HOUSE_COLORS[Math.floor(h * 1000) % HOUSE_COLORS.length]),
          );
          m4.compose(
            ps.set(p.x, p.y + ht, p.z),
            q.setFromAxisAngle(up, -p.heading),
            sc.set(w, w * 0.45, w * 0.8),
          );
          roof.setMatrixAt(hn, m4);
          hn++;
        }
      }
    }
    house.count = hn;
    roof.count = hn;
    building.count = bn;
    house.instanceMatrix.needsUpdate = true;
    roof.instanceMatrix.needsUpdate = true;
    building.instanceMatrix.needsUpdate = true;
    if (house.instanceColor) house.instanceColor.needsUpdate = true;
    if (building.instanceColor) building.instanceColor.needsUpdate = true;
    // 電柱（町と畑。山はない）
    let pn = 0;
    for (const i of ids(at, 80, 500, 35)) {
      if (pn >= MAX_POLES) break;
      const m = i * 35;
      if (m < 0 || m > path.totalM || nearGate(m)) continue;
      const z = zone(m);
      if (z.kind !== "town" && z.kind !== "field" && z.kind !== "coast")
        continue;
      // 海・湖の側には立てない
      const side =
        z.water !== 0
          ? -z.water
          : hash01("ps" + Math.floor(m / 2000)) < 0.5
            ? -1
            : 1;
      const p = pointAt(path, m, side * (ROAD_HALF + 1.9));
      m4.compose(
        ps.set(p.x, p.y, p.z),
        q.setFromAxisAngle(up, -p.heading + Math.PI / 2),
        one,
      );
      pole.setMatrixAt(pn, m4);
      poleBar.setMatrixAt(pn, m4);
      pn++;
    }
    pole.count = pn;
    poleBar.count = pn;
    pole.instanceMatrix.needsUpdate = true;
    poleBar.instanceMatrix.needsUpdate = true;
    // 沿道の観客（中継所のまわりと町は多い。山は少ない）
    fans.length = 0;
    for (const i of ids(at, 60, 260, 2.5)) {
      if (fans.length >= MAX_FANS) break;
      for (const side of [-1, 1]) {
        const m = i * 2.5;
        if (m < 0 || m > path.totalM) continue;
        const h = hash01(`f${i}:${side}`);
        const rate = nearGate(m) ? 0.95 : FAN_RATE[zone(m).kind];
        if (h > rate) continue;
        const p = pointAt(path, m, side * (ROAD_HALF + 1.6 + (h / rate) * 1.4));
        fans.push({
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: -p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
          ph: h * 6.28,
          flag: hash01(`ff${i}:${side}`) < FLAG_RATE,
        });
        if (fans.length >= MAX_FANS) break;
      }
    }
    writeFans();
  };

  let flags = 0;
  const writeFans = () => {
    flags = 0;
    fans.forEach((f, i) => {
      fanBody.setColorAt(
        i,
        c.setHex(FAN_COLORS[Math.floor(f.ph * 100) % FAN_COLORS.length]),
      );
      if (f.flag)
        flag.setColorAt(
          flags++,
          c.setHex(FLAG_COLORS[Math.floor(f.ph * 1000) % FLAG_COLORS.length]),
        );
    });
    fanBody.count = fans.length;
    fanHead.count = fans.length;
    fanLegs.count = fans.length;
    flag.count = flags;
    flagStick.count = flags;
    if (fanBody.instanceColor) fanBody.instanceColor.needsUpdate = true;
    if (flag.instanceColor) flag.instanceColor.needsUpdate = true;
  };

  const animate = (now: number) => {
    // 観客は小さく跳ねて応援する。小旗を持つ人は頭の上で左右に振る
    let k = 0;
    for (let i = 0; i < fans.length; i++) {
      const f = fans[i];
      const j = Math.max(0, Math.sin(now / 180 + f.ph)) * 0.12;
      m4.compose(ps.set(f.x, f.y + j, f.z), q.setFromAxisAngle(up, f.yaw), one);
      fanBody.setMatrixAt(i, m4);
      fanHead.setMatrixAt(i, m4);
      if (f.flag) {
        // 手の位置（体の右上）から、前後の軸のまわりに振る
        m5.compose(
          ps.set(0.26, 1.35, 0.05),
          q.setFromAxisAngle(fwd, Math.sin(now / 140 + f.ph * 3) * 0.6),
          one,
        );
        m5.premultiply(m4);
        flagStick.setMatrixAt(k, m5);
        flag.setMatrixAt(k, m5);
        k++;
      }
      m4.compose(ps.set(f.x, f.y, f.z), q.setFromAxisAngle(up, f.yaw), one);
      fanLegs.setMatrixAt(i, m4);
    }
    fanBody.instanceMatrix.needsUpdate = true;
    fanHead.instanceMatrix.needsUpdate = true;
    fanLegs.instanceMatrix.needsUpdate = true;
    flagStick.instanceMatrix.needsUpdate = true;
    flag.instanceMatrix.needsUpdate = true;
  };

  return { place, animate };
}

// ------------------------------------------------------------------ 空と遠くの山

interface Backdrop {
  /** カメラのまわりに置く（ground は近くの地面の高さ） */
  at(x: number, z: number, ground: number): void;
}

/** 空の色（上・地平線） */
const SKY_TOP: Record<Weather["sky"], number> = {
  sunny: 0x3d8fe0,
  cloudy: 0x9aa6b3,
  rain: 0x6c7682,
  snow: 0xc9d2da,
};
/** 遠くの山の輪の半径（m）。カメラの見える距離（1500m）より内側 */
const BACKDROP_R = 1150;

/** 上ほど濃い空の丸天井と、まわりを囲む遠くの山なみ。霧はかけず、カメラについて動く */
function makeBackdrop(
  scene: THREE.Scene,
  keep: <T extends { dispose(): void }>(x: T) => T,
  sky: Weather["sky"],
  horizon: number,
): Backdrop {
  const grp = new THREE.Group();
  // 空
  const skyGeo = keep(new THREE.SphereGeometry(1350, 24, 12));
  const top = new THREE.Color(SKY_TOP[sky] ?? SKY_TOP.sunny);
  const hor = new THREE.Color(horizon);
  const pos = skyGeo.getAttribute("position");
  const cols = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 1350));
    col.copy(hor).lerp(top, Math.pow(t, 0.6));
    col.toArray(cols, i * 3);
  }
  skyGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  const skyMesh = new THREE.Mesh(
    skyGeo,
    keep(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      }),
    ),
  );
  skyMesh.renderOrder = -2;
  grp.add(skyMesh);
  // 山なみ：輪のふちを、決まった乱数でぎざぎざにする。手前（濃い）と奥（薄い）の2重
  const ridge = (r: number, base: number, color: number, seed: string) => {
    const N = 120;
    const p: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const k = i % N;
      const hgt =
        base *
        (0.35 +
          0.65 *
            (0.5 + 0.5 * Math.sin(a * 3 + hash01(seed) * 6)) *
            (0.55 + 0.45 * hash01(seed + k)));
      p.push(
        Math.sin(a) * r,
        -60,
        Math.cos(a) * r,
        Math.sin(a) * r,
        hgt,
        Math.cos(a) * r,
      );
      if (i < N)
        idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(
      g,
      keep(
        new THREE.MeshBasicMaterial({
          color,
          fog: false,
          side: THREE.DoubleSide,
        }),
      ),
    );
    mesh.renderOrder = -1;
    return mesh;
  };
  const far = new THREE.Color(horizon)
    .lerp(new THREE.Color(0x6d86a0), 0.45)
    .getHex();
  const near = new THREE.Color(horizon)
    .lerp(new THREE.Color(0x4f6b72), 0.6)
    .getHex();
  grp.add(ridge(BACKDROP_R + 120, 230, far, "ridgeA"));
  grp.add(ridge(BACKDROP_R, 150, near, "ridgeB"));
  scene.add(grp);
  return {
    at(x, z, ground) {
      grp.position.set(x, ground, z);
    },
  };
}
