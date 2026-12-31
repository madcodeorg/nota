package app.nota.pro.plugin

import android.app.Activity
import android.content.Intent
import android.util.Base64
import android.webkit.MimeTypeMap
import android.webkit.WebView
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.WebViewListener
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

@CapacitorPlugin(name = "NotaExport")
class ExportPlugin : Plugin() {
    private var pending: File? = null
    private val exportDir by lazy { File(context.cacheDir, "nota-exports") }
    private val pageListener = object : WebViewListener() {
        override fun onPageStarted(webView: WebView) {
            // A reload drops the previous JavaScript caller, including its cleanup.
            execute {
                pending = null
                exportDir.listFiles()?.forEach { it.delete() }
            }
        }
    }

    override fun load() {
        bridge.addWebViewListener(pageListener)
    }

    @PluginMethod
    fun begin(call: PluginCall) {
        if (pending != null) {
            call.reject("Finish the current export first.")
            return
        }
        try {
            exportDir.mkdirs()
            val file = File.createTempFile("nota-export-", ".tmp", exportDir)
            pending = file
            call.resolve(JSObject().put("id", file.name))
        } catch (e: Exception) {
            call.reject("Could not prepare the export.", e)
        }
    }

    private fun pendingFile(call: PluginCall): File {
        val file = pending
        check(file != null && file.name == call.getString("id") && file.isFile)
        return file
    }

    @PluginMethod
    fun append(call: PluginCall) {
        try {
            val file = pendingFile(call)
            file.appendBytes(Base64.decode(call.getStringEnsure("data"), Base64.DEFAULT))
            call.resolve()
        } catch (e: Exception) {
            call.reject("Could not prepare the export. Check your available storage.", e)
        }
    }

    @PluginMethod
    fun save(call: PluginCall) {
        try {
            check(pendingFile(call).length() == call.getLongEnsure("size"))
            val name = call.getStringEnsure("name").replace('/', '_').replace('\\', '_')
            val extension = name.substringAfterLast('.').lowercase()
            val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
                    ?: "application/octet-stream"
                putExtra(Intent.EXTRA_TITLE, name)
            }
            activity.runOnUiThread {
                try {
                    startActivityForResult(call, intent, "onDestination")
                } catch (e: Exception) {
                    call.reject("Could not open the Android file picker.", e)
                }
            }
        } catch (e: Exception) {
            call.reject("The export is incomplete. Please try again.", e)
        }
    }

    @ActivityCallback
    private fun onDestination(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode == Activity.RESULT_CANCELED) {
            call.resolve(JSObject().put("saved", false))
            return
        }
        // Copy on the bridge's worker thread and wait for the provider to close the file.
        execute {
            try {
                val uri = requireNotNull(result.data?.data)
                check(result.resultCode == Activity.RESULT_OK && uri.scheme == "content")
                val file = pendingFile(call)
                val size = call.getLongEnsure("size")
                check(file.length() == size)
                file.inputStream().use { input ->
                    requireNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { output ->
                        check(input.copyTo(output) == size)
                    }
                }
                call.resolve(JSObject().put("saved", true))
            } catch (e: Exception) {
                call.reject("Could not save the file. Try another location.", e)
            }
        }
    }

    @PluginMethod
    fun discard(call: PluginCall) {
        if (pending?.name == call.getString("id")) {
            pending?.delete()
            pending = null
        }
        call.resolve()
    }

    override fun handleOnDestroy() {
        bridge.removeWebViewListener(pageListener)
        pending?.delete()
        pending = null
    }
}
