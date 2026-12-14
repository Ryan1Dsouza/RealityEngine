package dev.realityengine.lab

import android.annotation.SuppressLint
import android.bluetooth.*
import android.bluetooth.le.*
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import java.nio.ByteBuffer
import java.util.UUID
import kotlin.math.roundToInt

// One notification fits the default ATT payload. Both tips and the two
// palm landmarks preserve the same calibration and pinch maths as Wi-Fi.
internal fun encodeHand(frame: Observation, turns: Int, paused: Boolean): ByteArray {
    val data = ByteBuffer.allocate(20)
    val hand = if (paused) null else frame.hand
    data.putShort(frame.t.toShort())
    data.put(when (hand?.optString("side")) {
        null -> 0
        "Left" -> 1
        else -> 2
    }.toByte())
    val ratio = frame.width.toDouble() / frame.height
    data.put((if (turns % 2 == 0) ratio * 100 else 100 / ratio).roundToInt().coerceIn(1,255).toByte())
    if (hand != null) {
        val joints = hand.getJSONArray("points")
        for (index in intArrayOf(4, 8, 5, 17)) {
            val xy = joints.getJSONArray(index)
            val (x, y) = turnPoint(xy.getDouble(0), xy.getDouble(1), turns)
            data.putShort((x * 20000).roundToInt().coerceIn(-30000, 30000).toShort())
            data.putShort((y * 20000).roundToInt().coerceIn(-30000, 30000).toShort())
        }
    }
    return data.array()
}

@SuppressLint("MissingPermission")
internal class HandPeripheral(
    private val context: Context,
    private val ready: (Boolean) -> Unit,
    private val failure: (String) -> Unit
) : AutoCloseable {
    private val serviceId = UUID.fromString("d7c05c21-9221-4a49-8bb0-1a57e0ff1070")
    private val updates = BluetoothGattCharacteristic(
        UUID.fromString("d7c05c22-9221-4a49-8bb0-1a57e0ff1070"),
        BluetoothGattCharacteristic.PROPERTY_NOTIFY, BluetoothGattCharacteristic.PERMISSION_READ
    )
    private val config = BluetoothGattDescriptor(
        UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"),
        BluetoothGattDescriptor.PERMISSION_READ or BluetoothGattDescriptor.PERMISSION_WRITE
    )
    private val main = Handler(Looper.getMainLooper())
    private var server: BluetoothGattServer? = null
    private var advertiser: BluetoothLeAdvertiser? = null
    private var subscriber: BluetoothDevice? = null
    private var busy = false
    private var latest: ByteArray? = null

    private val advertising = object : AdvertiseCallback() {
        override fun onStartFailure(code: Int) {
            main.post {
                if (server != null) failure("Bluetooth unavailable ($code). Check Bluetooth and retry.")
            }
        }
    }

    fun start() {
        try {
            val manager = context.getSystemService(BluetoothManager::class.java)
            val adapter = manager?.adapter
            if (adapter == null || !adapter.isEnabled) return failure("Turn on Bluetooth and retry.")
            advertiser = adapter.bluetoothLeAdvertiser
                ?: return failure("This phone cannot advertise Bluetooth LE. Use Wi-Fi.")
            val service = BluetoothGattService(serviceId, BluetoothGattService.SERVICE_TYPE_PRIMARY)
            updates.addDescriptor(config)
            service.addCharacteristic(updates)
            server = manager.openGattServer(context, callbacks)
            if (server?.addService(service) != true) failure("Could not start Bluetooth. Retry.")
        } catch (_: RuntimeException) {
            failure("Check Nearby devices permission and Bluetooth, then retry.")
        }
    }

    private val callbacks = object : BluetoothGattServerCallback() {
        override fun onServiceAdded(status: Int, service: BluetoothGattService) {
            main.post {
                if (server == null) return@post
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    failure("Could not register the controller. Retry.")
                    return@post
                }
                val settings = AdvertiseSettings.Builder()
                    .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                    .setConnectable(true).build()
                val data = AdvertiseData.Builder().addServiceUuid(ParcelUuid(serviceId)).build()
                val name = AdvertiseData.Builder().setIncludeDeviceName(true).build()
                try {
                    advertiser?.startAdvertising(settings,data,name,advertising)
                } catch (_: RuntimeException) {
                    failure("Bluetooth advertising failed. Retry.")
                }
            }
        }

        override fun onDescriptorReadRequest(device: BluetoothDevice, id: Int, offset: Int, descriptor: BluetoothGattDescriptor) {
            main.post {
                val bytes = if (device == subscriber) BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                    else BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE
                runCatching { server?.sendResponse(device,id,if(offset==0) 0 else BluetoothGatt.GATT_INVALID_OFFSET,offset,bytes) }
            }
        }

        override fun onDescriptorWriteRequest(device: BluetoothDevice,id: Int,descriptor: BluetoothGattDescriptor,
            prepared: Boolean,response: Boolean,offset: Int,value: ByteArray) {
            main.post {
                val gatt = server ?: return@post
                val enable = value.contentEquals(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
                val disable = value.contentEquals(BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE)
                val accept = !prepared && offset == 0 && descriptor.uuid == config.uuid &&
                    (enable || disable) && (subscriber == null || subscriber == device)
                if (response) runCatching {
                    gatt.sendResponse(device,id,if(accept) 0 else BluetoothGatt.GATT_FAILURE,offset,null)
                }
                if (!accept) return@post
                if (enable && subscriber == null) {
                    subscriber = device
                    runCatching { advertiser?.stopAdvertising(advertising) }
                    ready(true)
                } else if (disable && subscriber == device) ready(false)
            }
        }

        override fun onConnectionStateChange(device: BluetoothDevice,status: Int,newState: Int) {
            main.post {
                if (device == subscriber && newState == BluetoothProfile.STATE_DISCONNECTED) ready(false)
            }
        }

        override fun onNotificationSent(device: BluetoothDevice,status: Int) {
            main.post {
                if (device != subscriber) return@post
                busy = false
                val pending = latest
                latest = null
                if (pending != null) send(pending)
            }
        }
    }

    @Suppress("DEPRECATION")
    fun send(bytes: ByteArray) {
        val device = subscriber ?: return
        val gatt = server ?: return
        if (busy) {
            latest = bytes
            return
        }
        try {
            busy = if (Build.VERSION.SDK_INT >= 33) {
                gatt.notifyCharacteristicChanged(device,updates,false,bytes) == BluetoothStatusCodes.SUCCESS
            } else {
                updates.value = bytes
                gatt.notifyCharacteristicChanged(device,updates,false)
            }
        } catch (_: RuntimeException) {
            failure("Bluetooth interrupted. Retry to reconnect.")
        }
    }

    override fun close() {
        val device = subscriber
        subscriber = null
        latest = null
        busy = false
        runCatching { advertiser?.stopAdvertising(advertising) }
        runCatching { if (device != null) server?.cancelConnection(device) }
        runCatching { server?.close() }
        server = null
    }
}
