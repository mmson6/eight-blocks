package market.eightblocks.shoptablet

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.util.Log
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * What was tapped without a signal goes out from the phone itself as soon as there is one, also while the app is closed (roasters, rule 34). Our
 * server does each call once, so it does not matter whether the app is faster.
 */
internal object Later {
  private const val JOB = 8101
  private const val TRY_AGAIN_AFTER = 30_000L
  private const val PATIENCE = 20_000

  /** Not in the backup of the phone: it holds the key of whoever is signed in. */
  private fun file(context: Context) = File(context.noBackupFilesDir, "later.json")

  /** These take the place of the ones before. None: there is nothing to send any more. */
  fun keep(context: Context, calls: String) {
    val jobs = context.getSystemService(JobScheduler::class.java) ?: return
    if (list(calls).length() == 0) {
      jobs.cancel(JOB)
      file(context).delete()
      return
    }
    file(context).writeText(calls)
    jobs.schedule(
      JobInfo.Builder(JOB, ComponentName(context, SendsLater::class.java))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setBackoffCriteria(TRY_AGAIN_AFTER, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
        // Also after a restart.
        .setPersisted(true)
        .build(),
    )
  }

  /** true: nothing is left. false: nobody answered, so the phone tries it once more later. */
  fun sendAll(context: Context, isOver: () -> Boolean): Boolean {
    val calls = list(runCatching { file(context).readText() }.getOrDefault("[]"))
    val left = JSONArray()
    for (at in 0 until calls.length()) {
      val call = calls.getJSONObject(at)
      if (call.getLong("until") < System.currentTimeMillis()) continue
      if (isOver() || !send(call)) left.put(call)
    }
    if (isOver()) return false
    if (left.length() == 0) file(context).delete() else file(context).writeText(left.toString())
    return left.length() == 0
  }

  /** A "no" is an answer, too. The app hears it when somebody opens it. */
  private fun send(call: JSONObject): Boolean {
    val line = URL(call.getString("url")).openConnection() as HttpURLConnection
    return try {
      line.requestMethod = call.getString("method")
      line.connectTimeout = PATIENCE
      line.readTimeout = PATIENCE
      val headers = call.getJSONObject("headers")
      for (name in headers.keys()) line.setRequestProperty(name, headers.getString(name))
      line.doOutput = true
      line.outputStream.use { it.write(call.getString("body").toByteArray()) }
      line.responseCode < HttpURLConnection.HTTP_INTERNAL_ERROR
    } catch (error: IOException) {
      Log.i("Later", "No signal: ${error.message}")
      false
    } finally {
      line.disconnect()
    }
  }

  private fun list(json: String): JSONArray =
    try {
      JSONArray(json)
    } catch (_: JSONException) {
      JSONArray()
    }
}

/** Android starts it as soon as the phone is on the internet. */
class SendsLater : JobService() {
  @Volatile private var isOver = false

  override fun onStartJob(job: JobParameters): Boolean {
    isOver = false
    thread(name = "later") {
      val isDone = Later.sendAll(applicationContext) { isOver }
      if (!isOver) jobFinished(job, !isDone)
    }
    return true
  }

  override fun onStopJob(job: JobParameters): Boolean {
    isOver = true
    return true
  }
}
