# 作業証跡｜ochap-press 改修記録（2027-01-02）

作成日: 2027-01-02 JST  
対象リポジトリ: `saktaksaktak-art/ochap-press`  
承認者: 卓也（お茶P関連 GitHub 操作包括承認済み）

## 1. PR #96（完了・`main` マージ済み）
- **目的**: `ochap-method-table` のインライン `style="width:XX%"`（720件）を CSS に移行（列幅 `12%/17%/16%/16%/17%/22%` 維持）。
- **ブランチ**: `refactor/ochap-method-table-css-widths`
- **PR URL**: https://github.com/saktaksaktak-art/ochap-press/pull/96
- **マージコミット SHA**: `9269e061c98d95386afcc0eca18971f74e55ca47`（Squash マージ）
- **CI**: `verify-reporter-labels` → **`success`**（Actions Run #53274877825）
- **変更4ファイル・SHA-1**:
  - `scripts/reader_methods.mjs`: `2398156ece5cc2f9b32571b8fd6d2b5b0b1da164` → `550fbbc2d2c98940fdc3fba18099d12e2e226929`
  - `scripts/render_ochap_frozen.mjs`: `579eb32445435374f2f919085136ef3f8b3d8cbc` → `ec0e69e2971975943ed273368aeb1cb4a94ff4da`
  - `assets/reader-table-layout.css`: `97889bbd8b8eadfc53316d1fcfe3db6ca8660f13` → `f356605d39c7d03c189829a8bd148a6625932d66`
  - `scripts/check_press_ui_lock.sh`: 上記3ファイルの SHA-1 を更新

## 2. PR #97（案 1-A：`01`/`02` テーブル遅延展開・完了・`main` マージ済み）
- **目的**: スマホでの DOM の重さ軽減（案 1-A）。既存の `data-rich-key` / `richLoader` 機構を使い、`01 出走表`・`02 🍵Pコースデータ・決まり手` も遅延展開対象に追加。
- **ブランチ**: `design/dom-weight-and-payload-dedup`
- **PR URL**: https://github.com/saktaksaktak-art/ochap-press/pull/97
- **マージコミット SHA**: `f27f2214bcb648ec20b8e5a0fa4acbacb753039d`（Squash マージ）
- **設計メモ**: `docs/design-dom-weight.md`（コミット `0c458d64c8190d7d5750a7997a667b0323c288a8`）
- **実装コミット**: `7323d211bc2fde1a8242d1709ab60a0941f71679`
- **CIログで確定した新 SHA-1**:
  - `scripts/render_ochap_frozen.mjs`: `ec0e69e2971975943ed273368aeb1cb4a94ff4da` → `ff2ee5d3978709c4bb9da1abe8b68f0ce6e531e8`
- **CI**: `verify-reporter-labels` → **`success`**（Actions Run #53276764530）
- **非変更項目**:
  - `03`/`04` の `<details open>` 初期状態・`richLoader`
  - 見た目（列幅 `12%/17%/16%/16%/17%/22%`）
  - STスリット図 1.5倍表示（`slitZeroGeometry` にて `preferredScale=issueDate>='2027-01-03'?975:650` を確認済み）

## 3. PR #98（予想タブ UI 改善：横スクロール・締切順ソート・結果常時オーバーレイ・完了・`main` マージ済み）
- **目的**: 予想タブ（`scripts/render_ochap_frozen.mjs`）のみのスマホ操作性・検索性改善。既存デザイン・列幅・`<details open>`・遅延展開・STスリット図1.5倍表示は完全維持。
- **ブランチ**: `feat/ui-scroll-deadline-sort`
- **PR URL**: https://github.com/saktaksaktak-art/ochap-press/pull/98
- **マージコミット SHA**: `4bd17ddbce30eb61e874841d63ad40ef7eeaad38`（Squash マージ）
- **実装コミット**: `46bbea692bac9179c0dadd7a0a677309e3938945`
- **主な変更内容**:
  - スマホ幅（600px以下）で `.venue-links` / `.race-links` を 1行横スクロール化（スクロールバー非表示＋右端に次のチップが覗く余白設計）
  - ナビラベルを「開催場」「レース」に統一、`全場`/`全R` チップと `.active` ハイライトを追加
  - `標準順` / `締切順` トグル追加（締切前を近い順、締切済みを末尾配置＝B-2 案1）
  - 時間帯（`data-session`：モーニング／デイ／ナイター）フィルタ追加、検索欄は `場名・選手名で検索` のみ配置
  - 凍結 HTML 原本を書き換えず、`#ochap-results-data` JSON をクライアント側 JS で常時オーバーレイ表示（オン固定）
- **CIログで確定した新 SHA-1**:
  - `scripts/render_ochap_frozen.mjs`: `ff2ee5d3978709c4bb9da1abe8b68f0ce6e531e8` → `33c4e178f79ac39da212a40c3165301c0bc89be6`
- **CI**: `verify-reporter-labels` → **`success`**（Actions Run #53278391060）

## 4. PR #99（おちゃっぴー実施：遅延コース監査修繕 & 1/3 STスリット図1.5倍回帰テスト・完了・`main` マージ済み）
- **目的**: PR #97 後の `scripts/check_public_editorial.py` における遅延展開コース表の監査修繕と、2027-01-03 以降の ST スリット図 1.5倍表示（`preferredScale=975`）の回帰検証追加。
- **ブランチ**: `fix/lazy-course-audit-20270102`
- **PR URL**: https://github.com/saktaksaktak-art/ochap-press/pull/99
- **マージ日時**: `2027-01-02T11:05:02Z`（20:05 JST）
- **変更ファイル**: `scripts/check_public_editorial.py` のみ（UIロック・レンダラー・凍結アーカイブ・正式BC等は無変更）

## 5. HTML二重持ち解消（おちゃっぴー検証ブランチ・引き継ぎ対象）
- **ブランチ**: `research/editorial-payload-dedup-20270102`（SHA: `1ba2dfa749bcc534bb7d496637dc87019d6f1f9a`）
- **状況**: 検証ブランチで試作・検収済み（対象部分 99.34% 削減・アーカイブ＋監査合計 約27% 削減、SHA-256 完全一致・回帰試験6件合格）。本番 `main` への反映は過去号不変・新規発行分のみ適用を条件に Gemi 兄側で引き継ぎ確認中。

## 6. 4つの修繕提案の消化状況
1. **スマホでのDOMの重さ**: 案 1-A を PR #97 で実装・マージ完了（`01`/`02` 遅延展開）
2. **HTML本文と埋め込みデータの二重持ち**: `research/editorial-payload-dedup-20270102` で検証完了・本番適用準備中
3. **インライン `style=` 720件のCSS移行**: PR #96 で `main` マージ完了
4. **STスリット図 1.5倍表示（2027-01-03〜）**: 実装済み・PR #99 で回帰テスト追加完了
