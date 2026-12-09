/** 顔の部品。それぞれ SVG の <g> を返す関数（docs/ui-design.md 3-2）。座標は viewBox 0 0 100 100 */

export const LINE = 'var(--c-face-line)';
export const LINE_SOFT = 'var(--c-face-line-soft)';

/** 輪郭 4 種（あごの先が分かる形。円・楕円 1 つで描かない） */
export const CONTOURS: string[] = [
  'M50 6 C68 6 78 20 78 38 C78 56 70 66 61 72 Q50 77 39 72 C30 66 22 56 22 38 C22 20 32 6 50 6Z', // たまご
  'M50 6 C67 6 77 20 77 36 C77 52 71 64 60 72 Q50 76 40 72 C29 64 23 52 23 36 C23 20 33 6 50 6Z', // 面長
  'M50 6 C68 6 78 20 78 36 C78 48 79 58 72 66 L63 73 Q50 76 37 73 L28 66 C21 58 22 48 22 36 C22 20 32 6 50 6Z', // えら張り
  'M50 6 C68 6 78 20 78 38 C78 52 68 64 58 72 Q50 78 42 72 C32 64 22 52 22 38 C22 20 32 6 50 6Z', // 細あご
];

/** 髪型：back は頭の後ろ、front は前髪など（頭の上に重ねる） */
interface HairDef {
  back?: string[];
  front: string[];
}

const CAP3 = 'M21 46 C16 14 34 2 50 2 C66 2 84 14 79 46 C76 36 70 28 60 24 C56 22 52 21 50 20 C48 21 44 22 40 24 C30 28 24 36 21 46Z';
const CAP1 = 'M21 42 C18 14 34 3 50 3 C66 3 82 14 79 42 L75 33 C70 23 60 19 50 19 C40 19 30 23 25 33Z';

export const HAIRS: HairDef[] = [
  // 0 坊主
  { front: ['M23 36 C21 16 35 7 50 7 C65 7 79 16 77 36 L73 29 C68 22 60 19 50 19 C40 19 32 22 27 29Z'] },
  // 1 短髪
  { front: [CAP1] },
  // 2 刈り上げ＋上だけ長め
  { front: ['M22 38 C16 12 34 -1 52 1 C72 2 84 14 78 38 L74 30 C70 22 60 18 50 20 C40 20 30 22 26 30Z', 'M44 8 C46 -3 62 -3 67 6 C60 3 52 4 44 8Z'] },
  // 3 センター分け
  { front: [CAP3] },
  // 4 横分け
  { front: ['M21 44 C16 12 40 0 56 3 C74 6 84 18 79 44 C76 34 68 28 54 27 C42 26 32 30 25 42Z'] },
  // 5 ツーブロック
  { front: ['M24 30 C20 8 38 0 52 1 C68 2 80 10 76 30 L72 24 C66 18 56 17 50 17 C42 17 32 18 28 24Z', 'M21 40 L25 32 L26 46 L22 46Z', 'M79 40 L75 32 L74 46 L78 46Z'] },
  // 6 くせ毛
  { front: ['M20 44 C14 26 20 16 28 14 C28 6 40 2 46 6 C50 0 62 2 64 8 C74 6 82 16 80 26 C84 32 80 40 78 44 C76 36 72 30 66 27 C60 24 40 24 34 27 C28 30 24 36 20 44Z'] },
  // 7 前髪あり
  { front: ['M21 46 C16 14 34 2 50 2 C66 2 84 14 79 46 L75 36 L70 31 L64 33 L58 29 L50 33 L43 29 L36 33 L30 31 L25 36Z'] },
  // 8 短髪＋ハチマキ
  { front: [CAP1] },
  // 9 スポーツ刈り＋そり込み
  { front: [CAP1] },
  // 10 ポニーテール
  { back: ['M72 16 C94 16 96 46 84 60 C86 42 80 32 72 28Z'], front: [CAP3] },
  // 11 ボブ
  { back: ['M20 30 C14 50 16 68 26 72 L34 62 L66 62 L74 70 C84 68 86 50 80 30Z'], front: [CAP3] },
  // 12 ひとつ結び
  { back: ['M26 24 C6 30 6 60 18 74 C16 58 22 46 28 40Z'], front: [CAP3] },
];

export function Hair({ index, fill, shade }: { index: number; fill: string; shade?: boolean }) {
  const h = HAIRS[index] ?? HAIRS[1];
  const paint = { fill, stroke: shade ? 'none' : LINE, strokeWidth: 2.5, strokeLinejoin: 'round' as const };
  return (
    <g>
      {h.front.map((d, i) => (
        <path key={i} d={d} {...paint} />
      ))}
      {!shade && index === 3 && <path d="M50 3 L50 20" stroke={LINE} strokeWidth={1.4} fill="none" />}
      {!shade && index === 4 && <path d="M36 9 C34 16 36 22 41 26" stroke={LINE} strokeWidth={1.4} fill="none" />}
      {!shade && index === 8 && (
        <g>
          <path d="M20 22 L80 22 L80 29 L20 29Z" fill="var(--c-eye-white)" stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
          <path d="M78 24 L88 20 M78 27 L88 31" stroke={LINE} strokeWidth={1.6} strokeLinecap="round" />
        </g>
      )}
      {!shade && index === 9 && <path d="M23 35 L29 32 M23 41 L29 38" stroke="var(--c-skin-2)" strokeWidth={2.4} strokeLinecap="round" />}
    </g>
  );
}

export function HairBack({ index, fill }: { index: number; fill: string }) {
  const h = HAIRS[index] ?? HAIRS[1];
  if (!h.back) return null;
  return (
    <g>
      {h.back.map((d, i) => (
        <path key={i} d={d} fill={fill} stroke={LINE} strokeWidth={2.5} strokeLinejoin="round" />
      ))}
    </g>
  );
}

/** 目：ローカル座標（原点が目の中心、+x が外側）。左目は scale(-1,1) で反転して使う。高さは最大 8 */
export function Eye({ type, narrow, closed }: { type: number; narrow?: boolean; closed?: boolean }) {
  const ink = 'var(--c-eye)';
  const white = 'var(--c-eye-white)';
  if (closed) return <path d="M-5 1 Q0 -2.5 6 0.5" stroke={ink} strokeWidth={2} fill="none" strokeLinecap="round" />;
  if (narrow || type === 2) return <path d="M-5 1 Q0 -2.5 6 0.5" stroke={ink} strokeWidth={2.4} fill="none" strokeLinecap="round" />;
  const glint = <circle cx={1.4} cy={-1} r={0.8} fill={white} />;
  switch (type) {
    case 0: // つり
      return (
        <g>
          <path d="M-5 1.5 Q0 -3 6.5 -3.6 Q3 3 -5 2.6Z" fill={white} stroke={ink} strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={0.6} cy={0} r={2.4} fill={ink} />
          {glint}
        </g>
      );
    case 1: // たれ
      return (
        <g>
          <path d="M-5 -2.6 Q1 -3.6 6.5 1.8 Q0 3.6 -5 2Z" fill={white} stroke={ink} strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={0.4} cy={0.4} r={2.4} fill={ink} />
          {glint}
        </g>
      );
    case 3: // 小さい黒目＋光
      return (
        <g>
          <ellipse cx={0.5} cy={0} rx={5} ry={3.6} fill={white} stroke={ink} strokeWidth={1.2} />
          <circle cx={0.5} cy={0} r={2} fill={ink} />
          {glint}
        </g>
      );
    case 4: // 切れ長
      return (
        <g>
          <path d="M-6 0 Q0 -3.6 7 -0.6 Q0 2.6 -6 0Z" fill={white} stroke={ink} strokeWidth={1.2} strokeLinejoin="round" />
          <circle cx={0.6} cy={-0.2} r={2.1} fill={ink} />
          {glint}
        </g>
      );
    default: // 5 三白眼
      return (
        <g>
          <ellipse cx={0.5} cy={0} rx={5} ry={3.4} fill={white} stroke={ink} strokeWidth={1.2} />
          <circle cx={0.5} cy={1} r={1.8} fill={ink} />
        </g>
      );
  }
}

export function Brow({ type, hair }: { type: number; hair: string }) {
  const p = { stroke: hair, fill: 'none', strokeLinecap: 'round' as const };
  switch (type) {
    case 0:
      return <path d="M-5 0 L6 0" {...p} strokeWidth={3} />;
    case 1:
      return <path d="M-5 1 Q0 -2 6 0" {...p} strokeWidth={1.6} />;
    case 2:
      return <path d="M-5 2 L6 -2" {...p} strokeWidth={2.4} />;
    case 3:
      return <path d="M-5 -2 L6 2" {...p} strokeWidth={2.4} />;
    default:
      return <path d="M-3 0 L4 0" {...p} strokeWidth={2.6} />;
  }
}

export function Mouth({ type }: { type: number }) {
  switch (type) {
    case 0: // 閉じ笑み
      return <path d="M44 64 Q50 68.5 56 64" stroke={LINE} strokeWidth={2} fill="none" strokeLinecap="round" />;
    case 1: // 一文字
      return <path d="M45 65 L55 65" stroke={LINE} strokeWidth={2} fill="none" strokeLinecap="round" />;
    case 2: // 開き笑い
      return (
        <g>
          <path d="M43 62.5 Q50 73 57 62.5Z" fill={LINE} stroke={LINE} strokeWidth={1.6} strokeLinejoin="round" />
          <path d="M45.5 63.2 L54.5 63.2" stroke="var(--c-eye-white)" strokeWidth={2} />
        </g>
      );
    case 3: // への字
      return <path d="M44 67 Q50 61.5 56 67" stroke={LINE} strokeWidth={2} fill="none" strokeLinecap="round" />;
    case 5: // おどろき
      return <ellipse cx={50} cy={66} rx={3.2} ry={4} fill={LINE} />;
    default: // 4 くいしばり
      return (
        <g>
          <rect x={44} y={62} width={12} height={6} rx={1.5} fill="var(--c-eye-white)" stroke={LINE} strokeWidth={1.6} />
          <path d="M47 62 L47 68 M50 62 L50 68 M53 62 L53 68" stroke={LINE} strokeWidth={0.9} />
        </g>
      );
  }
}

export function Nose({ type }: { type: number }) {
  return type === 0 ? (
    <path d="M50 54 L48.2 59.5 L51.6 60" stroke={LINE_SOFT} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  ) : (
    <path d="M51 54 L48.6 58 L51 59.4" stroke={LINE_SOFT} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  );
}
