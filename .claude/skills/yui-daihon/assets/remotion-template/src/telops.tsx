import React from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {MainTelopDef, PriceTelopDef} from './GourmetReel';

// ── フォント：しねきゃぷしょん（cinecaption）を public/fonts から読み込む ─────
// Yui型のテロップは全て「しねきゃぷしょん・白文字・ストロークなし・横書き・中央」。
// ファミリー名はttf内部の "cinecaption"（"しねきゃぷしょん"ではない）。
// ライセンス：商用可・再配布可・中身の改変のみ禁止（public/fonts/cinecaption_license.txt）。
const CINE_FAMILY = 'cinecaption';
const cineHandle = delayRender('load-cinecaption');
try {
  const face = new FontFace(CINE_FAMILY, `url(${staticFile('fonts/cinecaption226.ttf')}) format('truetype')`);
  face
    .load()
    .then((f) => {
      (document as any).fonts.add(f);
      continueRender(cineHandle);
    })
    .catch(() => continueRender(cineHandle)); // 読み込み失敗時はフォールバックで続行
} catch {
  continueRender(cineHandle);
}

// フォント読み込み失敗時のフォールバック連鎖（映画字幕風→丸め→明朝）
const cineStack = `"${CINE_FAMILY}", "Yu Gothic", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif`;

// ── ビジュアルテーマ（type互換のため残置。Yui新スタイルは配色に依存しない） ──
export type ThemeName = 'pop' | 'bold' | 'human' | 'stylish' | 'yui';

// Yui型テロップの共通ビジュアル定数（ここだけ触ればデザイン調整できる）
const YUI = {
  color: '#ffffff', // 白文字（ナレーション/説明テロップ）
  speakerMale: '#4FA3FF', // 男性のセリフ字幕＝青（VLOG風）
  speakerFemale: '#FF7EB5', // 女性のセリフ字幕＝ピンク（VLOG風）
  fontSize: 46, // 女性らしく小さめ（1080幅基準）
  maxTextWidth: 940, // 長文時の自動縮小の基準幅
  letterSpacing: '0.02em',
  lineHeight: 1.35,
  // ストロークも影も使わない（'none'）。明るい背景で白文字が背景に溶け込むのは
  // 意図した演出（ユーザーの戦略）。可読性より世界観を優先する
  softShadow: 'none',
  priceFontSize: 66, // 価格は少しだけ大きく（それでも白・しねきゃぷしょん・中央）
} as const;

// 話者による文字色（VLOG風のセリフ字幕）。指定なし=白（ナレーション/説明）
const speakerColor = (speaker?: 'male' | 'female'): string =>
  speaker === 'male' ? YUI.speakerMale : speaker === 'female' ? YUI.speakerFemale : YUI.color;

// ── 層2: メインテロップ（Yui＝横書き・ストロークなし・画面中央・中央寄せ） ──
// orientation指定は無視して常に横書き中央（Yui型は縦書きを使わない）。
// 色：speaker未指定=白（ナレーション/説明）／male=青・female=ピンク（VLOG風セリフ字幕）。
export const MainTelop: React.FC<MainTelopDef & {theme: ThemeName}> = ({text, speaker, theme: _theme}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // 約0.13秒でふわっとフェードイン（fps非依存）
  const enter = spring({frame, fps, config: {damping: 200}, durationInFrames: Math.max(2, Math.round(fps * 0.13))});
  const rise = interpolate(enter, [0, 1], [10, 0]);

  // 長文の安全弁：既定46px、はみ出す場合のみ自動縮小（原則は台本側で短く）
  const fontSize = Math.min(YUI.fontSize, Math.floor(YUI.maxTextWidth / Math.max(1, text.length / YUI.lineHeight)));

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
      <div
        style={{
          maxWidth: YUI.maxTextWidth,
          fontFamily: cineStack,
          fontWeight: 400, // しねきゃぷしょんはレギュラー1ウェイト
          fontSize,
          color: speakerColor(speaker),
          textAlign: 'center', // 中央寄せ
          letterSpacing: YUI.letterSpacing,
          lineHeight: YUI.lineHeight,
          whiteSpace: 'pre-wrap',
          textShadow: YUI.softShadow,
          opacity: enter,
          transform: `translateY(${rise}px)`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

// ── 層3: 価格テロップ（Yui＝白・しねきゃぷしょん・中央。ストロークなし） ─────
export const PriceTelop: React.FC<PriceTelopDef & {theme: ThemeName}> = ({text, theme: _theme}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame, fps, config: {damping: 14, stiffness: 200}});
  const scale = interpolate(pop, [0, 1], [0.7, 1]);

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
      <div
        style={{
          marginTop: 120, // メインの少し下に重ねて中央付近に配置
          fontFamily: cineStack,
          fontWeight: 400,
          fontSize: YUI.priceFontSize,
          color: YUI.color,
          textAlign: 'center',
          letterSpacing: YUI.letterSpacing,
          whiteSpace: 'nowrap',
          textShadow: YUI.softShadow,
          transform: `scale(${scale})`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

// ── バッジ・縦書きテロップ：Yui型では使用しない（横書きのみ）。 ──────────────
// GourmetReel.tsx が import するため、型互換のスタブとして残す（描画されても白・中央）。
export const BadgeTelop: React.FC<{text: string; theme: ThemeName}> = ({text}) => (
  <div
    style={{
      position: 'absolute',
      top: 180,
      left: 0,
      right: 0,
      textAlign: 'center',
      fontFamily: cineStack,
      fontWeight: 400,
      fontSize: YUI.priceFontSize,
      color: YUI.color,
      textShadow: YUI.softShadow,
    }}
  >
    {text}
  </div>
);

export const TateTelop: React.FC<{text: string; outlineColor: string; theme: ThemeName}> = ({text}) => (
  // Yui型は縦書きを使わない。指定された場合も横書き中央上部で白表示にフォールバック。
  <div
    style={{
      position: 'absolute',
      top: 120,
      left: 0,
      right: 0,
      textAlign: 'center',
      fontFamily: cineStack,
      fontWeight: 400,
      fontSize: 40,
      color: YUI.color,
      letterSpacing: YUI.letterSpacing,
      textShadow: YUI.softShadow,
    }}
  >
    {text}
  </div>
);
