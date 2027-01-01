# iOS版のFirebase設定

Web版と同じプロジェクト `questboard-entaku` のiOSアプリ `com.entaku.questBoard` を使用する。リポジトリのルートで次を実行し、Xcodeで再ビルドする。

```sh
firebase apps:sdkconfig IOS 1:356855826194:ios:96beeb824d9ecf101e15cb --project questboard-entaku --out ios/questBoard/questBoard/GoogleService-Info.plist
```

設定ファイルはGit管理外。AuthInfo.plist の URL スキームと取得した REVERSED_CLIENT_ID が一致することを確認する。設定がない場合は端末内の機能だけを表示する。UIテストは本番Firebaseに接続しない。

## 実機での確認

1. 「年間ボード・Web版の人生リスト」からWeb版と同じGoogleアカウントでログインし、既存の目標を照合する。
2. 端末の目標が自動転送されないことを確認する。公開してよいテスト目標を選択して追加し、Web版で確認する。メモ・期限・アクションを含めて複製する。追加後の端末内の元データは独立して保持する。
3. Web版の目標をiPhoneから達成・取り消しし、Webで確認する。「Web版の人生リスト」を開いたままWebで目標名を編集し、iPhoneに自動反映されることを確認する。接続が切れたときは接続待ち表示と復帰後の再反映を確認する。年間ボードとの連携済み目標はWebの年間ボードでも状態を確認する。
4. ログアウトして別のアカウントに切り替え、以前のリストが表示されないことを確認する。

## iOSとWeb SDKの往復テスト

Xcode、Java 17、Firebase CLI、Firestoreエミュレータ1.19.8、webのnpm依存関係が必要。設定済みのiPhoneシミュレータを指定し、リポジトリのルートで実行する。Firebase Authがキーチェーンを使うのでシミュレータの標準署名は有効にする。

```sh
SIMULATOR_ID="<iPhoneシミュレータのUUID>" bash ios/questBoard/test-web-sync.sh
```

ローカルのdemo-questboardを使用する。Authは19099、Firestoreは18732、テスト開始時の一時アカウント情報受け渡しは18733。すべて127.0.0.1に限定する。Web SDKがテスト用の目標を作成し、Swift版が達成、Web SDKが改名、Swift版が達成取り消しと重複追加を行う。最後にWeb側でメモ、別の目標、追加件数、変更前の状態、Web固有のフィールドを照合する。通常のXcodeテストでは受け渡し用サーバーがなければ往復テストのみスキップされる。専用スクリプトはiOSからの更新が届かなければ失敗する。

## 年間ボード

ログイン後に「年間ボード」を開くと、Web版の同じ年の目標を予定月別に表示する。年の切り替えと予定月の変更が可能。達成済みの記録は達成日・感想・JPEG写真を表示する。予定月の更新は該当ドキュメントのmonthだけを書き換える。別の端末で目標名または予定月を変更した場合は再取得を促す。往復テストではWeb側で登録した年間目標の予定月をiOSで変更し、古い予定の上書きを拒否して他の項目を保持できるかも確認する。
