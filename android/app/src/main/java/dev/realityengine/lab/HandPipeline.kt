package dev.realityengine.lab

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import android.util.Log
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import org.json.JSONArray
import org.json.JSONObject

/** All model calls, including creation and close, run on a single analysis worker. */
internal class LabModel(context: Context, preferGpu: Boolean = false) : AutoCloseable {
    val delegateName: String
    private val detector: HandLandmarker

    init {
        fun build(delegate: Delegate) = HandLandmarker.createFromOptions(context,
            HandLandmarker.HandLandmarkerOptions.builder()
                .setBaseOptions(BaseOptions.builder()
                    .setModelAssetPath("hand_landmarker.task")
                    .setDelegate(delegate).build())
                .setRunningMode(RunningMode.VIDEO)
                .setNumHands(1)
                .setMinHandDetectionConfidence(0.5f)
                .setMinHandPresenceConfidence(0.5f)
                .setMinTrackingConfidence(0.5f)
                .build())

        var chosen = Delegate.CPU
        var built: HandLandmarker? = null
        if (preferGpu) {
            try {
                built = build(Delegate.GPU)
                chosen = Delegate.GPU
            } catch (e: Throwable) {
                Log.w("LabHand", "GPU delegate unavailable, falling back to CPU", e)
            }
        }
        detector = built ?: build(Delegate.CPU)
        delegateName = if (chosen == Delegate.GPU) "GPU" else "CPU"
    }

    fun landmarks(frame: Bitmap, timestampMs: Long): JSONObject? {
        // Closing MPImage also recycles the bitmap. Hand over a fresh frame each time.
        require(!frame.isRecycled)
        val result = BitmapImageBuilder(frame).build().use {
            detector.detectForVideo(it, timestampMs)
        }
        val hand = result.landmarks().firstOrNull() ?: return null
        if (hand.size != 21) return null
        val points = JSONArray()
        for (p in hand) {
            if (!p.x().isFinite() || !p.y().isFinite() || !p.z().isFinite()) return null
            points.put(JSONArray().put(p.x().toDouble()).put(p.y().toDouble()).put(p.z().toDouble()))
        }
        val side = result.handedness().firstOrNull()?.firstOrNull()?.categoryName() ?: "Unknown"
        return JSONObject().put("side", side).put("points", points)
    }

    override fun close() = detector.close()
}

internal data class Observation(
    val t: Long, val width: Int, val height: Int, val hand: JSONObject?,
    val preview: Bitmap?, val inferenceMs: Double, val gap: Boolean,
    val mirrored: Boolean = false, val delegate: String = "CPU"
) {
    fun json(seq: Long, loss: Boolean): String = JSONObject()
        .put("v", 1).put("seq", seq).put("tMs", t)
        .put("width", width).put("height", height)
        .put("mirrored", mirrored).put("lostSinceLast", gap || loss)
        .put("inferenceMs", inferenceMs).put("delegate", delegate)
        .put("hand", hand ?: JSONObject.NULL).toString()
}

internal class HandPipeline(
    private val context: Context, private val showPreview: () -> Boolean,
    private val send: (Observation) -> Unit, private val error: (Throwable) -> Unit,
    private val preferGpu: Boolean = false, private val mirrored: Boolean = false
) : ImageAnalysis.Analyzer {
    @Volatile var stopped = false
    private var model: LabModel? = null
    private var gpuFailed = false
    private var verifiedGpu = false
    private var last = -1L
    private var lastPreview = -1L
    private var count = 0
    private var statsStart = 0L

    override fun analyze(image: ImageProxy) {
        try {
            if (stopped) return
            val timestamp = image.imageInfo.timestamp / 1_000_000L
            if (timestamp <= last) return
            val gap = last < 0L || timestamp - last > 260
            last = timestamp
            // Keep the proxy until inference finishes. CameraX can then
            // discard old frames instead of queuing work behind the model.
            val frame = image.toBitmap()
            val crop = image.cropRect
            val rotation = image.imageInfo.rotationDegrees
            val cw = crop.width()
            val ch = crop.height()
            val maxDim = maxOf(cw, ch)
            // Some cameras only supply 640x480. On a landscape phone
            // the model can read that directly without another bitmap.
            val limit = if (rotation == 0 && preferGpu) 640 else 480
            val scale = if (maxDim > limit) limit.toFloat() / maxDim else 1f
            val matrix = Matrix().apply {
                if (rotation != 0) postRotate(rotation.toFloat())
                if (scale < 1f) postScale(scale, scale)
            }
            val upright = if (
                crop.left == 0 && crop.top == 0 && cw == frame.width && ch == frame.height &&
                rotation == 0 && scale >= 1f
            ) {
                frame
            } else {
                Bitmap.createBitmap(frame, crop.left, crop.top, cw, ch, matrix, scale < 1f).also {
                    if (it !== frame) frame.recycle()
                }
            }
            var backup: Bitmap? = null
            var thumb: Bitmap? = null
            try {
                val active = model ?: LabModel(context, preferGpu && !gpuFailed).also {
                    model = it
                    statsStart = SystemClock.elapsedRealtime()
                    Log.i("LabHand", "${it.delegateName} video model ready. Upright frame ${upright.width}x${upright.height} rotation=$rotation")
                }
                val width = upright.width
                val height = upright.height
                thumb = if (showPreview() && timestamp - lastPreview >= 85) {
                    lastPreview = timestamp
                    if (width == 176) upright.copy(Bitmap.Config.ARGB_8888, false)
                    else Bitmap.createScaledBitmap(upright, 176, (176 * height / width).coerceAtLeast(1), true)
                } else null
                backup = if (active.delegateName == "GPU" && !verifiedGpu) {
                    upright.copy(Bitmap.Config.ARGB_8888, false)
                } else null
                val before = SystemClock.elapsedRealtimeNanos()
                val hand = try {
                    val res = active.landmarks(upright, timestamp)
                    if (active.delegateName == "GPU") verifiedGpu = true
                    res
                } catch (e: Throwable) {
                    if (active.delegateName != "GPU" || gpuFailed || backup == null) {
                        throw e
                    }
                    Log.w("LabHand", "GPU detect failed, recreating on CPU", e)
                    gpuFailed = true
                    active.close()
                    val cpu = LabModel(context, false).also { model = it }
                    cpu.landmarks(backup, timestamp)
                }
                val ms = (SystemClock.elapsedRealtimeNanos() - before) / 1e6
                if (!stopped) send(Observation(timestamp, width, height, hand, thumb, ms, gap, mirrored, model?.delegateName ?: "CPU"))
                if (++count % 120 == 0) {
                    val fps = count * 1000.0 / (SystemClock.elapsedRealtime() - statsStart).coerceAtLeast(1)
                    Log.i("LabHand", "frames=$count fps=$fps lastInferenceMs=$ms")
                }
            } finally {
                if (backup != null && !backup.isRecycled) backup.recycle()
                if (upright !== thumb && !upright.isRecycled) upright.recycle()
            }
        } catch (e: Exception) {
            if (!stopped) error(e)
            stopped = true
        } catch (e: LinkageError) {
            if (!stopped) error(e)
            stopped = true
        } finally {
            image.close()
        }
    }

    fun close() {
        stopped = true
        model?.close()
        model = null
    }
}
