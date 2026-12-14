package dev.realityengine.lab

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Size
import android.view.Gravity
import android.view.WindowManager
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.lifecycle.ProcessCameraProvider
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

class BluetoothActivity : ComponentActivity() {
    private val worker = Executors.newSingleThreadExecutor()
    private var pipeline: HandPipeline? = null
    private var provider: ProcessCameraProvider? = null
    private var peripheral: HandPeripheral? = null
    private lateinit var hint: TextView
    private lateinit var action: Button
    private lateinit var preview: ImageView
    private var generation = 0
    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        if (result.values.all { it }) advertise()
        else reset("Allow Nearby devices and Camera in Settings to use this controller.")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val padding = (18 * resources.displayMetrics.density).toInt()
        val row = LinearLayout(this).apply {
            setPadding(padding,padding,padding,padding)
            setBackgroundColor(Color.rgb(15,34,42))
            gravity = Gravity.CENTER_VERTICAL
        }
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0,0,padding,0)
        }
        panel.addView(TextView(this).apply {
            text = "Bluetooth camera"
            textSize = 23f
            setTextColor(Color.rgb(141,238,205))
        })
        hint = TextView(this).apply {
            textSize = 16f
            setTextColor(Color.WHITE)
            setPadding(0,padding,0,padding)
        }
        panel.addView(hint)
        action = Button(this).apply { isAllCaps = false }
        panel.addView(action)
        panel.addView(Button(this).apply {
            text = "Back to lab"
            isAllCaps = false
            setOnClickListener { finish() }
        })
        preview = ImageView(this).apply { scaleType = ImageView.ScaleType.FIT_CENTER }
        row.addView(panel,LinearLayout.LayoutParams(0,-2,1f))
        row.addView(preview,LinearLayout.LayoutParams(0,-1,1f))
        setContentView(row)
        reset("Make this phone visible to your laptop. Keep the app open.")
    }

    private fun requestAccess() {
        val needed = mutableListOf(Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= 31) {
            needed.add(Manifest.permission.BLUETOOTH_CONNECT)
            needed.add(Manifest.permission.BLUETOOTH_ADVERTISE)
        }
        if (needed.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) advertise()
        else permissions.launch(needed.toTypedArray())
    }

    private fun advertise() {
        if (peripheral != null || isFinishing) return
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hint.text = "On the laptop, choose Bluetooth, then Find phone. Select this phone."
        action.text = "Stop Bluetooth"
        action.setOnClickListener { reset("Bluetooth stopped.") }
        val server = HandPeripheral(this, { connected ->
            if (connected) {
                hint.text = "Connected. Start the camera if this is your laptop. Only hand positions are shared."
                action.text = "Start camera"
                action.setOnClickListener { startCamera() }
            } else reset("Laptop disconnected. Start again to reconnect.")
        }, ::reset)
        peripheral = server
        server.start()
    }

    @Suppress("DEPRECATION")
    private fun startCamera() {
        val session = ++generation
        action.text = "Stop sharing"
        action.setOnClickListener { reset("Camera and Bluetooth stopped.") }
        hint.text = "Preparing the rear camera..."
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            if (generation != session) return@addListener
            try {
                val camera = future.get()
                provider = camera
                val analysis = ImageAnalysis.Builder()
                    .setTargetResolution(Size(640,480))
                    .setTargetRotation(preview.display.rotation)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                val pending = AtomicReference<Observation?>()
                val pipe = HandPipeline(applicationContext, { true }, { sample ->
                    if (pending.getAndSet(sample) == null) runOnUiThread {
                        val frame = pending.getAndSet(null) ?: return@runOnUiThread
                        if (generation == session) {
                            peripheral?.send(encodeHand(frame))
                            if (frame.preview != null) {
                                preview.setImageBitmap(frame.preview)
                                hint.text = if (frame.hand == null) "Show one hand to the rear camera."
                                    else "Hand detected. Follow the prompts on the laptop."
                            }
                        }
                    }
                }, {
                    runOnUiThread { if (generation == session) reset("Camera tracking failed. Retry.") }
                })
                pipeline = pipe
                analysis.setAnalyzer(worker,pipe)
                camera.bindToLifecycle(this,CameraSelector.DEFAULT_BACK_CAMERA,analysis)
            } catch (_: Exception) { reset("Rear camera unavailable. Close other camera apps and retry.") }
        }, androidx.core.content.ContextCompat.getMainExecutor(this))
    }

    private fun reset(message: String) {
        generation++
        peripheral?.close()
        peripheral = null
        pipeline?.let { pipe -> pipe.stopped = true; worker.execute { pipe.close() } }
        pipeline = null
        provider?.unbindAll()
        preview.setImageDrawable(null)
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        action.text = "Start Bluetooth"
        action.setOnClickListener { requestAccess() }
        hint.text = message
    }

    override fun onStop() {
        reset("Sharing stopped. Start Bluetooth to reconnect.")
        super.onStop()
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }
}
