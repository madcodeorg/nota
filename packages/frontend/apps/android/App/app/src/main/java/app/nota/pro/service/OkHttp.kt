package app.nota.pro.service

import app.nota.pro.BuildConfig
import app.nota.pro.NotaApp
import app.nota.pro.CapacitorConfig
import app.nota.pro.utils.dataStore
import app.nota.pro.utils.set
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import timber.log.Timber
import java.util.concurrent.ConcurrentHashMap

object OkHttp {

    val client = OkHttpClient.Builder()
        .cookieJar(object : CookieJar {

            override fun loadForRequest(url: HttpUrl): List<Cookie> {
                val cookies = CookieStore.getCookies(url.host)
                Timber.d("load cookies: [ url = $url, cookies = $cookies]")
                return cookies
            }

            override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
                Timber.d("save cookies: [ url = $url, cookies = $cookies]")
                CookieStore.saveCookies(url.host, cookies)
            }
        })
        .addInterceptor {
            it.proceed(
                it.request()
                    .newBuilder()
                    .addHeader("x-nota-version", CapacitorConfig.getNotaVersion())
                    .build()
            )
        }
        .addInterceptor(HttpLoggingInterceptor { msg ->
            Timber.d(msg)
        }.apply {
            level = if (BuildConfig.DEBUG) {
                HttpLoggingInterceptor.Level.BODY
            } else {
                HttpLoggingInterceptor.Level.NONE
            }
        })
        .build()

}

object CookieStore {

    const val AFFINE_SESSION = "nota_session"
    const val AFFINE_USER_ID = "nota_user_id"
    const val AFFINE_CSRF_TOKEN = "nota_csrf_token"

    private val _cookies = ConcurrentHashMap<String, List<Cookie>>()

    fun saveCookies(host: String, cookies: List<Cookie>) {
        _cookies[host] = cookies
        MainScope().launch(Dispatchers.IO) {
            cookies.find { it.name == AFFINE_SESSION }?.let {
                NotaApp.context().dataStore.set(host + AFFINE_SESSION, it.toString())
            }
            cookies.find { it.name == AFFINE_USER_ID }?.let {
                Timber.d("Update user id [${it.value}]")
                NotaApp.context().dataStore.set(host + AFFINE_USER_ID, it.toString())
            }
            cookies.find { it.name == AFFINE_CSRF_TOKEN }?.let {
                NotaApp.context().dataStore.set(host + AFFINE_CSRF_TOKEN, it.toString())
            }
        }
    }

    fun getCookies(host: String) = _cookies[host] ?: emptyList()

    fun getCookie(url: HttpUrl, name: String) = url.host
        .let { _cookies[it] }
        ?.find { cookie -> cookie.name == name }
        ?.value
}
