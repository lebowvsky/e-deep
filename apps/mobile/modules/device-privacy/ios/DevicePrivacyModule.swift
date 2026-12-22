import ExpoModulesCore

public final class DevicePrivacyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("DevicePrivacy")

    // D57: Apple 5.1.3(ii) forbids health data in iCloud, and expo-sqlite keeps its databases in
    // Documents/SQLite, which iOS backs up by default. No Expo API flags a path, hence this module.
    // A flagged directory takes its content out of the backup, files created later included.
    Function("excludeFromBackup") { (path: String) throws in
      var url = fileURL(from: path)
      do {
        if !FileManager.default.fileExists(atPath: url.path(percentEncoded: false)) {
          // Flag the directory before the first database lands in it, not after.
          try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try url.setResourceValues(values)
      } catch {
        // The path stays out of the message: it is the app's sandbox, nothing for a log.
        throw BackupExclusionException()
      }
    }

    // Read back by the development screen (/_dev/db) to check the flag on a device.
    Function("isExcludedFromBackup") { (path: String) throws -> Bool in
      let values = try fileURL(from: path).resourceValues(forKeys: [.isExcludedFromBackupKey])
      return values.isExcludedFromBackup ?? false
    }

    // iOS blurs the app switcher snapshot through expo-screen-capture: nothing to do here.
    Function("hideRecentsPreview") {}
  }
}

// expo-sqlite gives a plain path, expo-file-system a file:// URI: accept both. A free function, so
// the module's escaping closures capture nothing.
private func fileURL(from path: String) -> URL {
  if let url = URL(string: path), url.isFileURL {
    return url
  }
  return URL(fileURLWithPath: path)
}

internal final class BackupExclusionException: Exception {
  override var reason: String {
    "Could not exclude the path from the iCloud backup"
  }
}
