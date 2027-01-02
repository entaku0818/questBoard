# iOSストア掲載候補の再撮影

iPhoneとiPadの縦向きシミュレーターで、下記をそれぞれ実行する。SIMULATOR_IDに端末のUUIDを設定し、DEVICEにはphoneまたはpadを指定する。作業場所はリポジトリ直下。

```sh
set -eu
dir=$(mktemp -d)
xcodebuild -project ios/questBoard/questBoard.xcodeproj -scheme questBoard \
  -destination "platform=iOS Simulator,id=$SIMULATOR_ID" -parallel-testing-enabled NO \
  -only-testing:questBoardUITests/StoreScreenshots -resultBundlePath "$dir/screens.xcresult" \
  CODE_SIGNING_ALLOWED=NO test
xcrun xcresulttool export attachments --path "$dir/screens.xcresult" --output-path "$dir/raw"
swift docs/marketing/ios/render.swift "$dir/raw" "$dir/ja" "$DEVICE"
echo "$dir/ja"
```

架空のデータをテスト用の独立した保存先に読み込む。ログインしないため、Firebaseが有効な配布版で表示されるWeb連携ボタンは写らない。年間ボードは月変更などの操作が省略されたプレビューのため、preview-onlyに分けている。ストア提出前にログイン済みの検証環境で撮り直し、メールアドレスが写らないことを確認する。

candidatesの3枚は人生リスト、次のアクション、達成画像。提出前に最終ビルドの画面と照合し、画像の切れ、ステータスバー、日付、サンプル情報を確認する。外部へのアップロードは行わない。
