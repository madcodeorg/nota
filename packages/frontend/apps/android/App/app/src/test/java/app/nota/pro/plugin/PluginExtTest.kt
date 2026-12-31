package app.nota.pro.plugin

import com.getcapacitor.PluginCall
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class PluginExtTest {
    // Capacitor's typed getters only return values of the exact boxed type.
    private fun clockCall(timestamp: Any?) =
        object : PluginCall(null, "NbStoreDocStorage", "test", "setPeerRemoteClock", null) {
            override fun getInt(name: String): Int? = timestamp as? Int
            override fun getLong(name: String): Long? = timestamp as? Long
        }

    @Test
    fun acceptsSyncSequencesAndMillisecondTimestamps() {
        assertEquals(1L, clockCall(1).getLongEnsure("timestamp"))
        assertEquals(2_147_483_647L, clockCall(Int.MAX_VALUE).getLongEnsure("timestamp"))
        assertEquals(2_147_483_648L, clockCall(2_147_483_648L).getLongEnsure("timestamp"))
        assertEquals(1_800_000_000_000L, clockCall(1_800_000_000_000L).getLongEnsure("timestamp"))
    }

    @Test
    fun rejectsMissingAndNonIntegerClocks() {
        for (value in listOf(null, "1", 1.5)) {
            assertThrows(IllegalArgumentException::class.java) {
                clockCall(value).getLongEnsure("timestamp")
            }
        }
    }
}
