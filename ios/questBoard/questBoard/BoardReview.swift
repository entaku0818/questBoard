#if os(iOS)
import SwiftUI
import FirebaseAuth
import FirebaseFirestore

struct ReviewSummary: Equatable {
    let heading: String
    let count: Int
    let total: Int?
    let titles: [String]

    init(year: Int, month: Int, goals: [AnnualGoal], hidden: Bool) {
        let period = String(format: "%04d-%02d-", year, month)
        let annual = goals.filter { $0.year == year }
        let records = month == 0 ? annual.filter(\.done) : goals.filter { $0.date?.hasPrefix(period) == true }
        heading = String(year) + "年" + (month == 0 ? "" : "\(month)月") + "の振り返り"
        count = records.count
        total = month == 0 ? annual.count : nil
        titles = hidden ? [] : records.sorted { ($0.date ?? "") > ($1.date ?? "") }.prefix(4).map(\.title)
    }

    var result: String {
        guard let total else { return "\(count)件達成" }
        let percent = Int((100 * Double(count) / Double(max(total, 1))).rounded())
        return "\(count) / \(total) 件達成　\(percent)%"
    }

    var caption: String { ([heading, result] + titles).joined(separator: "、") }

    @MainActor func render() -> CGImage? {
        let pine = Color(red: 0.067, green: 0.38, blue: 0.298)
        let renderer = ImageRenderer(content: ZStack(alignment: .topLeading) {
            CardLandscape()
            VStack(alignment: .leading, spacing: 0) {
                Label("QuestBoard", systemImage: "checkmark.square.fill")
                    .font(.system(size: 17, weight: .bold, design: .rounded))
                Text(verbatim: heading).font(.system(size: 21, weight: .bold)).padding(.top, 18)
                Text(verbatim: result).font(.system(size: 29, weight: .bold, design: .rounded))
                    .minimumScaleFactor(0.5).lineLimit(1).padding(.top, 8)
                if let total {
                    Capsule().fill(pine.opacity(0.14)).frame(width: 304, height: 6)
                        .overlay(alignment: .leading) {
                            Capsule().fill(pine).frame(width: 304 * CGFloat(count) / CGFloat(max(total, 1)))
                        }.padding(.vertical, 10)
                } else { Spacer().frame(height: 14) }
                ForEach(titles.indices, id: \.self) { i in
                    HStack(spacing: 7) {
                        Image(systemName: "checkmark")
                        Text(verbatim: titles[i]).lineLimit(1)
                    }.font(.system(size: 14, weight: .semibold)).frame(width: 232, height: 24, alignment: .leading)
                }
            }.frame(width: 304, alignment: .leading).padding(28).foregroundStyle(pine)
        }.frame(width: 360, height: 360).environment(\.colorScheme, .light))
        renderer.scale = 3
        return renderer.cgImage
    }
}

struct BoardReview: View {
    let uid: String
    let year: Int
    let goals: [AnnualGoal]
    let fixtures: [AnnualGoal]?
    @Environment(\.dismiss) private var dismiss
    @State private var month = 0
    @SceneStorage("review.hideGoalTitles") private var hidden = false
    @State private var loaded: (month: Int, goals: [AnnualGoal])?
    @State private var failed = false
    @State private var retry = 0
    @State private var rendered: (summary: ReviewSummary, image: CGImage)?

    private var summary: ReviewSummary? {
        if month == 0 { return ReviewSummary(year: year, month: 0, goals: goals, hidden: hidden) }
        guard let loaded, loaded.month == month else { return nil }
        return ReviewSummary(year: year, month: month, goals: loaded.goals, hidden: hidden)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    Picker("振り返る期間", selection: $month) {
                        Text("年間").tag(0)
                        ForEach(1...12, id: \.self) { Text("\($0)月").tag($0) }
                    }.pickerStyle(.menu).accessibilityIdentifier("reviewPeriod")
                    if let summary {
                        if let rendered, rendered.summary == summary {
                            let image = Image(decorative: rendered.image, scale: 3)
                            image.resizable().scaledToFit().frame(maxWidth: 320)
                                .clipShape(RoundedRectangle(cornerRadius: 16))
                                .accessibilityElement().accessibilityLabel(summary.caption)
                                .accessibilityIdentifier("reviewPreview")
                            Toggle("目標名を隠す", isOn: $hidden).accessibilityIdentifier("hideReviewTitles")
                            Text(hidden ? "目標名・写真・感想は画像に入りません。" : "達成日の新しい順に最大4件の目標名を表示します。写真や感想は画像に入りません。")
                                .font(.footnote).foregroundStyle(.secondary)
                            ShareLink(item: image, preview: SharePreview(summary.heading, image: image)) {
                                Label("画像をシェア", systemImage: "square.and.arrow.up")
                                    .frame(maxWidth: .infinity, minHeight: 34)
                            }.id(summary.caption).buttonStyle(.borderedProminent).accessibilityIdentifier("shareReview")
                        } else {
                            Button("画像を作り直す") { render(summary) }
                        }
                    } else if failed {
                        Text("達成記録を読み込めませんでした。通信状態を確認してください。")
                        Button("再試行") { retry += 1 }
                    } else { ProgressView("達成記録を読み込み中…") }
                }.padding()
            }
            .navigationTitle("振り返り").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { dismiss() }.accessibilityIdentifier("closeReview")
                }
            }
        }
        .onChange(of: summary, initial: true) { _, value in render(value) }
        .task(id: [month, retry]) { await load(month) }
    }

    private func render(_ value: ReviewSummary?) {
        rendered = value.flatMap { summary in summary.render().map { (summary, $0) } }
    }

    private func load(_ selected: Int) async {
        failed = false
        loaded = nil
        guard selected != 0 else { return }
        if let fixtures { loaded = (selected, fixtures); return }
        // Completion can fall outside the goal's planning year.
        let prefix = String(format: "%04d-%02d-", year, selected)
        do {
            guard Auth.auth().currentUser?.uid == uid else { throw CancellationError() }
            let result = try await Firestore.firestore().collection("users").document(uid).collection("annual")
                .whereField("date", isGreaterThanOrEqualTo: prefix + "01")
                .whereField("date", isLessThan: prefix + "32").getDocuments(source: .server)
            guard !Task.isCancelled, month == selected else { return }
            guard Auth.auth().currentUser?.uid == uid else { throw CancellationError() }
            loaded = (selected, try result.documents.map { try AnnualGoal.decode($0.data(), key: $0.documentID) })
        } catch {
            if !Task.isCancelled && month == selected { failed = true }
        }
    }
}
#endif
