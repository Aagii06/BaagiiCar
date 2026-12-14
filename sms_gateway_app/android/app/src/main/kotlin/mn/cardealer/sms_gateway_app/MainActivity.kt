package mn.cardealer.sms_gateway_app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

// Flutter UI <-> native gateway (lib/gateway.dart)
class MainActivity : FlutterActivity() {
    private val requiredPermissions = buildList {
        add(Manifest.permission.SEND_SMS)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) add(Manifest.permission.POST_NOTIFICATIONS)
    }

    private var channel: MethodChannel? = null

    // Апп хаалттай үед нээсэн тохиргооны холбоос - Flutter "takeConfigLink"-ээр авна
    private var pendingConfigLink: String? = null

    private fun configLink(intent: Intent?): String? =
        intent?.data?.takeIf { intent.action == Intent.ACTION_VIEW && it.scheme == "smsgateway" }?.toString()

    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        pendingConfigLink = configLink(intent)
        super.onCreate(savedInstanceState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        configLink(intent)?.let { channel?.invokeMethod("configLink", it) }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "sms_gateway")
        this.channel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "takeConfigLink" -> {
                    result.success(pendingConfigLink)
                    pendingConfigLink = null
                }
                "saveServers" -> {
                    val servers = call.argument<List<Map<String, String>>>("servers").orEmpty()
                    GatewayState.save(this, servers.map { GatewayServer(it["url"].orEmpty(), it["token"].orEmpty()) })
                    result.success(null)
                }
                "getConfig" -> result.success(
                    mapOf("servers" to GatewayState.servers(this).map { mapOf("url" to it.url, "token" to it.token) }),
                )
                "status" -> result.success(
                    mapOf(
                        "running" to GatewayState.running,
                        "servers" to GatewayState.servers(this).map {
                            mapOf(
                                "url" to it.url,
                                "connected" to (GatewayState.connected[it.url] == true),
                                "lastError" to GatewayState.lastError[it.url],
                            )
                        },
                        "sentCount" to GatewayState.sentCount,
                        "failedCount" to GatewayState.failedCount,
                        "log" to GatewayState.logLines(),
                        "smsPermission" to hasPermission(Manifest.permission.SEND_SMS),
                        "batteryUnrestricted" to isIgnoringBatteryOptimizations(),
                    ),
                )
                "start" -> {
                    val servers = call.argument<List<Map<String, String>>>("servers").orEmpty()
                    GatewayState.save(this, servers.map { GatewayServer(it["url"].orEmpty(), it["token"].orEmpty()) })
                    GatewayState.setEnabled(this, true)
                    GatewayService.start(this)
                    result.success(null)
                }
                "stop" -> {
                    GatewayState.setEnabled(this, false)
                    GatewayService.stop(this)
                    result.success(null)
                }
                "history" -> Thread {
                    val items = SmsHistory.list(this)
                    runOnUiThread { result.success(items) }
                }.start()
                "clearHistory" -> {
                    SmsHistory.clear(this)
                    result.success(null)
                }
                "requestPermissions" -> {
                    requestPermissions(requiredPermissions.toTypedArray(), 1)
                    result.success(null)
                }
                "requestBatteryUnrestricted" -> {
                    requestIgnoreBatteryOptimizations()
                    result.success(null)
                }
                "sendTest" -> {
                    val phone = call.argument<String>("phonenumber") ?: ""
                    Thread {
                        val text = "Cardealer SMS gateway: туршилтын мессеж"
                        val historyId = SmsHistory.newId()
                        val error = synchronized(SmsSender) { SmsSender.send(this, phone, text, historyId) }
                        SmsHistory.add(this, historyId, "Туршилт", phone, text, error)
                        GatewayState.addLog(if (error == null) "✓ Туршилт $phone руу илгээлээ" else "✗ Туршилт $phone: $error")
                        runOnUiThread { result.success(error) }
                    }.start()
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun hasPermission(permission: String) =
        checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    private fun isIgnoringBatteryOptimizations() =
        (getSystemService(POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName)

    // Doze горимд сүлжээ тасрахаас сэргийлж батарейн хязгаарлалтаас чөлөөлнө
    @SuppressLint("BatteryLife")
    private fun requestIgnoreBatteryOptimizations() {
        startActivity(
            Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).setData(Uri.parse("package:$packageName")),
        )
    }
}
