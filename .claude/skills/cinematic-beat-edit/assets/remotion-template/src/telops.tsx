import React from 'react';
import {AbsoluteFill, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {MainTelopDef, PriceTelopDef} from './CinematicReel';

// ── フォント：Noto Serif JP Bold（セリフ体太字）を public/fonts から読み込む ─────
// hiro型はまひろ型のフォントだけを差し替えた派生。ネット不要のローカルTTF。
// ライセンス：SIL OFL 1.1・商用可（public/fonts/OFL_license.txt）。
const SERIF_FAMILY = 'Noto Serif JP';
const serifHandle = delayRender('load-noto-serif-jp-bold');
try {
  const face = new FontFace(SERIF_FAMILY, `url(${staticFile('fonts/NotoSerifJP-Bold.ttf')}) format('truetype')`, {weight: '700'});
  face
    .load()
    .then((f) => {
      (document as any).fonts.add(f);
      continueRender(serifHandle);
    })
    .catch(() => continueRender(serifHandle)); // 読み込み失敗時はフォールバックで続行
} catch {
  continueRender(serifHandle);
}

const jpFallback = ', "Yu Mincho", "BIZ UDMincho Medium", "MS Mincho", serif';
const fontStack = `"${SERIF_FAMILY}"${jpFallback}`;

// ── ビジュアルテーマ（telop-style.md のテーマ表と対応） ─────────────
export type ThemeName = 'pop' | 'bold' | 'human' | 'stylish';

type Theme = {
  fontFamily: string;
  fontWeight: number;
  highlight: string; // "yellow"指定時の実色（味・価格・驚き）
  accent: string; // "red"指定時の実色（警告系）＋バッジ色
  priceColor: string;
  strokeColor: string; // メイン・価格の袋文字フチ色
};

// フォントは全テーマ共通（Noto Serif JP Bold）。テーマの違いは配色のみ
const THEMES: Record<ThemeName, Theme> = {
  // まひろ基本形
  pop: {
    fontFamily: fontStack,
    fontWeight: 700,
    highlight: '#FFEA00',
    accent: '#FF2D2D',
    priceColor: '#FFEA00',
    strokeColor: '#000',
  },
  // ランキング・デカ盛り・検証
  bold: {
    fontFamily: fontStack,
    fontWeight: 700,
    highlight: '#FFE600',
    accent: '#FF2D2D',
    priceColor: '#FFE600',
    strokeColor: '#000',
  },
  // 人情ストーリー・老舗。あたたかい配色
  human: {
    fontFamily: fontStack,
    fontWeight: 700,
    highlight: '#FFD966',
    accent: '#E8613C',
    priceColor: '#FFD966',
    strokeColor: '#4A2E1E',
  },
  // デート・カフェ・高級系。金の上品な配色
  stylish: {
    fontFamily: fontStack,
    fontWeight: 700,
    highlight: '#E6C86E',
    accent: '#C0392B',
    priceColor: '#E6C86E',
    strokeColor: '#1A1A1A',
  },
};

// ── レイアウト定数（テーマ非依存。IGセーフゾーン設計） ──────────────
const LAYOUT = {
  mainFontSize: 80,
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

// 16進カラー → rgba（ぼかしフチの半透明化に使う）
const hexToRgba = (hex: string, alpha: number): string => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};

// ぼかしフチ（2026-08-12改訂：よりぼかしを強め、透明度を下げて柔らかく）。
// 細い半透明ストローク＋広めの黒ぼかし（多層グロー）で文字を背景から浮かせる。
// width はフチ幅指定を受け、細フチ幅とぼかし半径に換算する。
const outlined = (width: number, color: string): React.CSSProperties => {
  const stroke = Math.max(2, Math.round(width * 0.3)); // 例: 14px指定 → 4pxの細フチ
  return {
    color: '#fff',
    WebkitTextStroke: `${stroke}px ${hexToRgba(color, 0.4)}`,
    paintOrder: 'stroke fill',
    textShadow: [
      `0 0 ${Math.round(width * 0.9)}px ${hexToRgba(color, 0.7)}`, // 輪郭直近のぼかし（広め・やや薄め）
      `0 0 ${Math.round(width * 2.0)}px ${hexToRgba(color, 0.35)}`, // 外側に広がる淡いグロー
      `0 ${Math.round(width * 0.4)}px ${Math.round(width * 1.1)}px rgba(0,0,0,0.3)`, // 下方向の柔らかい影
    ].join(', '),
  };
};

// ── 層2: メインテロップ（カット同期） ─────────────────────────────
// 基本は縦書き・画面中央（映像との被りは許容）。下部配置は禁止。
// 人物・会話シーンのみ orientation: "horizontal" で上部横書きにできる。
export const MainTelop: React.FC<MainTelopDef & {theme: ThemeName; hasPrice?: boolean}> = ({
  text,
  orientation = 'vertical',
  theme,
  hasPrice = false,
}) => {
  const t = THEMES[theme];
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  // 約0.13秒でフェードイン（fps非依存。60fps素材でも同じ体感速度になる）
  const enter = spring({frame, fps, config: {damping: 200}, durationInFrames: Math.max(2, Math.round(fps * 0.13))});
  const slide = interpolate(enter, [0, 1], [12, 0]);

  const vertical = orientation !== 'horizontal';
  // 長文の安全弁：縦は高さ1300px・横は幅900pxに収まるよう自動縮小
  // （2026-08-12にセーフゾーン余白を広げるため1400/980から縮小。
  // 原則は台本側で13文字以内に収める）
  const fontSize = Math.min(LAYOUT.mainFontSize, Math.floor((vertical ? 1300 : 900) / Math.max(1, text.length)));

  // 2026-08-12：キーワード色分けを廃止（ユーザー指示「色を使わずに」）。
  // highlight/highlightColorはcuts.jsonの互換のため型としては残るが、描画では使わない。
  const content = text;

  const textStyle: React.CSSProperties = {
    fontFamily: t.fontFamily,
    fontWeight: t.fontWeight,
    fontSize,
    whiteSpace: 'nowrap',
    opacity: enter,
    ...outlined(LAYOUT.mainStrokeWidth, t.strokeColor),
  };

  if (vertical) {
    // price併記時はprice(top:220〜350px想定)と被らないよう最小限だけ下へ逃がす
    // （2026-08-13にユーザー指摘「下すぎる」で、コンテナごと下にずらす方式から
    // テキストへの小さいmarginTopに変更。中心のズレをtopInset/2からmarginTop/2に縮小）
    const priceNudge = hasPrice ? 80 : 0;
    return (
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
        <div
          style={{
            ...textStyle,
            writingMode: 'vertical-rl',
            // 数字・英字も1文字ずつ正立で縦に積む（「120分」が横倒しにならない）
            textOrientation: 'upright',
            letterSpacing: '0.06em',
            marginTop: priceNudge,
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
