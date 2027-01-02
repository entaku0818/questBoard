# QuestBoard 0.1.0（5） App Privacy 申告案

2027年1月2日。App Store Connect の入力状況は未確認。日本語の[プライバシーポリシー](https://myquestboard.entaku.app/privacy)と[サポート](https://myquestboard.entaku.app/support)を提出候補とする。

## アプリが送信する情報

「データを収集する」は「はい」を想定。ログインを選んだ人が登録した記録は、Firebase のユーザーIDに紐づき端末を越えて保持される。未ログインで使える機能もある。

| App Store Connect の項目 | 目的 | 本人に関連付け | 根拠 |
|---|---|---|---|
| Other User Content | App Functionality | はい | 年間目標、予定月、達成日、感想、人生リストのタイトル、メモ、期限、アクション等。AnnualComposer.swift、AnnualReflection.swift、CloudLife.swift の Firestore 書き込み |
| Photos or Videos | App Functionality | はい | 選んだ写真を AnnualReflection.swift で縮小して保存。動画の登録はない |
| User ID | App Functionality | はい | Firebase Authentication の UID を users/{uid} とその annual サブコレクションに利用。SDKの分析目的も下表で確認 |
| Name、Email Address | App Functionality | はい | Google サインインのアカウント情報。CloudLife.swift の googleCredential と Firebase Auth。プロバイダから提供される範囲を確認 |

年間・月別の振り返り画像は端末内で生成する。月別集計は本人の年間目標を達成日で検索する。共有先へ渡す画像に写真と感想は含めず、目標名は最大4件で非表示にできる。

端末用リストと未送信の下書きは端末に保存。Web版への追加やクラウドへの保存を選んだ場合は上表の対象。Web版だけの Google Analytics とページ訪問集計は iOS の計測と区別する。

## 配布IPAに含まれるSDKの申告

次の表は同梱ファイルの原文の分類を集計したもの。28件のマニフェストで追跡フラグが真のものと追跡ドメインの記載はともに0件。アプリ独自の同期項目は上表と合わせて判断する。

| Bundle | Data | Link | Purpose |
|---|---|---|---|
| Firebase_FirebaseAuth.bundle | OtherDiagnosticData | unlinked | Analytics |
| Firebase_FirebaseAuth.bundle | UserID | linked | AppFunctionality |
| Firebase_FirebaseFirestore.bundle | OtherDiagnosticData | unlinked | Analytics |
| Frameworks/FirebaseFirestoreInternal.framework/FirebaseFirestoreInternal_Privacy.bundle | OtherDiagnosticData | unlinked | Analytics |
| GoogleSignIn_GoogleSignIn.bundle | CoarseLocation | linked | AppFunctionality |
| GoogleSignIn_GoogleSignIn.bundle | DeviceID | linked | Analytics |
| GoogleSignIn_GoogleSignIn.bundle | EmailAddress | linked | AppFunctionality |
| GoogleSignIn_GoogleSignIn.bundle | Name | linked | AppFunctionality |
| GoogleSignIn_GoogleSignIn.bundle | OtherDataTypes | linked | Analytics, AppFunctionality |
| GoogleSignIn_GoogleSignIn.bundle | OtherUsageData | linked | Analytics |
| GoogleSignIn_GoogleSignIn.bundle | PhoneNumber | linked | AppFunctionality |
| GoogleSignIn_GoogleSignIn.bundle | UserID | linked | Analytics, AppFunctionality |

## 提出前の確認

- [ ] GoogleSignIn は追加スコープなしで呼んでいる。電話番号や概略位置をアプリから要求する処理は見当たらない。SDK側の保持・利用を含め、Phone Number、Coarse Location、Other Data Types の対象を確認する。テスト用ログインでアプリが受け取るフィールドの有無のみ確認し、値やトークンを記録しない。
- [ ] GoogleSignIn の Device ID、Other Usage Data、User ID の分析目的、Firebase の Other Diagnostic Data の本人との関連付けを照合する。SDKの分析目的と広告目的の追跡を区別する。追跡は「なし」を仮案とし、実際の利用と公開ポリシーを確認して確定する。
- [ ] Appleログインと削除APIの本番有効化後に、アカウント情報の取得、削除リクエスト、サーバーログの保持範囲を再確認。問い合わせ窓口が確定したら、問い合わせ情報の処理も確認する。
- [ ] 提出するIPAで以下を実行し、上表との変更点を調べる。App Store Connectのプレビューと公開ポリシーの両方を照合する。

```sh
python3 ios/questBoard/privacy-report.py /path/to/questBoard.ipa
```

判断基準は [Apple のデータ種別・収集・関連付けの定義](https://developer.apple.com/app-store/app-privacy-details/) と [Firebase の製品別の開示資料](https://firebase.google.com/docs/ios/app-store-data-collection) を参照。
