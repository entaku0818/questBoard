import SwiftUI

struct GoalDraft: Codable, Equatable {
    var item: BucketItem
    var actionText: String
    var originalStatus: String
}

struct LifeStore {
    func draftURL(for id: String?) -> URL {
        let key = id.map { Data($0.utf8).base64EncodedString().replacingOccurrences(of: "/", with: "_") } ?? "new"
        return file.appendingPathExtension("draft-" + key)
    }

    func draft(for id: String?) throws -> GoalDraft? {
        let url = draftURL(for: id)
        guard FileManager.default.fileExists(atPath: url.path) else { return nil }
        return try JSONDecoder().decode(GoalDraft.self, from: Data(contentsOf: url))
    }

    func writeDraft(_ draft: GoalDraft?, for id: String?) throws {
        let url = draftURL(for: id)
        guard let draft else {
            if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
            return
        }
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(draft).write(to: url, options: .atomic)
    }

    func appendSuggestion(_ title: String, to newItem: BucketItem) throws {
        var pending = try draft(for: nil) ?? GoalDraft(item: newItem, actionText: "", originalStatus: newItem.status)
        guard !pending.item.goalTitles(splitLines: true).contains(title) else { return }
        if !pending.item.title.isEmpty && !pending.item.title.hasSuffix("\n") { pending.item.title += "\n" }
        pending.item.title += title
        try writeDraft(pending, for: nil)
    }

    let file: URL

    static var device: LifeStore {
        var directory = URL.applicationSupportDirectory
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-QuestUITest") {
            directory = directory.appending(path: "UITests")
            if let run = ProcessInfo.processInfo.environment["QUEST_RUN"], let id = UUID(uuidString: run) {
                directory = directory.appending(path: id.uuidString)
            }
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
    @State private var sharing: BucketItem?
    @State private var cloud = false
    @State private var guide = false
    @State private var addAfterGuide: String?
    @State private var sorting = false
    @State private var query = ""
    @State private var loaded = false
    @State private var error = false
    private let store = LifeStore.device
    @Environment(\.colorScheme) private var scheme
    private var accent: Color {
        scheme == .dark ? Color(red: 0.41, green: 0.85, blue: 0.70) : Color(red: 0.07, green: 0.38, blue: 0.30)
    }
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
                        #if os(iOS)
                        if CloudLife.available {
                            Button { cloud = true } label: {
                                Label("年間ボード・Web版の人生リスト", systemImage: "icloud")
                            }.buttonStyle(.bordered).disabled(!loaded)
                        }
                        #endif
                    }
                    .padding(.vertical, 10)
                }
                if !loaded {
                    Button("読み込みを再試行", action: load)
                } else if items.isEmpty {
                    LifeGuide(add: add)
                } else if filtered.isEmpty {
                    ContentUnavailableView.search(text: query)
                } else {
                    ForEach(filtered) { item in
                        HStack(spacing: 10) {
                            Button {
                                var next = item
                                next.status = item.isDone ? (item.beforeCheck ?? "未着手") : "完了"
                                next.beforeCheck = item.isDone ? nil : item.status
                                _ = commit([next])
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
                            if item.isDone {
                                Button { sharing = item } label: {
                                    Image(systemName: "square.and.arrow.up").frame(width: 44, height: 44)
                                }.buttonStyle(.borderless).accessibilityLabel(item.title + "をシェア")
                            }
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
                Button { guide = true } label: { Label("使い方", systemImage: "questionmark.circle") }
                    .accessibilityIdentifier("showGuide").disabled(!loaded)
                if filtered.count > 1 {
                    Button { sorting = true } label: { Label("並べ替え", systemImage: "arrow.up.arrow.down") }
                        .accessibilityIdentifier("sortGoals")
                }
                Button { add("") } label: { Label("追加", systemImage: "plus") }
                    .accessibilityIdentifier("addGoal").disabled(!loaded)
            }
            #if os(iOS)
            .sheet(isPresented: $cloud) { CloudLife(local: items) }
            #endif
            .sheet(isPresented: $guide, onDismiss: {
                if let title = addAfterGuide { addAfterGuide = nil; add(title) }
            }) {
                NavigationStack {
                    ScrollView {
                        LifeGuide { title in
                            addAfterGuide = title
                            guide = false
                        }.padding()
                    }
                    .navigationTitle("人生リストの使い方")
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("閉じる") { guide = false }.accessibilityIdentifier("closeGuide")
                        }
                    }
                }
                #if os(macOS)
                .frame(width: 460, height: 600)
                #endif
            }
            .sheet(item: $sharing) { AchievementPreview(title: $0.title) }
            .sheet(isPresented: $sorting) {
                GoalSorter(order: filtered) { order in
                    guard let next = items.reorderingVisible(order) else { return false }
                    return persist(next)
                }
            }
            .sheet(item: $editing) { item in
                GoalEditor(original: item, draftID: items.contains { $0.id == item.id } ? item.id : nil, save: commit)
            }
            .confirmationDialog("この目標を削除しますか？", isPresented: Binding(
                get: { deleting != nil }, set: { if !$0 { deleting = nil } }
            ), presenting: deleting) { item in
                Button("削除", role: .destructive) {
                    if persist(items.filter { $0.id != item.id }) {
                        do { try store.writeDraft(nil, for: item.id) } catch { self.error = true }
                    } else { error = true }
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
        do {
            #if DEBUG
            let process = ProcessInfo.processInfo
            if process.arguments.contains("-QuestUITest"),
               let run = process.environment["QUEST_RUN"], UUID(uuidString: run) != nil,
               let sample = process.environment["QUEST_SAMPLE_LIST"],
               !FileManager.default.fileExists(atPath: store.file.path) {
                let seed = try JSONDecoder().decode(UserData.self, from: Data(sample.utf8))
                try store.save(seed.bucketList)
            }
            #endif
            items = try store.load()
            loaded = true
        }
        catch { self.error = true }
    }

    private func add(_ suggestion: String) {
        let newItem = BucketItem(title: "", createdAt: Date().ISO8601Format())
        do {
            if !suggestion.isEmpty { try store.appendSuggestion(suggestion, to: newItem) }
            editing = newItem
        } catch { self.error = true }
    }

    private func commit(_ changes: [BucketItem]) -> Bool {
        var next = items
        for item in changes {
            if let index = next.firstIndex(where: { $0.id == item.id }) {
                next[index] = item
            } else {
                next.append(item)
            }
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

extension Array where Element == BucketItem {
    func reorderingVisible(_ visible: [BucketItem]) -> [BucketItem]? {
        let ids = Set(visible.map(\.id))
        guard ids.count == visible.count, filter({ ids.contains($0.id) }).count == visible.count else { return nil }
        var iterator = visible.makeIterator()
        return map { ids.contains($0.id) ? iterator.next()! : $0 }
    }
}

private struct GoalSorter: View {
    @Environment(\.dismiss) private var dismiss
    @State var order: [BucketItem]
    let save: ([BucketItem]) -> Bool
    @State private var failed = false

    var body: some View {
        NavigationStack {
            List {
                ForEach(Array(order.enumerated()), id: \.element.id) { index, goal in
                    HStack {
                        Text(goal.title).frame(maxWidth: .infinity, alignment: .leading)
                        Button { order.swapAt(index, index - 1) } label: {
                            Image(systemName: "arrow.up").frame(width: 44, height: 44)
                        }.accessibilityLabel(goal.title + "を上へ").disabled(index == 0)
                        Button { order.swapAt(index, index + 1) } label: {
                            Image(systemName: "arrow.down").frame(width: 44, height: 44)
                        }.accessibilityLabel(goal.title + "を下へ").disabled(index == order.count - 1)
                    }.buttonStyle(.borderless)
                }.onMove { offsets, destination in order.move(fromOffsets: offsets, toOffset: destination) }
            }
            .navigationTitle("並べ替え")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("キャンセル") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("保存") {
                        if save(order) { dismiss() } else { failed = true }
                    }.accessibilityIdentifier("saveOrder")
                }
            }
            .alert("順番を保存できませんでした", isPresented: $failed) { Button("閉じる") {} }
        }
        #if os(macOS)
        .frame(width: 460, height: 560)
        #endif
    }
}

extension BucketItem {
    func goalTitles(splitLines: Bool) -> [String] {
        let lines = splitLines ? title.split(whereSeparator: { $0.isNewline }).map(String.init) : [title]
        return lines.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }

    func goals(titles: [String]) -> [BucketItem] {
        titles.enumerated().map { index, name in
            var copy = self
            copy.title = name
            if index > 0 {
                copy.id = UUID().uuidString
                copy.actions = actions?.map { BucketAction(text: $0.text, done: $0.done) }
            }
            return copy
        }
    }
}

private struct GoalEditor: View {
    @Environment(\.dismiss) private var dismiss
    let original: BucketItem
    let draftID: String?
    @State private var item: BucketItem
    @State private var finished = false
    @State private var restored = false
    @State private var confirmDiscard = false
    private let store = LifeStore.device

    init(original: BucketItem, draftID: String?, save: @escaping ([BucketItem]) -> Bool) {
        self.original = original
        self.draftID = draftID
        self.save = save
        _item = State(initialValue: original)
    }

    private var draft: GoalDraft {
        GoalDraft(item: item, actionText: actionText, originalStatus: original.status)
    }

    private func restore() {
        do {
            if var saved = try store.draft(for: draftID) {
                if draftID == nil { saved.item.id = original.id }
                if saved.originalStatus != original.status {
                    saved.item.status = original.status
                    saved.item.beforeCheck = original.beforeCheck
                }
                item = saved.item
                actionText = saved.actionText
            }
            restored = true
        } catch { failed = true }
        focused = item.title.isEmpty
    }

    private func finish() {
        do {
            try store.writeDraft(nil, for: draftID)
            finished = true
            dismiss()
        } catch { failed = true }
    }
    let save: ([BucketItem]) -> Bool
    @State private var failed = false
    @State private var actionText = ""
    @FocusState private var focused: Bool
    private var titles: [String] { item.goalTitles(splitLines: draftID == nil) }
    private var tooLong: Bool { titles.contains { $0.utf16.count > 100 } }

    var body: some View {
        NavigationStack {
            Form {
                Section("やりたいこと") {
                    TextField("目標名", text: $item.title, axis: .vertical)
                        .focused($focused).accessibilityIdentifier("goalTitle")
                    if draftID == nil {
                        Text(titles.count > 1 ? "各目標に同じカテゴリ・期限・状態・メモ・アクションを設定します。" : "改行で次の目標へ。複数行の貼り付けもできます。")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    if tooLong { Text("目標は1件100文字以内で入力してください。").foregroundStyle(.red) }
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
                    TextField("メモ", text: $item.notes, axis: .vertical).lineLimit(2...6).accessibilityIdentifier("goalNotes")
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
                Section {
                    Text("入力途中の内容はこの端末に自動保存されます。").font(.caption)
                    Button("下書きを破棄", role: .destructive) { confirmDiscard = true }
                }
                if failed { Text("保存できませんでした。空き容量をご確認ください。").foregroundStyle(.red) }
            }
            .formStyle(.grouped)
            .navigationTitle(draftID == nil ? "目標の追加" : "目標の編集")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("閉じる") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(titles.count > 1 ? "\(titles.count)件保存" : "保存") {
                        var result = item
                        let pending = actionText.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !pending.isEmpty { result.actions = (item.actions ?? []) + [BucketAction(text: pending)] }
                        if save(result.goals(titles: titles)) { finish() } else { failed = true }
                    }.disabled(titles.isEmpty || tooLong).accessibilityIdentifier("saveGoal")
                }
            }
            .onAppear { if !restored { restore() } }
            .onChange(of: draft) { _, value in
                guard restored, !finished else { return }
                do {
                    try store.writeDraft(value.item == original && value.actionText.isEmpty ? nil : value, for: draftID)
                    failed = false
                } catch { failed = true }
            }
            .confirmationDialog("下書きを破棄しますか？", isPresented: $confirmDiscard) {
                Button("破棄", role: .destructive) { finish() }
            }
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
