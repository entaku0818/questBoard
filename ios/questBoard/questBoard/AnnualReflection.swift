#if os(iOS)
import SwiftUI
import PhotosUI
import FirebaseAuth
import FirebaseFirestore

nonisolated struct ReflectionDraft: Codable, Equatable {
    struct Record: Codable, Equatable {
        var date: String?
        var note: String?
        var photo: String?

        init(_ goal: AnnualGoal) {
            date = goal.date
            note = goal.note
            photo = goal.photo
        }
    }

    struct Destination: Codable, Equatable {
        let key: String
        let title: String
        let bucketId: String?

        init(_ goal: AnnualGoal) {
            key = goal.key
            title = goal.title
            bucketId = goal.bucketId
        }
    }

    // Build 1 drafts have no destination metadata. Require confirmation before adopting one.
    private(set) var destination: Destination?
    let original: Record
    var value: Record

    init(_ goal: AnnualGoal) {
        destination = Destination(goal)
        original = Record(goal)
        value = original
        if !goal.done { value.date = Self.formatter.string(from: Date()) }
    }

    func matches(_ goal: AnnualGoal) -> Bool { destination == Destination(goal) }

    func mergingChanges(from goal: AnnualGoal) -> ReflectionDraft? {
        // Never restore a deleted achievement or move a draft to a different goal.
        guard matches(goal), goal.done, !(original.date ?? "").isEmpty else { return nil }
        var merged = ReflectionDraft(goal)
        for field in [\Record.date, \Record.note, \Record.photo] {
            let previous = original[keyPath: field]
            let local = value[keyPath: field]
            let remote = merged.original[keyPath: field]
            if local == previous { continue }
            guard remote == previous || remote == local else { return nil }
            merged.value[keyPath: field] = local
        }
        return merged
    }

    mutating func confirmDestination(_ goal: AnnualGoal) {
        destination = Destination(goal)
    }

    static var formatter: DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    static func file(uid: String, goal: AnnualGoal, directory: URL = .applicationSupportDirectory) -> URL {
        let key = Data((uid + "\u{0}" + goal.key).utf8).base64EncodedString().replacingOccurrences(of: "/", with: "_")
        return directory.appendingPathComponent("reflection-" + key + ".json")
    }

    func persist(_ file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(self).write(to: file, options: [.atomic, .completeFileProtection])
    }

    static func photo(_ data: Data) throws -> String {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 640
              ] as CFDictionary),
              let jpeg = UIImage(cgImage: image).jpegData(compressionQuality: 0.72)
        else { throw CocoaError(.fileReadCorruptFile) }
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }

    static func undo(_ goal: AnnualGoal, db: Firestore, uid: String) async throws {
        guard goal.done else { return }
        let user = db.collection("users").document(uid)
        let annual = user.collection("annual")
        let target = annual.document(goal.key)
        var siblings: [DocumentReference] = []
        if let id = goal.bucketId {
            let linked = try await annual.whereField("bucketId", isEqualTo: id).getDocuments(source: .server)
            siblings = linked.documents.filter { $0.documentID != goal.key }.map(\.reference)
        }
        let related = siblings
        _ = try await db.runTransaction { tx, error in
            do {
                let current = try tx.getDocument(target)
                let latest = try AnnualGoal.decode(current.data() ?? [:], key: current.documentID)
                guard latest.bucketId == goal.bucketId, latest.title == goal.title,
                      Record(latest) == Record(goal) else { throw CocoaError(.fileWriteFileExists) }
                let stillDone = try related.contains { ref in
                    guard let data = try tx.getDocument(ref).data() else { return false }
                    let other = try AnnualGoal.decode(data, key: ref.documentID)
                    return other.bucketId == goal.bucketId && other.done
                }
                if !stillDone, let id = goal.bucketId, let raw = try tx.getDocument(user).data()?["bucketList"] {
                    guard var rows = raw as? [[String: Any]] else { throw CocoaError(.coderReadCorrupt) }
                    if let index = rows.firstIndex(where: { $0["id"] as? String == id }),
                       let previous = rows[index]["beforeAnnual"] as? String {
                        if rows[index]["status"] as? String == "完了" { rows[index]["status"] = previous }
                        rows[index].removeValue(forKey: "beforeAnnual")
                        tx.updateData(["bucketList": rows, "updatedAt": Int64(Date().timeIntervalSince1970 * 1000)], forDocument: user)
                    }
                }
                tx.updateData(["date": FieldValue.delete(), "note": FieldValue.delete(),
                               "photo": FieldValue.delete()], forDocument: target)
            } catch let failure { error?.pointee = failure as NSError }
            return nil
        }
    }

    func submit(_ goal: AnnualGoal, db: Firestore, uid: String) async throws {
        guard let date = value.date, Self.formatter.date(from: date) != nil else { throw CocoaError(.coderInvalidValue) }
        let user = db.collection("users").document(uid)
        let target = user.collection("annual").document(goal.key)
        _ = try await db.runTransaction { tx, error in
            do {
                let snapshot = try tx.getDocument(target)
                let latest = try AnnualGoal.decode(snapshot.data() ?? [:], key: snapshot.documentID)
                guard matches(goal), matches(latest) else { throw CocoaError(.fileWriteFileExists) }
                if Record(latest) == value { return nil }
                guard Record(latest) == original else { throw CocoaError(.fileWriteFileExists) }
                if !latest.done, let id = latest.bucketId,
                   let raw = try tx.getDocument(user).data()?["bucketList"] {
                    guard var rows = raw as? [[String: Any]] else { throw CocoaError(.coderReadCorrupt) }
                    if let index = rows.firstIndex(where: { $0["id"] as? String == id }),
                       rows[index]["status"] as? String != "完了" {
                        rows[index]["beforeAnnual"] = rows[index]["status"] as? String ?? "未着手"
                        rows[index]["status"] = "完了"
                        tx.updateData(["bucketList": rows, "updatedAt": Int64(Date().timeIntervalSince1970 * 1000)], forDocument: user)
                    }
                }
                var fields: [AnyHashable: Any] = ["date": date]
                fields["note"] = value.note as Any? ?? FieldValue.delete()
                fields["photo"] = value.photo as Any? ?? FieldValue.delete()
                tx.updateData(fields, forDocument: target)
            } catch let failure { error?.pointee = failure as NSError }
            return nil
        }
    }
}

struct AnnualReflection: View {
    let uid: String
    let goal: AnnualGoal
    let preview: Bool
    @Environment(\.dismiss) private var dismiss
    @State private var draft: ReflectionDraft
    @State private var picker: PhotosPickerItem?
    @State private var busy = false
    @State private var warning = ""
    @State private var ready = false
    @State private var unsaved = false
    @State private var discard = false
    @State private var confirmUndo = false
    @State private var confirmTarget = false
    @State private var finished = false
    private var file: URL { ReflectionDraft.file(uid: uid, goal: goal) }

    init(uid: String, goal: AnnualGoal, preview: Bool) {
        self.preview = preview
        self.uid = uid
        self.goal = goal
        _draft = State(initialValue: ReflectionDraft(goal))
    }

    private var needsResolution: Bool {
        draft.original != ReflectionDraft.Record(goal) && draft.value != ReflectionDraft.Record(goal)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(goal.title) {
                    DatePicker("達成日", selection: Binding(get: {
                        ReflectionDraft.formatter.date(from: draft.value.date ?? "") ?? Date()
                    }, set: { draft.value.date = ReflectionDraft.formatter.string(from: $0) }), displayedComponents: .date)
                    TextField("感想", text: Binding(get: { draft.value.note ?? "" }, set: { draft.value.note = $0 }), axis: .vertical)
                        .lineLimit(3...8).accessibilityIdentifier("reflectionNote")
                    PhotosPicker(selection: $picker, matching: .images) {
                        Label("写真を選ぶ", systemImage: "photo")
                    }
                    if let photo = draft.value.photo {
                        AnnualPhoto(photo: photo).id(photo)
                        Button("写真を外す") { draft.value.photo = nil }
                    }
                }.disabled(!ready || busy)
                if busy { ProgressView("処理中…") }
                if !warning.isEmpty { Text(warning).foregroundStyle(.red) }
                if ready && !draft.matches(goal) {
                    Section {
                        Text(draft.destination.map { "「\($0.title)」の下書きです。目標名または人生リストの連携先が変わりました。" }
                             ?? "以前のバージョンで保存した下書きです。保存先の目標を確認してください。")
                        Button("保存先を確認") { confirmTarget = true }
                            .disabled(busy)
                            .alert("「\(goal.title)」の記録として使用しますか？", isPresented: $confirmTarget) {
                                Button("キャンセル", role: .cancel) {}
                                Button("この目標に使う") { draft.confirmDestination(goal) }
                            } message: {
                                Text("写真と感想を確認し、保存ボタンで登録してください。")
                            }
                    }
                }
                if ready && draft.matches(goal) && needsResolution {
                    Section("別の端末で記録が変更されました") {
                        if let merged = draft.mergingChanges(from: goal) {
                            Text("変更した項目が異なります。両方の変更を下書きに反映し、内容を確認してから保存してください。")
                            Button("両方の変更を下書きに反映") { draft = merged }
                                .disabled(busy)
                        } else {
                            Text("この下書きはそのまま保存できません。必要な内容を控えてから下書きを破棄すると、最新の記録を確認できます。")
                        }
                    }
                }
                if goal.done && !preview {
                    Button("達成を取り消す", role: .destructive) { confirmUndo = true }
                        .disabled(busy || !ready)
                        .confirmationDialog("達成を取り消しますか？", isPresented: $confirmUndo) {
                            Button("記録を削除して未達成に戻す", role: .destructive) { undo() }
                        } message: {
                            Text("この年の達成日・感想・写真と、この端末の下書きを削除します。目標と予定月は残ります。")
                        }
                }
                Button("下書きを破棄", role: .destructive) { discard = true }.disabled(busy)
            }
            .navigationTitle("達成を記録")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { if unsaved { discard = true } else { dismiss() } }.disabled(busy)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") { save() }.disabled(preview || !ready || busy || !draft.matches(goal) || needsResolution)
                }
            }
            .confirmationDialog("下書きを破棄して閉じますか？", isPresented: $discard) {
                Button("破棄する", role: .destructive) {
                    do {
                        if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
                        finished = true
                        draft = ReflectionDraft(goal)
                        dismiss()
                    } catch { warning = "下書きを削除できませんでした。" }
                }
            }
            .onAppear {
                guard !ready else { return }
                do {
                    if FileManager.default.fileExists(atPath: file.path) {
                        let loaded = try JSONDecoder().decode(ReflectionDraft.self, from: Data(contentsOf: file))
                        // A previous save may have succeeded before local cleanup failed.
                        draft = loaded.matches(goal) && goal.done && loaded.value == ReflectionDraft.Record(goal)
                            ? ReflectionDraft(goal) : loaded
                    }
                    ready = true
                } catch { warning = "下書きを読み込めませんでした。" }
            }
            .onChange(of: draft) { _, _ in
                guard !finished else { return }
                do { try draft.persist(file); unsaved = false; warning = "" }
                catch { unsaved = true; warning = "下書きを保存できません。端末の空き容量を確認してください。" }
            }
            .onChange(of: picker) { _, selection in
                guard let selection else { return }
                busy = true
                Task {
                    defer { busy = false; picker = nil }
                    do {
                        guard let data = try await selection.loadTransferable(type: Data.self) else { throw CocoaError(.fileReadCorruptFile) }
                        draft.value.photo = try await Task.detached { try ReflectionDraft.photo(data) }.value
                    } catch { warning = "写真を読み込めませんでした。別の写真を選んでください。" }
                }
            }
        }.interactiveDismissDisabled(busy || unsaved)
    }

    private func undo() {
        guard !busy, !preview, Auth.auth().currentUser?.uid == uid else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                try await ReflectionDraft.undo(goal, db: Firestore.firestore(), uid: uid)
                finished = true
                if FileManager.default.fileExists(atPath: file.path) {
                    do { try FileManager.default.removeItem(at: file) }
                    catch {
                        ready = false
                        warning = "達成を取り消しました。端末の下書きが残っているので「下書きを破棄」を選んでください。"
                        return
                    }
                }
                dismiss()
            } catch {
                warning = "達成を取り消せませんでした。接続状態と最新の記録を確認してください。"
            }
        }
    }

    private func save() {
        guard !preview, !busy, Auth.auth().currentUser?.uid == uid else { warning = "ログイン状態を確認してください。"; return }
        busy = true
        Task {
            defer { busy = false }
            do {
                try draft.persist(file)
                unsaved = false
                try await draft.submit(goal, db: Firestore.firestore(), uid: uid)
                if try JSONDecoder().decode(ReflectionDraft.self, from: Data(contentsOf: file)) == draft {
                    try FileManager.default.removeItem(at: file)
                }
                finished = true
                dismiss()
            } catch {
                warning = "保存を完了できませんでした。通信状態、空き容量、別端末での変更を確認してください。"
            }
        }
    }
}
#endif
