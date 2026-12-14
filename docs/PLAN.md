# 風車ベーゴマバトル 実装計画

作成日: 2026-12-14
参考実装: `docs/reference/prototype.html`（1ファイル試作版。挙動と調整値の参考にする。コードの流用は任意）

## 1. ゴール

周りの4つ＋中心1つの絵文字を自分で入力した「風車コマ」同士をスタジアムでぶつけ合うWebゲーム。

- **UX最大化**: 入力から対戦までが速く、触って気持ちいい（効果音・振動・ヒットストップ・画面揺れ・プレビュー）
- **堅牢**: 画面サイズ・フレームレート・端末に依存しない物理、異常入力・ストレージ失敗で壊れない、テストで保証
- **拡張性**: ゲームロジック（純TS）と描画・UIを分離。新モード・新ステージ・オンライン対戦を後から足せる

## 2. 技術方針（確定事項）

| 項目 | 決定 | 理由 |
|---|---|---|
| 言語 | TypeScript（`strict: true`） | 分担時の境界を型で固定する |
| ビルド | Vite | 静的サイトとして出力でき、Cloudflareにそのまま載る |
| UI | フレームワークなし（素のDOM＋小さなヘルパー） | 画面数が少なく、Canvas主体のため依存を増やさない |
| 描画 | Canvas 2D | 絵文字描画とパーティクルに十分 |
| テスト | Vitest（ロジック）＋ Playwright（E2E） | 物理はヘッドレスで大量に回して調整する |
| Lint/Format | Biome | 1依存で両方まかなう |
| 公開 | Cloudflare Workers Static Assets（`wrangler.jsonc`、`dist/`配信） | 設定だけ用意。デプロイは別途承認後 |

## 3. フォルダ構成

```
koma-battle/
├─ index.html
├─ package.json / tsconfig.json / vite.config.ts / biome.json / wrangler.jsonc
├─ public/                 favicon, manifest, OGP画像            [C]
├─ docs/
│  ├─ PLAN.md              この文書                               [統合]
│  └─ reference/prototype.html
├─ src/
│  ├─ main.ts              起動・依存の組み立てのみ               [C]
│  ├─ contracts/           ★共有の型とインターフェース（凍結）     [Phase0]
│  │  ├─ types.ts
│  │  ├─ engine.ts
│  │  ├─ battle.ts
│  │  └─ index.ts
│  ├─ core/                ゲームロジック（純TS・DOM禁止）         [A]
│  │  ├─ config.ts         調整値（定数を一箇所に）
│  │  ├─ rng.ts            シード付き乱数
│  │  ├─ emoji.ts          書記素分割・正規化・検証
│  │  ├─ stats.ts          絵文字→ステータス
│  │  ├─ physics.ts        固定ステップ物理・衝突
│  │  ├─ ai.ts             CPU（easy/normal/hard）
│  │  ├─ rules.ts          勝敗判定
│  │  ├─ engine.ts         上記を束ねた createEngine()
│  │  └─ *.test.ts
│  ├─ battle/              対戦画面の描画・入力・演出              [B]
│  │  ├─ loop.ts           rAF＋固定ステップのアキュムレータ
│  │  ├─ renderer/         stadium.ts, top.ts, effects.ts
│  │  ├─ input/            keyboard.ts, pointer.ts, gamepad.ts, cpu.ts
│  │  ├─ audio.ts          WebAudio合成の効果音
│  │  ├─ haptics.ts        navigator.vibrate ラッパ
│  │  ├─ launch.ts         シュート（発射）ゲージ
│  │  └─ index.ts          mountBattle() を公開
│  ├─ ui/                  セットアップ・HUD・結果・設定          [C]
│  │  ├─ screens/          setup.ts, result.ts, settings.ts
│  │  ├─ components/       emojiSlot.ts, emojiPicker.ts, statBars.ts, topPreview.ts
│  │  └─ dom.ts            小さなDOMヘルパー
│  ├─ app/                 画面遷移・状態                          [C]
│  │  ├─ router.ts
│  │  └─ store.ts
│  ├─ storage/             localStorage安全ラッパ・URL共有         [C]
│  │  ├─ persist.ts
│  │  └─ share.ts
│  └─ styles/              tokens.css, base.css, setup.css, battle.css  [C]
└─ tests/e2e/              Playwright                              [C]
```

**原則**: `core` は `contracts` だけを import する。`battle` は `contracts` と `core` を import できる。`ui`/`app` は `contracts`・`core`（純関数のみ）・`battle/index.ts` だけを import できる。逆向きは禁止。

## 4. Phase 0: 共有契約（並列作業の前に1回だけ・1人で実施）

並列作業を始める前に、以下をコミットして `main` に置く。**この後は3人とも `src/contracts/`・設定ファイル・`package.json` を編集しない**（変更が必要なら統合担当に依頼）。

1. Vite＋TSの雛形、全員が使う依存をこの時点で全部入れる（vitest, @playwright/test, @biomejs/biome, wrangler）
2. `npm run` スクリプト: `dev`, `build`, `typecheck`, `lint`, `test`, `test:e2e`
3. `src/contracts/` を下記の内容で作成
4. 各フォルダに空の `index.ts`（スタブ）を置き、`npm run typecheck && npm run build` が通る状態にする

### contracts の内容（要点）

```ts
// types.ts —— 座標はすべて「スタジアム半径 = 1」の正規化単位。px は描画側だけが扱う
export type Emoji = string;                     // 1書記素
export interface TopSpec { ring: [Emoji, Emoji, Emoji, Emoji]; core: Emoji; } // 上・右・下・左
export interface Stats { atk: number; def: number; sta: number; }  // 合計20、各3〜10程度
export type PlayerId = 0 | 1;
export interface Vec { x: number; y: number; }
export interface TopState {
  id: PlayerId; spec: TopSpec; stats: Stats;
  pos: Vec; vel: Vec; angle: number; spinDir: 1 | -1;
  spin: number; maxSpin: number; out: boolean; fallT: number;
}
export interface InputIntent { x: number; y: number; }   // 長さ0〜1
export type FinishKind = 'spin' | 'over' | 'draw' | 'timeout';
export interface MatchResult { winner: PlayerId | null; kind: FinishKind; durationSec: number; }
export type GameEvent =
  | { type: 'hit'; at: Vec; strength: number }           // strength 0〜1
  | { type: 'wall'; id: PlayerId; at: Vec; strength: number }
  | { type: 'ringOut'; id: PlayerId }
  | { type: 'finish'; result: MatchResult };
export type Phase = 'launch' | 'countdown' | 'fight' | 'finished';
export interface WorldState { t: number; phase: Phase; tops: [TopState, TopState]; }
export type Difficulty = 'easy' | 'normal' | 'hard';
export type Mode = { kind: 'cpu'; difficulty: Difficulty } | { kind: 'local2p' };
export interface MatchConfig { mode: Mode; specs: [TopSpec, TopSpec]; launchPower: [number, number]; seed: number; }
export interface Settings { sound: boolean; haptics: boolean; reducedMotion: boolean; }

// engine.ts —— core が実装、battle が利用
export interface Engine {
  readonly state: Readonly<WorldState>;
  step(dt: number, intents: [InputIntent, InputIntent]): GameEvent[]; // dt は固定 1/120
  reset(config: MatchConfig): void;
}
export type CreateEngine = (config: MatchConfig) => Engine;

// battle.ts —— battle が実装、ui/app が利用
export interface BattleHandle {
  pause(): void; resume(): void; destroy(): void;
}
export interface BattleOptions {
  container: HTMLElement; config: Omit<MatchConfig, 'launchPower' | 'seed'>;
  settings: Settings;
  onHud(state: Readonly<WorldState>): void;          // HUD更新は ui 側で描く
  onFinish(result: MatchResult): void;
}
export type MountBattle = (opts: BattleOptions) => BattleHandle;
```

## 5. 3人の分担

| | 担当A: ゲームロジック | 担当B: 対戦画面 | 担当C: アプリ・UI |
|---|---|---|---|
| 触ってよい場所 | `src/core/**` | `src/battle/**` | `src/ui/** src/app/** src/storage/** src/styles/** src/main.ts index.html public/ tests/e2e/**` |
| ブランチ | `feat/core` | `feat/battle` | `feat/ui` |
| 依存する他担当 | なし | Aの `createEngine`（完成前はスタブで進める） | Bの `mountBattle`、Aの `computeStats` 等（完成前はスタブ） |

担当範囲外のファイルを1行でも変えたら、作業を止めて報告する。これで3本のブランチはマージ時にぶつからない。

### 担当A: ゲームロジック（`src/core/`）

- `emoji.ts`: `Intl.Segmenter` で先頭1書記素を取り出す（無ければフォールバック）。空・空白・制御文字は不可。ZWJ合成（👨‍👩‍👧）・肌色修飾・国旗・異体字セレクタを1文字として扱う
- `stats.ts`: `computeStats(spec): Stats`。同じ入力は常に同じ結果（ハッシュで決定）。4つ全部同じ絵文字ならボーナス。`describeType(stats)`（攻撃型/防御型/持久型/バランス型）
- `physics.ts`: 正規化単位・固定 `dt=1/120`。すり鉢の傾斜力、回転による周回、ふらつき、摩擦、最高速度、壁反射、強い衝撃で場外、コマ同士の衝突（めり込み解消・弾き・接線方向の擦れ・回転ダメージ）
- `ai.ts`: 難易度3段階。先読みして狙う、壁際では中央に戻る、hard は回転が弱ると逃げる
- `rules.ts`: スピンフィニッシュ／オーバーフィニッシュ／同時なら引き分け／60秒で時間切れ（残り回転が多い方が勝ち）
- `engine.ts`: `createEngine` を実装し、`GameEvent` を返す
- **調整の目標値（シード固定のシミュレーションをテストで確認）**
  - CPU normal 同士: 平均試合時間 10〜25秒
  - 全試合のうち場外決着が 15〜40%（試作版は0%で、この修正が必須）
  - ステータスの偏り: どの型も勝率 35〜65% に収まる
  - 同じシード・同じ入力なら結果が完全一致（再現性）
- 試作版の調整値（`R=1`に換算して出発点にする）: 摩擦 `0.55^dt`、最高速度 2.4、場外判定は壁に向かう速度 1.25 超、擦れ 0.35、ダメージ係数 0.75

### 担当B: 対戦画面（`src/battle/`）

- `loop.ts`: rAF＋アキュムレータで `engine.step(1/120)` を回す。タブ非表示で自動停止、復帰時に dt を切り捨てる（ワープ防止）
- `renderer/`: devicePixelRatio 対応（上限2）、リサイズ追従、正規化座標→px 変換を一箇所に集約。コマは回転速度に応じた残像、回転が落ちると傾き・ふらつきを表示、場外は縮小して消える
- `effects.ts`: 火花、ヒットストップ（強打で 60〜100ms 停止）、画面揺れ（`reducedMotion` ならオフ）
- `input/`: 共通インターフェース `Controller { read(): InputIntent }`。キーボード（P1: WASD / P2: 矢印）、ポインタ／タッチ（ドラッグした方向へ引き寄せ。マルチタッチで画面の左右を P1/P2 に割り当て）、ゲームパッド、CPU（Aの `ai.ts` を呼ぶ）
- `launch.ts`: 開始時のシュートゲージ。タイミングよく押すほど初期回転が高い（70〜100%）。CPUは難易度に応じた値。3秒押さなければ75%
- `audio.ts`: WebAudioで合成（外部音源なし）。回転音（回転量でピッチ）、衝突音（強さで音量）、場外、勝利。最初のユーザー操作で `AudioContext` を開始。`sound: false` なら無音
- `haptics.ts`: 衝突時に振動（対応端末のみ・設定でオフ可）
- `index.ts`: `mountBattle` を実装。`destroy()` でイベントリスナー・rAF・AudioContextを全て解放（何度対戦してもリークしない）

### 担当C: アプリ・UI（`src/ui/ src/app/ src/storage/ src/styles/ main.ts index.html public/ tests/e2e/`）

- 画面遷移: タイトル兼セットアップ → 対戦 → 結果（もう一回／コマを作り直す）。ブラウザの戻るボタンで前の画面に戻れる
- セットアップ画面
  - 十字配置の5マス。タップで選択 → 下部の絵文字パレット（カテゴリ別＋最近使った）から選ぶか、キーボードで直接入力
  - 入力のたびに**回転プレビュー**とステータスバー、型の名前を即時更新
  - ランダム／プリセット（元祖風車 👆👉👇👈😁 など）／1マスずつのクリア
  - モード選択（CPU：難易度3段階／2P対戦）
- HUD: 両者の回転ゲージ、名前（絵文字）、連勝数
- 結果画面: 勝者、決着の種類、試合時間、通算成績
- 設定: 効果音・振動・動きを減らす（初期値は `prefers-reduced-motion` に合わせる）
- `storage/persist.ts`: 最後に使ったコマ・設定・通算成績を保存。全アクセスを try/catch、スキーマのバージョン番号付き、壊れたデータは初期値に戻す
- `storage/share.ts`: コマを URL（`#p1=...&p2=...`）に入れて共有。不正な値は無視して初期値を使う
- アクセシビリティ: 全ボタンにラベル、キーボードだけで最後まで遊べる、フォーカス表示、結果を `aria-live` で読み上げ
- レスポンシブ: 幅 320px〜デスクトップ、横向きスマホ、ノッチ（`safe-area-inset`）
- E2E（Playwright）: セットアップ→対戦→結果→もう一回 が PC 幅とスマホ幅で通る、コンソールエラー0件

## 6. 統合（Phase 3・1人で実施）

1. マージ順: `feat/core` → `feat/battle` → `feat/ui`（範囲を守っていれば衝突しない）
2. スタブを本実装に差し替えて `main.ts` で組み立てる
3. `npm run typecheck && npm run lint && npm test && npm run build && npm run test:e2e` を全て通す
4. 実機確認: iPhone Safari・Android Chrome・PC Chrome でタッチ・音・振動を確認
5. Cloudflare への公開はユーザーの承認後

## 7. 各担当の完了条件（共通）

- `npm run typecheck` / `npm run lint` / `npm test` が通る
- 自分の担当範囲以外の差分がない（`git diff --stat main...` で確認）
- 報告に「実装したこと・実行した検証と結果・未確認事項」を分けて書く

## 8. agy への依頼文（テンプレート）

> リポジトリ `~/Documents/ChatGPT/koma-battle` の `docs/PLAN.md` を読み、**担当X** を実装してください。
> - ブランチ `feat/xxx` を `main` から作成して作業する
> - 編集してよいのは PLAN.md 5章の「触ってよい場所」だけ。`src/contracts/`・設定ファイル・`package.json` は変更禁止。必要なら作業を止めて理由を報告
> - 他担当のモジュールが未完成ならスタブ／モックで進める
> - 7章の完了条件を満たしてからコミットし、push や PR 作成はしない
