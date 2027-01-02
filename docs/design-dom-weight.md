# DOM軽量化・二重データ解消 設計案

作成日: 2027-01-02  
対象ブランチ: `design/dom-weight-and-payload-dedup`（基点 `main`: `602079336da9f8d25f7b6580bd1750fdb18f1c7c`）  
ステータス: 設計メモのみ（`scripts/` および `main` は無変更、`scripts/check_press_ui_lock.sh` 非破壊）

## 0. 背景・現状整理

1. **インライン `style=` のCSS移行（完了）**: PR #96 にて `ochap-method-table` の列幅（`12%/17%/16%/16%/17%/22%`）を CSS へ移行し、`main` へ Squash マージ済み（`9269e061c98d95386afcc0eca18971f74e55ca47`）。
2. **STスリット図1.5倍表示（実装済み）**: `scripts/render_ochap_frozen.mjs` の `slitZeroGeometry` にて `preferredScale=issueDate>='2027-01-03'?975:650` を確認済み。
3. **本設計案の対象**:
   - 項目1: スマホでのDOMの重さ（約 2.11 MB HTML / `<details>` 732個・`<table>` 697個・`<tr>` 5,197行・`<td>` 38,508セル）
   - 項目2: HTML本文と埋め込みデータ（`script#ochap-rich-payload`）の二重持ち

---

## 1. 設計案1：スマホでの DOM の重さ軽減

### 現状のボトルネック
- `main#cards` 配下に全レース分の `<article>` が最初から DOM に生成されており、初期表示の 12R 以外（`hidden` 状態）のテーブル・`<details>` もメモリに載っている。
- 一方、`03 ST詳細・スリット隊形` と `04 解説詳報` は既に `richFragments` + `MutationObserver` で「表示中の `<article>` かつ `open` な `<details>` のみ」差し込む遅延展開が入っている。

### アプローチ比較（見た目・`<details open>` 初期状態は維持）

| 案 | 変更内容 | 効果（見込み） | 既存契約への影響 |
| --- | --- | --- | --- |
| **1-A（最小改修）** | `01 出走表`・`02 🍵Pコースデータ・決まり手` の `<table>` も既存の `data-rich-key` 遅延展開対象へ寄せる | 初期表示のセル数を大幅に削減できる見込み | `01`/`02` はデフォルト閉じ `<details>` のため展開時のみ描画。`scripts/check_press_ui_lock.sh` の更新が必要 |
| **1-B（中規模・本命）** | 初期表示は 1ページ目（12R）の `<article>` のみ DOM に配置し、残りレースは `<template>` または JSON に退避してページ切替時に展開 | 初期 DOM ノード数を **1/5〜1/10 程度** に圧縮できる見込み | `#query` 検索が `a.textContent.includes(q.value)` 依存のため、軽量検索インデックスを別途保持する必要あり |

---

## 2. 設計案2：HTML本文と埋め込みデータの二重持ち解消

### 現状の構造（`scripts/render_ochap_frozen.mjs`）
1. 全レース分の完全な HTML を生成する。
2. `03`・`04` の `<details>` 内を `richFragments` に退避し、本文側は `<div class="rich-fragment">詳細を読み込み中…</div>` に置換する。
3. `richFragments` を `gzip + base64` にして `<script id="ochap-rich-payload">` に埋め込む。
4. 監査用コピーを `data/editorial/<date>-<hash>.json.gz.b64.txt` にも書き出す。

### アプローチ
- **2-A（HTMLサイズ優先）**: `03`・`04` の本文側は既にプレースホルダー置換済みのため、HTML容量の主因は `01 出走表`・`02 コースデータ`・`<div class="branches">`・`#digest` が展開済みで残っている点。案 `1-A` と組み合わせることで HTML 本体サイズも同時に削れる。
- **2-B（配信構造の統一）**: 将来的にインライン `<script id="ochap-rich-payload">` を廃止し、外部出力済みの `data/editorial/*.json.gz.b64.txt` を `fetch()` で読む形に寄せる（※単体 HTML ファイル保存時のオフライン動作保証とのトレードオフあり）。

---

## 3. 推奨する次のステップ
1. 本設計メモを `design/dom-weight-and-payload-dedup` ブランチで保持し、`main` には影響を与えない。
2. 実際に軽量化を試す場合は、既存 `richLoader` 機構をそのまま再利用でき変更量が最小の **案 1-A** から検証ブランチ上で試作する。
