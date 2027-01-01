import SwiftUI

struct LifeStore {
    let file: URL

    static var device: LifeStore {
        var directory = URL.applicationSupportDirectory
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-QuestUITest") {
            directory = directory.appending(path: "UITests")
        }
        #endif
        return LifeStore(file: directory.appending(path: "questboard-life.json"))
    }

    func load() throws -> [BucketItem] {
        guard FileManager.default.fileExists(atPath: file.path) else { return [] }
        return try JSONDecoder().decode([BucketItem].self, from: Data(contentsOf: file))
    }

    func save(_ items: [BucketItem]) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(items).write(to: file, options: .atomic)
    }
}

struct ContentView: View {
    @State private var items: [BucketItem] = []
    @State private var editing: BucketItem?
    @State private var deleting: BucketItem?
    @State private var query = ""
    @State private var loaded = false
    @State private var error = false
    private let store = LifeStore.device
    private let accent = Color(red: 0.07, green: 0.38, blue: 0.30)
    private var filtered: [BucketItem] {
        items.filter { query.isEmpty || $0.title.localizedStandardContains(query) || $0.category.localizedStandardContains(query) }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("叶えたこと").font(.subheadline)
                        Text("\(items.filter(\.isDone).count) / \(items.count) 件")
                            .font(.largeTitle.bold()).monospacedDigit()
                        ProgressView(value: Double(items.filter(\.isDone).count), total: Double(max(items.count, 1)))
                        Text("この端末に保存中").font(.caption).foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 10)
                }
                if !loaded {
                    Button("読み込みを再試行", action: load)
                } else if items.isEmpty {
                    ContentUnavailableView {
                        Label("最初の目標を決めよう", systemImage: "flag.fill")
                    } description: {
                        Text("いつかやってみたいことを、ひとつ書いてみましょう。")
                    } actions: {
                        Button("目標を追加", action: add).buttonStyle(.borderedProminent)
                    }
                } else if filtered.isEmpty {
                    ContentUnavailableView.search(text: query)
                } else {
                    ForEach(filtered) { item in
                        HStack(spacing: 10) {
                            Button {
                                var next = item
                                next.status = item.isDone ? (item.beforeCheck ?? "未着手") : "完了"
                                next.beforeCheck = item.isDone ? nil : item.status
                                _ = commit(next)
                            } label: {
                                Image(systemName: item.isDone ? "checkmark.circle.fill" : "circle")
                                    .font(.title2).frame(width: 44, height: 44)
                            }
                            .buttonStyle(.borderless)
                            .accessibilityLabel(item.title + (item.isDone ? "の達成を取り消す" : "を達成"))
                            Button { editing = item } label: {
                                VStack(alignment: .leading, spacing: 5) {
                                    Text(item.title).font(.headline).strikethrough(item.isDone)
                                    Text([item.category,item.status,item.deadline].filter { !$0.isEmpty }.joined(separator: " · "))
                                        .font(.caption).foregroundStyle(.secondary)
                                }.frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                            }.buttonStyle(.plain)
                        }
                        .swipeActions {
                            Button("削除", role: .destructive) { deleting = item }
                        }
                    }
                }
            }
            .navigationTitle("人生リスト")
            .searchable(text: $query, prompt: "目標名・カテゴリで検索")
            .toolbar {
                Button(action: add) { Label("追加", systemImage: "plus") }
                    .accessibilityIdentifier("addGoal").disabled(!loaded)
            }
            .sheet(item: $editing) { item in
                GoalEditor(item: item, save: commit)
            }
            .confirmationDialog("この目標を削除しますか？", isPresented: Binding(
                get: { deleting != nil }, set: { if !$0 { deleting = nil } }
            ), presenting: deleting) { item in
                Button("削除", role: .destructive) {
                    if !persist(items.filter { $0.id != item.id }) { error = true }
                }
            }
            .alert("端末のデータを読み書きできませんでした", isPresented: $error) {
                Button("閉じる") {}
            }
            .onAppear { if !loaded { load() } }
        }.tint(accent)
        #if os(macOS)
        .frame(minWidth: 440, minHeight: 520)
        #endif
    }

    private func load() {
        do { items = try store.load(); loaded = true }
        catch { self.error = true }
    }

    private func add() {
        editing = BucketItem(title: "", createdAt: Date().ISO8601Format())
    }

    private func commit(_ item: BucketItem) -> Bool {
        var next = items
        if let index = next.firstIndex(where: { $0.id == item.id }) {
            next[index] = item
        } else {
            next.append(item)
        }
        let saved = persist(next)
        if !saved && editing == nil { error = true }
        return saved
    }

    private func persist(_ next: [BucketItem]) -> Bool {
        do { try store.save(next); items = next; return true }
        catch { return false }
    }
}

private struct GoalEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State var item: BucketItem
    let save: (BucketItem) -> Bool
    @State private var failed = false
    @State private var actionText = ""
    @FocusState private var focused: Bool
    private var title: String { item.title.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Form {
                Section("やりたいこと") {
                    TextField("目標名", text: $item.title, axis: .vertical)
                        .focused($focused).accessibilityIdentifier("goalTitle")
                    if title.utf16.count > 100 { Text("100文字以内で入力してください。").foregroundStyle(.red) }
                    Picker("カテゴリ", selection: $item.category) {
                        ForEach(BucketCategory.allCases, id: \.rawValue) { Text($0.rawValue).tag($0.rawValue) }
                    }
                    Picker("状態", selection: $item.status) {
                        ForEach(BucketStatus.allCases, id: \.rawValue) { Text($0.rawValue).tag($0.rawValue) }
                    }.onChange(of: item.status) { _, _ in item.beforeCheck = nil }
                    Toggle("期限を設定", isOn: Binding(
                        get: { !item.deadline.isEmpty },
                        set: { item.deadline = $0 ? Self.day.string(from: Date()) : "" }
                    ))
                    if !item.deadline.isEmpty {
                        DatePicker("期限", selection: Binding(
                            get: { Self.day.date(from: item.deadline) ?? Date() },
                            set: { item.deadline = Self.day.string(from: $0) }
                        ), displayedComponents: .date)
                    }
                    TextField("メモ", text: $item.notes, axis: .vertical).lineLimit(2...6)
                }
                Section("次のアクション") {
                    ForEach(item.actions ?? []) { action in
                        Button {
                            guard let index = item.actions?.firstIndex(where: { $0.id == action.id }) else { return }
                            item.actions?[index].done.toggle()
                        } label: { Label(action.text, systemImage: action.done ? "checkmark.circle.fill" : "circle") }
                    }.onDelete { item.actions?.remove(atOffsets: $0) }
                    HStack {
                        TextField("アクション名", text: $actionText)
                        Button("追加") {
                            item.actions = (item.actions ?? []) + [BucketAction(text: actionText)]
                            actionText = ""
                        }.disabled(actionText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
                if failed { Text("保存できませんでした。空き容量をご確認ください。").foregroundStyle(.red) }
            }
            .formStyle(.grouped)
            .navigationTitle("目標の編集")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        item.title = title
                        if save(item) { dismiss() } else { failed = true }
                    }.disabled(title.isEmpty || title.utf16.count > 100).accessibilityIdentifier("saveGoal")
                }
            }
            .onAppear { focused = item.title.isEmpty }
        }
        #if os(macOS)
        .frame(width: 460, height: 560)
        #endif
    }

    private static let day: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
}
