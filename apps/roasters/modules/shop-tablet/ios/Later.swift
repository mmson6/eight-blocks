import Foundation

/// What was tapped without a signal goes out from the phone itself as soon as there is one, also while the app is closed (roasters, rule 34).
/// iOS keeps such an upload and sends it in the background. Our server does each call once, so it does not matter whether the app is faster.
enum Later {
  private struct Call: Decodable {
    let url: URL
    let method: String
    let headers: [String: String]
    let body: String
    let until: Double
  }

  private static let line: URLSession = {
    let how = URLSessionConfiguration.background(withIdentifier: "\(Bundle.main.bundleIdentifier ?? "eightblocks").later")
    // The app looks itself how it went when somebody opens it.
    how.sessionSendsLaunchEvents = false
    how.isDiscretionary = false
    how.httpCookieAcceptPolicy = .never
    how.httpShouldSetCookies = false
    how.timeoutIntervalForResource = 24 * 3600
    return URLSession(configuration: how)
  }()
  private static let folder = FileManager.default
    .urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("later", isDirectory: true)

  /// These take the place of the ones before. None: there is nothing to send any more.
  static func send(_ json: String) {
    let calls = (try? JSONDecoder().decode([Call].self, from: Data(json.utf8))) ?? []
    line.getAllTasks { before in
      before.forEach { $0.cancel() }
      let files = FileManager.default
      try? files.removeItem(at: folder)
      guard !calls.isEmpty else { return }
      try? files.createDirectory(at: folder, withIntermediateDirectories: true)
      for (at, call) in calls.enumerated() where call.until / 1000 > Date().timeIntervalSince1970 {
        // Only a file outlives the app. It can be read on a locked phone, too, once somebody has unlocked it after a restart.
        let file = folder.appendingPathComponent("\(at)-\(UUID().uuidString).json")
        guard (try? Data(call.body.utf8).write(to: file, options: .completeFileProtectionUntilFirstUserAuthentication)) != nil
        else { continue }
        var request = URLRequest(url: call.url)
        request.httpMethod = call.method
        request.httpShouldHandleCookies = false
        for (name, value) in call.headers { request.setValue(value, forHTTPHeaderField: name) }
        line.uploadTask(with: request, fromFile: file).resume()
      }
    }
  }
}
