package dev.realityengine.lab

import android.util.Log
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class BridgeTest {
    // Synthetic landmarks exercise calibration and the real WebView message port.
    // No camera permission, replay endpoint or test hooks in the shipped application.
    private fun frame(x: Double, y: Double, pinch: Boolean): JSONObject {
        val points = JSONArray()
        for (i in 0..20) {
            val dx = when (i) {
                5 -> .08
                17 -> -.08
                4 -> if (pinch) .01 else .07
                8 -> if (pinch) -.01 else -.07
                else -> .0
            }
            points.put(JSONArray().put(1.0 - x + dx).put(y).put(0))
        }
        return JSONObject().put("side", "Left").put("points", points)
    }

    @Test fun replayCalibratesThroughWebMessageListener() {
        val frames = buildList {
            fun pose(x: Int, y: Int, closed: Boolean) = frame(
                .16 + .68*x/960, .16 + .50*y/540, closed)
            fun pinch(x: Int, y: Int, toX: Int = x, toY: Int = y) {
                repeat(19) { add(pose(x, y, false)) }
                repeat(6) { add(pose(x, y, true)) }
                if (x != toX || y != toY) {
                    for (n in 1..15) add(pose(x+(toX-x)*n/15, y+(toY-y)*n/15, true))
                    repeat(8) { add(pose(toX, toY, true)) }
                }
                repeat(19) { add(pose(toX, toY, false)) }
            }
            pinch(480, 270)
            for (n in 1..10) add(pose(480-48*n, 270-27*n, false))
            pinch(0, 0)
            for (n in 1..15) add(pose(64*n, 36*n, false))
            pinch(960, 540)
            pinch(86, 119, 480, 266) // Pick up and place the breadboard.
        }
        val done = CountDownLatch(1)
        var acks = 0
        var previewStarted = false
        var previewStopped = false
        var finalState: String? = null
        val origin = "https://appassets.androidplatform.net"
        ActivityScenario.launch(LabActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                check(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))
                val root = activity.findViewById<FrameLayout>(android.R.id.content)
                val web = (root.getChildAt(0) as FrameLayout).getChildAt(0) as WebView
                WebViewCompat.removeWebMessageListener(web, "LabNative")
                WebViewCompat.addWebMessageListener(web, "LabNative", setOf(origin)) {
                    _, message, _, main, port ->
                    if (!main) return@addWebMessageListener
                    val cmd = message.data ?: return@addWebMessageListener
                    when {
                        cmd == "READY" -> web.post {
                            web.evaluateJavascript("document.getElementById('hands').click()", null)
                        }
                        cmd == "PREVIEW:ON" -> previewStarted = true
                        cmd == "PREVIEW:OFF" -> previewStopped = true
                        cmd == "START" || cmd.startsWith("ACK:") -> {
                            if (cmd != "START") {
                                if (cmd != "ACK:${acks+1}") {
                                    finalState = "Unexpected acknowledgement $cmd"
                                    done.countDown()
                                    return@addWebMessageListener
                                }
                                acks++
                            }
                            if (acks < frames.size) {
                                val packet = Observation(1000L + 40L*acks, 640, 480,
                                    frames[acks], null, 0.0, false)
                                port.postMessage(packet.json(acks+1L, acks == 0))
                            } else {
                                web.evaluateJavascript(
                                    "document.getElementById('cal').hidden && " +
                                    "document.getElementById('signal').textContent === 'Hand ready' && " +
                                    "document.getElementById('stage').dataset.board === 'yes'"
                                ) { finalState = it; done.countDown() }
                            }
                        }
                    }
                }
                web.loadUrl("$origin/assets/index.html?instrumentation")
            }
            val finished = done.await(60, TimeUnit.SECONDS)
            assertTrue("Replay timed out after $acks replies", finished)
            assertEquals(frames.size, acks)
            assertTrue(previewStarted && previewStopped)
            assertEquals("true", finalState)
            Log.i("LabTest", "WebView calibrated and placed the breadboard after $acks acknowledgements")
        }
    }
}
