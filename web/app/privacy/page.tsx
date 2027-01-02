import Link from 'next/link'

export const metadata = {
  title: 'プライバシーポリシー | QuestBoard',
  description: 'QuestBoardのiOS版とWeb版で扱う情報、保存先、共有範囲、削除について。',
  alternates: { canonical: '/privacy' },
}

export default function Privacy() {
  return <main className="quest-help">
    <Link href="/">QuestBoard</Link>
    <h1>プライバシーポリシー</h1>
    <p>2027年1月2日更新</p>
    <p>QuestBoardのiOS版とWeb版で扱う情報と、どの操作で情報が端末の外に送られるかをご説明します。</p>
    <h2>端末とブラウザへの保存</h2>
    <p>iOS版の端末用人生リストと入力途中の下書きは端末内に保存します。端末用の目標は、Web版への追加を選んだときに送信します。Web版ではログイン前の目標、下書き、表示設定などをブラウザに保存します。</p>
    <h2>ログインと同期</h2>
    <p>本人確認とデータの同期にGoogleのFirebase AuthenticationとCloud Firestoreを利用します。ログイン時はユーザーID、メールアドレス、表示名、プロフィール画像などのアカウント情報を扱います。</p>
    <p>年間ボードとWeb版の人生リストでは、目標、予定月、期限、カテゴリ、メモ、アクション、達成状況、感想、選択した写真などをアカウントに紐づけて保存します。同じアカウントでログインした端末から閲覧できます。</p>
    <h2>共有するとき</h2>
    <p>Web版で人生リストの共有リンクを作ると、リンクを知る人が共有対象の目標名、カテゴリ、達成状況を閲覧できます。リンクは転送される場合があります。共有停止後も、他の人が保存した画像やコピーは残ります。</p>
    <p>画像や文章は送信前に内容をご確認ください。送信後の取り扱いは共有先のサービスに従います。</p>
    <h2>利用状況とサービスの運用</h2>
    <p>Web版では利用状況の把握と改善のため、ログイン時の訪問記録としてユーザーIDと訪問日時を保存し、共有回数を集計します。Google AnalyticsはCookieなどを使って閲覧や操作の情報を収集します。</p>
    <p>配信や障害調査にはVercelを利用します。各サービスでは通信に伴うIPアドレス、端末情報、アクセス記録などが処理されることがあります。</p>
    <p><a href="https://firebase.google.com/support/privacy?hl=ja">Firebaseの情報管理</a>・<a href="https://policies.google.com/privacy?hl=ja">Googleのプライバシー</a>・<a href="https://vercel.com/legal/privacy-policy">Vercelのプライバシー</a></p>
    <h2>保存期間と削除</h2>
    <p>端末やブラウザに保存した情報は、個別に削除するかアプリやサイトのデータを消去するまで残ることがあります。端末のデータを消去すると、未同期の内容は復元できない場合があります。</p>
    <p>同期した目標や写真はログアウトしてもクラウドに残ります。不要な目標は保存先の画面から削除してください。<Link href="/support#deletion">アカウント削除の対象と手順</Link>をご確認ください。情報の訂正、同意の撤回についてはお問い合わせください。</p>
    {process.env.QUESTBOARD_ACCOUNT_DELETION === 'enabled' && <p>アカウント削除時は、他の端末から削除済みのデータが書き戻されるのを防ぐため、ユーザーIDと削除開始日時を記録します。削除が完了した記録は24時間後から自動削除の対象になります。個人を識別できない集計値や共有先のコピーは残ります。</p>}
    <footer><Link href="/support#contact">お問い合わせ・サポート</Link></footer>
  </main>
}
