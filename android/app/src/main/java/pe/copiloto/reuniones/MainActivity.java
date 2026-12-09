package pe.copiloto.reuniones;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;

/**
 * La app del Copiloto (la misma web de siempre) dentro de una ventana de Android.
 * El micrófono lo maneja EscuchaServicio, que sigue escuchando con la pantalla apagada o en otra app.
 */
public class MainActivity extends Activity {

    static final String HOST = "copiloto-app.duckdns.org";
    static final String APP_URL = "https://" + HOST + "/";
    private static final int PEDIR_ARCHIVO = 10;
    private static final int PEDIR_PERMISOS = 11;

    /** true mientras la app está en pantalla (si no, los consejos llegan como notificación) */
    static volatile boolean visible = false;

    private WebView web;
    private ValueCallback<Uri[]> archivos;
    private String vincularPendiente = null;   // JS para guardar la cuenta que llegó de Chrome
    private String idiomaPendiente = null;      // empezar a escuchar cuando den permiso del micrófono

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUserAgentString(s.getUserAgentString() + " CopilotoAndroid/1");
        // Que Android no frene la página cuando la app está en segundo plano
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);

        web.addJavascriptInterface(new Puente(), "CopilotoAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return abrirAfuera(r.getUrl());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (vincularPendiente != null) {
                    String js = vincularPendiente;
                    vincularPendiente = null;
                    v.evaluateJavascript(js, null);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (archivos != null) archivos.onReceiveValue(null);
                archivos = cb;
                try {
                    startActivityForResult(p.createIntent(), PEDIR_ARCHIVO);
                } catch (Exception e) {
                    archivos = null;
                    return false;
                }
                return true;
            }
        });

        // Lo que escucha el servicio se pasa a la página
        EscuchaServicio.ponerOyente(json -> web.evaluateJavascript(
                "window.__copilotoVoz && window.__copilotoVoz(" + json + ")", null));

        pedirPermisos(false);
        leerVincular(getIntent());
        web.loadUrl(APP_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (leerVincular(intent)) web.loadUrl(APP_URL);
    }

    /** copiloto://vincular?d=... : la cuenta conectada en Chrome pasa a la app */
    private boolean leerVincular(Intent intent) {
        Uri u = intent == null ? null : intent.getData();
        if (u == null || !"copiloto".equals(u.getScheme()) || !"vincular".equals(u.getHost())) return false;
        String d = u.getQueryParameter("d");
        if (d == null || d.isEmpty()) return false;
        try {
            String json = new String(Base64.decode(d, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP), StandardCharsets.UTF_8);
            JSONObject o = new JSONObject(json);
            StringBuilder js = new StringBuilder("try{");
            Iterator<String> it = o.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (!k.startsWith("copiloto.")) continue;
                js.append("localStorage.setItem(").append(JSONObject.quote(k)).append(",").append(JSONObject.quote(o.optString(k))).append(");");
            }
            js.append("}catch(e){};location.replace('/');");
            vincularPendiente = js.toString();
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Todo lo que no es la app (Google Sheets, Google, enlaces) se abre en Chrome */
    private boolean abrirAfuera(Uri u) {
        if (u == null) return true;
        String esquema = u.getScheme() == null ? "" : u.getScheme();
        if (("https".equals(esquema) || "http".equals(esquema)) && HOST.equals(u.getHost())) return false;
        try {
            Intent i = "intent".equals(esquema) ? Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) { /* no hay app para abrirlo */ }
        return true;
    }

    private boolean tienePermiso(String p) {
        return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED;
    }

    private void pedirPermisos(boolean soloMicrofono) {
        ArrayList<String> faltan = new ArrayList<>();
        if (!tienePermiso(Manifest.permission.RECORD_AUDIO)) faltan.add(Manifest.permission.RECORD_AUDIO);
        if (!soloMicrofono && Build.VERSION.SDK_INT >= 33 && !tienePermiso(Manifest.permission.POST_NOTIFICATIONS)) {
            faltan.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!faltan.isEmpty()) requestPermissions(faltan.toArray(new String[0]), PEDIR_PERMISOS);
    }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] permisos, int[] resultados) {
        super.onRequestPermissionsResult(codigo, permisos, resultados);
        if (idiomaPendiente == null) return;
        String idioma = idiomaPendiente;
        idiomaPendiente = null;
        if (tienePermiso(Manifest.permission.RECORD_AUDIO)) EscuchaServicio.empezar(this, idioma);
        else EscuchaServicio.avisarError("not-allowed");
    }

    @Override
    protected void onActivityResult(int codigo, int resultado, Intent datos) {
        super.onActivityResult(codigo, resultado, datos);
        if (codigo == PEDIR_ARCHIVO && archivos != null) {
            archivos.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, datos));
            archivos = null;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        EscuchaServicio.quitarConsejo(this);
    }

    @Override
    protected void onPause() {
        super.onPause();
        visible = false;
        // A propósito NO se llama web.onPause(): la página debe seguir trabajando en segundo plano
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);   // no se cierra: sigue escuchando
    }

    @Override
    protected void onDestroy() {
        EscuchaServicio.ponerOyente(null);
        if (!isChangingConfigurations()) EscuchaServicio.detener();
        web.destroy();
        super.onDestroy();
    }

    /** Lo que la página puede pedirle a Android */
    public class Puente {
        @JavascriptInterface
        public void empezar(String idioma) {
            runOnUiThread(() -> {
                if (!tienePermiso(Manifest.permission.RECORD_AUDIO)) {
                    idiomaPendiente = idioma;
                    pedirPermisos(true);
                    return;
                }
                EscuchaServicio.empezar(MainActivity.this, idioma);
            });
        }

        @JavascriptInterface
        public void detener() {
            runOnUiThread(EscuchaServicio::detener);
        }

        @JavascriptInterface
        public void consejo(String texto) {
            runOnUiThread(() -> EscuchaServicio.mostrarConsejo(MainActivity.this, texto));
        }

        @JavascriptInterface
        public void abrir(String url) {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) { /* sin navegador */ }
            });
        }

        @JavascriptInterface
        public String version() {
            return "1";
        }
    }
}
