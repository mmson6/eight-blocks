import ExpoModulesCore
import ImageIO
import Vision

/// Reads what is written on a picture. The phone does it by itself, so the picture never leaves it.
public class LabelReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LabelReader")

    // Every line, how high its letters are and how far from the top it stands, each as a part of the picture.
    // `forget`: the camera made the picture only for this.
    AsyncFunction("read") { (picture: URL, forget: Bool) -> [[String: Any]] in
      defer {
        if forget {
          try? FileManager.default.removeItem(at: picture)
        }
      }
      guard
        let source = CGImageSourceCreateWithURL(picture as CFURL, nil),
        let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
      else {
        throw PictureNotFoundException()
      }
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.recognitionLanguages = ["en-US"]
      // It would turn the names of farms into English words.
      request.usesLanguageCorrection = false
      try VNImageRequestHandler(cgImage: image, orientation: orientation(of: source)).perform([request])
      return (request.results ?? []).compactMap { line -> [String: Any]? in
        guard let text = line.topCandidates(1).first?.string else {
          return nil
        }
        // Vision counts from the bottom.
        return ["text": text, "size": Double(line.boundingBox.height), "top": Double(1 - line.boundingBox.maxY)]
      }
    }
  }

  /// A camera writes down how it was held and does not turn the picture.
  private func orientation(of source: CGImageSource) -> CGImagePropertyOrientation {
    let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
    guard let number = facts?[kCGImagePropertyOrientation] as? UInt32 else {
      return .up
    }
    return CGImagePropertyOrientation(rawValue: number) ?? .up
  }
}

internal final class PictureNotFoundException: Exception {
  override var reason: String {
    "There is no picture at this address"
  }
}
