const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const SERVICE_NAME = ".VoiceFlowInputMethodService";
const PACKAGE_DIR_REL = "com/mitesh/voiceflow";

const METHOD_XML = `<?xml version="1.0" encoding="utf-8"?>
<input-method xmlns:android="http://schemas.android.com/apk/res/android"
    android:settingsActivity="com.mitesh.voiceflow.MainActivity"
    android:supportsSwitchingToNextInputMethod="true">
    <subtype
        android:label="voice flow (Multilingual)"
        android:imeSubtypeLocale="en_US"
        android:imeSubtypeMode="voice" />
</input-method>
`;

const KB_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#1F2430" />
        </shape>
    </item>
    <item android:top="1dp">
        <shape android:shape="rectangle">
            <solid android:color="#0B0D12" />
        </shape>
    </item>
</layer-list>
`;

const KB_PILL_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#141821" />
    <stroke android:width="1dp" android:color="#262C3A" />
    <corners android:radius="999dp" />
</shape>
`;

const KB_KEY_XML = `<?xml version="1.0" encoding="utf-8"?>
<ripple xmlns:android="http://schemas.android.com/apk/res/android" android:color="#33FFFFFF">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#161A24" />
            <stroke android:width="1dp" android:color="#262C3A" />
            <corners android:radius="15dp" />
        </shape>
    </item>
</ripple>
`;

const KB_MIC_IDLE_XML = `<?xml version="1.0" encoding="utf-8"?>
<ripple xmlns:android="http://schemas.android.com/apk/res/android" android:color="#33000000">
    <item>
        <shape android:shape="rectangle">
            <gradient android:startColor="#22C55E" android:endColor="#16A34A" android:angle="0" />
            <corners android:radius="28dp" />
        </shape>
    </item>
</ripple>
`;

const KB_MIC_ACTIVE_XML = `<?xml version="1.0" encoding="utf-8"?>
<ripple xmlns:android="http://schemas.android.com/apk/res/android" android:color="#33000000">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#FACC15" />
            <corners android:radius="28dp" />
        </shape>
    </item>
</ripple>
`;

const KB_ENTER_XML = `<?xml version="1.0" encoding="utf-8"?>
<ripple xmlns:android="http://schemas.android.com/apk/res/android" android:color="#33000000">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="#22C55E" />
            <corners android:radius="15dp" />
        </shape>
    </item>
</ripple>
`;

const KEYBOARD_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    android:background="@drawable/vf_kb_bg"
    android:orientation="vertical"
    android:paddingLeft="10dp"
    android:paddingTop="10dp"
    android:paddingRight="10dp"
    android:paddingBottom="14dp">

    <!-- Top Utility Strip (~34dp) -->
    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="34dp"
        android:layout_marginBottom="10dp"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="voice flow"
            android:textColor="#F5F5F7"
            android:textSize="13sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/vf_lang_pill"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_marginLeft="8dp"
            android:background="@drawable/vf_kb_pill"
            android:paddingLeft="10dp"
            android:paddingTop="3dp"
            android:paddingRight="10dp"
            android:paddingBottom="3dp"
            android:text="Auto"
            android:textColor="#C9CED8"
            android:textSize="11sp" />

        <View
            android:layout_width="0dp"
            android:layout_height="1dp"
            android:layout_weight="1" />

        <TextView
            android:id="@+id/vf_status_text"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:background="@drawable/vf_kb_pill"
            android:paddingLeft="10dp"
            android:paddingTop="3dp"
            android:paddingRight="10dp"
            android:paddingBottom="3dp"
            android:text="Groq Ready"
            android:textColor="#22C55E"
            android:textSize="11sp" />
    </LinearLayout>

    <!-- Primary Large Capsule Mic Row -->
    <Button
        android:id="@+id/vf_btn_mic"
        android:layout_width="match_parent"
        android:layout_height="56dp"
        android:layout_marginBottom="10dp"
        android:background="@drawable/vf_kb_mic_idle"
        android:elevation="2dp"
        android:stateListAnimator="@null"
        android:text="Tap to Dictate"
        android:textAllCaps="false"
        android:textColor="#0B0D12"
        android:textSize="15sp"
        android:textStyle="bold" />

    <!-- Bottom Rounded Keycap Row -->
    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="46dp"
        android:gravity="center_vertical"
        android:orientation="horizontal">

        <Button
            android:id="@+id/vf_btn_globe"
            android:layout_width="50dp"
            android:layout_height="44dp"
            android:background="@drawable/vf_kb_key"
            android:stateListAnimator="@null"
            android:text="🌐"
            android:textAllCaps="false"
            android:textColor="#F5F5F7"
            android:textSize="16sp" />

        <Button
            android:id="@+id/vf_btn_space"
            android:layout_width="0dp"
            android:layout_height="44dp"
            android:layout_marginLeft="8dp"
            android:layout_marginRight="8dp"
            android:layout_weight="1"
            android:background="@drawable/vf_kb_key"
            android:stateListAnimator="@null"
            android:text="space"
            android:textAllCaps="false"
            android:textColor="#9AA1B2"
            android:textSize="12sp" />

        <Button
            android:id="@+id/vf_btn_backspace"
            android:layout_width="52dp"
            android:layout_height="44dp"
            android:layout_marginRight="8dp"
            android:background="@drawable/vf_kb_key"
            android:stateListAnimator="@null"
            android:text="⌫"
            android:textAllCaps="false"
            android:textColor="#F5F5F7"
            android:textSize="16sp" />

        <Button
            android:id="@+id/vf_btn_enter"
            android:layout_width="54dp"
            android:layout_height="44dp"
            android:background="@drawable/vf_kb_enter"
            android:stateListAnimator="@null"
            android:text="↵"
            android:textAllCaps="false"
            android:textColor="#0B0D12"
            android:textSize="17sp"
            android:textStyle="bold" />
    </LinearLayout>
</LinearLayout>
`;

const IME_SERVICE_KT = `package com.mitesh.voiceflow

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.inputmethodservice.InputMethodService
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.TextView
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

class VoiceFlowInputMethodService : InputMethodService() {
    private var recorder: MediaRecorder? = null
    private var audioFile: File? = null
    private var isRecording = false
    private var isTranscribing = false

    private var statusView: TextView? = null
    private var langPillView: TextView? = null
    private var micButton: Button? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newSingleThreadExecutor()

    private fun formatLangPill(code: String): String {
        return when (code.trim().lowercase()) {
            "hinglish" -> "Hinglish · Roman"
            "hi" -> "HI"
            "mr" -> "MR"
            "en" -> "EN"
            "auto" -> "Auto"
            else -> code.uppercase().take(4)
        }
    }

    override fun onCreateInputView(): View {
        val view = layoutInflater.inflate(R.layout.voice_flow_keyboard, null)
        statusView = view.findViewById(R.id.vf_status_text)
        langPillView = view.findViewById(R.id.vf_lang_pill)
        micButton = view.findViewById(R.id.vf_btn_mic)

        val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
        val savedLang = prefs.getString("language", "auto") ?: "auto"
        langPillView?.text = formatLangPill(savedLang)

        val btnGlobe: Button = view.findViewById(R.id.vf_btn_globe)
        val btnSpace: Button = view.findViewById(R.id.vf_btn_space)
        val btnBackspace: Button = view.findViewById(R.id.vf_btn_backspace)
        val btnEnter: Button = view.findViewById(R.id.vf_btn_enter)

        btnGlobe.setOnClickListener {
            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            imm.showInputMethodPicker()
        }

        btnSpace.setOnClickListener {
            currentInputConnection?.commitText(" ", 1)
        }

        btnBackspace.setOnClickListener {
            currentInputConnection?.deleteSurroundingText(1, 0)
        }

        btnEnter.setOnClickListener {
            currentInputConnection?.sendKeyEvent(
                KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ENTER)
            )
            currentInputConnection?.sendKeyEvent(
                KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ENTER)
            )
        }

        micButton?.setOnClickListener {
            if (isTranscribing) return@setOnClickListener
            if (isRecording) {
                stopAndTranscribe()
            } else {
                startRecording()
            }
        }

        updateIdleUI("voice flow · Tap mic to dictate")
        return view
    }

    private fun updateIdleUI(status: String) {
        mainHandler.post {
            val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
            val savedLang = prefs.getString("language", "auto") ?: "auto"
            langPillView?.text = formatLangPill(savedLang)
            statusView?.text = status
            statusView?.setTextColor(Color.parseColor(if (status.contains("Error") || status.contains("add Groq")) "#FACC15" else "#22C55E"))
            micButton?.text = "Tap to Dictate"
            micButton?.setBackgroundResource(R.drawable.vf_kb_mic_idle)
            micButton?.setTextColor(Color.parseColor("#0B0D12"))
        }
    }

    private fun startRecording() {
        val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
        val apiKey = prefs.getString("groq_api_key", "") ?: ""
        if (apiKey.isBlank()) {
            updateIdleUI("Open voice flow app → add Groq API key")
            return
        }

        try {
            val outFile = File(cacheDir, "vf_ime_\${System.currentTimeMillis()}.m4a")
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

            mainHandler.post {
                statusView?.text = "Listening…"
                statusView?.setTextColor(Color.parseColor("#FACC15"))
                micButton?.text = "Listening… Tap to Stop"
                micButton?.setBackgroundResource(R.drawable.vf_kb_mic_active)
                micButton?.setTextColor(Color.parseColor("#0B0D12"))
            }
        } catch (e: Exception) {
            isRecording = false
            updateIdleUI("Mic error: \${e.message ?: "check permission"}")
        }
    }

    private fun stopAndTranscribe() {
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
            updateIdleUI("No audio captured")
            return
        }

        isTranscribing = true
        mainHandler.post {
            statusView?.text = "Transcribing…"
            statusView?.setTextColor(Color.parseColor("#63D8FF"))
            micButton?.text = "Transcribing…"
            micButton?.setBackgroundResource(R.drawable.vf_kb_mic_active)
            micButton?.setTextColor(Color.parseColor("#0B0D12"))
        }

        val prefs = getSharedPreferences("voice_flow_prefs", Context.MODE_PRIVATE)
        val apiKey = prefs.getString("groq_api_key", "") ?: ""
        val language = prefs.getString("language", "auto") ?: "auto"

        executor.execute {
            try {
                val transcript = uploadToGroq(file, apiKey, language)
                mainHandler.post {
                    if (transcript.isNotBlank()) {
                        currentInputConnection?.commitText(transcript, 1)
                        updateIdleUI("Inserted ✓")
                    } else {
                        updateIdleUI("No speech detected")
                    }
                    isTranscribing = false
                }
            } catch (e: Exception) {
                mainHandler.post {
                    updateIdleUI("Error: \${e.message ?: "failed"}")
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
        val boundary = "----VoiceFlowIME\${UUID.randomUUID().toString().replace("-", "")}"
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
            addField("response_format", "json")
            addField("temperature", "0")

            val langClean = language.trim().lowercase()
            val isHinglish = langClean == "hinglish"
            if (isHinglish) {
                addField("language", "hi")
            } else if (langClean.isNotEmpty() && langClean != "auto") {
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
        return json.optString("text", "").trim()
    }

    override fun onDestroy() {
        try {
            recorder?.release()
        } catch (_: Exception) {
        }
        executor.shutdownNow()
        super.onDestroy()
    }
}
`;

const PREFS_MODULE_KT = `package com.mitesh.voiceflow

import android.content.Context
import android.content.Intent
import android.provider.Settings
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class VoiceFlowPrefsModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VoiceFlowPrefs"

    @ReactMethod
    fun syncSettings(apiKey: String, language: String, promise: Promise) {
        try {
            val prefs = reactApplicationContext.getSharedPreferences(
                "voice_flow_prefs",
                Context.MODE_PRIVATE
            )
            prefs.edit()
                .putString("groq_api_key", apiKey.trim())
                .putString("language", language.trim().ifEmpty { "auto" })
                .apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SYNC_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun syncOutputPrefs(outputMode: String, cleanPunctuation: Boolean, promise: Promise) {
        try {
            val prefs = reactApplicationContext.getSharedPreferences(
                "voice_flow_prefs",
                Context.MODE_PRIVATE
            )
            prefs.edit()
                .putString("output_mode", if (outputMode == "copy_only") "copy_only" else "auto_paste")
                .putBoolean("clean_punctuation", cleanPunctuation)
                .apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("PREFS_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun syncHoldToTalk(enabled: Boolean, promise: Promise) {
        try {
            val prefs = reactApplicationContext.getSharedPreferences(
                "voice_flow_prefs",
                Context.MODE_PRIVATE
            )
            prefs.edit().putBoolean("hold_to_talk", enabled).apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("PREFS_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun openInputMethodSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SETTINGS_ERR", e.message, e)
        }
    }
}
`;

const PREFS_PACKAGE_KT = `package com.mitesh.voiceflow

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class VoiceFlowPrefsPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(VoiceFlowPrefsModule(reactContext))

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
`;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function withVoiceFlowKeyboard(config) {
  // 1. Register VoiceFlowInputMethodService in AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (!app) return modConfig;
    app.service = app.service || [];

    const exists = app.service.some(
      (s) => s.$?.["android:name"] === SERVICE_NAME
    );
    if (!exists) {
      app.service.push({
        $: {
          "android:name": SERVICE_NAME,
          "android:label": "voice flow",
          "android:permission": "android.permission.BIND_INPUT_METHOD",
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.view.InputMethod" } }],
          },
        ],
        "meta-data": [
          {
            $: {
              "android:name": "android.view.im",
              "android:resource": "@xml/voice_flow_method",
            },
          },
        ],
      });
    }
    return modConfig;
  });

  // 2. Write Kotlin IME service, native prefs module, XML method, and dark obsidian layout
  config = withDangerousMod(config, [
    "android",
    async (modConfig) => {
      const resDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/res"
      );
      const xmlDir = path.join(resDir, "xml");
      const layoutDir = path.join(resDir, "layout");
      const drawableDir = path.join(resDir, "drawable");
      const javaDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        "app/src/main/java",
        PACKAGE_DIR_REL
      );

      ensureDir(xmlDir);
      ensureDir(layoutDir);
      ensureDir(drawableDir);
      ensureDir(javaDir);

      fs.writeFileSync(path.join(drawableDir, "vf_kb_bg.xml"), KB_BG_XML, "utf8");
      fs.writeFileSync(path.join(drawableDir, "vf_kb_pill.xml"), KB_PILL_XML, "utf8");
      fs.writeFileSync(path.join(drawableDir, "vf_kb_key.xml"), KB_KEY_XML, "utf8");
      fs.writeFileSync(path.join(drawableDir, "vf_kb_mic_idle.xml"), KB_MIC_IDLE_XML, "utf8");
      fs.writeFileSync(path.join(drawableDir, "vf_kb_mic_active.xml"), KB_MIC_ACTIVE_XML, "utf8");
      fs.writeFileSync(path.join(drawableDir, "vf_kb_enter.xml"), KB_ENTER_XML, "utf8");

      fs.writeFileSync(path.join(xmlDir, "voice_flow_method.xml"), METHOD_XML, "utf8");
      fs.writeFileSync(
        path.join(layoutDir, "voice_flow_keyboard.xml"),
        KEYBOARD_LAYOUT_XML,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowInputMethodService.kt"),
        IME_SERVICE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowPrefsModule.kt"),
        PREFS_MODULE_KT,
        "utf8"
      );
      fs.writeFileSync(
        path.join(javaDir, "VoiceFlowPrefsPackage.kt"),
        PREFS_PACKAGE_KT,
        "utf8"
      );

      return modConfig;
    },
  ]);

  // 3. Register VoiceFlowPrefsPackage in MainApplication.kt (fail loudly if not matched)
  config = withMainApplication(config, (modConfig) => {
    let src = modConfig.modResults.contents;
    if (!src.includes("import com.mitesh.voiceflow.VoiceFlowPrefsPackage")) {
      src = src.replace(
        /^package\s+[^\n]+\n/m,
        (match) => `${match}import com.mitesh.voiceflow.VoiceFlowPrefsPackage\n`
      );
    }
    if (!src.includes("VoiceFlowPrefsPackage()")) {
      if (/val\s+packages\s*=\s*PackageList\(this\)\.packages/.test(src)) {
        src = src.replace(
          /(val\s+packages\s*=\s*PackageList\(this\)\.packages)/,
          `$1\n            packages.add(VoiceFlowPrefsPackage())`
        );
      } else if (/PackageList\(this\)\.packages\.apply\s*\{/.test(src)) {
        src = src.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          `PackageList(this).packages.apply {\n              add(VoiceFlowPrefsPackage())`
        );
      } else if (/return\s+PackageList\(this\)\.packages/.test(src)) {
        src = src.replace(
          /return\s+PackageList\(this\)\.packages/,
          `return PackageList(this).packages.apply {\n              add(VoiceFlowPrefsPackage())\n            }`
        );
      }
    }
    if (!src.includes("VoiceFlowPrefsPackage()")) {
      throw new Error(
        "[withVoiceFlowKeyboard] Failed to register VoiceFlowPrefsPackage() in MainApplication.kt"
      );
    }
    modConfig.modResults.contents = src;
    return modConfig;
  });

  return config;
}

module.exports = withVoiceFlowKeyboard;
