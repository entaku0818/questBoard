# iOS版のFirebase設定

Web版と同じプロジェクト `questboard-entaku` のiOSアプリ `com.entaku.questBoard` を使用する。リポジトリのルートで次を実行し、Xcodeで再ビルドする。

```sh
firebase apps:sdkconfig IOS 1:356855826194:ios:96beeb824d9ecf101e15cb --project questboard-entaku --out ios/questBoard/questBoard/GoogleService-Info.plist
```

設定ファイルはGit管理外。AuthInfo.plist の URL スキームと取得した REVERSED_CLIENT_ID が一致することを確認する。設定がない場合は端末内の機能だけを表示する。UIテストは本番Firebaseに接続しない。

## 実機での確認

1. 「Web版の人生リスト」からWeb版と同じGoogleアカウントでログインし、既存の目標を照合する。
2. 端末の目標が自動転送されないことを確認する。公開してよいテスト目標を選択して追加し、Web版で確認する。メモ・期限・アクションを含めて複製する。追加後の端末内の元データは独立して保持する。
3. Web版の目標をiPhoneから達成・取り消しし、Webで確認する。「Web版の人生リスト」を開いたままWebで目標名を編集し、iPhoneに自動反映されることを確認する。接続が切れたときは接続待ち表示と復帰後の再反映を確認する。年間ボードとの連携済み目標はWebの年間ボードでも状態を確認する。
4. ログアウトして別のアカウントに切り替え、以前のリストが表示されないことを確認する。
