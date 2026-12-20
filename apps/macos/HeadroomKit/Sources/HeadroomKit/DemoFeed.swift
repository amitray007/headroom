import Foundation

/// The made-up feed behind Demo Mode. Every instant moves by the same amount so the fixture reads
/// as current: its `generatedAt` becomes now, and resets and run-outs keep their distance from it.
public enum DemoFeed {
  static let instantKeys: Set<String> = [
    "at", "expiresAt", "expiries", "generatedAt", "lastSuccessAt", "observedAt", "occurredAt",
    "resetsAt", "runsOutAt",
  ]

  public static func current(_ data: Data, now: Date) throws -> AppFeed {
    let json = try JSONSerialization.jsonObject(with: data)
    guard let generated = (json as? [String: Any])?["generatedAt"] as? NSNumber else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let shift = Int64((now.timeIntervalSince1970 * 1000).rounded()) - generated.int64Value
    let moved = datedNotices(shifted(json, by: shift, instant: false), fixture: json, by: shift)
    return try JSONDecoder().decode(
      AppFeed.self, from: JSONSerialization.data(withJSONObject: moved))
  }

  private static func shifted(_ value: Any, by shift: Int64, instant: Bool) -> Any {
    if let object = value as? [String: Any] {
      return object.reduce(into: [String: Any]()) { result, entry in
        result[entry.key] = shifted(
          entry.value, by: shift, instant: instantKeys.contains(entry.key))
      }
    }
    if let array = value as? [Any] {
      return array.map { shifted($0, by: shift, instant: instant) }
    }
    if instant, let number = value as? NSNumber {
      return NSNumber(value: number.int64Value + shift)
    }
    return value
  }

  private static let monthDay = try! NSRegularExpression(
    pattern: "\\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2})\\b")
  private static let clock = try! NSRegularExpression(pattern: "\\bat \\d{2}:\\d{2}\\b")

  /// A notice's message spells dates out ("expires Nov 7", "Resets at 19:19") when the server
  /// writes it, so they stay on the fixture's days. Spell them again from the moved instants.
  private static func datedNotices(_ moved: Any, fixture: Any, by shift: Int64) -> Any {
    guard var feed = moved as? [String: Any], let notices = feed["notices"] as? [[String: Any]],
      let generated = (fixture as? [String: Any])?["generatedAt"] as? NSNumber
    else { return moved }
    var utc = Calendar(identifier: .gregorian)
    utc.timeZone = TimeZone(secondsFromGMT: 0)!
    let year = utc.component(.year, from: Date(timeIntervalSince1970: generated.doubleValue / 1000))
    feed["notices"] = notices.map { notice in
      guard let message = notice["message"] as? String else { return notice }
      var respelled = message
      respelled = replacing(monthDay, in: respelled) { match in
        var parts = DateComponents(year: year, day: Int(match[2]))
        parts.month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
          .firstIndex(of: match[1]).map { $0 + 1 }
        guard let day = utc.date(from: parts) else { return match[0] }
        return format("MMM d", day.addingTimeInterval(Double(shift) / 1000), in: utc.timeZone)
      }
      if let resets = (notice["figures"] as? [String: Any])?["resetsAt"] as? NSNumber {
        respelled = replacing(clock, in: respelled) { _ in
          "at " + format("HH:mm", Date(timeIntervalSince1970: resets.doubleValue / 1000))
        }
      }
      var result = notice
      result["message"] = respelled
      return result
    }
    return feed
  }

  private static func replacing(
    _ expression: NSRegularExpression, in text: String, with spell: ([String]) -> String
  ) -> String {
    var result = text
    for match in expression.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
      let groups = (0..<match.numberOfRanges).map { index in
        Range(match.range(at: index), in: text).map { String(text[$0]) } ?? ""
      }
      if let range = Range(match.range, in: result) { result.replaceSubrange(range, with: spell(groups)) }
    }
    return result
  }

  /// The day was read at UTC midnight, so it is spelled in UTC; a clock time is local.
  private static func format(_ pattern: String, _ date: Date, in zone: TimeZone = .current) -> String {
    let formatter = DateFormatter()
    formatter.timeZone = zone
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = pattern
    return formatter.string(from: date)
  }
}
