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
    let bucketId: String?
    var done: Bool { !(date ?? "").isEmpty }
    var key: String { "\(year)-\(id)" }

    static func decode(_ data: [String: Any], key: String) throws -> AnnualGoal {
        let goal = try Firestore.Decoder().decode(Self.self, from: data)
        guard goal.key == key, !goal.id.isEmpty, (0...12).contains(goal.month) else {
            throw CocoaError(.coderReadCorrupt)
        }
        return goal
    }

    static func carry(_ goals: [AnnualGoal], year: Int, db: Firestore, uid: String) async throws -> Int {
        let pending = goals.filter { $0.year == year && !$0.done }
        guard !pending.isEmpty, year < 9999 else { return 0 }
        let collection = db.collection("users").document(uid).collection("annual")
        let result = try await db.runTransaction { tx, error -> Any? in
            do {
                var additions: [(DocumentReference, [String: Any])] = []
                for goal in pending {
                    let target = collection.document("\(year + 1)-\(goal.id)")
                    if try tx.getDocument(target).exists { continue }
                    let source = try tx.getDocument(collection.document(goal.key))
                    guard var data = source.data() else { continue }
                    let latest = try Self.decode(data, key: source.documentID)
                    guard !latest.done else { continue }
                    guard latest.title == goal.title, latest.month == goal.month,
                          latest.bucketId == goal.bucketId, latest.note == goal.note,
                          latest.photo == goal.photo else {
                        throw CocoaError(.fileReadUnknown)
                    }
                    data["year"] = year + 1
                    data.removeValue(forKey: "position")
                    additions.append((target, data))
                }
                for (target, data) in additions { tx.setData(data, forDocument: target) }
                return NSNumber(value: additions.count)
            } catch let failure {
                error?.pointee = failure as NSError
                return nil
            }
        }
        guard let count = result as? NSNumber else { throw CocoaError(.fileWriteUnknown) }
        return count.intValue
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
    @State private var carryCandidates: [AnnualGoal] = []
    @State private var confirmCarry = false
    @State private var carryMessage = ""
    @State private var recording: AnnualGoal?
    @State private var reviewing = false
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
                    }.accessibilityLabel("前年").disabled(year <= 1)
                    Spacer()
                    Text("\(String(year))年").font(.title2.bold())
                    Spacer()
                    Button { year += 1 } label: {
                        Image(systemName: "chevron.right").frame(width: 44, height: 44)
                    }.accessibilityLabel("翌年").disabled(year >= 9999)
                }.buttonStyle(.borderless)
                if let goals {
                    let fraction = Double(done) / Double(max(goals.count, 1))
                    HStack {
                        Text("\(done) / \(goals.count) 件達成")
                        Spacer()
                        Text("\(Int((fraction * 100).rounded()))%").bold()
                    }
                    ProgressView(value: fraction)
                    Button { reviewing = true } label: {
                        Label("振り返り画像を作る", systemImage: "photo.on.rectangle")
                    }.disabled(!status.isEmpty)
                }
                if !carryMessage.isEmpty { Text(carryMessage).font(.footnote) }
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
            if let goals, previewGoals == nil, year < 9999, goals.contains(where: { !$0.done }) {
                Section {
                    Button {
                        carryCandidates = goals.filter { !$0.done }
                        confirmCarry = true
                    } label: { Label("未達成の目標を翌年に引き継ぐ", systemImage: "calendar.badge.plus") }
                    .disabled(!status.isEmpty)
                }
            }
        }
        .confirmationDialog("未達成の目標を翌年にコピーしますか？", isPresented: $confirmCarry) {
            Button("\(String(year + 1))年に引き継ぐ") { carryForward() }
        } message: {
            Text("元の予定は残ります。翌年に登録済みの目標や、すでに達成した目標は除きます。")
        }
        .navigationTitle("年間ボード")
        .toolbar {
            if previewGoals == nil {
                ToolbarItem(placement: .primaryAction) {
                    Button { composing = true } label: { Label("目標を追加", systemImage: "plus") }
                }
            }
        }
        .sheet(isPresented: $reviewing) {
            if let goals, status.isEmpty {
                BoardReview(uid: uid, year: year, goals: goals, fixtures: previewGoals)
            } else {
                ContentUnavailableView("年間ボードを再読み込みしてください", systemImage: "wifi.exclamationmark")
            }
        }
        .sheet(item: $recording) { AnnualReflection(uid: uid, goal: $0, preview: previewGoals != nil) }
        .sheet(isPresented: $composing) { AnnualComposer(uid: uid, year: year) }
        .disabled(saving)
        .onAppear(perform: listen)
        .onChange(of: year) { _, _ in carryMessage = ""; listen() }
        .onDisappear { session = UUID(); listener?.remove(); listener = nil }
        .alert("予定月を保存できませんでした", isPresented: $failed) {
            Button("最新の内容を確認", action: listen)
        } message: { Text("接続状態や別端末での変更を確認してください。") }
    }

    private func carryForward() {
        guard !saving, Auth.auth().currentUser?.uid == uid else { return }
        saving = true
        carryMessage = ""
        let selected = carryCandidates
        Task {
            defer { saving = false }
            do {
                let count = try await AnnualGoal.carry(selected, year: year, db: Firestore.firestore(), uid: uid)
                carryMessage = count > 0 ? "\(String(year + 1))年に\(count)件引き継ぎました。" : "新しく引き継ぐ目標はありません。"
            } catch {
                carryMessage = "引き継げませんでした。通信状態と最新の目標を確認して再試行してください。"
            }
        }
    }

    private func row(_ goal: AnnualGoal) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label(goal.title, systemImage: goal.done ? "checkmark.circle.fill" : "circle")
                .font(.headline).accessibilityLabel(goal.title + (goal.done ? " 達成済み" : " 未達成"))
            if previewGoals == nil {
                ViewThatFits(in: .horizontal) {
                    HStack { monthMenu(goal); Spacer(); recordButton(goal) }
                    VStack(alignment: .leading) { monthMenu(goal); recordButton(goal) }
                }
            } else if !uid.isEmpty { recordButton(goal) }
            if goal.done, let date = goal.date {
                Text(date + " 達成").font(.caption).foregroundStyle(.secondary)
                if let note = goal.note, !note.isEmpty { Text(note) }
                if let photo = goal.photo { AnnualPhoto(photo: photo).id(photo) }
            }
        }
        .padding(.vertical, 4)
    }

    private func recordButton(_ goal: AnnualGoal) -> some View {
        Button { recording = goal } label: {
            Text(goal.done ? "記録を編集" : "達成を記録")
                .fixedSize(horizontal: true, vertical: false).frame(minHeight: 44)
        }.buttonStyle(.borderless)
        .accessibilityHint(goal.title)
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
        } label: { Text("予定月を変更").fixedSize(horizontal: true, vertical: false).frame(minHeight: 44) }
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

struct AnnualPhoto: View {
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
