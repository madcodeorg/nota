package app.nota.pro

import android.net.Uri
import android.os.SystemClock
import android.util.Log
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicReference

/** Each method runs in a fresh process. The QA runner changes the installed APK or served feed between methods. */
@RunWith(AndroidJUnit4::class)
class UpdateAcceptanceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val prefs = instrumentation.targetContext.getSharedPreferences("ota-acceptance", 0)
    private val note = "Cedar finch persisted across updates"
    private lateinit var activity: MainActivity
    private lateinit var web: WebView
    private data class Wait(val description: String, val deadline: Long)
    private var currentWait: Wait? = null

    @Test
    fun saveNoteAndFindNativeUpgrade() = withApp(101) {
        click("[data-testid='home-quick-new-page']")
        val paragraph = "affine-paragraph [contenteditable=true]"
        waitFor("editable BlockSuite paragraph") {
            elementExists(paragraph) && evaluate("typeof document.querySelector('affine-paragraph')?.model?.props?.text?.insert === 'function'") == "true"
        }
        val inserted = evaluate("""
            (() => {
                const text = document.querySelector('affine-paragraph').model.props.text;
                text.insert(${JSONObject.quote(note)}, 0);
                return text.toString();
            })()
        """.trimIndent())
        assertEquals("The paragraph model contains the seeded note", JSONObject.quote(note), inserted)
        waitFor("rendered note text") { elementContains(paragraph, note) }
        val route = JSONObject("{\"url\":" + evaluate("location.href") + "}").getString("url")
        check(prefs.edit().putString("noteURL", route).commit())
        val docId = requireNotNull(Uri.parse(route).lastPathSegment)
        evaluate("""
            window.currentWorkspace.engine.doc.waitForUpdated(${JSONObject.quote(docId)})
              .then(() => { window.__otaSaved = true }, e => { window.__otaSaved = String(e) });
            true
        """.trimIndent())
        waitFor("local writes flushed for $docId") { evaluate("window.__otaSaved === true") == "true" }
        verifySQLiteRecord(route)
        web.post { web.reload() }
        waitFor("note rehydrated after reload") {
            evaluate("window.__otaSaved === undefined") == "true" && elementContains(paragraph, note)
        }
        settings()
        waitFor("signed native upgrade offer") { elementExists("[data-testid='mobile-updates-native']") }
    }

    @Test
    fun upgradePreservesNoteAndInstallsLiveEditor() = withApp(102) { scenario ->
        waitFor("upgraded APK running its bundled editor") { bundle("current")?.optString("id") == "builtin" }
        verifyNote()
        downloadAndActivate(1, scenario)
        waitForConfirmedGoodBundle()
        verifyNote()
    }

    @Test
    fun reopenLiveEditorOffline() = withApp(102) {
        waitForConfirmedGoodBundle()
        verifyNote()
    }

    @Test
    fun failedEditorRollsBackAndPreservesNote() = withApp(102) { scenario ->
        waitForConfirmedGoodBundle()
        downloadAndActivate(2, scenario)
        waitFor("unready bundle actually launched") { elementExists("#ota-unready") }
        waitForConfirmedGoodBundle()
        verifyNote()
    }

    private fun withApp(build: Int, action: (ActivityScenario<MainActivity>) -> Unit) {
        val app = instrumentation.targetContext
        assertEquals("app.nota.pro.beta", app.packageName)
        assertEquals(build.toLong(), app.packageManager.getPackageInfo(app.packageName, 0).longVersionCode)
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity {
                activity = it
                web = it.getBridge().getWebView()
            }
            waitFor("local workspace mounted after app launch") {
                evaluate("window.currentWorkspace?.flavour === 'local'") == "true"
            }
            action(scenario)
        }
    }

    private fun settings() {
        val check = "[data-testid='mobile-updates-check']"
        if (!elementExists(check)) {
            home()
            click("[data-testid='settings-button']")
        }
        click(check)
    }

    private fun home() {
        if (evaluate("location.pathname.endsWith('/home')") != "true") {
            click("#app-tabs [role='tab'][aria-label='Home']")
        }
        waitFor("workspace home") { elementExists("[data-testid='settings-button']") }
    }

    private fun verifyNote() {
        val route = requireNotNull(prefs.getString("noteURL", null))
        val uri = Uri.parse(route)
        val atNote = "location.pathname === ${JSONObject.quote(requireNotNull(uri.path))}"
        waitFor("workspace mounted") {
            evaluate("Boolean(window.currentWorkspace)") == "true"
        }
        if (evaluate(atNote) != "true") {
            home()
            val docId = JSONObject.quote(requireNotNull(uri.lastPathSegment))
            click("[data-testid='doc-card'][data-doc-id=$docId]")
        }
        waitFor("persisted note in the editor") {
            evaluate(atNote) == "true" && elementContains("affine-paragraph [contenteditable=true]", note)
        }
        verifySQLiteRecord(route)
    }

    private fun verifySQLiteRecord(route: String) {
        val path = Uri.parse(route).pathSegments
        val docId = path.last()
        val workspaceId = path[path.indexOf("workspace") + 1]
        val dbFile = instrumentation.targetContext.filesDir.resolve("workspaces/workspace/local/$workspaceId.db")
        assertTrue("Native workspace database exists", dbFile.isFile && dbFile.length() > 0)
        // Use the app's SQLite pool. A second SQLite library can release its file locks.
        val storageId = "@peer(local);@type(workspace);@id($workspaceId);"
        evaluate("""
            window.__otaRecord = null;
            window.Capacitor.Plugins.NbStoreDocStorage.getDocUpdates({
                id: ${JSONObject.quote(storageId)}, docId: ${JSONObject.quote(docId)}, includeSnapshot: true
            }).then(
                ({ snapshot, updates }) => { window.__otaRecord = !!snapshot || updates.length > 0 },
                error => { window.__otaRecord = String(error) }
            );
            true
        """.trimIndent())
        waitFor("native workspace query for $docId") {
            evaluate("window.__otaRecord !== null") == "true"
        }
        assertEquals("Saved document is in the native workspace database", "true", evaluate("window.__otaRecord"))
    }

    private fun downloadAndActivate(sequence: Int, scenario: ActivityScenario<MainActivity>) {
        settings()
        click("[data-testid='mobile-updates-download']")
        val version = "0.102.$sequence"
        var queuedId = ""
        waitFor("queued signed bundle $version", timeoutMs = 120_000) {
            val next = bundle("getNextBundle")
            queuedId = next?.optString("id").orEmpty()
            queuedId.isNotEmpty() && queuedId != "builtin" && next?.optString("version") == version
        }
        scenario.moveToState(Lifecycle.State.CREATED)
        waitFor("background activation of $version ($queuedId)") {
            var active = false
            instrumentation.runOnMainSync {
                active = activity.getBridge().serverBasePath?.substringAfterLast('/') == queuedId
            }
            active
        }
        scenario.moveToState(Lifecycle.State.RESUMED)
    }

    private fun waitForConfirmedGoodBundle() {
        waitFor("ready sequence 1 after launch or rollback", timeoutMs = 120_000) {
            val current = bundle("current")
            current?.optString("version") == "0.102.1" && current.optString("status") == "success"
        }
    }

    private fun bundle(method: String): JSONObject? {
        val key = JSONObject.quote("__notaQa_$method")
        val raw = evaluate("""
            (() => {
                const cached = window[$key] ?? null;
                window.Capacitor?.Plugins?.CapacitorUpdater?.$method()
                  .then(v => { window[$key] = v?.bundle ?? v ?? null }).catch(() => {});
                return cached;
            })()
        """.trimIndent())
        return if (raw == "null") null else JSONObject(raw)
    }

    private fun click(selector: String) {
        val name = JSONObject.quote(selector)
        waitFor("enabled $selector") {
            evaluate("(() => { const e = document.querySelector($name); return !!e && !e.disabled && !!e.getClientRects().length })()") == "true"
        }
        // The action can navigate away before WebView calls back. Submit it exactly once.
        val clicked = evaluate("(() => { const e = document.querySelector($name); if (!e || e.disabled || !e.getClientRects().length) return false; e.click(); return true })()")
        assertEquals("Clickable $selector disappeared before the click", "true", clicked)
    }

    private fun elementExists(selector: String) =
        evaluate("Boolean(document.querySelector(${JSONObject.quote(selector)})?.getClientRects().length)") == "true"

    private fun elementContains(selector: String, expected: String) =
        evaluate("document.querySelector(${JSONObject.quote(selector)})?.textContent?.includes(${JSONObject.quote(expected)})") == "true"

    private fun evaluate(script: String, timeoutMs: Long = 90_000): String {
        val wait = currentWait
        val budget = wait?.let { minOf(timeoutMs, it.deadline - SystemClock.elapsedRealtime()) } ?: timeoutMs
        check(budget > 0) { "Wait expired before dispatching JavaScript for ${wait?.description}" }
        val result = CompletableFuture<String>()
        val stage = AtomicReference("queued on the Android UI thread")
        check(web.post {
            try {
                stage.set("awaiting the renderer callback, path=${web.url?.let { Uri.parse(it).path }}, loading=${web.progress}%")
                web.evaluateJavascript(script) { result.complete(it ?: "null") }
            } catch (error: RuntimeException) {
                result.completeExceptionally(error)
            }
        }) { "WebView rejected the JavaScript task" }
        return try {
            result.get(budget, TimeUnit.MILLISECONDS)
        } catch (error: TimeoutException) {
            val operation = wait?.description ?: script.trim().replace(Regex("\\s+"), " ").take(160)
            throw AssertionError("WebView timed out after ${budget}ms while $operation (${stage.get()})", error)
        }
    }

    private fun waitFor(description: String, timeoutMs: Long = 90_000, predicate: () -> Boolean) {
        Log.i("UpdateAcceptanceTest", "Waiting for $description")
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        currentWait = Wait(description, deadline)
        try {
            do {
                if (predicate()) return
                SystemClock.sleep(200)
            } while (SystemClock.elapsedRealtime() < deadline)
        } finally {
            currentWait = null
        }
        val state = runCatching { evaluate("""
            ({
                path: location.pathname,
                document: document.readyState,
                workspace: window.currentWorkspace?.flavour,
                updater: Boolean(window.Capacitor?.Plugins?.CapacitorUpdater),
                saved: window.__otaSaved,
                queued: window.__notaQa_getNextBundle,
                current: window.__notaQa_current,
                updates: document.querySelector('[data-testid=mobile-updates-status]')?.textContent,
                paragraph: Boolean(document.querySelector('affine-paragraph [contenteditable=true]'))
            })
        """.trimIndent(), timeoutMs = 3_000) }.getOrElse { it.toString() }
        throw AssertionError("Timed out waiting for $description. WebView state: $state")
    }
}
