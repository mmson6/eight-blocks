import ExpoModulesCore

public class WakesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Wakes")

    /// The answer has arrived, or our code has told them itself that it did not.
    AsyncFunction("answered") { (name: String) in
      MainActor.assumeIsolated {
        Wakes.release(name)
      }
    }
    .runOnQueue(.main)
  }
}
