#if os(iOS)
import SwiftUI
import FirebaseAuth
import FirebaseFirestore

nonisolated struct AnnualGoal: Codable, Identifiable {
    let id: String
    let year: Int
    let month: Int
    let title: String
    let date: String?
    let note: String?
    let photo: String?
    let position: Int?
    var done: Bool { !(date ?? "").isEmpty }
    var key: String { "\(year)-\(id)" }

    static func decode(_ data: [String: Any], key: String) throws -> AnnualGoal {
        let goal = try Firestore.Decoder().decode(Self.self, from: data)
        guard goal.key == key, !goal.id.isEmpty, (0...12).contains(goal.month) else {
            throw CocoaError(.coderReadCorrupt)
        }
        return goal
    }

    func move(to month: Int, db: Firestore, uid: String) async throws {
        guard (0...12).contains(month) else { throw CocoaError(.coderInvalidValue) }
        let ref = db.collection("users").document(uid).collection("annual").document(key)
        _ = try await db.runTransaction { tx, error in
            do {
                let snapshot = try tx.getDocument(ref)
                let latest = try Self.decode(snapshot.data() ?? [:], key: snapshot.documentID)
                guard latest.month == self.month, latest.title == self.title else {
                    throw CocoaError(.fileWriteFileExists)
                }
                tx.updateData(["month": month], forDocument: ref)
            } catch let failure { error?.pointee = failure as NSError }
            return nil
        }
    }
}

struct AnnualBoard: View {
    let uid: String
    var previewGoals: [AnnualGoal]? = nil
    @State private var year = Calendar(identifier: .gregorian).component(.year, from: Date())
    @State private var goals: [AnnualGoal]?
    @State private var listener: ListenerRegistration?
    @State private var session = UUID()
    @State private var status = ""
    @State private var composing = false
    @State private var saving = false
    @State private var failed = false

    private var done: Int { goals?.filter(\.done).count ?? 0 }
    private func label(_ month: Int) -> String { month == 0 ? "未定" : "\(month)月" }

    var body: some View {
        List {
            Section {
                HStack {
                    Button { year -= 1 } label: {
                        Image(systemName: "chevron.left").frame(width: 44, height: 44)
                    }.accessibilityLabel("前年")
                    Spacer()
                    Text("\(String(year))年").font(.title2.bold())
                    Spacer()
                    Button { year += 1 } label: {
                        Image(systemName: "chevron.right").frame(width: 44, height: 44)
                    }.accessibilityLabel("翌年")
                }.buttonStyle(.borderless)
                if let goals {
                    let fraction = Double(done) / Double(max(goals.count, 1))
                    HStack {
                        Text("\(done) / \(goals.count) 件達成")
                        Spacer()
                        Text("\(Int((fraction * 100).rounded()))%").bold()
                    }
                    ProgressView(value: fraction)
                }
                if saving { ProgressView("保存中…") }
                if !status.isEmpty {
                    Text(status).font(.footnote)
                    Button("再接続", action: listen)
                } else if goals == nil { ProgressView("読み込み中…") }
            }
            if let goals {
                if goals.isEmpty {
                    ContentUnavailableView("この年の目標はありません", systemImage: "calendar")
                }
                ForEach(0...12, id: \.self) { month in
                    let group = goals.filter { $0.month == month }
                    if !group.isEmpty {
                        Section(label(month)) {
                            ForEach(group) { goal in row(goal) }
                        }
                    }
                }
            }
        }
        .navigationTitle("年間ボード")
        .toolbar {
            if previewGoals == nil {
                ToolbarItem(placement: .primaryAction) {
                    Button { composing = true } label: { Label("目標を追加", systemImage: "plus") }
                }
            }
        }
        .sheet(isPresented: $composing) { AnnualComposer(uid: uid, year: year) }
        .disabled(saving)
        .onAppear(perform: listen)
        .onChange(of: year) { _, _ in listen() }
        .onDisappear { session = UUID(); listener?.remove(); listener = nil }
        .alert("予定月を保存できませんでした", isPresented: $failed) {
            Button("最新の内容を確認", action: listen)
        } message: { Text("接続状態や別端末での変更を確認してください。") }
    }

    private func row(_ goal: AnnualGoal) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(goal.title, systemImage: goal.done ? "checkmark.circle.fill" : "circle")
                .font(.headline).accessibilityLabel(goal.title + (goal.done ? " 達成済み" : " 未達成"))
            if previewGoals == nil { monthMenu(goal) }
            if goal.done, let date = goal.date {
                Text(date + " 達成").font(.caption).foregroundStyle(.secondary)
                if let note = goal.note, !note.isEmpty { Text(note) }
                if let photo = goal.photo { AnnualPhoto(photo: photo).id(photo) }
            }
        }
        .padding(.vertical, 4)
    }

    private func monthMenu(_ goal: AnnualGoal) -> some View {
        Menu {
            ForEach(0...12, id: \.self) { month in
                Button(label(month)) {
                    guard !saving, Auth.auth().currentUser?.uid == uid else { return }
                    saving = true
                    Task {
                        defer { saving = false }
                        do { try await goal.move(to: month, db: Firestore.firestore(), uid: uid) }
                        catch { failed = true }
                    }
                }.disabled(month == goal.month)
            }
        } label: { Label("予定月を変更", systemImage: "calendar").frame(minHeight: 44) }
        .buttonStyle(.borderless).disabled(!status.isEmpty)
    }

    private func listen() {
        if let previewGoals {
            goals = previewGoals.filter { $0.year == year }
            return
        }
        listener?.remove()
        session = UUID()
        let current = session
        goals = nil
        status = ""
        listener = Firestore.firestore().collection("users").document(uid).collection("annual")
            .whereField("year", isEqualTo: year)
            .addSnapshotListener(includeMetadataChanges: true) { snapshot, error in
                Task { @MainActor in
                    guard session == current else { return }
                    guard Auth.auth().currentUser?.uid == uid, error == nil, let snapshot else {
                        goals = nil
                        status = "年間ボードに接続できませんでした。"
                        return
                    }
                    if snapshot.metadata.isFromCache {
                        status = "接続待ちです。最新の内容と異なる場合があります。"
                        return
                    }
                    guard !snapshot.metadata.hasPendingWrites else { return }
                    let records = snapshot.documents.compactMap { try? AnnualGoal.decode($0.data(), key: $0.documentID) }
                    goals = records.sorted { ($0.position ?? .max) < ($1.position ?? .max) }
                    status = records.count == snapshot.documents.count ? "" : "読み込めない目標があるため集計は一部のみです。"
                }
            }
    }
}

private struct AnnualPhoto: View {
    let photo: String
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 240)
                    .clipShape(RoundedRectangle(cornerRadius: 12)).accessibilityLabel("達成時の写真")
            } else if failed { Text("写真を表示できませんでした").font(.caption) }
            else { ProgressView() }
        }.task {
            guard photo.hasPrefix("data:image/jpeg;base64,"),
                  let data = Data(base64Encoded: String(photo.dropFirst("data:image/jpeg;base64,".count))),
                  let source = UIImage(data: data),
                  let thumbnail = await source.byPreparingThumbnail(ofSize: CGSize(width: 640, height: 640))
            else { failed = true; return }
            image = thumbnail
        }
    }
}
#endif
