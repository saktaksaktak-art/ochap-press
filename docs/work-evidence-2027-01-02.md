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

## 2. PR #97（案 1-A：`01`/`02` テーブル遅延展開）
- **目的**: スマホでの DOM の重さ軽減（案 1-A）。既存の `data-rich-key` / `richLoader` 機構を使い、`01 出走表`・`02 🍵Pコースデータ・決まり手` も遅延展開対象に追加。
- **ブランチ**: `design/dom-weight-and-payload-dedup`
- **PR URL**: https://github.com/saktaksaktak-art/ochap-press/pull/97
- **設計メモ**: `docs/design-dom-weight.md`（コミット `0c458d64c8190d7d5750a7997a667b0323c288a8`）
- **実装コミット**: `7323d211bc2fde1a8242d1709ab60a0941f71679`
- **CIログで確定した新 SHA-1**:
  - `scripts/render_ochap_frozen.mjs`: `ec0e69e2971975943ed273368aeb1cb4a94ff4da` → `ff2ee5d3978709c4bb9da1abe8b68f0ce6e531e8`
- **非変更項目**:
  - `03`/`04` の `<details open>` 初期状態・`richLoader`
  - 見た目（列幅 `12%/17%/16%/16%/17%/22%`）
  - STスリット図 1.5倍表示（`slitZeroGeometry` にて `preferredScale=issueDate>='2027-01-03'?975:650` を確認済み）

## 3. 4つの修繕提案の消化状況
1. **スマホでのDOMの重さ**: 案 1-A を PR #97 で実装（`01`/`02` 遅延展開）
2. **HTML本文と埋め込みデータの二重持ち**: `docs/design-dom-weight.md` に設計案を記録（将来課題）
3. **インライン `style=` 720件のCSS移行**: PR #96 で `main` マージ完了
4. **STスリット図 1.5倍表示（2027-01-03〜）**: 実装済みを確認
