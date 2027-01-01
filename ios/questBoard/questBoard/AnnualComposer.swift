#if os(iOS)
import SwiftUI
import FirebaseAuth
import FirebaseFirestore

nonisolated struct AnnualDraft: Codable, Equatable {
    let batch: UUID
    var text: String
    var month: Int

    init(text: String = "", month: Int = 0) {
        batch = UUID()
        self.text = text
        self.month = month
    }

    var titles: [String] {
        text.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    var valid: Bool {
        let rows = titles
        return (1...500).contains(rows.count) && (0...12).contains(month) && rows.allSatisfy { $0.utf16.count <= 150 }
    }

    static func file(uid: String, year: Int, directory: URL) -> URL {
        let key = Data(uid.utf8).base64EncodedString().replacingOccurrences(of: "/", with: "_")
        return directory.appendingPathComponent("annual-\(year)-\(key).json")
    }

    func persist(to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(self).write(to: file, options: [.atomic, .completeFileProtection])
    }

    static func load(_ file: URL) throws -> Self? {
        guard FileManager.default.fileExists(atPath: file.path) else { return nil }
        return try JSONDecoder().decode(Self.self, from: Data(contentsOf: file))
    }

    func clear(_ file: URL) throws {
        if try Self.load(file) == self { try FileManager.default.removeItem(at: file) }
    }

    func submit(db: Firestore, uid: String, year: Int) async throws {
        guard valid else { throw CocoaError(.coderInvalidValue) }
        let collection = db.collection("users").document(uid).collection("annual")
        let rows = titles.enumerated().map { index, title in
            (batch.uuidString + "-" + String(format: "%03d", index), title)
        }
        _ = try await db.runTransaction { tx, error in
            do {
                let docs = try rows.map { try tx.getDocument(collection.document("\(year)-\($0.0)")) }
                for ((id, title), doc) in zip(rows, docs) {
                    if doc.exists {
                        let existing = try AnnualGoal.decode(doc.data() ?? [:], key: doc.documentID)
                        guard existing.title == title, existing.month == month else { throw CocoaError(.fileWriteFileExists) }
                    } else {
                        tx.setData(["id": id, "title": title, "year": year, "month": month], forDocument: doc.reference)
                    }
                }
            } catch let failure { error?.pointee = failure as NSError }
            return nil
        }
    }
}

struct AnnualComposer: View {
    let uid: String
    let year: Int
    var preview = false
    @Environment(\.dismiss) private var dismiss
    @State private var draft = AnnualDraft()
    @State private var ready = false
    @State private var busy = false
    @State private var warning = ""
    @State private var unsaved = false
    @State private var discard = false
    @FocusState private var focused: Bool
    private var file: URL { AnnualDraft.file(uid: uid, year: year, directory: .applicationSupportDirectory) }

    var body: some View {
        NavigationStack {
            Form {
                Section("やりたいこと") {
                    TextField("1行に1つずつ入力", text: $draft.text, axis: .vertical)
                        .lineLimit(3...10).focused($focused).accessibilityIdentifier("annualTitles")
                    Text("改行や複数行の貼り付けでまとめて追加できます。空行は除きます。")
                        .font(.footnote).foregroundStyle(.secondary)
                    Picker("予定月", selection: $draft.month) {
                        Text("未定").tag(0)
                        ForEach(1...12, id: \.self) { Text("\($0)月").tag($0) }
                    }
                }.disabled(!ready || busy)
                if !draft.titles.isEmpty && !draft.valid { Text("1件150文字以内、まとめて500件まで入力できます。").foregroundStyle(.red) }
                if !warning.isEmpty { Text(warning).foregroundStyle(.red) }
                else if ready && !draft.text.isEmpty { Text("下書きはこの端末に保存済みです。").font(.footnote) }
                if busy { ProgressView("年間ボードに保存中…") }
                if ready && !draft.text.isEmpty {
                    Button("下書きを破棄", role: .destructive) { discard = true }.disabled(busy)
                }
            }
            .navigationTitle("\(String(year))年の目標")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("閉じる") { if unsaved { discard = true } else { dismiss() } }.disabled(busy)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("\(draft.titles.count)件追加") { save() }
                        .disabled(!ready || busy || !draft.valid).accessibilityIdentifier("annualSubmit")
                }
            }
            .confirmationDialog("この端末の下書きを破棄しますか？", isPresented: $discard) {
                Button("破棄する", role: .destructive) {
                    do {
                        if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
                        dismiss()
                    } catch { warning = "下書きを削除できませんでした。" }
                }
            }
            .onAppear {
                guard !ready else { return }
                do {
                    draft = try AnnualDraft.load(file) ?? AnnualDraft()
                    ready = true
                    focused = true
                } catch { warning = "下書きを読み込めませんでした。端末の状態を確認してください。" }
            }
            .onChange(of: draft) { _, _ in
                guard ready else { return }
                do { try draft.persist(to: file); unsaved = false; warning = "" }
                catch { unsaved = true; warning = "下書きを保存できません。端末の空き容量を確認してください。" }
            }
        }.interactiveDismissDisabled(busy || unsaved)
    }

    private func save() {
        guard !preview, !busy, draft.valid else { return }
        guard Auth.auth().currentUser?.uid == uid else {
            warning = "ログイン状態を確認して、もう一度お試しください。"
            return
        }
        busy = true
        focused = false
        Task {
            defer { busy = false }
            do {
                try draft.persist(to: file)
                unsaved = false
                try await draft.submit(db: Firestore.firestore(), uid: uid, year: year)
                try draft.clear(file)
                dismiss()
            } catch {
                warning = "保存を完了できませんでした。接続と端末の空き容量、登録済みの目標を確認して再試行してください。"
            }
        }
    }
}
#endif
