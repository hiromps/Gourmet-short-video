// ── モーションエンジン（After Effects のグラフエディタを数式で再現） ─────────────
//
// 参考動画（GM Visuals 系の空間紹介リール）で使われていた4種類のカーブ形状を
// そのまま「プリセット」として持つ。各カットは必ず「開始値 → 終了値」の2キーフレームを
// 持ち、その間の補間カーブを curve で選ぶ。ブラーは速度（カーブの微分）に比例させる。
//
//   linear      : 直線グラフ。等速のドリフト（AEでキーフレームを打っただけの状態）
//   easeOutExpo : 急上昇→水平。冒頭の「突入して止まる」ホイップイン
//   easeInExpo  : 水平→急上昇。加速しながらブラーへ抜けてカットする
//   sCurve      : S字（AE で影響度 75〜85% のイージーイーズ）。ドロップ直撃の大ズーム
//   easeInOut   : 速度グラフが山型になる標準イージーイーズ（影響度 33%）。商品カットのゆったり移動

export type CurveName =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'easeInExpo'
  | 'easeOutExpo'
  | 'sCurve';

// "bezier(x1,y1,x2,y2)" 形式で CSS cubic-bezier と同じ指定も受け付ける
export type Curve = CurveName | string;

export type MotionSpec = {
  scaleFrom?: number; // 1.0 = 等倍。1未満は黒フチが出るので自動で1.0に丸める
  scaleTo?: number;
  panFrom?: [number, number]; // px（出力1080x1920基準）。scale>1 の余白の範囲で動かす
  panTo?: [number, number];
  rotateFrom?: number; // deg
  rotateTo?: number;
  curve?: Curve;
  blur?: number; // 0〜1。速度比例ブラーの強さ（0で無効）
};

export type MotionPreset =
  | 'hold'
  | 'drift'
  | 'driftOut'
  | 'whipIn'
  | 'settle'
  | 'pushAccel'
  | 'pullAccel'
  | 'sCurve'
  | 'sCurveOut'
  | 'dome';

export type ResolvedMotion = Required<MotionSpec>;

const base: ResolvedMotion = {
  scaleFrom: 1,
  scaleTo: 1,
  panFrom: [0, 0],
  panTo: [0, 0],
  rotateFrom: 0,
  rotateTo: 0,
  curve: 'linear',
  blur: 0,
};

// 参考動画の実測値（ORB特徴点でカット頭→末尾のスケール変化を推定）に基づく既定値
//   通常カット: 1.05〜1.11倍のプッシュ / ドロップ直撃: 1.6倍・2.0倍
export const PRESETS: Record<MotionPreset, ResolvedMotion> = {
  // 完全静止（エンドカード・看板）。実測 1.00倍
  hold: {...base},
  // 等速プッシュ。線形グラフ。実測 1.03〜1.07倍
  drift: {...base, scaleFrom: 1.0, scaleTo: 1.06},
  // 等速プル（ズームアウト）。線形グラフ。実測 0.94〜0.96倍相当
  driftOut: {...base, scaleFrom: 1.06, scaleTo: 1.0},
  // 冒頭フック用。急減速で止まる＋強い放射ブラー。参考動画 0.0〜0.7秒
  whipIn: {...base, scaleFrom: 1.45, scaleTo: 1.0, curve: 'easeOutExpo', blur: 1.0},
  // 小さめのホイップイン（ブラー遷移から入るカットの受け側）
  settle: {...base, scaleFrom: 1.14, scaleTo: 1.0, curve: 'easeOutExpo', blur: 0.5},
  // 加速プッシュ→ブラーで抜けて次カットへ。参考動画 8.5〜9.2秒
  pushAccel: {...base, scaleFrom: 1.0, scaleTo: 1.18, curve: 'easeInExpo', blur: 1.0},
  // 加速プル（引きながらブラーで抜ける）。参考動画 9.2〜10.6秒
  pullAccel: {...base, scaleFrom: 1.16, scaleTo: 1.0, curve: 'easeInExpo', blur: 1.0},
  // ドロップ直撃の大ズーム。S字カーブ。参考動画 3.5秒（1.6倍）・15.6秒（2.0倍）
  sCurve: {...base, scaleFrom: 1.0, scaleTo: 1.6, curve: 'sCurve', blur: 0.8},
  // 大ズームから戻す（引きのS字）
  sCurveOut: {...base, scaleFrom: 1.6, scaleTo: 1.0, curve: 'sCurve', blur: 0.8},
  // 商品カット用。少し寄った状態で横にゆっくりスライド（速度グラフが山型）
  dome: {...base, scaleFrom: 1.08, scaleTo: 1.08, panFrom: [-40, 0], panTo: [40, 0], curve: 'easeInOut'},
};

export const resolveMotion = (
  motion: MotionPreset | (MotionSpec & {preset?: MotionPreset}) | undefined,
): ResolvedMotion => {
  if (!motion) return PRESETS.drift;
  if (typeof motion === 'string') return PRESETS[motion] ?? PRESETS.drift;
  const {preset, ...spec} = motion;
  const p = preset ? PRESETS[preset] ?? PRESETS.drift : base;
  const merged: ResolvedMotion = {...p, ...stripUndefined(spec)};
  // scale<1 は黒フチが出るので 1.0 に丸める（ズームアウトしたいときは 1.x→1.0 で書く）
  merged.scaleFrom = Math.max(1, merged.scaleFrom);
  merged.scaleTo = Math.max(1, merged.scaleTo);
  return merged;
};

const stripUndefined = <T extends object>(o: T): Partial<T> => {
  const out: Partial<T> = {};
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] !== undefined) out[k] = o[k];
  return out;
};

// ── イージング ─────────────────────────────────────────────────────────
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// CSS cubic-bezier と同じ定義（x=時間, y=値）。ニュートン法で x→t を解く
const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => {
  const A = (a1: number, a2: number) => 1 - 3 * a2 + 3 * a1;
  const B = (a1: number, a2: number) => 3 * a2 - 6 * a1;
  const C = (a1: number) => 3 * a1;
  const calc = (t: number, a1: number, a2: number) => ((A(a1, a2) * t + B(a1, a2)) * t + C(a1)) * t;
  const slope = (t: number, a1: number, a2: number) => 3 * A(a1, a2) * t * t + 2 * B(a1, a2) * t + C(a1);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const s = slope(t, x1, x2);
      if (Math.abs(s) < 1e-6) break;
      t -= (calc(t, x1, x2) - x) / s;
    }
    // 収束しない場合は二分法
    if (t < 0 || t > 1 || Math.abs(calc(t, x1, x2) - x) > 1e-4) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 24; i++) {
        t = (lo + hi) / 2;
        if (calc(t, x1, x2) < x) lo = t;
        else hi = t;
      }
    }
    return calc(t, y1, y2);
  };
};

const NAMED: Record<CurveName, (p: number) => number> = {
  linear: (p) => p,
  easeIn: cubicBezier(0.42, 0, 1, 1),
  easeOut: cubicBezier(0, 0, 0.58, 1),
  // AE の「イージーイーズ」（影響度33%）に相当。速度グラフが山型になる
  easeInOut: cubicBezier(0.33, 0, 0.67, 1),
  // 参考動画の「水平→急上昇」グラフ
  easeInExpo: (p) => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, 10 * p - 10)),
  // 参考動画の「急上昇→水平」グラフ
  easeOutExpo: (p) => (p >= 1 ? 1 : p <= 0 ? 0 : 1 - Math.pow(2, -10 * p)),
  // 参考動画の S字（ハンドルを長く引いた 影響度80%前後 のイージーイーズ）
  sCurve: cubicBezier(0.85, 0, 0.15, 1),
};

const bezierCache = new Map<string, (p: number) => number>();

export const getEasing = (curve: Curve | undefined): ((p: number) => number) => {
  if (!curve) return NAMED.linear;
  if (curve in NAMED) return NAMED[curve as CurveName];
  const m = /^bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)$/.exec(curve);
  if (m) {
    const key = curve;
    let fn = bezierCache.get(key);
    if (!fn) {
      fn = cubicBezier(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]));
      bezierCache.set(key, fn);
    }
    return fn;
  }
  return NAMED.linear;
};

export type MotionState = {
  scale: number;
  x: number;
  y: number;
  rotate: number;
  blurPx: number;
  eased: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// 速度→ブラー量の係数。参考動画の冒頭ホイップ（約27px相当）に合わせて調整
const BLUR_GAIN = 6;
const BLUR_MAX = 40;

// progress（0〜1）と、そのカットの実尺（秒）からフレームの変形状態を返す。
// ブラーは「イージング後の値の時間微分（速度）」に比例させる＝AEの速度グラフの高さ
export const evalMotion = (m: ResolvedMotion, progress: number, durSec: number): MotionState => {
  const p = clamp01(progress);
  const ease = getEasing(m.curve);
  const e = ease(p);
  const h = 0.01;
  const de = (ease(clamp01(p + h)) - ease(clamp01(p - h))) / (clamp01(p + h) - clamp01(p - h) || h);
  const dt = Math.max(0.05, durSec);
  const dScale = Math.abs((m.scaleTo - m.scaleFrom) * de) / dt;
  const dPan = (Math.abs((m.panTo[0] - m.panFrom[0]) * de) + Math.abs((m.panTo[1] - m.panFrom[1]) * de)) / dt / 800;
  const dRot = Math.abs((m.rotateTo - m.rotateFrom) * de) / dt / 90;
  const speed = dScale + dPan + dRot;
  const blurPx = m.blur > 0 ? Math.min(BLUR_MAX, m.blur * BLUR_GAIN * speed) : 0;
  return {
    scale: lerp(m.scaleFrom, m.scaleTo, e),
    x: lerp(m.panFrom[0], m.panTo[0], e),
    y: lerp(m.panFrom[1], m.panTo[1], e),
    rotate: lerp(m.rotateFrom, m.rotateTo, e),
    blurPx,
    eased: e,
  };
};
