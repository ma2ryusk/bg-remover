# 背景透過

写真の背景をブラウザの中だけで切り抜き、透過PNGで保存するWebアプリです。鯖江高校体操部作成。
仕様は [SPEC.md](SPEC.md) を参照してください。

## 開発

```sh
npm install
npm run dev      # 開発サーバー
npm test         # テスト
npm run build    # dist/ に出力
npm run preview  # ビルド結果の確認
```

## 公開

公開先: https://ma2ryusk.github.io/bg-remover/

`main` に push すると、GitHub Actions がテストとビルドを行い、GitHub Pages に公開します。

ほかの静的ホスティングでは、`dist/` を置くだけで動きます。相対パスで出力するため、GitHub Pages のサブパスでも設定は不要です。
Vercel ではフレームワークに Vite を選びます。

## ライセンス

背景透過に使う `@imgly/background-removal` が AGPL-3.0 のため、このアプリも AGPL-3.0 で扱います。
全文は [LICENSE.md](LICENSE.md) にあります。利用者がソースコードを入手できるよう、画面下部の「ライセンス」ページでソースコードのZIP(ビルド時に自動作成)を配布しています。
「自動で選ぶ」に使う物体認識モデル [SlimSAM](https://huggingface.co/Xenova/slimsam-77-uniform) は Apache-2.0 です。
