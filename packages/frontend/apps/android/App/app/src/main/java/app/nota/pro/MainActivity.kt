package app.nota.pro

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import app.nota.pro.plugin.AuthPlugin
import app.nota.pro.plugin.ExportPlugin
import app.nota.pro.plugin.HashCashPlugin
import app.nota.pro.plugin.NbStorePlugin
import app.nota.pro.plugin.NotaThemePlugin
import app.nota.pro.plugin.SecureStoragePlugin
import app.nota.pro.utils.px2dp
import com.getcapacitor.BridgeActivity
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : BridgeActivity(), NotaThemePlugin.Callback {

    init {
        registerPlugins(
            listOf(
                NotaThemePlugin::class.java,
                AuthPlugin::class.java,
                ExportPlugin::class.java,
                HashCashPlugin::class.java,
                NbStorePlugin::class.java,
                SecureStoragePlugin::class.java,
            )
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
    }

    override fun load() {
        super.load()
        AuthInitializer.initialize(bridge)
    }

    override fun onThemeChanged(darkMode: Boolean) {
        // WebView status bar styling is managed via @capacitor/status-bar.
    }

    override fun getSystemNavBarHeight(): Int {
        val bottomPx = ViewCompat.getRootWindowInsets(window.decorView)
            ?.getInsets(WindowInsetsCompat.Type.navigationBars())
            ?.bottom ?: 0
        return px2dp(bottomPx)
    }
}
