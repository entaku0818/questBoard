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

## 0.1.0（5）掲載原稿の組み立て

```sh
python3 docs/marketing/ios/package-store.py /path/to/store-010-live /tmp/QuestBoard-ja-draft.zip --ipa /path/to/questBoard.ipa
```

`--ipa` 指定時はIPAのバージョン・ビルド番号を原稿と照合し、SDKの申告一覧を検査する。番号や申告内容が違う場合は資料を見直す。macOSのsipsで撮影済みの8枚を検査し、原稿と審査資料を新しいZIPにまとめる。アプリ名は登録時のQuestBoardを維持。改名案は含めない。掲載画像は人生リスト、次のアクション、年間ボード、達成画像の順。ZIPは作業用で、App Store Connectには各欄と画像を個別に登録する。

### 提出前に残る作業

- [ ] App Store Connectで対象バージョン、カテゴリ、年齢区分、コンテンツ配信権、価格、配信地域、契約状況を確認。フランスは配信予定なし。公開タイミングを決める。
- [ ] 一般利用者が問い合わせできる窓口を公開し、サポートURLから到達できることを確認する。プライバシー申告を確定する。
- [ ] Appleログインと削除を本番で確認後、説明文のGoogleログイン限定の記載を更新し、審査メモに最終版の削除経路を追記する。現状の原稿はビルド5用。
- [ ] 審査用アカウントを準備し、新規端末から開発者本人の承認操作なしで同期機能まで確認できることを試す。英文メモの「提供済み」という記載は、実際にApp Review情報へ登録した後に使う。連絡先と認証情報をZIPやGitに含めない。
- [ ] 提出ビルドと画像・説明を照合し、ビルド選択、輸出コンプライアンス、審査担当者の連絡先を確認する。内部テストと審査提出は個別に扱う。

参照先は[Appleの掲載情報仕様](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/)、[画像仕様](https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/)、[審査ガイドライン](https://developer.apple.com/app-store/review/guidelines/)。

### 一般向け問い合わせ窓口の設定

公開が承認されたメールアドレス（mailto: なし）または HTTPS フォームの URL を Vercel の本番環境変数 `QUESTBOARD_SUPPORT_CONTACT` に設定し、再デプロイする。値は公開ページに表示されるため、認証情報や非公開 URL を含めない。未設定時は TestFlight の案内だけが表示される。

リポジトリ直下で `node web/scripts/release-check.mjs` を実行し、/privacy から /support#contact へのリンクと /support に一般向け連絡先があることを確認する。リンク先の受信確認は別途必要。窓口で取り扱う情報を公開ポリシーと申告内容に反映する。
