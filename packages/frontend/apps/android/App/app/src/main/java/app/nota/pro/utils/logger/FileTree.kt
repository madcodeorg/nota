package app.nota.pro.utils.logger

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import timber.log.Timber
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class FileTree(context: Context) : Timber.Tree() {

    private val timestampFormat by lazy {
        SimpleDateFormat("yyyy-MM-dd HH:mm:ss.SSS", Locale.getDefault())
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(1))

    private val currentLogFile by lazy {
        val logDirectory = File(context.filesDir, "logs")
        if (!logDirectory.exists()) {
            logDirectory.mkdirs()
        }
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(Date())
        File(logDirectory, "$today.log")
    }

    override fun log(priority: Int, tag: String?, message: String, t: Throwable?) {
        if (priority < Log.INFO) {
            return
        }

        val level = when (priority) {
            Log.ASSERT -> "[assert]"
            Log.ERROR -> "[error]"
            Log.WARN -> "[warn]"
            else -> "[info]"
        }
        val log = StringBuilder(level)
            .append(tag?.let { "[$tag]" } ?: "")
            .append(" ")
            .append(message)
            .toString()
        val now = Date()

        ioScope.launch {
            try {
                val timestamp = timestampFormat.format(now)
                val logMessage = "[$timestamp] $log\n"
                FileOutputStream(currentLogFile, true).use {
                    it.write(logMessage.toByteArray())
                    t?.stackTraceToString()?.let { stacktrace ->
                        it.write(stacktrace.toByteArray())
                    }
                }
            } catch (e: IOException) {
                Log.e("FileTree", "Failed to write to log file", e)
            }
        }
    }

    companion object {
        fun get() = Timber.forest().filterIsInstance<FileTree>().firstOrNull()
    }
}
