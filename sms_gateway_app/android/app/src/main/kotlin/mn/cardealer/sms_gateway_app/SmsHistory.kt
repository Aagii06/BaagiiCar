package mn.cardealer.sms_gateway_app

import android.content.Context
import org.json.JSONObject
import java.io.File
import java.util.UUID

// Илгээсэн SMS-ийн түүх (утсан дээр, сүүлийн MAX_ENTRIES ширхэг). Мөр бүр нэг JSON.
// delivery: "pending" (тайлан хүлээж байна) | "retrying" | "delivered" | "failed" | "" (илгээгээгүй / хуучин бичлэг)
object SmsHistory {
    private const val FILE = "sms_history.jsonl"
    private const val MAX_ENTRIES = 1000

    // Түүхэнд бичигдэхээс өмнө ирсэн хүргэлтийн тайлан (маш ховор)
    private val early = HashMap<String, MutableList<Triple<DeliveryResult, Int, String>>>()

    private fun file(context: Context) = File(context.filesDir, FILE)

    fun newId(): String = UUID.randomUUID().toString()

    @Synchronized
    fun add(context: Context, id: String, server: String, phonenumber: String, text: String, error: String?) {
        var entry = JSONObject()
            .put("id", id)
            .put("time", System.currentTimeMillis())
            .put("server", server)
            .put("phonenumber", phonenumber)
            .put("text", text)
            .put("status", if (error == null) "sent" else "failed")
            .put("error", error ?: "")
            .put("delivery", if (error == null) "pending" else "")
            .put("deliveryError", "")
            .put("deliveredParts", 0)
        early.remove(id)?.forEach { (result, parts, detail) -> entry = applyDelivery(entry, result, parts, detail) }
        try {
            val file = file(context)
            file.appendText(entry.toString() + "\n")
            // Хэт томрохоос сэргийлж хааяа хуучныг нь хасна
            val lines = file.readLines()
            if (lines.size > MAX_ENTRIES + 100) file.writeText(lines.takeLast(MAX_ENTRIES).joinToString("\n", postfix = "\n"))
        } catch (e: Exception) {
            GatewayState.addLog("Түүх хадгалж чадсангүй: ${e.message}")
        }
    }

    // Хүргэлтийн тайланг бичлэгт тусгаж, шинэ delivery төлөвийг буцаана (өөрчлөгдөөгүй бол null)
    @Synchronized
    fun setDelivery(context: Context, id: String, result: DeliveryResult, parts: Int, detail: String): String? {
        val file = file(context)
        val lines = if (file.exists()) file.readLines() else emptyList()
        val index = lines.indexOfLast { it.contains("\"$id\"") }
        if (index < 0) {
            early.getOrPut(id) { mutableListOf() } += Triple(result, parts, detail)
            return null
        }
        return try {
            val before = JSONObject(lines[index])
            val after = applyDelivery(JSONObject(lines[index]), result, parts, detail)
            val updated = lines.toMutableList().also { it[index] = after.toString() }
            file.writeText(updated.joinToString("\n", postfix = "\n"))
            after.optString("delivery").takeIf { it != before.optString("delivery") }
        } catch (e: Exception) {
            GatewayState.addLog("Хүргэлтийн тайлан хадгалж чадсангүй: ${e.message}")
            null
        }
    }

    private fun applyDelivery(entry: JSONObject, result: DeliveryResult, parts: Int, detail: String): JSONObject {
        // Нэг хэсэг ч бүтэлгүйтвэл бүхэлдээ failed, хариу дахин өөрчлөгдөхгүй
        if (entry.optString("delivery") == "failed") return entry
        return when (result) {
            is DeliveryResult.Failed -> entry.put("delivery", "failed").put("deliveryError", detail)
            is DeliveryResult.Retrying -> entry.put("delivery", "retrying").put("deliveryError", detail)
            DeliveryResult.Delivered -> {
                val delivered = entry.optInt("deliveredParts") + 1
                entry.put("deliveredParts", delivered)
                if (delivered >= parts) entry.put("delivery", "delivered").put("deliveryError", "") else entry
            }
        }
    }

    // Шинэ нь эхэндээ
    @Synchronized
    fun list(context: Context): List<Map<String, Any?>> {
        val file = file(context)
        if (!file.exists()) return emptyList()
        return file.readLines().asReversed().mapNotNull { line ->
            runCatching {
                val json = JSONObject(line)
                mapOf(
                    "time" to json.optLong("time"),
                    "server" to json.optString("server"),
                    "phonenumber" to json.optString("phonenumber"),
                    "text" to json.optString("text"),
                    "status" to json.optString("status"),
                    "error" to json.optString("error"),
                    "delivery" to json.optString("delivery"),
                    "deliveryError" to json.optString("deliveryError"),
                )
            }.getOrNull()
        }
    }

    @Synchronized
    fun clear(context: Context) {
        file(context).delete()
        early.clear()
    }
}
