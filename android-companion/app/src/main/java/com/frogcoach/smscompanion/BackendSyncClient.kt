package com.frogcoach.smscompanion

import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/**
 * Lightweight HTTPS client for syncing eligible transaction SMS messages
 * to the FrogCoach FastAPI backend using JWT authentication.
 */
class BackendSyncClient(
    private val baseUrl: String,
    private val jwtToken: String
) {
    fun sendSmsTransaction(sender: String, smsText: String): Int {
        val endpoint = "${baseUrl.trimEnd('/')}/transactions/ingest"
        val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 8000
            readTimeout = 8000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            setRequestProperty("Authorization", "Bearer $jwtToken")
        }

        val payload = JSONObject().apply {
            put("sender", sender)
            put("sms_text", smsText)
        }

        OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { writer ->
            writer.write(payload.toString())
            writer.flush()
        }

        val code = connection.responseCode
        connection.disconnect()
        return code
    }
}
