package market.eightblocks.labelreader

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/** Reads what is written on a picture. The phone does it by itself, so the picture never leaves it. */
class LabelReaderModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LabelReader")

    // Every line, how high its letters are and how far from the top it stands, each as a part of the picture.
    // `forget`: the camera made the picture only for this.
    AsyncFunction("read") { picture: Uri, forget: Boolean, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val image = InputImage.fromFilePath(context, picture)
      val height = image.height.coerceAtLeast(1).toDouble()
      val reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      reader.process(image)
        .addOnSuccessListener { found ->
          promise.resolve(
            found.textBlocks.flatMap { it.lines }.map { line ->
              mapOf(
                "text" to line.text,
                "size" to (line.boundingBox?.height() ?: 0) / height,
                "top" to (line.boundingBox?.top ?: 0) / height,
              )
            }
          )
        }
        .addOnFailureListener { promise.reject(CannotReadException(it)) }
        .addOnCompleteListener {
          reader.close()
          if (forget) {
            picture.path?.let { path -> File(path).delete() }
          }
        }
    }
  }
}

internal class CannotReadException(cause: Throwable) :
  CodedException("The text on this picture could not be read", cause)
