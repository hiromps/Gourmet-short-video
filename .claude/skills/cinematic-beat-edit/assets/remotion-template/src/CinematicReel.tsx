import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {MotionClip} from './MotionClip';
import type {MotionPreset, MotionSpec} from './motion';
import {BadgeTelop, MainTelop, PriceTelop, TateTelop} from './telops';
import type {ThemeName} from './telops';

// ── テロップ定義（hiro-daihon / sayuri-daihon の cuts.json と互換） ──────────
export type MainTelopDef = {
  text: string;
  highlight?: string;
  highlightColor?: 'yellow' | 'red';
  orientation?: 'vertical' | 'horizontal';
};

export type PriceTelopDef = {
  text: string;
  side?: 'left' | 'right' | 'center';
};

export type SubDef = MainTelopDef & {
  startSec: number;
  endSec: number;
};

// ── モーション・遷移・音・グレード ───────────────────────────────────────
export type TransitionIn = {
  // whipBlur: 強いブラーから現れる（ホイップ遷移の受け側） / crossBlur: 軽いブラーで溶ける
  type: 'whipBlur' | 'crossBlur';
  frames?: number; // 重なりフレーム数（既定 fps×0.12 ≒ 3〜7フレーム）
};

export type Cut = {
  src: string; // public/ からの相対パス
  inSec: number; // 素材内のIN点（秒）
  outSec?: number; // beats/durSec が無いときだけ使う
  beats?: number; // 拍数で尺を指定（bpm が必要）。1拍=60/bpm 秒。参考動画は 1 か 2
  durSec?: number; // 秒で直接指定（beats より優先）
  playbackRate?: number;
  motion?: MotionPreset | (MotionSpec & {preset?: MotionPreset});
  transitionIn?: TransitionIn;
  volume?: number; // 素材音の音量（0〜1）。sourceAudio=false のとき無視
  // 以下は姉妹スキルと同じテロップ指定
  main?: MainTelopDef;
  price?: PriceTelopDef;
  badge?: string;
  subs?: SubDef[];
  note?: string; // カット表のメモ（描画には使わない）
};

export type GradeDef = {
  preset?: 'warm' | 'clean' | 'cool' | 'none';
  vignette?: number; // 0〜1。参考動画は 0.35 前後
  grain?: number; // 0〜1。0で無効（レンダー負荷が上がるので必要なときだけ）
};

export type MusicDef = {
  src: string; // public/ からの相対パス（例 "music/track.mp3"）
  startSec?: number; // 曲の何秒目から使うか（ドロップ位置合わせ用）
  // 数値なら一定音量。配列なら「秒→音量」のキーフレーム（線形補間）。
  // 参考動画の「ドロップ前の無音」は [{sec:14.0,vol:1},{sec:14.15,vol:0},{sec:16.4,vol:0},{sec:16.5,vol:1}] のように書く
  volume?: number | {sec: number; vol: number}[];
  fadeOutSec?: number; // 末尾フェードアウト秒数
};

export type ReelData = {
  fps: number;
  bpm?: number; // 拍で尺を指定する場合に必須（scripts/beat_grid.py で計測）
  theme?: ThemeName;
  tate?: {text: string; outlineColor: string};
  music?: MusicDef;
  sourceAudio?: boolean; // 素材の環境音を使うか（既定 true。参考動画のような「音楽のみ」なら false）
  grade?: GradeDef;
  cuts: Cut[];
};

// ── 尺の計算（拍で量子化） ──────────────────────────────────────────────
export const cutSeconds = (c: Cut, data: ReelData): number => {
  if (c.durSec !== undefined) return c.durSec;
  if (c.beats !== undefined) {
    if (!data.bpm) throw new Error(`cut "${c.src}" は beats 指定ですが bpm が未設定です`);
    return (c.beats * 60) / data.bpm;
  }
  if (c.outSec !== undefined) return (c.outSec - c.inSec) / (c.playbackRate ?? 1);
  throw new Error(`cut "${c.src}" に beats / durSec / outSec のいずれも無い`);
};

export const cutFrames = (c: Cut, data: ReelData): number => Math.max(1, Math.round(cutSeconds(c, data) * data.fps));

export const transitionFrames = (c: Cut, fps: number): number =>
  c.transitionIn ? Math.max(1, c.transitionIn.frames ?? Math.round(fps * 0.12)) : 0;

// 遷移はカット同士を重ねるだけで総尺は変えない（拍グリッドを守る）
export const calcTotalFrames = (data: ReelData): number => data.cuts.reduce((sum, c) => sum + cutFrames(c, data), 0);

// ── 音量キーフレーム ───────────────────────────────────────────────────
const musicVolumeAt = (music: MusicDef, sec: number, totalSec: number): number => {
  let v = 1;
  const vol = music.volume;
  if (typeof vol === 'number') v = vol;
  else if (Array.isArray(vol) && vol.length > 0) {
    const kf = [...vol].sort((a, b) => a.sec - b.sec);
    if (sec <= kf[0].sec) v = kf[0].vol;
    else if (sec >= kf[kf.length - 1].sec) v = kf[kf.length - 1].vol;
    else {
      for (let i = 0; i < kf.length - 1; i++) {
        const a = kf[i];
        const b = kf[i + 1];
        if (sec >= a.sec && sec <= b.sec) {
          const t = b.sec === a.sec ? 1 : (sec - a.sec) / (b.sec - a.sec);
          v = a.vol + (b.vol - a.vol) * t;
          break;
        }
      }
    }
  }
  if (music.fadeOutSec && music.fadeOutSec > 0) {
    const rem = totalSec - sec;
    if (rem < music.fadeOutSec) v *= Math.max(0, rem / music.fadeOutSec);
  }
  return Math.min(1, Math.max(0, v));
};

// ── グレード用オーバーレイ（ビネット・グレイン） ──────────────────────────
const Vignette: React.FC<{amount: number}> = ({amount}) => (
  <AbsoluteFill
    style={{
      pointerEvents: 'none',
      background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,${(0.6 * amount).toFixed(3)}) 100%)`,
    }}
  />
);

const Grain: React.FC<{amount: number}> = ({amount}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{pointerEvents: 'none', opacity: 0.16 * amount, mixBlendMode: 'overlay'}}>
      <svg width="100%" height="100%">
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={frame % 1000} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

// ── 本体 ─────────────────────────────────────────────────────────────
export const CinematicReel: React.FC<ReelData> = (data) => {
  const theme = data.theme ?? 'stylish';
  const grade: GradeDef = {preset: 'warm', vignette: 0.35, grain: 0, ...(data.grade ?? {})};
  const sourceAudio = data.sourceAudio ?? true;
  const total = calcTotalFrames(data);
  const totalSec = total / data.fps;

  // 各カットの開始フレーム（拍グリッド）
  const durs = data.cuts.map((c) => cutFrames(c, data));
  const starts: number[] = [];
  durs.reduce((acc, d) => {
    starts.push(acc);
    return acc + d;
  }, 0);

  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {data.cuts.map((cut, i) => {
        const dur = durs[i];
        const next = data.cuts[i + 1];
        // 次カットがブラー遷移で入る場合、このカットを下敷きとして延長する
        const extend = next ? transitionFrames(next, data.fps) : 0;
        return (
          <Sequence
            key={i}
            from={starts[i]}
            durationInFrames={dur + extend}
            name={`cut${String(i + 1).padStart(2, '0')}${cut.note ? ' ' + cut.note : ''}`}
          >
            <MotionClip cut={cut} fps={data.fps} durFrames={dur} grade={grade} sourceAudio={sourceAudio} />
            {/* テロップは延長分には出さない（本来の尺だけ） */}
            <Sequence from={0} durationInFrames={dur} name="telops">
              {cut.main && !cut.subs ? <MainTelop theme={theme} {...cut.main} hasPrice={!!cut.price} /> : null}
              {cut.subs?.map((s, j) => {
                const rate = cut.playbackRate ?? 1;
                const subFrom = Math.max(0, Math.round(((s.startSec - cut.inSec) / rate) * data.fps));
                const subDur = Math.max(1, Math.round(((s.endSec - s.startSec) / rate) * data.fps));
                const {startSec, endSec, ...telop} = s;
                return (
                  <Sequence key={`sub${j}`} from={subFrom} durationInFrames={subDur} name={`sub${j + 1}`}>
                    <MainTelop theme={theme} {...telop} />
                  </Sequence>
                );
              })}
              {cut.price ? <PriceTelop theme={theme} {...cut.price} /> : null}
              {cut.badge ? <BadgeTelop theme={theme} text={cut.badge} /> : null}
            </Sequence>
          </Sequence>
        );
      })}

      {grade.vignette ? <Vignette amount={grade.vignette} /> : null}
      {grade.grain ? <Grain amount={grade.grain} /> : null}
      {data.tate ? <TateTelop theme={theme} text={data.tate.text} outlineColor={data.tate.outlineColor} /> : null}

      {data.music ? (
        <Audio
          src={staticFile(data.music.src)}
          startFrom={Math.round((data.music.startSec ?? 0) * data.fps)}
          volume={(f) => musicVolumeAt(data.music!, f / data.fps, totalSec)}
        />
      ) : null}
    </AbsoluteFill>
  );
};
