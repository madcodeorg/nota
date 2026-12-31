package app.nota.pro

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

object CapacitorConfig {

    @Serializable
    private data class Config(val notaVersion: String)

    // Only the native HTTP interceptor needs this version.
    private val config by lazy {
        val configJson = NotaApp.context().assets.open("capacitor.config.json")
            .bufferedReader()
            .use { it.readText() }
        Json { ignoreUnknownKeys = true }.decodeFromString<Config>(configJson)
    }

    fun getNotaVersion() = config.notaVersion
}
