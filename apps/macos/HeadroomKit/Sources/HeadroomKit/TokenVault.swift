import Foundation
import Security

public protocol TokenVault: Sendable {
  func token(for sourceID: UUID) async throws -> String?
  func setToken(_ token: String?, for sourceID: UUID) async throws
}

/// Every source's token in one JSON map, in a file only this user can read, beside
/// `sources.json`. An ad-hoc signed build has a new identity after each update, so a Keychain
/// item made macOS ask for the login password every time (ADR 0004).
public actor FileTokenVault: TokenVault {
  private let file: URL
  /// The Keychain item an earlier build used, until its tokens move to the file.
  private var legacy: (any KeychainItemAccess)?

  public init(directory: URL = HeadroomStorage.directory) {
    self.init(directory: directory, legacy: LegacyKeychainItem())
  }

  init(directory: URL, legacy: (any KeychainItemAccess)?) {
    file = directory.appending(path: "tokens.json")
    self.legacy = legacy
  }

  public func token(for sourceID: UUID) throws -> String? { try read()[sourceID.uuidString] }

  public func setToken(_ token: String?, for sourceID: UUID) throws {
    var tokens = try read()
    tokens[sourceID.uuidString] = token
    try save(tokens)
  }

  private func read() throws -> [String: String] {
    try mergeLegacyTokens(into: HeadroomStorage.read([String: String].self, at: file) ?? [:])
  }

  /// Once per launch, moves the tokens an earlier build kept in the Keychain into the file;
  /// a token already in the file wins. macOS asks for the login password for that item. A
  /// refusal is asked again at the next launch, not on every read.
  private func mergeLegacyTokens(into tokens: [String: String]) throws -> [String: String] {
    guard let item = legacy else { return tokens }
    legacy = nil
    guard let data = try item.read() else { return tokens }
    let merged = try JSONDecoder().decode([String: String].self, from: data)
      .merging(tokens) { _, fromFile in fromFile }
    try save(merged)
    try? item.delete()
    return merged
  }

  /// `~/Library` is owner-only, so the file is never readable by another user before the
  /// mode is set.
  private func save(_ tokens: [String: String]) throws {
    try HeadroomStorage.write(tokens, to: file)
    try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
  }
}

protocol KeychainItemAccess: Sendable {
  func read() throws -> Data?
  func delete() throws
}

private struct LegacyKeychainItem: KeychainItemAccess {
  private var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "club.theblank.headroom.mac",
      kSecAttrAccount as String: "source-tokens",
    ]
  }

  func read() throws -> Data? {
    var request = query
    request[kSecReturnData as String] = true
    request[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(request as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    try check(status)
    guard let data = result as? Data else { throw VaultError.invalidData }
    return data
  }

  func delete() throws {
    let status = SecItemDelete(query as CFDictionary)
    if status != errSecItemNotFound { try check(status) }
  }

  private func check(_ status: OSStatus) throws {
    guard status == errSecSuccess else { throw VaultError.keychain(status) }
  }
}

public enum VaultError: Error {
  case keychain(OSStatus)
  case invalidData
}

public actor InMemoryTokenVault: TokenVault {
  private var tokens: [UUID: String] = [:]
  public init() {}
  public func token(for sourceID: UUID) -> String? { tokens[sourceID] }
  public func setToken(_ token: String?, for sourceID: UUID) { tokens[sourceID] = token }
}
