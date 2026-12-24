import Foundation
import HeadroomAPI

public struct DisplayPreferences: Codable, Equatable, Sendable {
  public enum ItemStyle: String, Codable, CaseIterable, Sendable {
    case logo, logoAndRoom, liveLogo, dots, accounts
    public var label: String {
      switch self {
      case .logo: "Logo"
      case .logoAndRoom: "Logo and room"
      case .liveLogo: "Live logo"
      case .dots: "Dots"
      case .accounts: "Accounts"
      }
    }
    /// Live logo, Dots and Accounts show every slot; Logo and room follows the first one.
    public var showsSlots: Bool { self == .liveLogo || self == .dots || self == .accounts }

    /// Styles saved by earlier versions: the percentage styles become Logo and room, the badge
    /// becomes Logo and a pinned account becomes one Accounts slot.
    init(saved: String) {
      switch saved {
      case "logoAndBadge": self = .logo
      case "pinned": self = .accounts
      default: self = ItemStyle(rawValue: saved) ?? .logoAndRoom
      }
    }
  }

  public enum MarkStyle: String, Codable, CaseIterable, Sendable {
    case dot, chip, stripe, inverted
    public var label: String {
      switch self {
      case .dot: "Dot"
      case .chip: "Chip"
      case .stripe: "Stripe"
      case .inverted: "Inverted"
      }
    }
  }

  /// One account in the menu bar item, with the look it takes in the Accounts style.
  public struct MenuSlot: Codable, Equatable, Sendable {
    public enum Look: String, Codable, CaseIterable, Sendable { case percent, ring, bars }
    /// An account key, or nil for the tightest account with room that no other slot shows.
    public var account: String?
    public var look: Look
    public init(account: String? = nil, look: Look = .percent) {
      self.account = account
      self.look = look
    }
  }
  public static let maxSlots = 3

  public enum Appearance: String, Codable, CaseIterable, Sendable { case system, light, dark }
  /// Show each limit's room left or its share used, as the web's Limits view does. Colors
  /// still follow room left.
  public enum LimitsView: String, Codable, CaseIterable, Sendable { case left, used }
  public var limitsView: LimitsView = .left
  public var itemStyle: ItemStyle = .logoAndRoom
  /// One to three slots, left to right in the menu bar and top to bottom in a one-icon style.
  public var slots: [MenuSlot] = [MenuSlot()] {
    didSet { if slots.count > Self.maxSlots { slots = Array(slots.prefix(Self.maxSlots)) } }
  }
  /// Each Accounts slot starts with its provider's mark.
  public var providerLogos = true
  /// Mark accounts that run low or out; off keeps only problem and unread dots in ink.
  public var colorLowOut = true
  public var markStyle: MarkStyle = .dot
  /// Live logo adds the figure of the slot with least room beside the glyph.
  public var liveRoom = false
  /// How often this Mac reads its sources while the popover is closed, in seconds. While it is
  /// open the app reads every 30 seconds, or sooner when this is shorter.
  public var checkSeconds = 120
  public static let checkOptions = [30, 60, 120, 300, 600]
  public var hiddenAccounts: Set<String> = []
  public var accountOrder: [String] = []
  public var appearance: Appearance = .system
  /// Blur account emails until the pointer is over the row.
  public var privacy = false
  /// Show made-up accounts and notices, for screenshots and screen sharing.
  public var demo = false
  /// Look for a new Mac release at launch and every six hours. Updating always needs a press.
  public var checkForUpdates = true
  /// Headroom on this Mac keeps running when the app quits. Off stops it at quit and starts it
  /// at launch.
  public var keepServerRunning = true
  /// The popover shows only this source; nil, or a source that no longer exists, shows all.
  public var sourceFilter: UUID?
  /// The Share window's last look: style, size, theme, backdrop and what it hides.
  public var share = ShareOptions()
  /// What the widgets show; the app writes it into the widget cache.
  public var widgets = WidgetPreferences()
  public init() {}

  private enum Saved: String, CodingKey { case followedAccount }

  // Files saved before a field existed still load, with that field at its default.
  public init(from decoder: any Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    let saved = try decoder.container(keyedBy: Saved.self)
    let defaults = DisplayPreferences()
    itemStyle =
      try values.decodeIfPresent(String.self, forKey: .itemStyle).map(ItemStyle.init(saved:))
      ?? defaults.itemStyle
    let followed = try saved.decodeIfPresent(String.self, forKey: .followedAccount)
    let slots = try values.decodeIfPresent([MenuSlot].self, forKey: .slots) ?? []
    self.slots =
      slots.isEmpty ? [MenuSlot(account: followed)] : Array(slots.prefix(Self.maxSlots))
    providerLogos =
      try values.decodeIfPresent(Bool.self, forKey: .providerLogos) ?? defaults.providerLogos
    colorLowOut =
      try values.decodeIfPresent(Bool.self, forKey: .colorLowOut) ?? defaults.colorLowOut
    markStyle =
      try values.decodeIfPresent(String.self, forKey: .markStyle).flatMap(MarkStyle.init(rawValue:))
      ?? .dot
    liveRoom = try values.decodeIfPresent(Bool.self, forKey: .liveRoom) ?? defaults.liveRoom
    limitsView =
      try values.decodeIfPresent(LimitsView.self, forKey: .limitsView) ?? defaults.limitsView
    checkSeconds =
      try values.decodeIfPresent(Int.self, forKey: .checkSeconds)
      .flatMap { Self.checkOptions.contains($0) ? $0 : nil } ?? defaults.checkSeconds
    hiddenAccounts = try values.decodeIfPresent(Set<String>.self, forKey: .hiddenAccounts) ?? []
    accountOrder = try values.decodeIfPresent([String].self, forKey: .accountOrder) ?? []
    appearance =
      try values.decodeIfPresent(Appearance.self, forKey: .appearance) ?? defaults.appearance
    privacy = try values.decodeIfPresent(Bool.self, forKey: .privacy) ?? defaults.privacy
    demo = try values.decodeIfPresent(Bool.self, forKey: .demo) ?? defaults.demo
    checkForUpdates =
      try values.decodeIfPresent(Bool.self, forKey: .checkForUpdates) ?? defaults.checkForUpdates
    keepServerRunning =
      try values.decodeIfPresent(Bool.self, forKey: .keepServerRunning)
      ?? defaults.keepServerRunning
    sourceFilter = try values.decodeIfPresent(UUID.self, forKey: .sourceFilter)
    share = (try? values.decodeIfPresent(ShareOptions.self, forKey: .share)) ?? defaults.share
    widgets =
      (try? values.decodeIfPresent(WidgetPreferences.self, forKey: .widgets)) ?? defaults.widgets
  }
}

public actor DisplayPreferenceStore {
  private let file: URL
  public init(directory: URL = HeadroomStorage.directory) {
    file = directory.appending(path: "display.json")
  }
  public func load() throws -> DisplayPreferences {
    try HeadroomStorage.read(DisplayPreferences.self, at: file) ?? DisplayPreferences()
  }
  public func save(_ value: DisplayPreferences) throws {
    try HeadroomStorage.write(value, to: file)
  }
}

public struct AccountItem: Identifiable, Sendable {
  public let snapshot: SourceSnapshot
  public let account: FeedAccount
  public var id: String { Self.key(sourceID: snapshot.id, accountID: account.id) }
  public static func key(sourceID: UUID, accountID: String) -> String {
    "\(sourceID.uuidString)/\(accountID)"
  }
  /// The account's ID in the widget cache.
  public var widgetID: String { Self.widgetID(sourceID: snapshot.id, accountID: account.id) }
  public static func widgetID(sourceID: UUID, accountID: String) -> String {
    "\(sourceID.uuidString):\(accountID)"
  }
  public init(snapshot: SourceSnapshot, account: FeedAccount) {
    self.snapshot = snapshot
    self.account = account
  }
  public var providerName: String { Presentation.providerName(account.provider) }
  public var name: String { "\(providerName) \(account.name)" }
  /// Paused, failing twice or more in a row, or last read too long ago, so the figures cannot
  /// be taken as current. Older servers send no `failing`.
  public func isOutOfDate(at now: Date) -> Bool {
    if account.state == .paused || account.failing == true { return true }
    guard let staleAfterMs = snapshot.cached?.feed.staleAfterMs,
      let success = Formatting.date(milliseconds: account.lastSuccessAt)
    else { return false }
    return now.timeIntervalSince(success) * 1000 > Double(staleAfterMs)
  }
}

public enum Presentation {
  /// Provider marks drawn in their own color; the rest draw in one color.
  public static let coloredMarks: Set<String> = ["claude", "antigravity"]

  public static func providerName(_ id: String) -> String {
    switch id {
    case "claude": "Claude"
    case "codex": "Codex"
    case "cursor": "Cursor"
    case "copilot": "Copilot"
    case "grok": "Grok"
    case "antigravity": "Antigravity"
    case "vercel_ai_gateway": "Vercel AI Gateway"
    default: id
    }
  }

  public static func limitLabel(_ limit: FeedAccount.limitsPayloadPayload, in account: FeedAccount)
    -> String
  {
    guard let window = limit.window, !window.isEmpty else { return limit.label }
    let repeated = account.limits.filter { $0.label == limit.label }.count > 1
    if limit.key.hasPrefix("limits."), repeated || limit.part { return window }
    return limit.part && isPlainWindow(limit.label) ? "\(limit.label), \(window)" : limit.label
  }

  /// A label that names only a window, so it cannot tell a single-model limit from the account's.
  static func isPlainWindow(_ label: String) -> Bool {
    ["session", "weekly"].contains(label.lowercased())
  }

  public static func binding(_ account: FeedAccount) -> FeedAccount.limitsPayloadPayload? {
    let known = account.limits.filter { !$0.part && $0.percentLeft != nil && !$0.unlimited }
    if let out = known.filter({ $0.percentLeft == 0 }).max(by: {
      ($0.resetsAt ?? 0) < ($1.resetsAt ?? 0)
    }) {
      return out
    }
    if let projected = known.filter({ $0.runsOutAt != nil }).min(by: {
      ($0.runsOutAt ?? 0) < ($1.runsOutAt ?? 0)
    }) {
      return projected
    }
    return known.min { ($0.percentLeft ?? 100) < ($1.percentLeft ?? 100) }
  }

  public static func accounts(
    _ sources: [SourceSnapshot], preferences: DisplayPreferences,
    includeHidden: Bool = false
  ) -> [AccountItem] {
    let all = sources.flatMap { snapshot in
      (snapshot.cached?.feed.accounts ?? []).map { AccountItem(snapshot: snapshot, account: $0) }
    }
    let rank = Dictionary(
      preferences.accountOrder.enumerated().map { ($0.element, $0.offset) },
      uniquingKeysWith: min)
    return all.enumerated().filter {
      includeHidden || !preferences.hiddenAccounts.contains($0.element.id)
    }
    .sorted {
      (rank[$0.element.id] ?? (rank.count + $0.offset))
        < (rank[$1.element.id] ?? (rank.count + $1.offset))
    }.map(\.element)
  }

  /// The source name only tells accounts apart when the same account name and plan appear on
  /// another source. With one source it adds nothing, and offline rows already say so.
  public static func needsSource(_ item: AccountItem, among items: [AccountItem]) -> Bool {
    items.contains {
      $0.snapshot.id != item.snapshot.id && $0.account.provider == item.account.provider
        && $0.account.name == item.account.name && $0.account.plan == item.account.plan
    }
  }

  /// Dashboard navigation always stays on the configured source. Feed URLs cannot redirect a
  /// token recovery to another host. Opening a browser never carries the API token.
  public static func dashboard(_ source: Source) -> URL { Pairing.browserBase(source.baseURL) }
}
