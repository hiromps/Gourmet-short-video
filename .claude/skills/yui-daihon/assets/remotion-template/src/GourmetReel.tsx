import React from 'react';
import {AbsoluteFill, OffthreadVideo, Sequence, staticFile} from 'remotion';
import {BadgeTelop, MainTelop, PriceTelop, TateTelop} from './telops';
import type {ThemeName} from './telops';

export type MainTelopDef = {
  text: string;
  highlight?: string;
  highlightColor?: 'yellow' | 'red';
  // vertical(既定)=縦書き・画面中央 / horizontal=横書き・上部（人物・会話シーン用）
  // 下部配置は存在しない（禁止仕様）
  orientation?: 'vertical' | 'horizontal';
  // 話者色分け（VLOG風のセリフ字幕）。指定なし=白（ナレーション/説明テロップ）
  // male=青 / female=ピンク。実際のセリフ字幕(subs)にのみ付ける
  speaker?: 'male' | 'female';
};

export type PriceTelopDef = {
  text: string;
  side?: 'left' | 'right' | 'center';
};

// 会話クリップ用の発話同期字幕。startSec/endSecは素材内の絶対秒（inSecと同じ時間軸）
export type SubDef = MainTelopDef & {
  startSec: number;
  endSec: number;
};

export type Cut = {
  src: string; // public/ からの相対パス（例: "uploads/kouraku/IMG_0001.mp4"）
  inSec: number;
  outSec: number;
  playbackRate?: number; // 会話クリップでは使わない（声のピッチが変わる）
  main?: MainTelopDef;
  price?: PriceTelopDef;
  badge?: string; // ランキング・まとめ型用（例: "第3位", "①幸楽"）。カット頭にポップイン
  subs?: SubDef[]; // 会話クリップ専用。mainと併用しない
};

export type ReelData = {
  fps: number;
  theme?: ThemeName; // pop(既定) | bold | human | stylish
  // 店名・エリアの常駐縦書きテロップ。基本は入れない（省略時は非表示）。
  // エリア訴求は冒頭フックのテロップとキャプション1行目で行う
  tate?: {text: string; outlineColor: string};
  cuts: Cut[];
};

// カット尺（フレーム数）。倍速時は実時間が縮む
export const cutFrames = (c: Cut, fps: number): number =>
  Math.max(1, Math.round(((c.outSec - c.inSec) / (c.playbackRate ?? 1)) * fps));

export const calcTotalFrames = (data: ReelData): number =>
  data.cuts.reduce((sum, c) => sum + cutFrames(c, data.fps), 0);

export const GourmetReel: React.FC<ReelData> = (data) => {
  const theme = data.theme ?? 'pop';
  let from = 0;

  return (
    <AbsoluteFill style={{backgroundColor: 'black'}}>
      {data.cuts.map((cut, i) => {
        const dur = cutFrames(cut, data.fps);
        const el = (
          <Sequence key={i} from={from} durationInFrames={dur} name={`cut${String(i + 1).padStart(2, '0')}`}>
            <OffthreadVideo
              src={staticFile(cut.src)}
              startFrom={Math.round(cut.inSec * data.fps)}
              playbackRate={cut.playbackRate ?? 1}
              style={{width: '100%', height: '100%', objectFit: 'cover'}}
            />
            {cut.main && !cut.subs ? <MainTelop theme={theme} {...cut.main} /> : null}
            {/* 会話クリップ：発話に同期して字幕を切り替える（絶対秒→カット内フレームに変換） */}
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
        );
        from += dur;
        return el;
      })}
      {/* 常駐縦書きテロップは tate 指定時のみ（基本は入れない） */}
      {data.tate ? <TateTelop theme={theme} text={data.tate.text} outlineColor={data.tate.outlineColor} /> : null}
    </AbsoluteFill>
  );
};
