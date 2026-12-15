package dev.realityengine.lab

import android.Manifest
import android.hardware.*
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import kotlin.math.hypot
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
    private var listener: SensorEventListener? = null

    private fun monitor(mount: CameraMount) {
        val sensors = getSystemService(SensorManager::class.java) ?: return
        var clockOffsetMs: Long? = null
        val events = object : SensorEventListener {
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
            override fun onSensorChanged(event: SensorEvent) {
                val rawMs = event.timestamp / 1_000_000L
                val realtime = SystemClock.elapsedRealtime()
                val offset = clockOffsetMs ?: (realtime - rawMs).also { clockOffsetMs = it }
                val now = rawMs + offset
                val v = event.values
                if (event.sensor.type == Sensor.TYPE_GYROSCOPE) {
                    mount.rate(Math.toDegrees(v[2].toDouble()), now)
                } else mount.gravity(v[0].toDouble(), v[1].toDouble(), v[2].toDouble(), now)
            }
        }
        listener = events
        val gravity = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        for (sensor in listOfNotNull(gravity, sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE))) {
            sensors.registerListener(events, sensor, SensorManager.SENSOR_DELAY_GAME)
        }
    }

    private fun share(frame: Observation, mount: CameraMount) {
        val now = SystemClock.elapsedRealtime()
        if (mount.learning) {
            val joints = frame.hand?.getJSONArray("points")
            fun at(i: Int, axis: Int) = joints?.getJSONArray(i)?.getDouble(axis) ?: 0.0
            fun dx(i: Int, j: Int) = (at(i, 0) - at(j, 0)) * frame.width / frame.height
            mount.palm(dx(9, 0), at(0, 1) - at(9, 1),
                hypot(dx(4, 8), at(4, 1) - at(8, 1)), now)
        }
        val turns = mount.rotation(now)
        peripheral?.send(encodeHand(frame, turns, mount.paused(now)))
        val image = frame.preview ?: return
        val upright = if (turns == 0) image else Bitmap.createBitmap(
            image, 0, 0, image.width, image.height,
            Matrix().apply { postRotate(turns * 90f) }, false)
        preview.setImageBitmap(upright)
        hint.text = when {
            mount.learning -> "Point your open fingers toward the laptop. Hold still."
            mount.paused(now) -> "Hold the phone steady."
            frame.hand == null -> "Show one hand to the rear camera."
            mount.overhead -> "Overhead view. Follow the prompts on the laptop."
            else -> "Hand detected. Follow the prompts on the laptop."
        }
    }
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
                val mount = CameraMount(preview.display.rotation)
                monitor(mount)
                val analysis = ImageAnalysis.Builder()
                    .setTargetResolution(Size(640,480))
                    .setTargetRotation(preview.display.rotation)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
                val pending = AtomicReference<Observation?>()
                val pipe = HandPipeline(applicationContext, { true }, { sample ->
                    if (pending.getAndSet(sample) == null) runOnUiThread {
                        val frame = pending.getAndSet(null) ?: return@runOnUiThread
                        if (generation == session) share(frame, mount)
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
        listener?.let { getSystemService(SensorManager::class.java)?.unregisterListener(it) }
        listener = null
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
