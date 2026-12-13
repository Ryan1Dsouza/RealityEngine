package dev.realityengine.lab

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Log
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ModelTest {
    @Test fun bundledModelFindsHand() {
        val inst = InstrumentationRegistry.getInstrumentation()
        val image = inst.context.assets.open("pointing_up.jpg").use { BitmapFactory.decodeStream(it) }
        LabModel(inst.targetContext).use { model ->
            val hand = requireNotNull(model.landmarks(image, 20))
            val points = hand.getJSONArray("points")
            assertEquals(21, points.length())
            assertTrue(points.getJSONArray(8).getDouble(1) < points.getJSONArray(5).getDouble(1))
            fun empty() = Bitmap.createBitmap(640, 480, Bitmap.Config.ARGB_8888)
            repeat(4) { model.landmarks(empty(), 50L + 33L * it) }
            assertNull(model.landmarks(empty(), 220))
            Log.i("LabTest", "Bundled CPU model found 21 points on pointing_up.jpg and none on blank input")
        }
    }
}
