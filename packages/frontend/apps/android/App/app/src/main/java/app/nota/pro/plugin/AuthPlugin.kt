package app.nota.pro.plugin

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.browser.auth.AuthTabIntent
import androidx.lifecycle.withResumed
import app.nota.pro.service.CookieStore
import app.nota.pro.service.OkHttp
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.coroutines.executeAsync
import org.json.JSONObject
import timber.log.Timber

@OptIn(ExperimentalCoroutinesApi::class)
@CapacitorPlugin(name = "Auth")
class AuthPlugin : Plugin() {

    @PluginMethod
    fun openGoogleSignIn(call: PluginCall) {
        val url = Uri.parse(call.getString("url").orEmpty())
        if (url.scheme != "https" || url.host.isNullOrEmpty()) {
            call.reject("Google sign-in requires an HTTPS URL.")
            return
        }
        // Browsers with Auth Tab support deliver the result straight to the
        // calling app, even when Nota and Nota Beta are installed together.
        val intent = AuthTabIntent.Builder().build().intent
            .setData(url)
            .putExtra(AuthTabIntent.EXTRA_REDIRECT_SCHEME, "nota")
        activity.runOnUiThread {
            try {
                startActivityForResult(call, intent, "googleSignInResult")
            } catch (e: ActivityNotFoundException) {
                call.reject("No browser is available.")
            } catch (e: SecurityException) {
                call.reject("Browser launch was blocked.")
            }
        }
    }

    @ActivityCallback
    private fun googleSignInResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        when (result.resultCode) {
            AuthTabIntent.RESULT_OK -> {
                val url = result.data?.dataString
                if (url == null) call.reject("Missing sign-in result.")
                else call.resolve(JSObject().put("url", url))
            }
            // A fallback Custom Tab may finish as cancelled while its deep
            // link is being delivered. Android dispatches onNewIntent before
            // resuming the activity, so let appUrlOpen settle that flow first.
            AuthTabIntent.RESULT_CANCELED -> launch {
                activity.withResumed {
                    call.resolve(JSObject().put("cancelled", true))
                }
            }
            else -> call.reject("Google sign-in failed.")
        }
    }

    @PluginMethod
    fun signInMagicLink(call: PluginCall) {
        processSignIn(call, SignInMethod.MagicLink)
    }

    @PluginMethod
    fun signInOauth(call: PluginCall) {
        processSignIn(call, SignInMethod.Oauth)
    }

    @SuppressLint("BuildListAdds")
    @PluginMethod
    fun signInPassword(call: PluginCall) {
        processSignIn(call, SignInMethod.Password)
    }

    @PluginMethod
    fun signOut(call: PluginCall) {
        launch(Dispatchers.IO) {
            try {
                val endpoint = call.getStringEnsure("endpoint")
                val csrfToken = CookieStore.getCookie(endpoint.toHttpUrl(), CookieStore.AFFINE_CSRF_TOKEN)
                val request = Request.Builder()
                    .url("$endpoint/api/auth/sign-out")
                    .post("".toRequestBody("application/json".toMediaTypeOrNull()))
                    .apply {
                        if (csrfToken != null) {
                            addHeader("x-nota-csrf-token", csrfToken)
                        }
                    }
                    .build()
                OkHttp.client.newCall(request).executeAsync().use { response ->
                    if (response.code >= 400) {
                        call.reject(response.body.string())
                        return@launch
                    }
                    Timber.i("Sign out success.")
                    call.resolve(JSObject().put("ok", true))
                }
            } catch (e: Exception) {
                Timber.w(e, "Sign out fail.")
                call.reject("Failed to sign out, $e", null, e)
            }
        }
    }

    private enum class SignInMethod {
        Password, Oauth, MagicLink
    }

    private fun processSignIn(call: PluginCall, method: SignInMethod) {
        launch(Dispatchers.IO) {
            try {
                val endpoint = call.getStringEnsure("endpoint")
                val request = when (method) {
                    SignInMethod.Password -> {
                        val email = call.getStringEnsure("email")
                        val password = call.getStringEnsure("password")
                        val verifyToken = call.getString("verifyToken")
                        val challenge = call.getString("challenge")
                        val body = JSONObject()
                            .apply {
                                put("email", email)
                                put("password", password)
                            }
                            .toString()
                            .toRequestBody("application/json".toMediaTypeOrNull())

                        val requestBuilder = Request.Builder()
                            .url("$endpoint/api/auth/sign-in")
                            .post(body)
                        if (verifyToken != null) {
                            requestBuilder.addHeader("x-captcha-token", verifyToken)
                        }
                        if (challenge != null) {
                            requestBuilder.addHeader("x-captcha-challenge", challenge)
                        }
                        requestBuilder.build()
                    }

                    SignInMethod.Oauth -> {
                        val code = call.getStringEnsure("code")
                        val state = call.getStringEnsure("state")
                        val clientNonce = call.getString("clientNonce")
                        val body = JSONObject()
                            .apply {
                                put("code", code)
                                put("state", state)
                                put("client_nonce", clientNonce)
                            }
                            .toString()
                            .toRequestBody("application/json".toMediaTypeOrNull())

                        Request.Builder()
                            .url("$endpoint/api/oauth/callback")
                            .post(body)
                            .build()
                    }

                    SignInMethod.MagicLink -> {
                        val email = call.getStringEnsure("email")
                        val token = call.getStringEnsure("token")
                        val clientNonce = call.getString("clientNonce")
                        val body = JSONObject()
                            .apply {
                                put("email", email)
                                put("token", token)
                                put("client_nonce", clientNonce)
                            }
                            .toString()
                            .toRequestBody("application/json".toMediaTypeOrNull())

                        Request.Builder()
                            .url("$endpoint/api/auth/magic-link")
                            .post(body)
                            .build()
                    }
                }

                OkHttp.client.newCall(request).executeAsync().use { response ->
                    if (response.code >= 400) {
                        call.reject(response.body.string())
                        return@launch
                    }
                    CookieStore.getCookie(endpoint.toHttpUrl(), CookieStore.AFFINE_SESSION)?.let {
                        Timber.i("$method sign in success.")
                        Timber.d("Update session [$it]")
                        call.resolve(JSObject().put("token", it))
                    } ?: run {
                        Timber.w("$method sign in fail, token not found.")
                        call.reject("$method sign in fail, token not found")
                    }
                }
            } catch (e: Exception) {
                Timber.w(e, "$method sign in fail.")
                call.reject("$method sign in fail.", null, e)
            }
        }
    }
}
