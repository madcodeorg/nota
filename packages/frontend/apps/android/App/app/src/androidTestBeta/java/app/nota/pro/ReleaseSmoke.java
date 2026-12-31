package app.nota.pro;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/** Uses only Android platform classes so the smoke test works against an R8-optimized release. */
public final class ReleaseSmoke extends Instrumentation {
    private long expectedBuild;

    @Override
    public void onCreate(Bundle args) {
        super.onCreate(args);
        expectedBuild = Long.parseLong(args.getString("build"));
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        int code = Activity.RESULT_CANCELED;
        try {
            Context app = getTargetContext();
            long installed = app.getPackageManager().getPackageInfo(app.getPackageName(), 0).getLongVersionCode();
            if (installed != expectedBuild || (app.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                throw new AssertionError("Expected the non-debuggable release build " + expectedBuild);
            }
            Intent launch = app.getPackageManager().getLaunchIntentForPackage(app.getPackageName());
            Activity activity = startActivitySync(launch);
            String check = "(() => {" +
                "if (!document.querySelector('[data-testid=home-quick-new-page]') || window.currentWorkspace?.flavour !== 'local') return false;" +
                "const updater = window.Capacitor?.Plugins?.CapacitorUpdater;" +
                "if (updater && !window.__notaSmoke) {" +
                  "window.__notaSmoke = 'pending';" +
                  "Promise.all([updater.current(), updater.getBuiltinVersion()]).then(([c,b]) => {" +
                    "window.__notaSmoke = c.bundle.id + '/' + b.version" +
                  "}).catch(() => {window.__notaSmoke = 'error'});" +
                "}" +
                "return window.__notaSmoke === 'builtin/0." + expectedBuild + ".0';})()";
            long deadline = SystemClock.elapsedRealtime() + 120_000;
            while (true) {
                CompletableFuture<String> answer = new CompletableFuture<>();
                activity.runOnUiThread(() -> {
                    WebView web = findWebView(activity.getWindow().getDecorView());
                    if (web == null) answer.complete("false");
                    else web.evaluateJavascript(check, answer::complete);
                });
                long remaining = deadline - SystemClock.elapsedRealtime();
                if (remaining <= 0) {
                    throw new AssertionError("Release workspace or builtin updater did not become ready");
                }
                if ("true".equals(answer.get(remaining, TimeUnit.MILLISECONDS))) break;
                SystemClock.sleep(250);
            }
            result.putString("releaseSmoke", "passed");
            code = Activity.RESULT_OK;
        } catch (Throwable error) {
            result.putString("releaseSmoke", error.toString());
        }
        finish(code, result);
    }

    private static WebView findWebView(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = findWebView(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }
}
