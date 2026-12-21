import Foundation
import Synchronization
import Testing

@testable import HeadroomKit

private final class MemoryKeychainItem: KeychainItemAccess {
  let data: Mutex<Data?>
  let reads = Mutex(0)
  init(_ data: Data?) { self.data = Mutex(data) }
  func read() -> Data? {
    reads.withLock { $0 += 1 }
    return data.withLock { $0 }
  }
  func delete() { data.withLock { $0 = nil } }
}

private func tokens(in directory: URL) throws -> [String: String] {
  let data = try Data(contentsOf: directory.appending(path: "tokens.json"))
  return try JSONDecoder().decode([String: String].self, from: data)
}

@Test func fileVaultStoresEverySourceInOneOwnerOnlyFile() async throws {
  let directory = try temporaryDirectory()
  let vault = FileTokenVault(directory: directory, legacy: nil)
  let a = UUID()
  let b = UUID()
  #expect(try await vault.token(for: a) == nil)
  try await vault.setToken("synthetic-a", for: a)
  try await vault.setToken("synthetic-b", for: b)
  #expect(try tokens(in: directory) == [a.uuidString: "synthetic-a", b.uuidString: "synthetic-b"])
  let attributes = try FileManager.default.attributesOfItem(
    atPath: directory.appending(path: "tokens.json").path)
  #expect(attributes[.posixPermissions] as? Int == 0o600)
  let reopened = FileTokenVault(directory: directory, legacy: nil)
  try await reopened.setToken(nil, for: a)
  #expect(try await reopened.token(for: a) == nil)
  #expect(try await reopened.token(for: b) == "synthetic-b")
}

@Test func fileVaultMovesKeychainTokensOnceAndDeletesTheItem() async throws {
  let directory = try temporaryDirectory()
  let id = UUID()
  let item = MemoryKeychainItem(try JSONEncoder().encode([id.uuidString: "synthetic"]))
  let vault = FileTokenVault(directory: directory, legacy: item)
  #expect(try await vault.token(for: id) == "synthetic")
  #expect(try await vault.token(for: id) == "synthetic")
  #expect(item.reads.withLock { $0 } == 1)
  #expect(item.read() == nil)
  #expect(try tokens(in: directory) == [id.uuidString: "synthetic"])
}

@Test func fileVaultWithNoKeychainItemStartsEmpty() async throws {
  let directory = try temporaryDirectory()
  let item = MemoryKeychainItem(nil)
  let vault = FileTokenVault(directory: directory, legacy: item)
  #expect(try await vault.token(for: UUID()) == nil)
  #expect(try await vault.token(for: UUID()) == nil)
  #expect(item.reads.withLock { $0 } == 1)
}

@Test func malformedTokenFileIsNotOverwritten() async throws {
  let directory = try temporaryDirectory()
  let file = directory.appending(path: "tokens.json")
  try Data("invalid JSON".utf8).write(to: file)
  let vault = FileTokenVault(directory: directory, legacy: nil)
  await #expect(throws: (any Error).self) { try await vault.setToken("synthetic", for: UUID()) }
  #expect(try Data(contentsOf: file) == Data("invalid JSON".utf8))
}

private struct RefusedKeychainItem: KeychainItemAccess {
  func read() throws -> Data? { throw VaultError.keychain(errSecAuthFailed) }
  func delete() {}
}

@Test func refusedKeychainPromptIsNotRepeatedOnEveryRead() async throws {
  let directory = try temporaryDirectory()
  let vault = FileTokenVault(directory: directory, legacy: RefusedKeychainItem())
  await #expect(throws: VaultError.self) { try await vault.token(for: UUID()) }
  #expect(try await vault.token(for: UUID()) == nil)
}

@Test func keychainTokensRefusedOnceAreMergedAtTheNextLaunch() async throws {
  let directory = try temporaryDirectory()
  let kept = UUID()
  let repaired = UUID()
  let refused = FileTokenVault(directory: directory, legacy: RefusedKeychainItem())
  await #expect(throws: VaultError.self) { try await refused.token(for: kept) }
  try await refused.setToken("synthetic-new", for: repaired)
  let item = MemoryKeychainItem(
    try JSONEncoder().encode([kept.uuidString: "synthetic-kept", repaired.uuidString: "synthetic-old"]))
  let nextLaunch = FileTokenVault(directory: directory, legacy: item)
  #expect(try await nextLaunch.token(for: kept) == "synthetic-kept")
  #expect(try await nextLaunch.token(for: repaired) == "synthetic-new")
  #expect(item.read() == nil)
}
