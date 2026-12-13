package dev.realityengine.lab

import android.os.SystemClock
import android.util.Log
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class ProjectTest {
    private fun evaluate(activity: ActivityScenario<LabActivity>, script: String): String {
        val result = ArrayBlockingQueue<String>(1)
        activity.onActivity { app ->
            val root = app.findViewById<FrameLayout>(android.R.id.content)
            val web = (root.getChildAt(0) as FrameLayout).getChildAt(0) as WebView
            web.evaluateJavascript(script) { result.offer(it ?: "null") }
        }
        return checkNotNull(result.poll(10, TimeUnit.SECONDS)) { "No WebView reply" }
    }

    private fun awaitProjects(activity: ActivityScenario<LabActivity>) {
        val deadline = SystemClock.elapsedRealtime() + 30_000
        while (SystemClock.elapsedRealtime() < deadline) {
            if (evaluate(activity, "!!document.getElementById('newProject')?.onclick") == "true") return
            SystemClock.sleep(100)
        }
        error("Project buttons never became ready")
    }

    @Test fun saveReopenAndRunExample() {
        ActivityScenario.launch(LabActivity::class.java).use { app ->
            awaitProjects(app)
            // Use the visible controls. Only the application reads and writes project data.
            val name = "Test " + SystemClock.uptimeMillis()
            assertEquals("true", evaluate(app, """
                (() => {
                    const byId = id => document.getElementById(id)
                    byId("newProject").click()
                    const field = byId("projectName")
                    field.value = "$name"
                    field.dispatchEvent(new Event("input"))
                    byId("saveProject").click()
                    byId("backHome").click()
                    return byId("studio").hidden &&
                           byId("projectList").firstElementChild.textContent === "$name"
                })()
            """.trimIndent()))
            app.recreate()
            awaitProjects(app)
            assertEquals("true", evaluate(app, """
                (() => {
                    const byId = id => document.getElementById(id)
                    byId("projectList").firstElementChild.click()
                    const ok = !byId("studio").hidden && byId("projectName").value === "$name"
                    byId("backHome").click()
                    byId("traffic").click()
                    byId("runProject").click()
                    const state = byId("studio").dataset
                    return ok && state.active === "red" && state.wireCount === "6" &&
                           byId("amps").textContent.includes("9.09")
                })()
            """.trimIndent()))
            Log.i("LabTest", "Named project survived Activity recreation. Traffic light ran red at 9.09 mA.")
        }
    }
}
