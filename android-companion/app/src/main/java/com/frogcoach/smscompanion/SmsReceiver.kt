package com.frogcoach.smscompanion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Listens for incoming SMS alerts, filters strictly to eligible bank/UPI
 * transaction alerts (never forwards OTPs or personal chats), and syncs them
 * securely to the TURRR FastAPI backend.
 */
class SmsReceiver : BroadcastReceiver() {

    private val bankSenderKeywords = listOf(
        "HDFC", "ICICI", "SBI", "AXIS", "KOTAK", "PNB", "BOB",
        "CANBNK", "IDFC", "YESBNK", "INDUS", "FEDBNK", "PAYTM", "UPI", "UBOI"
    )

    private val transactionKeywords = listOf(
        "debited", "credited", "spent", "withdrawn", "upi ref",
        "inr", "rs.", "rs ", "₹", "minimum balance", "service charge", "annual maintenance"
    )

    private val blockedKeywords = listOf(
        "otp", "one time password", "verification code", "do not share", "login code"
    )

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
        if (messages.isNullOrEmpty()) return

        val sender = messages[0].originatingAddress ?: ""
        val body = messages.joinToString(separator = "") { it.messageBody ?: "" }

        if (!isEligibleTransactionSms(sender, body)) {
            return
        }

        val prefs = context.getSharedPreferences("frogcoach_prefs", Context.MODE_PRIVATE)
        val baseUrl = prefs.getString("api_base_url", null) ?: return
        val jwtToken = prefs.getString("jwt_token", null) ?: return

        val pendingResult = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                BackendSyncClient(baseUrl, jwtToken).sendSmsTransaction(
                    sender = sender,
                    smsText = body
                )
            } catch (ex: Exception) {
                Log.w("TURRRSMS", "Failed to sync transaction SMS: ${ex.message}")
            } finally {
                pendingResult.finish()
            }
        }
    }

    private fun isEligibleTransactionSms(sender: String, body: String): Boolean {
        val upperSender = sender.uppercase()
        val lowerBody = body.lowercase()

        if (blockedKeywords.any { lowerBody.contains(it) }) return false

        val fromBank = bankSenderKeywords.any { upperSender.contains(it) }
        val looksTransactional = transactionKeywords.any { lowerBody.contains(it) }

        return fromBank && looksTransactional
    }
}
