package dev.realityengine.lab

import kotlin.math.*

// The camera stream already follows its CameraX target rotation. Correct only
// the remaining turn. Coordinate conventions match bench/mount.ts.
internal class CameraMount(private val display: Int) {
    private var sector = display
    private var previous = -1
    private var candidate = -1
    private var since = 0L
    private var settle = 0L
    private var lastRate = -1L
    private var gyro = 0.0
    private var aligned = false
    private var initialized = false
    var overhead = false
        private set
    val learning get() = overhead && !aligned

    private fun stable(next: Int, now: Long): Boolean {
        if (candidate != next) {
            candidate = next
            since = now
            return false
        }
        return now - since >= 160
    }

    fun rate(degrees: Double, now: Long) {
        val dt = if (lastRate < 0) 0L else (now - lastRate).coerceIn(0, 120)
        lastRate = now
        if (abs(degrees) > 55) settle = now + 190
        if (!overhead || !aligned || abs(degrees) <= 3) return
        gyro += degrees * dt / 1000
        if (abs(gyro) > 55) {
            val step = (gyro / 90).roundToInt()
            sector = (sector + step) and 3
            gyro -= step * 90
        }
    }

    fun gravity(x: Double, y: Double, z: Double, now: Long) {
        val length = sqrt(x*x + y*y + z*z)
        if (length !in 8.0..11.5) return
        val vertical = abs(z) / length
        if (vertical > .90) {
            if (!overhead) {
                overhead = true
                aligned = false
                candidate = -1
                gyro = 0.0
            }
            return
        }
        if (vertical > .79) return
        val angle = atan2(x, y) * 2 / PI
        val nearest = angle.roundToInt()
        if (abs(angle - nearest) > .41) {
            candidate = -1
            return
        }
        val next = nearest and 3
        if ((!initialized && !overhead) || stable(next, now)) {
            initialized = true
            overhead = false
            aligned = false
            sector = next
        }
    }

    // A flat phone has no gravity reference for yaw. Use the first steady
    // open palm, then lock until the phone itself moves.
    fun palm(dx: Double, up: Double, spread: Double, now: Long) {
        if (!learning) return
        if (now < settle || hypot(dx, up) <= .045 || spread <= .045) {
            candidate = -1
            return
        }
        val next = (display + (atan2(dx, up) * 2 / PI).roundToInt()) and 3
        if (stable(next, now)) {
            sector = next
            aligned = true
            candidate = -1
        }
    }

    fun rotation(now: Long): Int {
        val turns = (display - sector) and 3
        if (previous >= 0 && previous != turns) settle = now + 190
        previous = turns
        return turns
    }

    fun paused(now: Long) = learning || now < settle
}

internal fun turnPoint(x: Double, y: Double, turns: Int) = when (turns and 3) {
    1 -> 1.0 - y to x
    2 -> 1.0 - x to 1.0 - y
    3 -> y to 1.0 - x
    else -> x to y
}
