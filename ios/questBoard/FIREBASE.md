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

「＋」で選択中の年に年間目標を追加できる。複数行を貼り付けて予定月を指定し、一度閉じてから同じ年の「＋」で再開する。端末内の下書きは他の年や別アカウントには表示されない。Web版への反映は追加ボタンを押して書き込みが完了した後。同期テストでは同じ下書きの再送も照合する。

年間ボード末尾で未達成の目標を翌年に引き継げる。確認後、同じIDの翌年の予定と達成済みの記録を除いてコピーし、元の年は保持する。コピー元のタイトルや予定月が変わっている場合は引き継ぎを中止する。最新の内容を確認し再試行する。

年間目標の「達成を記録」または「記録を編集」で日付・感想・写真を入力する。写真はシステムの写真選択画面から1枚選べる。入力途中で閉じると端末内に下書きが残る。別端末で記録が変更されたときは自動で上書きしない。保存後にWeb版で写真と感想、人生リストの達成を確認する。

「記録を編集」から「達成を取り消す」を選ぶと、確認後にその年の記録と端末内の該当下書きを削除する。別の年に同じ人生目標の達成が残る場合は人生リストの状態を維持する。最後の達成を取り消すときに、年間ボードで完了になった人生目標だけを元の状態に戻す。

## アーカイブ時の確認

iPhone向けのArchiveで「Verify iOS archive Firebase settings」が実行される。アプリに含まれるGoogleService-Info.plistのBundle ID、プロジェクトID、アプリID、APIキーの有無、GoogleクライアントIDとAuthInfo.plistのURLスキームを確認する。失敗した場合は上記の設定取得手順とURLスキームを確認する。キーの有効性とGoogleログインの成功は実機で別途確認する。通常の開発ビルドは設定がなくても端末保存のみで使える。

## Appleでサインインの有効化と検証

通常のビルドでは QUESTBOARD_APPLE_LOGIN が NO。検証時に xcodebuild に QUESTBOARD_APPLE_LOGIN=YES を渡すと、iOSの署名に AppleLogin.entitlements を指定し、ログイン画面にAppleの標準ボタンを追加する。シミュレーターの単体テストでは実際のApple認証とFirebaseへの接続は検証できない。

1. Apple Developerの com.entaku.questBoard でSign in with Appleを設定し、開発用と配布用のプロファイルを更新する。署名後にアプリとプロファイルの両方に com.apple.developer.applesignin が含まれることを確認する。
2. Firebase AuthenticationのAppleプロバイダを設定する。アカウント削除時の認可取り消しに必要なOAuth設定も確認する。秘密鍵はリポジトリとアプリに含めない。
3. 専用テストアカウントで、キャンセル、メールを非公開にした初回ログイン、ログアウト後の再ログインと同じ年間目標の復元を試す。既存のGoogle利用者には従来のログイン方法を案内する。Web版のログイン方法はGoogleのみ。別の認証先に自動で目標をコピーしない。
4. [削除機能の有効化条件](../../docs/account-deletion.md)を満たした検証先で、削除をキャンセルした場合のデータ保全、本人確認、Apple認可取り消し、Firebaseのデータ削除を順に確認する。検証用ビルドでも削除先は本番のため、実在する利用者のアカウントで削除を試さない。
5. 検証後、配布ビルドで設定をYESにして再アーカイブする。ストア原稿とサポートページのログイン手順を最終ビルドに合わせる。

## 提出前の本番設定チェック

リポジトリ直下で `node web/scripts/release-check.mjs` を実行する。Web版の開発用依存と、対象プロジェクトを閲覧できるApplication Default Credentialsを使用する。認証プロバイダの名前・有効状態、公開中のFirestoreルールと手元のファイルの一致、削除APIのGETによる受付状態のみを読み取る。全項目が一致した場合のみ終了コード0。権限不足や一時障害も未確認として扱う。ルール差分は内容を確認してから反映する。

2027年1月2日の照合結果はGoogle有効、Apple未登録（404）、公開ルールは所有者チェックのみ、削除APIは503。ビルド3のアーカイブと配布プロファイルにAppleログイン権限なし。QUESTBOARD_APPLE_LOGIN=YES でのシミュレーター単体テストは14件成功。実際のAppleログイン、認可取り消し、データ削除、配布署名は別途検証する。

確認先は[Identity Platform のプロバイダ設定](https://cloud.google.com/identity-platform/docs/reference/rest/v2/projects.defaultSupportedIdpConfigs/get)、[Firebase Rules の公開情報](https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases/get)と[ルール本体](https://firebase.google.com/docs/reference/rules/rest/v1/projects.rulesets/get)。

### App Store 提出候補の一括検査

```sh
bash ios/questBoard/check-submission.sh path.ipa 0.1.0 4 path.xcarchive
```

バージョンとビルド番号は候補に合わせる。Appleログインを使う提出方針に合わせ、署名とプロファイルのAppleログイン権限、対応するアーカイブ、上記の本番設定、公開中のサポート・プライバシーページを確認する。配布物の検査に失敗した場合も本番設定を読み取る。アップロードや削除は実行しない。成功後も実機での認証・認可取り消し・削除、問い合わせの受信、App Store Connectの確認が必要。

ビルド4のコードでは、Appleログインを有効にしたiPhoneシミュレーターの単体テスト15件が成功。認証要求ごとの識別、削除受付状態の判定、アカウント別の下書き隔離を含む。ローカルの配布用IPAはAppleログイン無効のため提出用検査の対象としては不合格。設定後に再アーカイブする。
