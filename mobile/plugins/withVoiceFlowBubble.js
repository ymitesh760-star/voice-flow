const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const PACKAGE_DIR_REL = "com/mitesh/voiceflow";

const ACCESSIBILITY_XML = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeViewFocused|typeWindowStateChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault"
    android:canRetrieveWindowContent="true"
    android:notificationTimeout="100" />
`;

const NOTIFICATION_ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path android:fillColor="#FFFFFF" android:pathData="M4,10h2v4h-2z" />
    <path android:fillColor="#FFFFFF" android:pathData="M8,6h2v12h-2z" />
    <path android:fillColor="#FFFFFF" android:pathData="M11,4h2v16h-2z" />
    <path android:fillColor="#FFFFFF" android:pathData="M14,7h2v10h-2z" />
    <path android:fillColor="#FFFFFF" android:pathData="M18,9.5h2v5h-2z" />
</vector>
`;

const ACCESSIBILITY_SERVICE_KT = `package com.mitesh.voiceflow

import android.accessibilityservice.AccessibilityService
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class VoiceFlowAccessibilityService : AccessibilityService() {
    companion object {
        @Volatile
        var instance: VoiceFlowAccessibilityService? = null
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // No-op; used on demand when inserting dictated text.
    }

    override fun onInterrupt() {
        // No-op
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    fun pasteIntoFocusedNode(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
        // Try ACTION_PASTE first (uses clipboard already set by VoiceFlowBubbleService)
        val pasted = focused.performAction(AccessibilityNodeInfo.ACTION_PASTE)
        if (pasted) return true
        // Fallback to ACTION_SET_TEXT
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }
}
`;

const TILE_SERVICE_KT = `package com.mitesh.voiceflow

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.annotation.RequiresApi

@RequiresApi(Build.VERSION_CODES.N)
class VoiceFlowTileService : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        syncTile()
    }

    private fun syncTile() {
        val tile = qsTile ?: return
        tile.label = "Voice Flow"
        tile.state = if (VoiceFlowBubbleService.isRunning) {
            Tile.STATE_ACTIVE
        } else {
            Tile.STATE_INACTIVE
        }
        tile.updateTile()
    }

    override fun onClick() {
        super.onClick()
        if (!Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivityAndCollapse(intent)
            return
        }

        val serviceIntent = Intent(this, VoiceFlowBubbleService::class.java)
        if (VoiceFlowBubbleService.isRunning) {
            stopService(serviceIntent)
            qsTile?.let {
                it.state = Tile.STATE_INACTIVE
                it.updateTile()
            }
        } else {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(serviceIntent)
            } else {
                startService(serviceIntent)
            }
            qsTile?.let {
                it.state = Tile.STATE_ACTIVE
                it.updateTile()
            }
        }
    }
}
`;

const BUBBLE_SERVICE_KT = `package com.mitesh.voiceflow

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Shader
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Toast
import org.json.JSONObject
import java.io.BufferedReader
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.sin
import kotlin.math.sqrt

class WaveformBubbleView(context: Context) : View(context) {
    private val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#08090D")
        style = Paint.Style.FILL
    }
    private val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, 2f, context.resources.displayMetrics
        )
    }
    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#F5F5F7")
        style = Paint.Style.FILL
    }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#22C55E")
        style = Paint.Style.FILL
    }

    var state: Int = 0 // 0 = idle, 1 = recording, 2 = transcribing
    var phase: Float = 0f
    var amplitude: Float = 0f // 0f..1f live mic metering

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        borderPaint.shader = LinearGradient(
            0f, 0f, w.toFloat(), h.toFloat(),
            Color.parseColor("#7857FF"),
            Color.parseColor("#63D8FF"),
            Shader.TileMode.CLAMP
        )
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        val stroke = borderPaint.strokeWidth
        val radius = (minOf(width, height) - stroke) / 2f

        canvas.drawCircle(cx, cy, radius, bgPaint)
        canvas.drawCircle(cx, cy, radius, borderPaint)

        // Draw 5-bar waveform equalizer mark (matching app icon)
        val barCount = 5
        val barW = width * 0.07f
        val gap = width * 0.06f
        val totalW = barCount * barW + (barCount - 1) * gap
        val startX = cx - totalW / 2f
        val baseHeights = floatArrayOf(0.24f, 0.42f, 0.56f, 0.40f, 0.24f)

        barPaint.color = when (state) {
            1 -> Color.parseColor("#22C55E")
            2 -> Color.parseColor("#63D8FF")
            else -> Color.parseColor("#F5F5F7")
        }

        for (i in 0 until barCount) {
            val animFactor = when (state) {
                1 -> {
                    val live = if (amplitude > 0.02f) (0.45f + amplitude * 1.15f) else 0.55f
                    (live * (0.65f + 0.55f * abs(sin(phase + i * 0.9f)))).coerceIn(0.32f, 1.35f)
                }
                2 -> 0.45f + 0.40f * abs(sin(phase * 1.4f + i * 0.65f))
                else -> 1f
            }
            val barH = height * baseHeights[i] * animFactor
            val left = startX + i * (barW + gap)
            val top = cy - barH / 2f
            canvas.drawRoundRect(left, top, left + barW, top + barH, barW / 2f, barW / 2f, barPaint)
        }

        // Tiny emerald status dot in idle state
        if (state == 0) {
            canvas.drawCircle(width * 0.72f, height * 0.28f, width * 0.055f, dotPaint)
        }
    }
}

class VoiceFlowBubbleService : Service() {
    companion object {
        private const val CHANNEL_ID = "voice_flow_bubble_channel"
        private const val NOTIFICATION_ID = 4201
        private const val DOUBLE_TAP_WINDOW_MS = 260L
        const val ACTION_STOP_BUBBLE = "com.mitesh.voiceflow.ACTION_STOP_BUBBLE"
        const val ACTION_TOGGLE_RECORD = "com.mitesh.voiceflow.ACTION_TOGGLE_RECORD"
        @Volatile
        var isRunning = false
    }

    private var windowManager: WindowManager? = null
    private var bubbleView: WaveformBubbleView? = null
    private var params: WindowManager.LayoutParams? = null

    private var recorder: MediaRecorder? = null
    private var audioFile: File? = null
    private var isRecording = false
    private var isTranscribing = false
    private var recordingSeconds = 0
    private var recordingStartMs = 0L
    private var peakAmplitude = 0f
    private var ampSamples = 0
    private var lastTapTimeMs = 0L

    private val mainHandler = Handler(Looper.getMainLooper())
    private val pendingSingleTapRunnable = Runnable {
        onBubbleTapped()
    }
    private val executor = Executors.newSingleThreadExecutor()
    private val animRunnable = object : Runnable {
        override fun run() {
            val view = bubbleView ?: return
            if (isRecording || isTranscribing) {
                if (isRecording) {
                    val norm = try {
                        val raw = recorder?.maxAmplitude ?: 0
                        // Noise floor so quiet rooms rest flat near 0, non-linear sqrt boost for speech
                        if (raw <= 450) {
                            0f
                        } else {
                            sqrt(((raw - 450).toFloat() / 22000f).coerceIn(0f, 1f))
                        }
                    } catch (_: Exception) {
                        0f
                    }
                    // Fast attack, smooth exponential decay
                    if (norm > peakAmplitude) peakAmplitude = norm
                    ampSamples += 1
                    val prev = view.amplitude
                    view.amplitude = if (norm > prev) {
                        prev * 0.35f + norm * 0.65f
                    } else {
                        prev * 0.72f
                    }
                } else {
                    view.amplitude = 0f
                }
                view.phase += 0.42f
                view.invalidate()
                mainHandler.postDelayed(this, 70L)
            }
        }
    }
    private val timerRunnable = object : Runnable {
        override fun run() {
            if (!isRecording) return
            recordingSeconds += 1
            mainHandler.postDelayed(this, 1000L)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        createNotificationChannel()
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        setupBubble()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP_BUBBLE -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_TOGGLE_RECORD -> {
                mainHandler.post { onBubbleTapped() }
            }
        }
        return START_STICKY
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "voice flow Floating Mic",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification {
        val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

        val toggleIntent = Intent(this, VoiceFlowBubbleService::class.java).apply {
            action = ACTION_TOGGLE_RECORD
        }
        val togglePI = PendingIntent.getService(this, 1, toggleIntent, piFlags)

        val settingsIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val settingsPI = PendingIntent.getActivity(this, 2, settingsIntent, piFlags)

        val stopIntent = Intent(this, VoiceFlowBubbleService::class.java).apply {
            action = ACTION_STOP_BUBBLE
        }
        val stopPI = PendingIntent.getService(this, 0, stopIntent, piFlags)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }

        val toggleAction = Notification.Action.Builder(
            android.R.drawable.ic_btn_speak_now,
            "Toggle Record",
            togglePI
        ).build()

        val settingsAction = Notification.Action.Builder(
            android.R.drawable.ic_menu_preferences,
            "Settings",
            settingsPI
        ).build()

        val stopAction = Notification.Action.Builder(
            android.R.drawable.ic_menu_close_clear_cancel,
            "Close Bubble",
            stopPI
        ).build()

        return builder
            .setContentTitle("voice flow")
            .setContentText("Floating mic is ready. Tap to dictate.")
            .setSmallIcon(R.drawable.ic_vf_waveform)
            .addAction(toggleAction)
            .addAction(settingsAction)
            .addAction(stopAction)
            .setOngoing(true)
            .build()
    }

    private fun dp(value: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        value.toFloat(),
        resources.displayMetrics
    ).toInt()

    private fun setBubbleState(newState: Int) {
        mainHandler.post {
            bubbleView?.let { v ->
                v.state = newState
                v.invalidate()
            }
            mainHandler.removeCallbacks(animRunnable)
            if (newState == 1 || newState == 2) {
                mainHandler.post(animRunnable)
            }
        }
    }

    private fun setupBubble() {
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val size = dp(54)

        val view = WaveformBubbleView(this).apply {
            elevation = dp(10).toFloat()
        }

        val layoutType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val lp = WindowManager.LayoutParams(
            size,
            size,
            layoutType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.END
            x = dp(12)
            y = dp(240)
        }

        var initialX = 0
        var initialY = 0
        var initialTouchX = 0f
        var initialTouchY = 0f
        var moved = false
        var startedByHold = false
        val holdStartRunnable = Runnable {
            if (!moved && !isRecording && !isTranscribing) {
                startedByHold = true
                startRecording()
            }
        }

        view.setOnTouchListener { _, event ->
            val holdEnabled = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
                .getBoolean("hold_to_talk", false)
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = lp.x
                    initialY = lp.y
                    initialTouchX = event.rawX
                    initialTouchY = event.rawY
                    moved = false
                    startedByHold = false
                    if (holdEnabled) {
                        mainHandler.postDelayed(holdStartRunnable, 180L)
                    }
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (initialTouchX - event.rawX).toInt()
                    val dy = (event.rawY - initialTouchY).toInt()
                    if (abs(dx) > 10 || abs(dy) > 10) {
                        moved = true
                        mainHandler.removeCallbacks(holdStartRunnable)
                        lp.x = initialX + dx
                        lp.y = initialY + dy
                        windowManager?.updateViewLayout(view, lp)
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    mainHandler.removeCallbacks(holdStartRunnable)
                    if (holdEnabled && startedByHold) {
                        startedByHold = false
                        if (isRecording) stopAndTranscribe()
                        true
                    } else if (!moved) {
                        val now = System.currentTimeMillis()
                        if (now - lastTapTimeMs <= DOUBLE_TAP_WINDOW_MS) {
                            mainHandler.removeCallbacks(pendingSingleTapRunnable)
                            lastTapTimeMs = 0L
                            closeBubbleFromDoubleTap()
                        } else {
                            lastTapTimeMs = now
                            mainHandler.removeCallbacks(pendingSingleTapRunnable)
                            mainHandler.postDelayed(pendingSingleTapRunnable, DOUBLE_TAP_WINDOW_MS)
                        }
                        true
                    } else {
                        // Snap cleanly to nearest left/right screen edge
                        val screenW = resources.displayMetrics.widthPixels
                        val margin = dp(10)
                        val maxX = (screenW - size - margin).coerceAtLeast(margin)
                        lp.x = if (lp.x > screenW / 2 - size / 2) maxX else margin
                        windowManager?.updateViewLayout(view, lp)
                        true
                    }
                }
                MotionEvent.ACTION_CANCEL -> {
                    mainHandler.removeCallbacks(holdStartRunnable)
                    startedByHold = false
                    true
                }
                else -> false
            }
        }

        // Long-press while recording cancels/discards without hitting Groq
        view.setOnLongClickListener {
            if (isRecording) {
                cancelRecording()
                true
            } else {
                false
            }
        }

        bubbleView = view
        params = lp
        windowManager?.addView(view, lp)
    }

    private fun closeBubbleFromDoubleTap() {
        mainHandler.removeCallbacks(pendingSingleTapRunnable)
        mainHandler.removeCallbacks(timerRunnable)
        mainHandler.removeCallbacks(animRunnable)
        if (isRecording) {
            val rec = recorder
            recorder = null
            isRecording = false
            try { rec?.stop() } catch (_: Exception) {}
            try { rec?.release() } catch (_: Exception) {}
            try { audioFile?.delete() } catch (_: Exception) {}
            audioFile = null
        }
        isRunning = false
        showToast("Bubble closed")
        stopSelf()
    }

    private fun onBubbleTapped() {
        if (isTranscribing) return
        if (isRecording) {
            stopAndTranscribe()
        } else {
            startRecording()
        }
    }

    private fun showToast(msg: String) {
        mainHandler.post {
            Toast.makeText(applicationContext, msg, Toast.LENGTH_SHORT).show()
        }
    }

    private fun startRecording() {
        val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
        val apiKey = prefs.getString("groq_api_key", "") ?: ""
        if (apiKey.isBlank()) {
            showToast("Add your Groq API key in voice flow Settings")
            return
        }

        try {
            val outFile = File(cacheDir, "vf_bubble_\${System.currentTimeMillis()}.m4a")
            audioFile = outFile

            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioSamplingRate(16000)
            rec.setAudioEncodingBitRate(64000)
            rec.setOutputFile(outFile.absolutePath)
            rec.prepare()
            rec.start()

            recorder = rec
            isRecording = true
            recordingSeconds = 0
            recordingStartMs = System.currentTimeMillis()
            peakAmplitude = 0f
            ampSamples = 0
            setBubbleState(1)
            mainHandler.postDelayed(timerRunnable, 1000L)
        } catch (e: Exception) {
            isRecording = false
            mainHandler.removeCallbacks(timerRunnable)
            setBubbleState(0)
            showToast("Mic error: \${e.message ?: "check permission"}")
        }
    }

    private fun cancelRecording() {
        mainHandler.removeCallbacks(timerRunnable)
        val rec = recorder
        recorder = null
        isRecording = false
        try { rec?.stop() } catch (_: Exception) {}
        try { rec?.release() } catch (_: Exception) {}
        try { audioFile?.delete() } catch (_: Exception) {}
        audioFile = null
        setBubbleState(0)
        showToast("Discarded")
    }

    private fun stopAndTranscribe() {
        mainHandler.removeCallbacks(timerRunnable)
        val rec = recorder
        recorder = null
        isRecording = false
        try {
            rec?.stop()
        } catch (_: Exception) {
        }
        try {
            rec?.release()
        } catch (_: Exception) {
        }

        val file = audioFile ?: run {
            setBubbleState(0)
            showToast("No audio captured")
            return
        }

        // Pre-upload VAD / silence gate: skip ultra-short (<350ms) or silent captures
        val durationMs = System.currentTimeMillis() - recordingStartMs
        if (durationMs < 350L || (ampSamples >= 3 && peakAmplitude < 0.04f)) {
            try { file.delete() } catch (_: Exception) {}
            audioFile = null
            setBubbleState(0)
            showToast("No speech detected")
            return
        }

        isTranscribing = true
        setBubbleState(2)

        val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
        val apiKey = prefs.getString("groq_api_key", "") ?: ""
        val language = prefs.getString("language", "auto") ?: "auto"
        val outputMode = prefs.getString("output_mode", "auto_paste") ?: "auto_paste"

        executor.execute {
            try {
                val transcript = uploadToGroq(file, apiKey, language)
                mainHandler.post {
                    if (transcript.isNotBlank()) {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("voice flow", transcript))
                        if (outputMode == "auto_paste") {
                            val pasted = VoiceFlowAccessibilityService.instance
                                ?.pasteIntoFocusedNode(transcript) ?: false
                            showToast(if (pasted) "Pasted ✓" else "Copied — tap Paste")
                        } else {
                            showToast("Copied ✓")
                        }
                    } else {
                        showToast("No speech detected")
                    }
                    setBubbleState(0)
                    isTranscribing = false
                }
            } catch (e: Exception) {
                mainHandler.post {
                    showToast("Error: \${e.message ?: "failed"}")
                    setBubbleState(0)
                    isTranscribing = false
                }
            } finally {
                try {
                    file.delete()
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun uploadToGroq(file: File, apiKey: String, language: String): String {
        val boundary = "----VoiceFlowBubble\${UUID.randomUUID().toString().replace("-", "")}"
        val lineEnd = "\\r\\n"
        val twoHyphens = "--"

        val url = URL("https://api.groq.com/openai/v1/audio/transcriptions")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doInput = true
            doOutput = true
            useCaches = false
            connectTimeout = 15000
            readTimeout = 25000
            setRequestProperty("Authorization", "Bearer $apiKey")
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        }

        DataOutputStream(conn.outputStream).use { out ->
            fun addField(name: String, value: String) {
                out.writeBytes(twoHyphens + boundary + lineEnd)
                out.writeBytes("Content-Disposition: form-data; name=\\"$name\\"$lineEnd$lineEnd")
                out.write(value.toByteArray(Charsets.UTF_8))
                out.writeBytes(lineEnd)
            }

            addField("model", "whisper-large-v3-turbo")
            addField("response_format", "verbose_json")
            addField("temperature", "0")

            val langClean = language.trim().lowercase()
            if (langClean.isNotEmpty() && langClean != "auto" && langClean != "hinglish") {
                addField("language", langClean)
            }

            out.writeBytes(twoHyphens + boundary + lineEnd)
            out.writeBytes(
                "Content-Disposition: form-data; name=\\"file\\"; filename=\\"recording.m4a\\"$lineEnd"
            )
            out.writeBytes("Content-Type: audio/m4a$lineEnd$lineEnd")

            FileInputStream(file).use { input ->
                val buffer = ByteArray(4096)
                var read: Int
                while (input.read(buffer).also { read = it } != -1) {
                    out.write(buffer, 0, read)
                }
            }
            out.writeBytes(lineEnd)
            out.writeBytes(twoHyphens + boundary + twoHyphens + lineEnd)
            out.flush()
        }

        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val body = BufferedReader(InputStreamReader(stream)).use { it.readText() }
        if (code !in 200..299) {
            throw RuntimeException("HTTP $code")
        }
        val json = JSONObject(body)
        val rawText = json.optString("text", "").trim()
        if (rawText.isEmpty()) return ""

        // Post-ASR confidence & hallucination gate
        val segments = json.optJSONArray("segments")
        if (segments != null && segments.length() > 0) {
            var totalNoSpeech = 0.0
            var totalLogProb = 0.0
            var maxCompression = 0.0
            for (i in 0 until segments.length()) {
                val seg = segments.optJSONObject(i) ?: continue
                totalNoSpeech += seg.optDouble("no_speech_prob", 0.0)
                totalLogProb += seg.optDouble("avg_logprob", 0.0)
                val comp = seg.optDouble("compression_ratio", 0.0)
                if (comp > maxCompression) maxCompression = comp
            }
            val avgNoSpeech = totalNoSpeech / segments.length()
            val avgLogProb = totalLogProb / segments.length()
            if (maxCompression > 2.4) return ""
            if (avgNoSpeech > 0.65 && avgLogProb < -1.0) return ""
            val lower = rawText.lowercase()
            val hallucinationSet = setOf("thank you", "thank you.", "thanks for watching", "thanks for watching.", "you", "you.", "bye", "bye.", "...", ".")
            if (avgNoSpeech > 0.5 && lower in hallucinationSet) return ""
        }
        return rawText
    }

    override fun onDestroy() {
        isRunning = false
        mainHandler.removeCallbacks(pendingSingleTapRunnable)
        mainHandler.removeCallbacks(animRunnable)
        mainHandler.removeCallbacks(timerRunnable)
        try {
            recorder?.release()
        } catch (_: Exception) {
        }
        try {
            if (bubbleView != null) {
                windowManager?.removeView(bubbleView)
                bubbleView = null
            }
        } catch (_: Exception) {
        }
        executor.shutdownNow()
        super.onDestroy()
    }
}
`;

const BUBBLE_MODULE_KT = `package com.mitesh.voiceflow

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class VoiceFlowBubbleModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VoiceFlowBubble"

    @ReactMethod
    fun canDrawOverlays(promise: Promise) {
        promise.resolve(Settings.canDrawOverlays(reactApplicationContext))
    }

    @ReactMethod
    fun openOverlaySettings(promise: Promise) {
        try {
            val ctx = currentActivity ?: reactApplicationContext
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:\${reactApplicationContext.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OVERLAY_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("ACC_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun isAccessibilityEnabled(promise: Promise) {
        promise.resolve(VoiceFlowAccessibilityService.instance != null)
    }

    @ReactMethod
    fun startBubble(promise: Promise) {
        try {
            if (!Settings.canDrawOverlays(reactApplicationContext)) {
                promise.reject("NO_OVERLAY", "Grant 'Display over other apps' permission first.")
                return
            }
            val intent = Intent(reactApplicationContext, VoiceFlowBubbleService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                reactApplicationContext.startForegroundService(intent)
            } else {
                reactApplicationContext.startService(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("START_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopBubble(promise: Promise) {
        try {
            val intent = Intent(reactApplicationContext, VoiceFlowBubbleService::class.java)
            reactApplicationContext.stopService(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun isBubbleRunning(promise: Promise) {
        promise.resolve(VoiceFlowBubbleService.isRunning)
    }
}
`;

const BUBBLE_PACKAGE_KT = `package com.mitesh.voiceflow

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class VoiceFlowBubblePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(VoiceFlowBubbleModule(reactContext))

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
`;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function withVoiceFlowBubble(config) {
  // 1. Add permissions & services to AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];

    const requiredPerms = [
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MICROPHONE",
      "android.permission.POST_NOTIFICATIONS",
    ];
    for (const perm of requiredPerms) {
      if (!manifest["uses-permission"].some((p) => p.$?.["android:name"] === perm)) {
        manifest["uses-permission"].push({ $: { "android:name": perm } });
      }
    }

    const app = manifest.application?.[0];
    if (!app) return modConfig;
    app.service = app.service || [];

    if (!app.service.some((s) => s.$?.["android:name"] === ".VoiceFlowBubbleService")) {
      app.service.push({
        $: {
          "android:name": ".VoiceFlowBubbleService",
          "android:exported": "false",
          "android:foregroundServiceType": "microphone",
        },
      });
    }

    if (!app.service.some((s) => s.$?.["android:name"] === ".VoiceFlowAccessibilityService")) {
      app.service.push({
        $: {
          "android:name": ".VoiceFlowAccessibilityService",
          "android:label": "voice flow Auto-Paste",
          "android:permission": "android.permission.BIND_ACCESSIBILITY_SERVICE",
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [
              { $: { "android:name": "android.accessibilityservice.AccessibilityService" } },
            ],
          },
        ],
        "meta-data": [
          {
            $: {
              "android:name": "android.accessibilityservice",
              "android:resource": "@xml/voice_flow_accessibility",
            },
          },
        ],
      });
    }

    if (!app.service.some((s) => s.$?.["android:name"] === ".VoiceFlowTileService")) {
      app.service.push({
        $: {
          "android:name": ".VoiceFlowTileService",
          "android:label": "Voice Flow",
          "android:icon": "@drawable/ic_vf_waveform",
          "android:permission": "android.permission.BIND_QUICK_SETTINGS_TILE",
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.service.quicksettings.action.QS_TILE" } }],
          },
        ],
      });
    }

    return modConfig;
  });

  // 2. Write Kotlin service, accessibility service, native module, and XML
  config = withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/res/xml"
      );
      const drawableDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/res/drawable"
      );
      const javaDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/java",
        PACKAGE_DIR_REL
      );

      ensureDir(xmlDir);
      ensureDir(drawableDir);
      ensureDir(javaDir);

      fs.writeFileSync(
        path.join(drawableDir, "ic_vf_waveform.xml"),
        NOTIFICATION_ICON_XML,
        "utf8"
      );

      fs.writeFileSync(
        path.join(xmlDir, "voice_flow_accessibility.xml"),
        ACCESSIBILITY_XML,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowAccessibilityService.kt"),
        ACCESSIBILITY_SERVICE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowBubbleService.kt"),
        BUBBLE_SERVICE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowTileService.kt"),
        TILE_SERVICE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowBubbleModule.kt"),
        BUBBLE_MODULE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowBubblePackage.kt"),
        BUBBLE_PACKAGE_KT,
        "utf8"
      );

      return modConfig;
    },
  ]);

  // 3. Register VoiceFlowBubblePackage in MainApplication.kt (fail loudly if not matched)
  config = withMainApplication(config, (modConfig) => {
    let src = modConfig.modResults.contents;
    if (!src.includes("import com.mitesh.voiceflow.VoiceFlowBubblePackage")) {
      src = src.replace(
        /^package\s+[^\n]+\n/m,
        (match) => `${match}import com.mitesh.voiceflow.VoiceFlowBubblePackage\n`
      );
    }
    if (!src.includes("VoiceFlowBubblePackage()")) {
      if (/val\s+packages\s*=\s*PackageList\(this\)\.packages/.test(src)) {
        src = src.replace(
          /(val\s+packages\s*=\s*PackageList\(this\)\.packages)/,
          `$1\n            packages.add(VoiceFlowBubblePackage())`
        );
      } else if (/PackageList\(this\)\.packages\.apply\s*\{/.test(src)) {
        src = src.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          `PackageList(this).packages.apply {\n              add(VoiceFlowBubblePackage())`
        );
      } else if (/return\s+PackageList\(this\)\.packages/.test(src)) {
        src = src.replace(
          /return\s+PackageList\(this\)\.packages/,
          `return PackageList(this).packages.apply {\n              add(VoiceFlowBubblePackage())\n            }`
        );
      }
    }
    if (!src.includes("VoiceFlowBubblePackage()")) {
      throw new Error(
        "[withVoiceFlowBubble] Failed to register VoiceFlowBubblePackage() in MainApplication.kt"
      );
    }
    modConfig.modResults.contents = src;
    return modConfig;
  });

  return config;
}

module.exports = withVoiceFlowBubble;
