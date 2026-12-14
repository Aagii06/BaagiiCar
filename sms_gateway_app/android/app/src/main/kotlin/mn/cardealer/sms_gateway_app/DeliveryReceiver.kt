package mn.cardealer.sms_gateway_app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.telephony.SmsMessage

// Хүргэлтийн тайлан (delivery report): оператор хүлээн авагчийн утсанд хүрсэн эсэхийг мэдэгдэнэ.
// Manifest-д бүртгэлтэй тул апп унтарсан байсан ч ажиллана.
class DeliveryReceiver : BroadcastReceiver() {
    companion object {
        const val EXTRA_ID = "historyId"
        const val EXTRA_PHONE = "phonenumber"
        const val EXTRA_PARTS = "parts"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        val phone = intent.getStringExtra(EXTRA_PHONE) ?: ""
        val parts = intent.getIntExtra(EXTRA_PARTS, 1)
        val pdu = intent.getByteArrayExtra("pdu")
        val format = intent.getStringExtra("format")

        val status = pdu?.let { runCatching { SmsMessage.createFromPdu(it, format)?.status }.getOrNull() }
        val result = when {
            // Тайлан задлагдаагүй ч ирсэн нь өөрөө хүрсэн гэсэн үг байх магадлалтай
            status == null -> DeliveryResult.Delivered
            status == 0 -> DeliveryResult.Delivered
            // GSM: 0x20-0x3F = түр алдаа, оператор дахин оролдож байна (хүлээн авагчийн утас унтарсан гэх мэт)
            format != "3gpp2" && status in 0x20..0x3F -> DeliveryResult.Retrying(status)
            format != "3gpp2" && status in 0x01..0x1F -> DeliveryResult.Delivered
            else -> DeliveryResult.Failed(status)
        }

        // Олон хэсэгтэй SMS-ийн хувьд бүх хэсэг хүрсний дараа л "delivered" буцна
        when (SmsHistory.setDelivery(context, id, result, parts, describe(status))) {
            "delivered" -> GatewayState.addLog("✓✓ $phone хүлээн авлаа")
            "failed" -> GatewayState.addLog("✗ $phone руу хүрсэнгүй: ${describe(status)}")
            "retrying" -> GatewayState.addLog("… $phone: оператор дахин оролдож байна (${describe(status)})")
        }
    }

    private fun describe(status: Int?): String = when (status) {
        null -> "тодорхойгүй"
        0x41 -> "дугаар буруу эсвэл үйлчилгээгүй (0x41)"
        0x42 -> "холболт татгалзсан (0x42)"
        0x45 -> "оператор татгалзсан (0x45)"
        0x46 -> "хугацаа дууссан (0x46)"
        0x60, 0x61 -> "хүлээн авагчийн утас хариу өгөөгүй (0x${status.toString(16)})"
        0x62 -> "хүлээн авагч хүлээн авах боломжгүй (0x62)"
        else -> "код 0x${status.toString(16)}"
    }
}

sealed class DeliveryResult {
    object Delivered : DeliveryResult()
    data class Retrying(val code: Int) : DeliveryResult()
    data class Failed(val code: Int?) : DeliveryResult()
}
