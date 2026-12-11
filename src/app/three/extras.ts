/**
 * 3D観戦の駅伝らしさ（フェーズ4-9）：先頭の前を走る白バイと中継車、選手の後ろの監督の車（運営管理車）、
 * 雨・雪、寒い日の白い息、時刻で変わる日ざし（選手の足もとの影が朝は長く伸びる）。
 * 重くならないよう、どれも少ない部品・まとめて描く形（InstancedMesh / 1本の線・点）にしている。
 * 車やバイクは、実在の会社・放送局の名前やロゴを入れない（白い車体と色の帯だけ）。
 */
import * as THREE from "three";
import type { Weather } from "../../core/types/race";
import { hash01, pointAt, type CoursePath } from "./path";

type Keep = <T extends { dispose(): void }>(x: T) => T;

// ------------------------------------------------------------------ 車列

/** 先頭の前の白バイ（2台）：先頭との距離（m）と横の位置（道のはし寄り。前からのカメラで選手を隠さない） */
export const BIKE_AHEAD_M = 16;
const BIKE_LAT = 2.7;
/** 中継車（テレビのカメラを積んだトラック）：先頭との距離（m） */
export const TV_AHEAD_M = 38;
/** 監督の車（運営管理車）：選手の後ろの距離（m） */
export const COACH_BEHIND_M = 15;
/** 中継所・ゴールの手前この距離からは、車は道から外れる（映さない） */
export const CARS_OFF_BEFORE_GATE_M = 150;
/** 中継所・ゴールを過ぎてこの距離までは、車はまだ戻らない */
export const CARS_OFF_AFTER_GATE_M = 60;

export interface Convoy {
  /** lead：先頭の位置（無ければ出さない）。coach：監督の車をつける選手の位置とチームの色 */
  place(
    path: CoursePath,
    lead: { m: number; lat: number } | null,
    coach: { m: number; lat: number; color: string } | null,
    now: number,
  ): void;
  /** 監督の車の、ふきだしを出す位置（無ければ null） */
  coachTop(): THREE.Vector3 | null;
}

export function makeConvoy(scene: THREE.Scene, keep: Keep): Convoy {
  const lam = (c: number) => keep(new THREE.MeshLambertMaterial({ color: c }));
  const white = lam(0xf4f5f7);
  const glass = lam(0x2b3442);
  const tire = lam(0x1b1c1f);
  const blue = lam(0x2f6fd6);
  const red = lam(0xe6463c);

  // 白バイ：車体・前の風よけ・タイヤ2つ・乗る人（白い服とヘルメット）
  const bike = (): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.42, 0.5, 1.6)),
      white,
    );
    body.position.y = 0.6;
    const shield = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.5, 0.4, 0.08)),
      glass,
    );
    shield.position.set(0, 1.0, -0.7);
    const w1 = new THREE.Mesh(
      keep(
        new THREE.CylinderGeometry(0.32, 0.32, 0.14, 12).rotateZ(Math.PI / 2),
      ),
      tire,
    );
    w1.position.set(0, 0.32, -0.62);
    const w2 = w1.clone();
    w2.position.z = 0.62;
    const rider = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.44, 0.6, 0.32)),
      white,
    );
    rider.position.set(0, 1.15, 0.15);
    const helmet = new THREE.Mesh(
      keep(new THREE.SphereGeometry(0.17, 10, 8)),
      white,
    );
    helmet.position.set(0, 1.6, 0.1);
    const lamp = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.3, 0.1, 0.1)),
      red,
    );
    lamp.position.set(0, 1.25, -0.72);
    g.add(body, shield, w1, w2, rider, helmet, lamp);
    return g;
  };
  // 中継車：小さなトラック。荷台にカメラマン（後ろ向き＝選手を撮る）
  const truck = (): THREE.Group => {
    const g = new THREE.Group();
    const cab = new THREE.Mesh(
      keep(new THREE.BoxGeometry(2.0, 1.7, 1.8)),
      white,
    );
    cab.position.set(0, 1.25, -2.2);
    const win = new THREE.Mesh(
      keep(new THREE.BoxGeometry(1.9, 0.6, 0.1)),
      glass,
    );
    win.position.set(0, 1.6, -3.12);
    const bed = new THREE.Mesh(
      keep(new THREE.BoxGeometry(2.1, 0.5, 3.0)),
      white,
    );
    bed.position.set(0, 0.75, 0.3);
    const stripe = new THREE.Mesh(
      keep(new THREE.BoxGeometry(2.12, 0.16, 3.02)),
      blue,
    );
    stripe.position.set(0, 0.85, 0.3);
    const man = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.45, 0.8, 0.3)),
      lam(0x3a4356),
    );
    man.position.set(0.3, 1.4, 1.0);
    const cam = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.3, 0.3, 0.6)),
      lam(0x202226),
    );
    cam.position.set(0.3, 1.85, 1.2);
    const roof = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.7, 0.12, 0.7)),
      red,
    );
    roof.position.set(0, 2.15, -2.2);
    g.add(cab, win, bed, stripe, man, cam, roof);
    for (const [x, z] of [
      [-0.95, -2.2],
      [0.95, -2.2],
      [-0.95, 1.2],
      [0.95, 1.2],
    ]) {
      const w = new THREE.Mesh(
        keep(
          new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12).rotateZ(Math.PI / 2),
        ),
        tire,
      );
      w.position.set(x, 0.42, z);
      g.add(w);
    }
    return g;
  };
  // 監督の車：ふつうの乗用車。屋根の旗と横の帯をチームの色に
  const teamMat = keep(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const car = (): THREE.Group => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      keep(new THREE.BoxGeometry(1.8, 0.7, 4.4)),
      lam(0x2d3240),
    );
    body.position.y = 0.65;
    const top = new THREE.Mesh(
      keep(new THREE.BoxGeometry(1.6, 0.6, 2.2)),
      glass,
    );
    top.position.set(0, 1.3, 0.2);
    const band = new THREE.Mesh(
      keep(new THREE.BoxGeometry(1.82, 0.14, 4.42)),
      teamMat,
    );
    band.position.y = 0.75;
    const pole = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 5)),
      lam(0xdddddd),
    );
    pole.position.set(0.6, 2.0, -0.6);
    const flag = new THREE.Mesh(
      keep(new THREE.BoxGeometry(0.02, 0.4, 0.6)),
      teamMat,
    );
    flag.position.set(0.6, 2.25, -0.3);
    g.add(body, top, band, pole, flag);
    for (const [x, z] of [
      [-0.85, -1.4],
      [0.85, -1.4],
      [-0.85, 1.4],
      [0.85, 1.4],
    ]) {
      const w = new THREE.Mesh(
        keep(
          new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12).rotateZ(Math.PI / 2),
        ),
        tire,
      );
      w.position.set(x, 0.33, z);
      g.add(w);
    }
    return g;
  };
  const bikes = [bike(), bike()];
  const tv = truck();
  const coach = car();
  for (const g of [...bikes, tv, coach]) {
    g.visible = false;
    scene.add(g);
  }
  const put = (
    g: THREE.Group,
    path: CoursePath,
    m: number,
    lat: number,
    bob = 0,
  ) => {
    const p = pointAt(path, m, lat);
    // 車体は道の傾きに合わせる（前後の高さの差）
    const a = pointAt(path, m + 1.5, lat);
    const b = pointAt(path, m - 1.5, lat);
    g.position.set(p.x, p.y + bob, p.z);
    // 部品は前が −z（選手の人形と同じ向き）
    g.rotation.set(0, -p.heading, 0);
    g.rotateX(Math.atan2(a.y - b.y, 3));
    g.visible = true;
  };
  const top = new THREE.Vector3();
  let coachOn = false;
  return {
    place(path, lead, c, now) {
      for (const g of [...bikes, tv, coach]) g.visible = false;
      if (lead) {
        bikes.forEach((g, i) =>
          put(
            g,
            path,
            lead.m + BIKE_AHEAD_M + i * 1.5,
            (i === 0 ? -1 : 1) * BIKE_LAT,
            Math.sin(now / 300 + i) * 0.01,
          ),
        );
        put(tv, path, lead.m + TV_AHEAD_M, 0);
      }
      coachOn = !!c;
      if (c) {
        teamMat.color.set(c.color);
        put(
          coach,
          path,
          c.m - COACH_BEHIND_M,
          Math.max(-1, Math.min(1, c.lat)) * 0.5,
        );
        top.copy(coach.position).setY(coach.position.y + 2.4);
      }
    },
    coachTop() {
      return coachOn ? top : null;
    },
  };
}

// ------------------------------------------------------------------ 雨・雪

/** 雨・雪の粒の数（カメラのまわりだけに降らせる） */
const RAIN_DROPS = 900;
const SNOW_FLAKES = 500;
/** 粒を置く箱（カメラを中心に、横 ±BOX_HALF m、高さ 0〜BOX_H m） */
const BOX_HALF = 11;
const BOX_H = 9;

export interface WeatherFx {
  update(cam: THREE.Vector3, dt: number, now: number): void;
}

export function makeWeatherFx(
  scene: THREE.Scene,
  keep: Keep,
  sky: Weather["sky"],
): WeatherFx | null {
  if (sky !== "rain" && sky !== "snow") return null;
  const rain = sky === "rain";
  const n = rain ? RAIN_DROPS : SNOW_FLAKES;
  // 粒の元の位置（箱の中。決まった乱数。hash01 は似た文字だと似た値になり、粒が1本の線に並ぶので、ここは別の乱数）
  let seed = 0x9e3779b9;
  const rnd = () => {
    // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const base = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    base[i * 3] = (rnd() * 2 - 1) * BOX_HALF;
    base[i * 3 + 1] = rnd() * BOX_H;
    base[i * 3 + 2] = (rnd() * 2 - 1) * BOX_HALF;
  }
  const geo = keep(new THREE.BufferGeometry());
  const pos = new Float32Array(n * 3 * (rain ? 2 : 1));
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const obj = rain
    ? new THREE.LineSegments(
        geo,
        keep(
          new THREE.LineBasicMaterial({
            color: 0xe4ecf5,
            transparent: true,
            opacity: 0.75,
            fog: false,
          }),
        ),
      )
    : new THREE.Points(
        geo,
        keep(
          new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.16,
            transparent: true,
            opacity: 0.95,
            fog: false,
          }),
        ),
      );
  obj.frustumCulled = false;
  scene.add(obj);
  let fall = 0;
  const speed = rain ? 14 : 1.4;
  const len = 1.2;
  return {
    update(cam, dt, now) {
      fall += dt * speed;
      const attr = geo.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < n; i++) {
        // カメラの動きに合わせて、箱の中でくり返す（いつもカメラのまわりに降っている）
        const wrap = (v: number, size: number) =>
          (((v % size) + size) % size) - size / 2;
        const sway = rain ? 0 : Math.sin(now / 900 + i) * 0.6;
        const x = cam.x + wrap(base[i * 3] - cam.x + sway, BOX_HALF * 2);
        const z = cam.z + wrap(base[i * 3 + 2] - cam.z, BOX_HALF * 2);
        const y =
          cam.y - 4 + ((((base[i * 3 + 1] - fall) % BOX_H) + BOX_H) % BOX_H);
        if (rain) {
          pos.set([x, y, z, x + 0.12, y + len, z + 0.05], i * 6);
        } else {
          pos.set([x, y, z], i * 3);
        }
      }
      attr.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ 白い息

/** 白い息が出る気温（℃。これ以下） */
export const BREATH_TEMP_C = 6;
/** 白い息を出す選手の数（カメラに近い順） */
export const BREATH_RUNNERS = 8;
/** 1人の息のくり返し（秒）と、1回の見える長さ（秒） */
const BREATH_CYCLE_S = 1.1;
const BREATH_LIFE_S = 0.6;
/** 息が後ろへ流れる速さ（選手の速さに対して。空気も少し一緒に動くので1より小さく） */
const BREATH_TRAIL = 0.35;

export interface Breath {
  begin(): void;
  /** 選手の口の位置・向き・速さ（m/秒）から、少し後ろに残る白い息を置く */
  put(
    path: CoursePath,
    m: number,
    lat: number,
    speed: number,
    seed: string,
    t: number,
  ): void;
  end(): void;
}

export function makeBreath(scene: THREE.Scene, keep: Keep): Breath {
  const max = BREATH_RUNNERS * 2;
  const im = new THREE.InstancedMesh(
    keep(new THREE.SphereGeometry(0.06, 6, 5)),
    keep(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        fog: false,
      }),
    ),
    max,
  );
  im.frustumCulled = false;
  im.count = 0;
  scene.add(im);
  const mtx = new THREE.Matrix4();
  const s = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const p3 = new THREE.Vector3();
  let n = 0;
  return {
    begin() {
      n = 0;
    },
    put(path, m, lat, speed, seed, t) {
      for (let j = 0; j < 2 && n < max; j++) {
        const age = (t / BREATH_CYCLE_S + hash01(seed) + j * 0.5) % 1;
        const a = age * BREATH_CYCLE_S;
        if (a > BREATH_LIFE_S) continue;
        // 吐いた所に残る（選手は前に進むので、選手から見ると後ろへ流れる）
        const p = pointAt(path, m - speed * a * BREATH_TRAIL + 0.3, lat);
        // 吐いた直後は小さく、広がりながら薄くなる（薄くなるのは小さくして見せる）
        const k = a / BREATH_LIFE_S;
        p3.set(p.x, p.y + 1.6 + a * 0.12, p.z);
        s.setScalar((1 + k * 2.4) * (1 - k * k));
        mtx.compose(p3, q, s);
        im.setMatrixAt(n++, mtx);
      }
    },
    end() {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ 日ざしと影

/** その時刻の太陽：高さ（ラジアン）と方角（北=0、東=π/2）と、光の色の暖かさ（0〜1。朝・夕方ほど大きい） */
export function sunAt(
  clock: string | null,
  simT: number,
): { elev: number; azim: number; warm: number } {
  const [h, mi] = (clock ?? "08:00").split(":").map(Number);
  const hour =
    (Number.isFinite(h) ? h : 8) +
    (Number.isFinite(mi) ? mi : 0) / 60 +
    simT / 3600;
  // 冬の東京くらい：7時に日の出（東南東）、12時に南で高さ約32°、17時に日の入り
  const k = Math.max(0, Math.min(1, (hour - 7) / 10));
  const elev = Math.max(0.12, Math.sin(k * Math.PI) * 0.56);
  const azim = (Math.PI * 2) / 3 + k * ((Math.PI * 4) / 3 - (Math.PI * 2) / 3);
  const warm = Math.max(0, 1 - elev / 0.4);
  return { elev, azim, warm };
}

/** 影の最大の長さ（体の高さの何倍か。朝の低い日でも伸びすぎないように） */
const SHADOW_MAX = 3.2;
const SHADOW_MAX_N = 140;

export interface Shadows {
  setSun(elev: number, azim: number, strength: number): void;
  begin(): void;
  put(x: number, y: number, z: number): void;
  end(): void;
}

/** 足もとの影：円を太陽の反対へ伸ばした平らな板（本物の影より軽い）。くもり・雨は薄い */
export function makeShadows(scene: THREE.Scene, keep: Keep): Shadows {
  // 中心が足もと、前（-z）へ伸びる楕円
  const geo = keep(
    new THREE.CircleGeometry(0.5, 14)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -0.5),
  );
  const mat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const im = new THREE.InstancedMesh(geo, mat, SHADOW_MAX_N);
  im.frustumCulled = false;
  im.count = 0;
  im.renderOrder = 1;
  scene.add(im);
  const mtx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  let n = 0;
  return {
    setSun(elev, azim, strength) {
      // 影は太陽の反対の方角へ、高さ 1.7m の体の影の長さだけ伸びる
      const len = Math.min(SHADOW_MAX * 1.7, 1.7 / Math.tan(elev));
      // 影の向き：太陽の反対（北=−z、東=+x）。板の「前」は −z なので、方角をそのまま Y の回転に
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(azim + Math.PI));
      s.set(0.55, 1, Math.max(0.7, len));
      mat.opacity = 0.08 + 0.2 * strength;
    },
    begin() {
      n = 0;
    },
    put(x, y, z) {
      if (n >= SHADOW_MAX_N) return;
      p.set(x, y + 0.03, z);
      mtx.compose(p, q, s);
      im.setMatrixAt(n++, mtx);
    },
    end() {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
    },
  };
}
