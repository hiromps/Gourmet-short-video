import React from 'react';
import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {loadFont as loadZenOld} from '@remotion/google-fonts/ZenOldMincho';
import type {MainTelopDef, PriceTelopDef} from './GourmetReel';

// Google Fontsのロードに失敗しても font-family のフォールバックで続行する
const tryLoad = (fn: () => {fontFamily: string}, fallback: string): string => {
  try {
    return fn().fontFamily;
  } catch {
    return fallback; // ネット遮断環境：システムフォントにフォールバック
  }
};

// 全テロップ共通フォント：Zen Old Mincho Black
// （凸版文久見出し明朝EBの代替として採用。テーマは配色のみ切替）
const BASE_FONT = tryLoad(
  () => loadZenOld('normal', {weights: ['900'], subsets: ['japanese', 'latin']}),
  'Zen Old Mincho',
);

const jpFallback = ', "Yu Mincho", "BIZ UDMincho Medium", "MS Mincho", serif';
const fontStack = `"${BASE_FONT}"${jpFallback}`;

// ── ビジュアルテーマ（telop-style.md のテーマ表と対応） ─────────────
export type ThemeName = 'pop' | 'bold' | 'human' | 'stylish' | 'yui';

type Theme = {
  fontFamily: string;
  fontWeight: number;
  highlight: string; // "yellow"指定時の実色（味・価格・驚き）
  accent: string; // "red"指定時の実色（警告系）＋バッジ色
  priceColor: string;
  strokeColor: string; // メイン・価格の袋文字フチ色
};

// フォントは全テーマ共通（Zen Old Mincho Black）。テーマの違いは配色のみ
const THEMES: Record<ThemeName, Theme> = {
  // まひろ基本形
  pop: {
    fontFamily: fontStack,
    fontWeight: 900,
    highlight: '#FFEA00',
    accent: '#FF2D2D',
    priceColor: '#FFEA00',
    strokeColor: '#000',
  },
  // ランキング・デカ盛り・検証
  bold: {
    fontFamily: fontStack,
    fontWeight: 900,
    highlight: '#FFE600',
    accent: '#FF2D2D',
    priceColor: '#FFE600',
    strokeColor: '#000',
  },
  // 人情ストーリー・老舗。あたたかい配色
  human: {
    fontFamily: fontStack,
    fontWeight: 900,
    highlight: '#FFD966',
    accent: '#E8613C',
    priceColor: '#FFD966',
    strokeColor: '#4A2E1E',
  },
  // デート・カフェ・高級系。金の上品な配色
  stylish: {
    fontFamily: fontStack,
    fontWeight: 900,
    highlight: '#E6C86E',
    accent: '#C0392B',
    priceColor: '#E6C86E',
    strokeColor: '#1A1A1A',
  },
  // Yui（@iam_yui_o0）基本形。コンセプトカフェ・映え系。白×ピンクの柔らかい配色
  yui: {
    fontFamily: fontStack,
    fontWeight: 900,
    highlight: '#FF8FB1',
    accent: '#FF5D8F',
    priceColor: '#FFB6C8',
    strokeColor: '#4A2E33',
  },
};

// ── レイアウト定数（テーマ非依存。IGセーフゾーン設計） ──────────────
const LAYOUT = {
  mainFontSize: 72,
  mainTopHorizontal: 300, // 横書き時の上端（IG UIの上部15%セーフゾーンの直下）
  mainStrokeWidth: 14,
  priceFontSize: 110,
  priceTop: 220,
  priceStrokeWidth: 16,
  tateFontSize: 64,
  tateTop: 120,
  tateRight: 40,
  badgeFontSize: 96,
  badgeTop: 200,
  badgeLeft: 50,
} as const;

// 袋文字（外側フチ）。paint-order でフチが文字を侵食しないようにする
const outlined = (width: number, color: string): React.CSSProperties => ({
  color: '#fff',
  WebkitTextStroke: `${width}px ${color}`,
  paintOrder: 'stroke fill',
  textShadow: '0 5px 10px rgba(0,0,0,0.55)',
});

// ── 層2: メインテロップ（カット同期） ─────────────────────────────
// 基本は縦書き・画面中央（映像との被りは許容）。下部配置は禁止。
// 人物・会話シーンのみ orientation: "horizontal" で上部横書きにできる。
export const MainTelop: React.FC<MainTelopDef & {theme: ThemeName}> = ({
  text,
  highlight,
  highlightColor = 'yellow',
  orientation = 'vertical',
  theme,
}) => {
  const t = THEMES[theme];
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // 約0.13秒でフェードイン（fps非依存。60fps素材でも同じ体感速度になる）
  const enter = spring({frame, fps, config: {damping: 200}, durationInFrames: Math.max(2, Math.round(fps * 0.13))});
  const slide = interpolate(enter, [0, 1], [12, 0]);

  const vertical = orientation !== 'horizontal';
  // 長文の安全弁：縦は高さ1400px・横は幅980pxに収まるよう自動縮小
  // （原則は台本側で13文字以内に収める）
  const fontSize = Math.min(LAYOUT.mainFontSize, Math.floor((vertical ? 1400 : 980) / Math.max(1, text.length)));

  const hlColor = highlightColor === 'red' ? t.accent : t.highlight;
  const parts =
    highlight && text.includes(highlight)
      ? [text.slice(0, text.indexOf(highlight)), highlight, text.slice(text.indexOf(highlight) + highlight.length)]
      : [text];

  const content =
    parts.length === 3 ? (
      <>
        {parts[0]}
        <span style={{color: hlColor}}>{parts[1]}</span>
        {parts[2]}
      </>
    ) : (
      text
    );

  const textStyle: React.CSSProperties = {
    fontFamily: t.fontFamily,
    fontWeight: t.fontWeight,
    fontSize,
    whiteSpace: 'nowrap',
    opacity: enter,
    ...outlined(LAYOUT.mainStrokeWidth, t.strokeColor),
  };

  if (vertical) {
    return (
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div
          style={{
            ...textStyle,
            writingMode: 'vertical-rl',
            // 数字・英字も1文字ずつ正立で縦に積む（「120分」が横倒しにならない）
            textOrientation: 'upright',
            letterSpacing: '0.06em',
            transform: `translateX(${slide}px)`,
          }}
        >
          {content}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{justifyContent: 'flex-start', alignItems: 'center'}}>
      <div
        style={{
          ...textStyle,
          marginTop: LAYOUT.mainTopHorizontal,
          transform: `translateY(${slide}px)`,
        }}
      >
        {content}
      </div>
    </AbsoluteFill>
  );
};

// ── 層3: 価格テロップ（springポップイン・中央上部が標準） ───────────
export const PriceTelop: React.FC<PriceTelopDef & {theme: ThemeName}> = ({text, side = 'center', theme}) => {
  const t = THEMES[theme];
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // オーバーシュート付きポップイン（約5フレーム）
  const pop = spring({frame, fps, config: {damping: 12, stiffness: 200}});
  const scale = interpolate(pop, [0, 1], [0.6, 1]);

  const align: React.CSSProperties =
    side === 'left'
      ? {alignItems: 'flex-start', paddingLeft: 60}
      : side === 'center'
        ? {alignItems: 'center'}
        : {alignItems: 'flex-end', paddingRight: 60};

  return (
    <AbsoluteFill style={{justifyContent: 'flex-start', ...align}}>
      <div
        style={{
          marginTop: LAYOUT.priceTop,
          fontFamily: t.fontFamily,
          fontWeight: t.fontWeight,
          fontSize: LAYOUT.priceFontSize,
          whiteSpace: 'nowrap',
          transform: `scale(${scale})`,
          ...outlined(LAYOUT.priceStrokeWidth, t.strokeColor),
          color: t.priceColor,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

// ── バッジテロップ（ランキング順位・まとめ型の店名。左上に傾けて表示） ──
export const BadgeTelop: React.FC<{text: string; theme: ThemeName}> = ({text, theme}) => {
  const t = THEMES[theme];
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const pop = spring({frame, fps, config: {damping: 11, stiffness: 180}});
  const scale = interpolate(pop, [0, 1], [0.5, 1]);

  return (
    <div
      style={{
        position: 'absolute',
        top: LAYOUT.badgeTop,
        left: LAYOUT.badgeLeft,
        fontFamily: t.fontFamily,
        fontWeight: t.fontWeight,
        fontSize: LAYOUT.badgeFontSize,
        whiteSpace: 'nowrap',
        transform: `rotate(-6deg) scale(${scale})`,
        transformOrigin: 'left center',
        ...outlined(LAYOUT.priceStrokeWidth, t.strokeColor),
        color: t.accent,
      }}
    >
      {text}
    </div>
  );
};

// ── 層1: 縦書きテロップ（エリア・店名。右上に全編常駐） ─────────────
export const TateTelop: React.FC<{text: string; outlineColor: string; theme: ThemeName}> = ({
  text,
  outlineColor,
  theme,
}) => {
  const t = THEMES[theme];
  return (
    <div
      style={{
        position: 'absolute',
        top: LAYOUT.tateTop,
        right: LAYOUT.tateRight,
        writingMode: 'vertical-rl',
        fontFamily: t.fontFamily,
        fontWeight: t.fontWeight,
        fontSize: LAYOUT.tateFontSize,
        letterSpacing: '0.08em',
        ...outlined(12, outlineColor),
      }}
    >
      {text}
    </div>
  );
};
