package app.nota.pro

import android.annotation.SuppressLint
import android.app.Application
import android.content.Context
import app.nota.pro.utils.logger.FileTree
import app.nota.pro.utils.logger.NotaDebugTree
import dagger.hilt.android.HiltAndroidApp
import timber.log.Timber

@HiltAndroidApp
class NotaApp : Application() {

    override fun onCreate() {
        super.onCreate()
        _context = applicationContext
        // init local logger
        if (BuildConfig.DEBUG) {
            Timber.plant(NotaDebugTree())
        } else {
            Timber.plant(FileTree(applicationContext))
        }
        Timber.i("Application started.")
    }

    override fun onTerminate() {
        _context = null
        super.onTerminate()
    }

    companion object {
        @SuppressLint("StaticFieldLeak")
        private var _context: Context? = null

        fun context() = requireNotNull(_context)
    }
}
