package dev.realityengine.lab

import org.junit.Assert.*
import org.junit.Test

class CameraMountTest {
    @Test fun lockedLandscapeAndInversion() {
        val m = CameraMount(1)
        m.gravity(9.81,0.0,0.0,0)
        assertEquals(0, m.rotation(1))
        m.gravity(-9.81,0.0,0.0,100)
        assertEquals(0, m.rotation(110))
        m.gravity(-9.81,0.0,0.0,300)
        assertEquals(2, m.rotation(310))
        assertTrue(m.paused(320))
        assertFalse(m.paused(600))
        assertEquals(0.75 to 0.875, turnPoint(.25,.125,2))
    }

    @Test fun overheadLocksOnPalmAndFollowsPhoneOnly() {
        val m = CameraMount(1)
        m.gravity(0.0,0.0,9.81,0)
        m.palm(0.0,-.15,.12,5)
        assertTrue(m.paused(90))
        m.palm(0.0,-.15,.12,200)
        assertEquals(2, m.rotation(201))
        for(i in 1..10) {
            m.palm(.2,0.0,.12,210L+i*60)
            assertEquals(2, m.rotation(210L+i*60))
        }
        for(i in 0..10) m.rate(180.0,900L+i*50)
        assertEquals(1,m.rotation(1410))
        assertFalse(m.paused(1700))
        assertEquals(.875 to .25,turnPoint(.25,.125,1))
    }
}
