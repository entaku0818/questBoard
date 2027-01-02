import Link from 'next/link'

export const metadata = {
  title: 'サポート | QuestBoard',
  description: '目標の保存先、同期、写真、共有についてのよくある質問とお問い合わせ。',
  alternates: { canonical: '/support' },
}

function publicContact() {
  const value = process.env.QUESTBOARD_SUPPORT_CONTACT?.trim()
  if (!value) return null
  if (/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) {
    return <a id="public-contact" href={'mailto:'+value}>{value}</a>
  }
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) {
      return <a id="public-contact" href={url.href} rel="noreferrer">お問い合わせフォームを開く</a>
    }
  } catch { return null }
  return null
}

export default function Support() {
  const contact = publicContact()
  return <main className="quest-help">
    <Link href="/">QuestBoard</Link>
    <h1>サポート</h1>
    <p>目標が見つからないときは、まず保存先を確認してください。アプリの削除やブラウザのデータ消去は、確認が終わるまでお待ちください。</p>
    <h2 id="login">Googleでログインできない</h2>
    <p>Web版でログイン画面が開かないときは、このサイトのポップアップを許可してから「Googleでログイン」を押してください。SNSアプリ内で開いている場合は、SafariやChromeでこのサイトを開いてください。</p>
    <p>ログイン前の目標や下書きは元のブラウザに残ります。別のブラウザに切り替える前に、入力中の内容を控えてください。ログイン画面が途中で閉じたときは、通信状態を確認してから再度お試しください。</p>
    <h2>iPhoneの人生リストがWeb版に出てこない</h2>
    <p>端末の人生リストは独立しています。「年間ボード・Web版の人生リスト」からWeb版と同じアカウントでログインし、追加したい目標を選んでください。追加後も端末側とWeb側は別々に編集できます。</p>
    <h2>年間ボードに目標が見当たらない</h2>
    <p>ログイン先と表示中の年を確認してください。Web版でログインせずに作った目標は、作成したブラウザで開いてください。登録前の下書きは他の端末に同期されません。</p>
    <h2>写真や感想を保存できない</h2>
    <p>通信と端末の空き容量を確認し、同じアカウントで該当の目標を開いてください。別の端末で更新した場合は、最新の内容を確認してから再度保存してください。</p>
    <h2>共有した内容を非公開にしたい</h2>
    <p>Web版の人生リストの共有リンクは、作成したアカウントで共有を停止してください。SNSなどに投稿した画像は、投稿先で削除してください。</p>
    <h2 id="deletion">アカウントを削除するとどうなる？</h2>
    <p>削除が完了すると、Web版とiOS版で共有する全年度の目標、写真、感想、人生リスト、共有リンク、訪問記録は元に戻せません。必要な情報は先に控えてください。</p>
    <p>端末専用の人生リスト、他の端末の下書き、ブラウザにだけ保存した目標、SNSに投稿した画像は残ります。GoogleやAppleのアカウントは削除されません。</p>
    {process.env.QUESTBOARD_ACCOUNT_DELETION === 'enabled'
      ? <p>iOS版の「年間ボード・Web版の人生リスト」で対象のアカウントを確認し、「アカウントを削除」から本人確認に進んでください。操作した端末の年間ボードの下書きも削除されます。</p>
      : <p>現在、アプリからのアカウント削除は準備中です。</p>}
    <h2 id="contact">お問い合わせ</h2>
    <p>発生した日時、端末、OS、操作手順をお知らせください。パスワードや認証コード、非公開の目標や写真は送らないでください。</p>
    {contact && <p>{contact}</p>}
    <p>ベータ版をご利用の方は、TestFlightアプリでQuestBoardを選び、「ベータフィードバックを送信」からご連絡ください。</p>
    <footer><Link href="/privacy">プライバシーポリシー</Link></footer>
  </main>
}
