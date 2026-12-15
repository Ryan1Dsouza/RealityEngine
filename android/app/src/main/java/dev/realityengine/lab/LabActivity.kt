package dev.realityengine.lab

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.os.SystemClock
import android.util.Log
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.LiveData
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

private const val ORIGIN = "https://appassets.androidplatform.net"
private const val INDEX = "$ORIGIN/assets/index.html"
private const val TAG = "LabNative"

class LabActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var preview: ImageView
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private var client: JavaScriptReplyProxy? = null
    private var provider: ProcessCameraProvider? = null
    private var pipeline: HandPipeline? = null
    private var analysis: ImageAnalysis? = null
    private var cameraState: LiveData<CameraState>? = null
    private var resumed = false
    private var requested = false
    private var asking = false
    private var useFrontCamera = true
    @Volatile private var showThumb = false
    @Volatile private var generation = 0
    private var sequence = 0L
    private var awaiting: Long? = null
    private var pending: Observation? = null
    private var loss = false
    private var lastSent = -1L
    private val stall = Runnable {
        if (awaiting != null) {
            Log.w(TAG, "Bridge acknowledgement timeout")
            awaiting = null
            pending = null
            loss = true
        }
    }

    private val cameraPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        asking = false
        if (granted) {
            if (resumed && requested) begin()
        } else {
            requested = false
            status("Allow camera access to use hand tracking. Retry or enable Camera in app settings.", true)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            setContentView(TextView(this).apply {
                text = "Update Android System WebView or Chrome, then reopen RealityEngine."
                gravity = Gravity.CENTER
                textSize = 18f
            })
            return
        }
        web = WebView(this).apply {
            setBackgroundColor(Color.rgb(16, 27, 33))
            settings.apply {
                javaScriptEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                blockNetworkLoads = true
                domStorageEnabled = true
            }
        }
        preview = ImageView(this).apply {
            scaleX = -1f
            visibility = View.GONE
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        val frame = FrameLayout(this)
        frame.addView(web, FrameLayout.LayoutParams(-1, -1))
        val overlay = FrameLayout.LayoutParams(1, 1, Gravity.TOP or Gravity.END)
        frame.addView(preview, overlay)
        frame.addOnLayoutChangeListener { _, l, t, r, b, _, _, _, _ ->
            val h = ((b-t)*.21).toInt().coerceAtLeast(1)
            val w = minOf(((r-l)*.21).toInt(), h*4/3).coerceAtLeast(1)
            if (w != overlay.width || h != overlay.height) {
                overlay.width = w
                overlay.height = h
                // Keep the calibration preview clear of Input, Reset and system indicators.
                overlay.topMargin = ((b-t)*.14).toInt()
                overlay.marginEnd = ((r-l)*.015).toInt()
                preview.layoutParams = overlay
            }
        }
        setContentView(frame)
        val local = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val uri = request.url
                if (uri.scheme == "https" && uri.authority == "appassets.androidplatform.net" &&
                    uri.path?.startsWith("/assets/") == true && uri.lastPathSegment != "hand_landmarker.task") {
                    local.shouldInterceptRequest(uri)?.let { return it }
                }
                return WebResourceResponse("text/plain", "UTF-8", 403, "Local only", emptyMap(), ByteArrayInputStream(byteArrayOf()))
            }

            override fun onPageStarted(view: WebView, url: String, icon: android.graphics.Bitmap?) {
                stop()
                client = null
            }
        }
        WebViewCompat.addWebMessageListener(web, TAG, setOf(ORIGIN)) {
            _, message, origin, isMain, reply ->
            if (isMain && origin == Uri.parse(ORIGIN) && message.type == WebMessageCompat.TYPE_STRING) {
                val cmd = message.data ?: return@addWebMessageListener
                when {
                    cmd == "READY" -> { client = reply; status("Ready") }
                    client == null -> Unit
                    cmd == "BLUETOOTH" -> startActivity(android.content.Intent(this, BluetoothActivity::class.java))
                    cmd == "START" -> { requested = true; begin() }
                    cmd == "STOP" -> { stop(); status("Stopped") }
                    cmd == "PREVIEW:ON" -> showThumb = true
                    cmd == "PREVIEW:OFF" -> hidePreview()
                    cmd == "CAMERA:FLIP" -> selectCamera(!useFrontCamera)
                    cmd == "CAMERA:FRONT" -> selectCamera(true)
                    cmd == "CAMERA:REAR" -> selectCamera(false)
                    cmd.startsWith("HAPTIC:") -> vibrate(cmd.substring(7))
                    cmd.startsWith("ACK:") -> {
                        val ack = cmd.substring(4).toLongOrNull()
                        if (ack != null && ack == awaiting) {
                            main.removeCallbacks(stall)
                            awaiting = null
                            pending?.also { pending = null; send(it) }
                        }
                    }
                }
            }
        }
        web.loadUrl(INDEX)
    }

    private fun status(text: String, error: Boolean = false) {
        client?.postMessage(JSONObject().put("status", text).put("error", error).toString())
    }

    private fun send(sample: Observation) {
        loss = loss || sample.gap || sample.hand == null
        if (awaiting != null) {
            pending = sample
            return
        }
        val peer = client ?: return
        awaiting = ++sequence
        val gap = lastSent < 0L || sample.t-lastSent > 260
        peer.postMessage(sample.json(sequence, loss || gap))
        main.postDelayed(stall, 450)
        lastSent = sample.t
        loss = false
    }

    private fun isEmulator(): Boolean {
        val fp = Build.FINGERPRINT.lowercase()
        val model = Build.MODEL.lowercase()
        return fp.contains("generic") || fp.contains("emulator") ||
            model.contains("sdk_gphone") || model.contains("emulator") ||
            Build.HARDWARE.contains("ranchu") || Build.HARDWARE.contains("goldfish")
    }

    private fun vibrate(kind: String) {
        runCatching {
            val vib = if (Build.VERSION.SDK_INT >= 31) {
                getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Vibrator::class.java)
            } ?: return
            if (!vib.hasVibrator()) return
            if (Build.VERSION.SDK_INT >= 29) {
                val effectId = when (kind) {
                    "snap" -> VibrationEffect.EFFECT_TICK
                    "grab" -> VibrationEffect.EFFECT_CLICK
                    "lit" -> VibrationEffect.EFFECT_HEAVY_CLICK
                    "warn" -> VibrationEffect.EFFECT_DOUBLE_CLICK
                    else -> VibrationEffect.EFFECT_TICK
                }
                vib.vibrate(VibrationEffect.createPredefined(effectId))
            } else {
                val ms = when (kind) {
                    "lit" -> 42L
                    "warn" -> 65L
                    "grab" -> 22L
                    else -> 12L
                }
                vib.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            }
        }
    }

    private fun selectCamera(front: Boolean) {
        if (useFrontCamera == front && (analysis != null || requested)) return
        val wasRunning = analysis != null || requested
        val keepPreview = showThumb
        useFrontCamera = front
        preview.scaleX = if (useFrontCamera) -1f else 1f
        if (wasRunning) {
            stop(pause = true)
            showThumb = keepPreview
            requested = true
            begin()
        }
    }

    private fun begin() {
        if (!resumed || !requested || asking || analysis != null || client == null) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            asking = true
            cameraPermission.launch(Manifest.permission.CAMERA)
            return
        }
        val session = ++generation
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            if (session != generation || !requested || !resumed) return@addListener
            try {
                val cameraProvider = future.get()
                val front = useFrontCamera
                val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                if (!cameraProvider.hasCamera(selector)) {
                    if (!front && cameraProvider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)) {
                        useFrontCamera = true
                        preview.scaleX = -1f
                        begin()
                        return@addListener
                    }
                    stop()
                    status("No camera available. Use touch controls.", true)
                    return@addListener
                }
                provider = cameraProvider
                val res = ResolutionSelector.Builder()
                    .setResolutionStrategy(ResolutionStrategy(Size(480,360),
                        ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build()
                val input = ImageAnalysis.Builder()
                    .setResolutionSelector(res)
                    .setTargetRotation(web.display.rotation)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                // CameraX drops queued input. Keep the UI side bounded too, even if
                // rendering stalls. A skipped loss must still cancel an active pinch.
                val mailbox = AtomicReference<Observation?>()
                val pipe = HandPipeline(applicationContext, { showThumb }, { fresh ->
                    val queued = mailbox.getAndUpdate { old ->
                        if (old != null && (old.gap || old.hand == null)) fresh.copy(gap = true)
                        else fresh
                    }
                    if (queued == null) main.post {
                        val sample = mailbox.getAndSet(null) ?: return@post
                        if (session == generation) {
                            if (showThumb && sample.preview != null) {
                                preview.setImageBitmap(sample.preview)
                                preview.visibility = View.VISIBLE
                            }
                            send(sample)
                        }
                    }
                }, { failure ->
                    main.post {
                        if (session == generation) failCamera(failure)
                    }
                }, preferGpu = !isEmulator(), mirrored = !front)
                pipeline = pipe
                analysis = input
                input.setAnalyzer(worker, pipe)
                val camera = cameraProvider.bindToLifecycle(this, selector, input)
                cameraState = camera.cameraInfo.cameraState
                cameraState?.observe(this) { state ->
                    if (session == generation && state.error != null) {
                        failCamera(IllegalStateException("Camera state error ${state.error?.code}"))
                    }
                }
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                status("Starting hand tracking")
            } catch (e: Exception) { failCamera(e) }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun failCamera(error: Throwable) {
        Log.e(TAG, "Camera or hand model failed", error)
        stop()
        status("Hand tracking unavailable. Close competing camera apps and retry.", true)
    }

    private fun hidePreview() {
        showThumb = false
        preview.visibility = View.GONE
        preview.setImageDrawable(null)
    }

    private fun stop(pause: Boolean = false) {
        generation++
        if (!pause) requested = false
        val keepPreview = pause && showThumb
        hidePreview()
        showThumb = keepPreview
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        main.removeCallbacks(stall)
        awaiting = null
        pending = null
        loss = true
        lastSent = -1
        pipeline?.let { it.stopped = true }
        cameraState?.removeObservers(this)
        cameraState = null
        analysis?.also { it.clearAnalyzer(); provider?.unbind(it) }
        analysis = null
        pipeline?.let { old -> worker.execute { old.close() } }
        pipeline = null
    }

    override fun onPause() {
        resumed = false
        if (::web.isInitialized) {
            if (requested) status("Paused")
            stop(pause = true)
            web.onPause()
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        resumed = true
        if (::web.isInitialized) {
            WindowCompat.getInsetsController(window, web).apply {
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                hide(WindowInsetsCompat.Type.systemBars())
            }
            web.onResume()
            if (requested) begin()
        }
    }

    override fun onDestroy() {
        if (::web.isInitialized) {
            stop()
            client = null
            (web.parent as? FrameLayout)?.removeView(web)
            web.destroy()
        }
        worker.shutdown()
        super.onDestroy()
    }
}
