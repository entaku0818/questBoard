# iOSストア掲載候補の再撮影

リポジトリ直下で実行する。iPhoneとiPadの縦向きシミュレーターのUUIDをそれぞれ指定し、順番に実行する。Xcode、Java 17、Firebase CLI、Firestoreエミュレーター1.19.8が必要。Firebase Authのキーチェーンを使用するため、シミュレーターの標準署名を維持する。

```sh
DEVICE=phone SIMULATOR_ID="$IPHONE_ID" bash ios/questBoard/capture-store.sh
DEVICE=pad SIMULATOR_ID="$IPAD_ID" bash ios/questBoard/capture-store.sh
```

最初に表示される一時ディレクトリの raw 以下が元画像、ja/candidates 以下が日本語の掲載候補。DERIVED_DATA_PATHを指定するとビルドキャッシュを再利用できる。

- アプリのDebugシミュレーターでのみ、架空の目標とテスト専用の保存先を使う。AuthとFirestoreの接続先はローカルのdemo-questboardに固定する。Google・Appleアカウントの認証試験は別途行う。
- 人生リスト、次のアクション、年間ボード、達成画像を撮影する。年間ボードはWeb版との連携画面から開く。撮影後に追加、予定月変更、感想の保存を操作し、達成率の反映を確認する。
- 提出前に最終ビルドの画面と照合し、画像の切れ、ステータスバー、日付、アカウント情報の映り込みを確認する。このスクリプトは外部にアップロードしない。
