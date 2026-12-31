package app.nota.pro

import android.graphics.RectF
import android.os.SystemClock
import android.util.Log
import android.view.InputDevice
import android.view.MotionEvent
import android.view.WindowInsets
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.filters.SdkSuppress
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.abs

@RunWith(AndroidJUnit4::class)
@SdkSuppress(minSdkVersion = 30)
class EditorKeyboardTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private lateinit var activity: MainActivity
    private lateinit var web: WebView
    @Volatile private var lastWindowState = "WebView has not responded"

    @Test
    fun toolbarMeetsSystemKeyboardAndInsertPanelReplacesIt() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity {
                activity = it
                web = it.getBridge().getWebView()
            }
            val newPage = "[data-testid='home-quick-new-page']"
            val button = "document.querySelector(${JSONObject.quote(newPage)})"
            awaitValue("Home New Page button", newPage, 180_000) {
                evaluate("Boolean($button?.getClientRects().length && !$button.disabled)").takeIf { it == "true" }
            }
            // Navigation is setup. Send this click once, even if a slow renderer delays its callback.
            web.post { web.evaluateJavascript("$button?.click()", null) }
            // Setup loads lazily and can cover the editor even after navigation.
            val paragraph = "affine-paragraph [contenteditable=true]"
            val firstTarget = awaitValue("first editable paragraph", paragraph, 120_000) {
                evaluate("""document.querySelector('[data-testid="mobile-setup-skip"]')?.click()""")
                screenRect(paragraph, scroll = true)
            }
            tap(firstTarget)

            val keyboard = checkKeyboardEdge()
            tap("affine-keyboard-toolbar .item-container icon-button")
            val panelSelector = "affine-keyboard-tool-panel:has(.keyboard-tool-panel-group)"
            awaitValue("Insert panel replacing the system keyboard", panelSelector) {
                val panel = screenRect(panelSelector)
                val ime = imeBounds()
                panel?.takeIf { !ime.visible && it.height() >= keyboard.height * 0.8f }
            }

            tap("affine-keyboard-toolbar .keyboard-container icon-button")
            checkKeyboardEdge()
        }
    }

    private data class Ime(val visible: Boolean, val height: Int, val top: Int)

    private fun imeBounds(): Ime {
        lateinit var ime: Ime
        instrumentation.runOnMainSync {
            val insets = activity.window.decorView.rootWindowInsets
            val height = insets.getInsets(WindowInsets.Type.ime()).bottom
            val bounds = activity.windowManager.currentWindowMetrics.bounds
            ime = Ime(insets.isVisible(WindowInsets.Type.ime()), height, bounds.bottom - height)
        }
        return ime
    }

    private fun checkKeyboardEdge(): Ime {
        val tolerance = activity.resources.displayMetrics.density * 6
        val toolbar = "affine-keyboard-toolbar .keyboard-toolbar"
        return awaitValue("visible formatting toolbar adjacent to the Android IME", toolbar) {
            val row = screenRect(toolbar)
            val ime = imeBounds()
            if (row == null || !ime.visible || ime.height <= 0) return@awaitValue null
            val gap = ime.top - row.bottom
            Log.i("EditorKeyboardTest", "IME height=${ime.height}px, toolbar gap=${gap}px")
            ime.takeIf { abs(gap) <= tolerance }
        }
    }

    // WebView CSS pixels are relative to its viewport. Android reports the IME in screen pixels.
    private fun screenRect(selector: String, scroll: Boolean = false): RectF? {
        val script = """
            (() => {
              const el = document.querySelector(${JSONObject.quote(selector)});
              if (!el) return null;
              if ($scroll) el.scrollIntoView({block: 'nearest'});
              const r = el.getBoundingClientRect();
              if (!r.width || !r.height) return null;
              if ($scroll && !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) return null;
              const v = window.visualViewport;
              const scale = devicePixelRatio * v.scale;
              return [(r.left-v.offsetLeft)*scale, (r.top-v.offsetTop)*scale,
                      (r.right-v.offsetLeft)*scale, (r.bottom-v.offsetTop)*scale];
            })()
        """.trimIndent()
        val origin = IntArray(2)
        val result = evaluate(script, origin)
        if (result == "null") return null
        val points = JSONArray(result)
        return RectF(
            points.getDouble(0).toFloat(), points.getDouble(1).toFloat(),
            points.getDouble(2).toFloat(), points.getDouble(3).toFloat(),
        ).apply { offset(origin[0].toFloat(), origin[1].toFloat()) }
    }

    private fun tap(selector: String) {
        tap(awaitValue("native tap target", selector) { screenRect(selector, scroll = true) })
    }

    private fun tap(rect: RectF) {
        // Dispatch native touch to this view. Global screen injection can hit a system window during launch.
        instrumentation.runOnMainSync {
            web.requestFocus()
            val origin = IntArray(2)
            web.getLocationOnScreen(origin)
            val x = rect.centerX() - origin[0]
            val y = rect.centerY() - origin[1]
            val downTime = SystemClock.uptimeMillis()
            for (action in listOf(MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP)) {
                val event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, x, y, 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                try {
                    web.dispatchTouchEvent(event)
                } finally {
                    event.recycle()
                }
            }
        }
    }

    private fun evaluate(script: String, origin: IntArray? = null): String {
        val raw = CompletableFuture<String>()
        web.post {
            lastWindowState = "windowFocus=${web.hasWindowFocus()}, viewFocus=${web.hasFocus()}, shown=${web.isShown}"
            if (origin != null) web.getLocationOnScreen(origin)
            web.evaluateJavascript(script) { raw.complete(it ?: "null") }
        }
        return raw.get(10, TimeUnit.SECONDS)
    }

    private fun <T : Any> awaitValue(description: String, selector: String, timeoutMs: Long = 60_000, read: () -> T?): T {
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        var timeouts = 0
        do {
            try {
                read()?.let { return it }
            } catch (_: TimeoutException) {
                timeouts++
            }
            SystemClock.sleep(250)
        } while (SystemClock.elapsedRealtime() < deadline)
        val state = runCatching {
            evaluate("""
                (() => {
                  const el = document.querySelector(${JSONObject.quote(selector)});
                  const r = el?.getBoundingClientRect();
                  const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                  const name = n => n && [n.localName, n.id, n.getAttribute('data-testid')].filter(Boolean).join('/');
                  return {route: location.pathname, ready: document.readyState, focus: document.hasFocus(),
                          active: name(document.activeElement), target: name(el), hit: name(hit),
                          rect: r && [r.x, r.y, r.width, r.height]};
                })()
            """.trimIndent())
        }.getOrElse { "WebView probe failed: $it" }
        throw AssertionError("Timed out waiting for $description ($selector). $lastWindowState, JS timeouts=$timeouts, page=$state")
    }
}
