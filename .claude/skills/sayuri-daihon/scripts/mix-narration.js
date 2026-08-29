#!/usr/bin/env node
/**
 * Remotion 出力動画に AI ナレーションを合成する。
 *
 *   node mix-narration.js <narration.json> <ナレーションwavのディレクトリ> <入力mp4> <出力mp4>
 *
 * 例:
 *   node .claude/skills/sayuri-daihon/scripts/mix-narration.js \
 *     work/raffinato-reel/narration.json \
 *     work/raffinato-reel/narration \
 *     outputs/ラッフィナート_reel.mp4 \
 *     outputs/ラッフィナート_reel_ナレーション付き.mp4
 *
 * 仕様（references/narration-tts.md §4 と対応。2026-08-27に既知の罠を修正）:
 *   - 映像は -c:v copy（無劣化）。音声のみ差し替える
 *   - 元素材の環境音は volume=0.22（約-13dB）に絞って質感として残す
 *   - 各セグメントを個別に2パスloudnormで正規化（TP目標は-6.0。Holiday Twistは
 *     ブロックによって生成音声のピークが高く、最終ミックスをまとめて-1.0dBTPで
 *     loudnormすると動的圧縮モードに落ちて環境音の谷まで持ち上がる罠がある。
 *     個別ブロックをTP-6.0で正規化しピークに余裕を持たせることで回避する）
 *   - 正規化済みセグメントを narration.json の at 秒に adelay で配置し、
 *     環境音と amix（normalize=0）で中間ミックスを作る
 *   - 中間ミックスには loudnorm をかけず、1パスで input_i だけ計測し、
 *     `volume=(-14 - input_i)dB` の固定線形ゲインを1回だけ適用して確定する
 *     （dynamic/linear判定を経由しないため区間ごとの相対音量差が保たれる）
 *   - 完成後にフレーム数・ラウドネス・区間音量を自動検証する
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const [specPath, narrDir, srcVideo, dstVideo] = process.argv.slice(2);
if (!specPath || !narrDir || !srcVideo || !dstVideo) {
  console.error('使い方: node mix-narration.js <narration.json> <wavディレクトリ> <入力mp4> <出力mp4>');
  process.exit(1);
}

const AMBIENT_GAIN = 0.22; // 元音声のダッキング量
const TARGET_LUFS = -14;   // SNS標準
const BLOCK_TARGET_TP = -6.0; // 個別ブロック正規化のTP目標（ピークに余裕を持たせる）

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const segs = spec.segments;
if (!segs || !segs.length) { console.error('segments が空です'); process.exit(1); }

const q = (p) => `"${path.resolve(p).replace(/\\/g, '/')}"`;
// 実行シェルはOSに合わせる（Windows=cmd.exe / mac・Linux=sh）
const run = (cmd) => execSync(cmd, { shell: process.platform === 'win32' ? 'cmd.exe' : '/bin/sh', maxBuffer: 1 << 26 }).toString();
const capture = (cmd) => {
  try { return run(cmd + ' 2>&1'); } catch (e) { return (e.stdout || '') + (e.stderr || ''); }
};

const normDir = path.join(narrDir, 'normalized');
fs.mkdirSync(normDir, { recursive: true });

// ---- Step 1: 各セグメントを個別に2パスloudnormで正規化（TP-6.0） ----
console.log('■ Step 1: セグメント個別正規化（I=-14 / TP=-6.0）');
const normPaths = [];
for (const s of segs) {
  const src = path.join(narrDir, s.id + '.wav');
  const dst = path.join(normDir, s.id + '.wav');
  const p1log = capture(`ffmpeg -hide_banner -nostats -y -i ${q(src)} -af loudnorm=I=${TARGET_LUFS}:TP=${BLOCK_TARGET_TP}:LRA=11:print_format=json -f null -`);
  const jm = p1log.match(/\{[^{}]*"input_i"[\s\S]*?\}/);
  if (!jm) { console.error(`  ${s.id}: loudnorm測定値を取得できませんでした:\n` + p1log.slice(-1000)); process.exit(1); }
  const m = JSON.parse(jm[0]);
  const ln = `loudnorm=I=${TARGET_LUFS}:TP=${BLOCK_TARGET_TP}:LRA=11` +
    `:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}` +
    `:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  run(`ffmpeg -hide_banner -loglevel error -y -i ${q(src)} -af ${ln},aresample=48000:resampler=soxr -ar 48000 ${q(dst)}`);
  console.log(`  ${s.id}: input_i=${m.input_i} input_tp=${m.input_tp} → 正規化済み`);
  normPaths.push(dst);
}

// ---- Step 2: 環境音 + 正規化済みセグメントを中間ミックスへ（loudnormなし） ----
console.log('■ Step 2: 中間ミックス作成（loudnormなし）');
const inputs = [`-i ${q(srcVideo)}`, ...normPaths.map((p) => `-i ${q(p)}`)].join(' ');
const chains = [
  `[0:a]volume=${AMBIENT_GAIN},aresample=48000:resampler=soxr[amb]`,
  ...segs.map((s, i) => {
    const ms = Math.round(s.at * 1000);
    return `[${i + 1}:a]aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${ms}|${ms}[n${i + 1}]`;
  }),
  `[amb]${segs.map((_, i) => `[n${i + 1}]`).join('')}` +
    `amix=inputs=${segs.length + 1}:duration=first:normalize=0[mix]`,
];
const intermediateWav = path.join(narrDir, '_intermediate_mix.wav');
run(`ffmpeg -hide_banner -loglevel error -y ${inputs} -filter_complex "${chains.join(';')}" -map "[mix]" ${q(intermediateWav)}`);

// ---- Step 3: 中間ミックスの統合ラウドネスを計測 ----
const measureLog = capture(`ffmpeg -hide_banner -nostats -i ${q(intermediateWav)} -af loudnorm=I=${TARGET_LUFS}:print_format=json -f null -`);
const jm2 = measureLog.match(/\{[^{}]*"input_i"[\s\S]*?\}/);
if (!jm2) { console.error('中間ミックスの計測に失敗しました:\n' + measureLog.slice(-1000)); process.exit(1); }
const measured = JSON.parse(jm2[0]);
const gainDb = TARGET_LUFS - parseFloat(measured.input_i);
console.log(`■ Step 3: 中間ミックス測定 input_i=${measured.input_i} LUFS → 固定ゲイン ${gainDb.toFixed(2)}dB`);

// ---- Step 4: 固定線形ゲインを1回だけ適用して確定 ----
fs.mkdirSync(path.dirname(path.resolve(dstVideo)), { recursive: true });
run(`ffmpeg -hide_banner -loglevel error -y -i ${q(srcVideo)} -i ${q(intermediateWav)} ` +
  `-filter_complex "[1:a]volume=${gainDb.toFixed(2)}dB[aout]" ` +
  `-map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 256k -ar 48000 -movflags +faststart ${q(dstVideo)}`);
console.log('■ 出力:', dstVideo);

// ---- 検証 ----
const frames = (f) =>
  run(`ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames,duration -of csv=p=0 ${q(f)}`).trim();
const before = frames(srcVideo);
const after = frames(dstVideo);
console.log(`■ 映像 (duration,frames)  元: ${before}  出力: ${after}  → ${before === after ? '一致（無劣化）' : '⚠ 不一致'}`);

const lufs = capture(`ffmpeg -hide_banner -nostats -i ${q(dstVideo)} -af ebur128=framelog=quiet -f null -`);
const im = lufs.match(/^\s+I:\s+(-?[\d.]+) LUFS/m);
console.log(`■ 統合ラウドネス: ${im ? im[1] : '?'} LUFS（目標 ${TARGET_LUFS}）`);

// ナレーション区間と、その間の谷で音量差が出ることを確認する
console.log('■ 区間音量（ナレーション区間は谷より明確に大きいこと）:');
let prevEnd = 0;
for (const s of segs) {
  const gap = s.at - prevEnd;
  if (gap > 0.05) {
    const g = capture(`ffmpeg -hide_banner -nostats -ss ${prevEnd.toFixed(2)} -t ${Math.min(gap, 0.5).toFixed(2)} -i ${q(dstVideo)} -af volumedetect -f null -`);
    console.log(`   谷 ${prevEnd.toFixed(2)}-${s.at.toFixed(2)}s: ${(g.match(/mean_volume: .*/) || ['?'])[0]}`);
  }
  const v = capture(`ffmpeg -hide_banner -nostats -ss ${(s.at + 0.3).toFixed(2)} -t 1 -i ${q(dstVideo)} -af volumedetect -f null -`);
  console.log(`   ${s.id} ${s.at.toFixed(2)}s: ${(v.match(/mean_volume: .*/) || ['?'])[0]}`);
  prevEnd = s.at + (s.durSec || 0);
}

console.log('\n■ Claude は音を聴けない。聞き取りやすさとノイズはユーザーに確認を依頼すること。');
