import SwiftUI

struct AchievementCard: View {
    let title: String
    private let headline: String
    init(title: String, hideTitle: Bool = false) {
        self.title = hideTitle ? "目標をひとつ達成しました" : title
        headline = hideTitle ? "目標をひとつ\n達成しました" : title.split(whereSeparator: { $0.isNewline }).joined(separator: " ")
    }

    private let pine = Color(red: 0.067, green: 0.38, blue: 0.298)
    private let ink = Color(red: 0.06, green: 0.26, blue: 0.21)

    var body: some View {
        ZStack(alignment: .topLeading) {
            CardLandscape()
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Image(systemName: "checkmark.square.fill").font(.system(size: 21))
                    Text("QuestBoard").font(.system(size: 17, weight: .bold, design: .rounded))
                }.foregroundStyle(pine)
                Spacer().frame(height: 31)
                Text("叶えたこと").font(.system(size: 14, weight: .bold)).foregroundStyle(pine)
                Text(verbatim: headline)
                    .font(.system(size: 32, weight: .bold))
                    .foregroundStyle(ink).minimumScaleFactor(0.4).lineLimit(7)
                    .frame(width: 304, height: 118, alignment: .topLeading)
                    .padding(.top, 8)
            }.padding(28)
        }
        .frame(width: 360, height: 360)
        .environment(\.colorScheme, .light)
    }

    func render() -> CGImage? {
        let renderer = ImageRenderer(content: self)
        renderer.scale = 3
        return renderer.cgImage
    }
}

struct AchievementPreview: View {
    let title: String
    @Environment(\.dismiss) private var dismiss
    private var previewWidth: CGFloat {
        #if os(iOS)
        if UIDevice.current.userInterfaceIdiom == .pad { return 300 }
        #endif
        return 420
    }
    @State private var hideTitle = false
    @State private var rendered: (title: String, image: CGImage)?
    private var card: AchievementCard { AchievementCard(title: title, hideTitle: hideTitle) }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    if let rendered, rendered.title == card.title {
                        let image = Image(decorative: rendered.image, scale: 3)
                        image.resizable().scaledToFit().frame(maxWidth: previewWidth)
                            .clipShape(RoundedRectangle(cornerRadius: 18))
                            .accessibilityElement().accessibilityLabel("叶えたこと、" + rendered.title)
                            .accessibilityIdentifier("achievementPreview")
                        Toggle("目標名を隠す", isOn: $hideTitle)
                            .accessibilityIdentifier("hideAchievementTitle")
                        Text(hideTitle ? "この画像には目標名やメモ、期限、アクションは入りません。" : "目標名が画像に入ります。メモ・期限・アクションは含まれません。")
                            .font(.subheadline).foregroundStyle(.secondary)
                        ShareLink(item: image, preview: SharePreview("叶えたこと", image: image)) {
                            Label("画像をシェア", systemImage: "square.and.arrow.up")
                                .frame(maxWidth: .infinity, minHeight: 34)
                        }.id(rendered.title).buttonStyle(.borderedProminent).tint(Color(red: 0.07, green: 0.38, blue: 0.30)).foregroundStyle(.white).accessibilityIdentifier("shareImage")
                    } else {
                        Text("画像を作成できませんでした。")
                        Button("再試行") { render() }
                    }
                }.padding()
            }
            .navigationTitle("達成をシェア")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { dismiss() }.accessibilityIdentifier("closeShare")
                }
            }
            .onChange(of: card.title, initial: true) { render() }
        }
        #if os(macOS)
        .frame(width: 460, height: 580)
        #endif
    }

    private func render() {
        let current = card
        rendered = current.render().map { (current.title, $0) }
    }
}

struct CardLandscape: View {
    private let pine = Color(red: 0.067, green: 0.38, blue: 0.298)
    private let ink = Color(red: 0.06, green: 0.26, blue: 0.21)
    var body: some View {
        ZStack(alignment: .topLeading) {
            LinearGradient(colors: [Color(red: 0.93, green: 0.97, blue: 0.94),
                                    Color(red: 1, green: 0.97, blue: 0.88)],
                           startPoint: .top, endPoint: .bottom)
            Circle().fill(Color(red: 1, green: 0.80, blue: 0.45))
                .frame(width: 88, height: 88).offset(x: 201, y: 236)
            Path { p in
                p.move(to: CGPoint(x: 0, y: 283))
                p.addCurve(to: CGPoint(x: 360, y: 294), control1: CGPoint(x: 119, y: 247), control2: CGPoint(x: 200, y: 337))
                p.addLine(to: CGPoint(x: 360, y: 360))
                p.addLine(to: CGPoint(x: 0, y: 360))
            }.fill(Color(red: 0.69, green: 0.84, blue: 0.73))
            Path { p in
                p.move(to: CGPoint(x: 0, y: 321))
                p.addCurve(to: CGPoint(x: 360, y: 267), control1: CGPoint(x: 204, y: 352), control2: CGPoint(x: 232, y: 240))
                p.addLine(to: CGPoint(x: 360, y: 360))
                p.addLine(to: CGPoint(x: 0, y: 360))
            }.fill(pine)
            Rectangle().fill(ink).frame(width: 3, height: 49).offset(x: 296, y: 216)
            Path { p in
                p.move(to: CGPoint(x: 299, y: 216))
                p.addLine(to: CGPoint(x: 331, y: 227))
                p.addLine(to: CGPoint(x: 299, y: 238))
            }.fill(Color(red: 0.85, green: 0.33, blue: 0.22))
        }.frame(width: 360, height: 360)
    }
}
