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
internal class LabModel(context: Context) : AutoCloseable {
    private val detector = HandLandmarker.createFromOptions(context,
        HandLandmarker.HandLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder()
                .setModelAssetPath("hand_landmarker.task")
                .setDelegate(Delegate.CPU).build())
            .setRunningMode(RunningMode.VIDEO)
            .setNumHands(1)
            .setMinHandDetectionConfidence(0.5f)
            .setMinHandPresenceConfidence(0.5f)
            .setMinTrackingConfidence(0.5f)
            .build())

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
    val preview: Bitmap?, val inferenceMs: Double, val gap: Boolean
) {
    fun json(seq: Long, loss: Boolean): String = JSONObject()
        .put("v", 1).put("seq", seq).put("tMs", t)
        .put("width", width).put("height", height)
        .put("mirrored", false).put("lostSinceLast", gap || loss)
        .put("inferenceMs", inferenceMs).put("hand", hand ?: JSONObject.NULL).toString()
}

internal class HandPipeline(
    private val context: Context, private val showPreview: () -> Boolean,
    private val send: (Observation) -> Unit, private val error: (Throwable) -> Unit
) : ImageAnalysis.Analyzer {
    @Volatile var stopped = false
    private var model: LabModel? = null
    private var last = -1L
    private var lastPreview = -1L
    private var count = 0
    private var statsStart = 0L

    override fun analyze(image: ImageProxy) {
        try {
            if (stopped) return
            val timestamp = image.imageInfo.timestamp / 1_000_000L
            if (timestamp <= last) return
            val gap = last < 0L || timestamp - last > 150
            last = timestamp
            // CameraX handles RGBA buffer stride. Crop and apply sensor rotation once.
            val frame = image.toBitmap()
            val crop = image.cropRect
            val rotation = image.imageInfo.rotationDegrees
            val upright = Bitmap.createBitmap(frame, crop.left, crop.top, crop.width(), crop.height(),
                Matrix().apply { postRotate(rotation.toFloat()) }, false)
            val active = model ?: LabModel(context).also {
                model = it
                statsStart = SystemClock.elapsedRealtime()
                Log.i("LabHand", "CPU video model ready. Upright frame ${upright.width}x${upright.height} rotation=$rotation")
            }
            val width = upright.width
            val height = upright.height
            val thumb = if (showPreview() && timestamp - lastPreview >= 85) {
                lastPreview = timestamp
                if (width == 176) upright.copy(Bitmap.Config.ARGB_8888, false)
                else Bitmap.createScaledBitmap(upright, 176, 176 * height / width, true)
            } else null
            val before = SystemClock.elapsedRealtimeNanos()
            val hand = active.landmarks(upright, timestamp)
            val ms = (SystemClock.elapsedRealtimeNanos() - before) / 1e6
            if (!stopped) send(Observation(timestamp, width, height, hand, thumb, ms, gap))
            if (++count % 120 == 0) {
                val fps = count * 1000.0 / (SystemClock.elapsedRealtime() - statsStart).coerceAtLeast(1)
                Log.i("LabHand", "frames=$count fps=$fps lastInferenceMs=$ms")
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
