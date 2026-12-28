package com.frogcoach.smscompanion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

/**
 * Companion setup screen:
 * 1. Requests explicit SMS permission from the user.
 * 2. Stores the backend HTTPS URL and user's JWT token securely in app prefs.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var statusText: TextView

    private val smsPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val granted = permissions[Manifest.permission.RECEIVE_SMS] == true &&
            permissions[Manifest.permission.READ_SMS] == true
        statusText.text = if (granted) {
            "SMS permission granted. Eligible bank & UPI alerts will sync automatically."
        } else {
            "SMS permission denied. Automatic detection is disabled."
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences("frogcoach_prefs", Context.MODE_PRIVATE)
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 48)
        }

        val title = TextView(this).apply {
            text = "🐸 TURRR SMS Companion"
            textSize = 22f
        }
        val subtitle = TextView(this).apply {
            text = "Forwards only bank & UPI transaction SMS (never OTPs or personal messages)."
            setPadding(0, 12, 0, 28)
        }

        val urlInput = EditText(this).apply {
            hint = "Backend HTTPS URL (e.g. https://turrr-expense-coach-api.onrender.com)"
            setText(prefs.getString("api_base_url", ""))
        }

        val tokenInput = EditText(this).apply {
            hint = "Paste JWT Access Token from TURRR Dashboard"
            setText(prefs.getString("jwt_token", ""))
        }

        statusText = TextView(this).apply {
            setPadding(0, 24, 0, 24)
            text = if (hasSmsPermission()) {
                "Status: Ready & listening for bank/UPI alerts."
            } else {
                "Status: Grant SMS permission to enable auto-sync."
            }
        }

        val saveButton = Button(this).apply {
            text = "Save Sync Configuration"
            setOnClickListener {
                val url = urlInput.text.toString().trim()
                val token = tokenInput.text.toString().trim()
                if (!url.startsWith("https://")) {
                    Toast.makeText(
                        this@MainActivity,
                        "Use an HTTPS backend URL in production.",
                        Toast.LENGTH_SHORT
                    ).show()
                    return@setOnClickListener
                }
                prefs.edit()
                    .putString("api_base_url", url)
                    .putString("jwt_token", token)
                    .apply()
                Toast.makeText(this@MainActivity, "Configuration saved!", Toast.LENGTH_SHORT).show()
            }
        }

        val permButton = Button(this).apply {
            text = "Grant SMS Permissions"
            setOnClickListener {
                smsPermissionLauncher.launch(
                    arrayOf(
                        Manifest.permission.RECEIVE_SMS,
                        Manifest.permission.READ_SMS
                    )
                )
            }
        }

        layout.addView(title)
        layout.addView(subtitle)
        layout.addView(urlInput)
        layout.addView(tokenInput)
        layout.addView(statusText)
        layout.addView(saveButton)
        layout.addView(permButton)
        setContentView(layout)
    }

    private fun hasSmsPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this, Manifest.permission.RECEIVE_SMS
        ) == PackageManager.PERMISSION_GRANTED
    }
}
