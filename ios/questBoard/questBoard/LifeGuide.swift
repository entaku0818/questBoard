import SwiftUI

struct LifeGuide: View {
    let add: (String) -> Void
    @State private var sample: CGImage?
    @State private var suggestion = "屋久島で星空を見る"
    private let ideas = [
        "屋久島で星空を見る", "お気に入りの喫茶店を見つける", "家族のレシピを一冊にまとめる",
        "朝の公園を歩く", "陶芸で自分のマグカップを作る", "初めての街で一泊する",
        "好きな曲を一曲弾けるようになる", "友達と小さな読書会を開く"
    ]

    @Environment(\.dynamicTypeSize) private var textSize
    @State private var wide = false

    var body: some View {
        let layout = wide && !textSize.isAccessibilitySize
            ? AnyLayout(HStackLayout(alignment: .top, spacing: 26))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 18))
        layout {
            instructions
            example.frame(maxWidth: wide && !textSize.isAccessibilitySize ? 205 : .infinity)
        }
        .lineLimit(nil)
        .fixedSize(horizontal: false, vertical: true)
        .onGeometryChange(for: Bool.self) { $0.size.width >= 540 } action: { wide = $0 }
        .onAppear { sample = AchievementCard(title: suggestion).render() }
        .padding(.vertical, 8)
    }

    private var instructions: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("最初の目標を決めよう").font(.title2.bold())
            Text("やってみたいことを一つ書いてみましょう。改行すると、まとめて登録できます。")
            Button { add("") } label: {
                Label("目標を追加", systemImage: "plus").frame(maxWidth: .infinity, minHeight: 34)
            }.buttonStyle(.borderedProminent).tint(Color(red: 0.07, green: 0.38, blue: 0.30)).foregroundStyle(.white).accessibilityIdentifier("guideAdd")
            Label("今月やることに期限を付ける", systemImage: "calendar").font(.headline)
            Text("目標をタップすると、期限や次のアクションを追加できます。")
            Label("叶えたら丸をタップ", systemImage: "checkmark.circle").font(.headline)
            Text("達成した目標には共有ボタンが付きます。月末や年末に、思い出に残った目標を画像にしてみましょう。")
            Text("目標と下書きはこの端末に保存されます。Web版とは同期されません。")
                .font(.footnote).foregroundStyle(.secondary)
            Link("プライバシーポリシー", destination: URL(string: "https://myquestboard.entaku.app/privacy")!)
            Link("サポート・お問い合わせ", destination: URL(string: "https://myquestboard.entaku.app/support")!)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    private var example: some View {
        VStack(spacing: 10) {
            if let sample {
                Image(decorative: sample, scale: 3).resizable().scaledToFit()
                    .frame(maxWidth: 230).clipShape(RoundedRectangle(cornerRadius: 16))
                    .frame(maxWidth: .infinity)
                    .accessibilityElement().accessibilityLabel("達成画像の例、" + suggestion)
            }
            Button { add(suggestion) } label: {
                Label("この例で入力", systemImage: "pencil").frame(maxWidth: .infinity, minHeight: 34)
            }.buttonStyle(.bordered).accessibilityIdentifier("useSuggestion")
            Button {
                suggestion = ideas.filter { $0 != suggestion }.randomElement() ?? ideas[0]
                sample = AchievementCard(title: suggestion).render()
            } label: {
                Label("別の目標例を見る", systemImage: "shuffle").frame(maxWidth: .infinity, minHeight: 34)
            }.buttonStyle(.bordered)
        }
    }
}
