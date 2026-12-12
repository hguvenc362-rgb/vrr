package com.vrbox.hands

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import org.json.JSONObject
import org.json.JSONTokener
import java.io.IOException

private const val HOST = "appassets.androidplatform.net"
private const val START_URL = "https://$HOST/assets/index.html"

class MainActivity : Activity() {

    private lateinit var root: FrameLayout
    private lateinit var main: WebView
    private lateinit var cursor: CursorView
    private var browser: BrowserEyes? = null
    private var pendingPermission: PermissionRequest? = null
    private val ui = Handler(Looper.getMainLooper())

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 28) {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = lp
        }
        hideSystemUi()

        root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)

        main = WebView(this)
        main.setBackgroundColor(Color.BLACK)
        main.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        with(main.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        main.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView, request: WebResourceRequest
            ): WebResourceResponse? {
                val url = request.url
                if (url.host != HOST) return null
                val path = url.path?.removePrefix("/assets/") ?: return null
                return try {
                    val stream = assets.open(path)
                    val resp = WebResourceResponse(mimeOf(path), "utf-8", stream)
                    resp.responseHeaders = mapOf("Access-Control-Allow-Origin" to "*")
                    resp
                } catch (e: IOException) {
                    WebResourceResponse(
                        "text/plain", "utf-8", 404, "Not Found", emptyMap(),
                        java.io.ByteArrayInputStream(ByteArray(0))
                    )
                }
            }
        }
        main.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.resources)
                    } else {
                        pendingPermission = request
                        requestPermissions(arrayOf(Manifest.permission.CAMERA), 7)
                    }
                }
            }
        }
        main.addJavascriptInterface(Bridge(), "Android")
        root.addView(main, FrameLayout.LayoutParams(-1, -1))

        browser = BrowserEyes(this, root)

        cursor = CursorView(this)
        cursor.isClickable = false
        cursor.isFocusable = false
        root.addView(cursor, FrameLayout.LayoutParams(-1, -1))

        setContentView(root)

        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 7)
        }
        main.loadUrl(START_URL)
    }

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        val ok = res.isNotEmpty() && res[0] == PackageManager.PERMISSION_GRANTED
        pendingPermission?.let {
            if (ok) it.grant(it.resources) else it.deny()
        }
        pendingPermission = null
        if (ok) main.reload()
    }

    private fun hideSystemUi() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULL_SCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemUi()
    }

    override fun onPause() {
        super.onPause()
        main.onPause()
    }

    override fun onResume() {
        super.onResume()
        main.onResume()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (browser?.visible == true && browser?.goBack() == true) return
        main.evaluateJavascript("window.onNativeBack && window.onNativeBack()", null)
    }

    override fun onDestroy() {
        browser?.destroy()
        main.destroy()
        super.onDestroy()
    }

    private fun mimeOf(path: String): String = when {
        path.endsWith(".html") -> "text/html"
        path.endsWith(".js") || path.endsWith(".mjs") -> "text/javascript"
        path.endsWith(".css") -> "text/css"
        path.endsWith(".wasm") -> "application/wasm"
        path.endsWith(".json") -> "application/json"
        path.endsWith(".png") -> "image/png"
        path.endsWith(".jpg") || path.endsWith(".jpeg") -> "image/jpeg"
        else -> "application/octet-stream"
    }

    /** JavaScript tarafindan cagrilan koprü. */
    inner class Bridge {
        @JavascriptInterface
        fun cursor(lx: Float, ly: Float, rx: Float, ry: Float, state: Int) {
            cursor.set(lx, ly, rx, ry, state, resources.displayMetrics.density)
        }

        @JavascriptInterface
        fun browserOpen(url: String) = ui.post { browser?.open(url) }

        @JavascriptInterface
        fun browserClose() = ui.post { browser?.close() }

        /** Pencere icerigi: sol goz (lx,ly), sag goz (rx,ry), genislik/yukseklik (dp). */
        @JavascriptInterface
        fun browserRect(lx: Float, ly: Float, rx: Float, ry: Float, w: Float, h: Float) =
            ui.post { browser?.setRect(lx, ly, rx, ry, w, h) }

        @JavascriptInterface
        fun browserTap(u: Float, v: Float) = ui.post { browser?.tap(u, v) }

        @JavascriptInterface
        fun browserScroll(dy: Float) = ui.post { browser?.scroll(dy) }

        @JavascriptInterface
        fun browserBack() = ui.post { browser?.goBack() }

        @JavascriptInterface
        fun quit() = ui.post { finish() }
    }
}

/** Imlec: iki gozde de cizilen halka. Pinch yapilinca dolar. */
class CursorView(ctx: Context) : View(ctx) {
    private var lx = 0f; private var ly = 0f
    private var rx = 0f; private var ry = 0f
    private var state = 0
    private var dens = 1f
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeWidth = 4f; color = Color.WHITE
    }
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL; color = Color.argb(200, 80, 220, 255)
    }

    fun set(lx: Float, ly: Float, rx: Float, ry: Float, state: Int, density: Float) {
        this.lx = lx; this.ly = ly; this.rx = rx; this.ry = ry
        this.state = state; this.dens = density
        postInvalidateOnAnimation()
    }

    override fun onDraw(c: Canvas) {
        if (state == 0) return
        val r = (if (state == 2) 9f else 14f) * dens
        for ((x, y) in listOf(lx to ly, rx to ry)) {
            if (state == 2) c.drawCircle(x * dens, y * dens, r, fill)
            c.drawCircle(x * dens, y * dens, r, ring)
        }
    }
}

/**
 * Sanal tarayici penceresi: ayni sayfayi iki WebView ile (sol/sag goz) gosterir.
 * Sag goz kopyasi sessize alinir; video zamani ve URL sol goze gore esitlenir.
 */
@SuppressLint("SetJavaScriptEnabled")
class BrowserEyes(private val act: Activity, private val parent: FrameLayout) {
    private val W = 960
    private val H = 540
    private val dens = act.resources.displayMetrics.density
    private val h = Handler(Looper.getMainLooper())
    private val left = make()
    private val right = make()
    var visible = false
        private set

    private fun make(): WebView {
        val wv = WebView(act)
        wv.visibility = View.GONE
        wv.setBackgroundColor(Color.BLACK)
        wv.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        wv.pivotX = 0f
        wv.pivotY = 0f
        with(wv.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = false
            userAgentString = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 " +
                    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        }
        wv.webViewClient = WebViewClient()
        wv.webChromeClient = WebChromeClient()
        parent.addView(wv, FrameLayout.LayoutParams((W * dens).toInt(), (H * dens).toInt()))
        return wv
    }

    private val syncJs = "(function(){var v=document.querySelector('video');" +
            "return v?JSON.stringify({t:v.currentTime,p:v.paused}):'null'})()"

    private val ticker = object : Runnable {
        override fun run() {
            if (visible) {
                right.evaluateJavascript(
                    "document.querySelectorAll('video,audio').forEach(function(v){v.muted=true})", null
                )
                val u = left.url
                if (u != null && u != right.url) right.loadUrl(u)
                left.evaluateJavascript(syncJs) { res ->
                    try {
                        val s = JSONTokener(res ?: "null").nextValue() as? String ?: return@evaluateJavascript
                        if (s == "null") return@evaluateJavascript
                        val o = JSONObject(s)
                        val t = o.getDouble("t")
                        val p = o.getBoolean("p")
                        right.evaluateJavascript(
                            "(function(){var v=document.querySelector('video');if(!v)return;" +
                                    "if(Math.abs(v.currentTime-$t)>0.3)v.currentTime=$t;" +
                                    "if($p&&!v.paused)v.pause();if(!$p&&v.paused)v.play();})()", null
                        )
                    } catch (_: Exception) {
                    }
                }
            }
            h.postDelayed(this, 1000)
        }
    }

    init {
        h.postDelayed(ticker, 1000)
    }

    fun open(url: String) {
        visible = true
        left.visibility = View.VISIBLE
        right.visibility = View.VISIBLE
        left.loadUrl(url)
        right.loadUrl(url)
    }

    fun close() {
        visible = false
        left.visibility = View.GONE
        right.visibility = View.GONE
        left.loadUrl("about:blank")
        right.loadUrl("about:blank")
    }

    fun setRect(lx: Float, ly: Float, rx: Float, ry: Float, w: Float, hh: Float) {
        place(left, lx, ly, w, hh)
        place(right, rx, ry, w, hh)
    }

    private fun place(v: WebView, x: Float, y: Float, w: Float, hh: Float) {
        v.translationX = x * dens
        v.translationY = y * dens
        v.scaleX = w / W
        v.scaleY = hh / H
    }

    /** u,v: 0..1 pencere ici konum. Tiklamayi iki gozdeki sayfaya da gonderir. */
    fun tap(u: Float, v: Float) {
        for (wv in listOf(left, right)) {
            val x = u * W * dens
            val y = v * H * dens
            val t = SystemClock.uptimeMillis()
            val down = MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x, y, 0)
            val up = MotionEvent.obtain(t, t + 60, MotionEvent.ACTION_UP, x, y, 0)
            wv.dispatchTouchEvent(down)
            h.postDelayed({ wv.dispatchTouchEvent(up); up.recycle() }, 60)
            down.recycle()
        }
    }

    fun scroll(dy: Float) {
        val js = "window.scrollBy(0,$dy)"
        left.evaluateJavascript(js, null)
        right.evaluateJavascript(js, null)
    }

    fun goBack(): Boolean {
        if (!visible) return false
        return if (left.canGoBack()) {
            left.goBack(); if (right.canGoBack()) right.goBack(); true
        } else false
    }

    fun destroy() {
        h.removeCallbacks(ticker)
        (left.parent as? ViewGroup)?.removeView(left)
        (right.parent as? ViewGroup)?.removeView(right)
        left.destroy()
        right.destroy()
    }
}
