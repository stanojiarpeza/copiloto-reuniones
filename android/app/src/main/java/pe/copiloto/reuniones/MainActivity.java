package pe.copiloto.reuniones;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.IntentSender;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.webkit.WebResourceError;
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

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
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
    private static final int PEDIR_GOOGLE = 12;
    private static final String SIN_CONEXION = "file:///android_asset/sin-conexion.html";

    private View portada;          // logo mientras carga la primera vez
    private boolean loginExterno = false;   // entrando con Microsoft: sus páginas (y las de la empresa) se quedan dentro de la app
    private static final String MS_INICIO = "/webhook/copiloto-microsoft-inicio";

    /** true mientras la app está en pantalla (si no, los consejos llegan como notificación) */
    static volatile boolean visible = false;

    private WebView web;
    private ValueCallback<Uri[]> archivos;
    private String vincularPendiente = null;   // JS para guardar la cuenta que llegó de Chrome
    private String idiomaPendiente = null;      // empezar a escuchar cuando den permiso del micrófono

    @Override
    protected void onCreate(Bundle guardado) {
        super.onCreate(guardado);
        int verde = Color.parseColor("#0F766E");
        getWindow().setStatusBarColor(verde);
        getWindow().getDecorView().setBackgroundColor(verde);
        web = new WebView(this);
        FrameLayout raiz = new FrameLayout(this);
        raiz.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        portada = crearPortada();
        raiz.addView(portada, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(raiz);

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
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                // Sin internet: un aviso propio con «Reintentar», no la página de error del navegador
                if (r != null && r.isForMainFrame()) {
                    v.loadUrl(SIN_CONEXION);
                }
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap icono) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost()) && (u.getPath() == null || !u.getPath().startsWith(MS_INICIO))) loginExterno = false;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                quitarPortada();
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
        web.postDelayed(this::quitarPortada, 10000);   // por si la página demora mucho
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
        if (("https".equals(esquema) || "http".equals(esquema)) && HOST.equals(u.getHost())) {
            String ruta = u.getPath() == null ? "" : u.getPath();
            loginExterno = ruta.startsWith(MS_INICIO);
            return false;
        }
        if (loginExterno && "https".equals(esquema)) return false;   // login de Microsoft o de la empresa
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
        if (codigo == PEDIR_GOOGLE) {
            if (resultado != RESULT_OK) { responderGoogle(null, "cancelado"); return; }
            try {
                AuthorizationResult r = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(datos);
                responderGoogle(r.getServerAuthCode(), null);
            } catch (Exception e) {
                responderGoogle(null, "error");
            }
            return;
        }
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

    /* ---------------- Portada (logo mientras carga) ---------------- */

    private View crearPortada() {
        LinearLayout p = new LinearLayout(this);
        p.setOrientation(LinearLayout.VERTICAL);
        p.setGravity(Gravity.CENTER);
        p.setBackgroundColor(Color.parseColor("#0F766E"));
        p.setClickable(true);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        int lado = (int) (112 * getResources().getDisplayMetrics().density);
        p.addView(logo, new LinearLayout.LayoutParams(lado, lado));
        TextView t = new TextView(this);
        t.setText("Copiloto de Reuniones");
        t.setTextColor(Color.WHITE);
        t.setTextSize(22);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, (int) (18 * getResources().getDisplayMetrics().density), 0, 0);
        p.addView(t);
        return p;
    }

    private void quitarPortada() {
        if (portada == null) return;
        final View v = portada;
        portada = null;
        v.animate().alpha(0f).setDuration(250).withEndAction(() -> v.setVisibility(View.GONE)).start();
    }

    /* ---------------- Iniciar sesión con Google dentro de la app ---------------- */

    private void conectarGoogle(String clienteWeb) {
        try {
            AuthorizationRequest pedido = AuthorizationRequest.builder()
                    .setRequestedScopes(Arrays.asList(
                            new Scope("https://www.googleapis.com/auth/drive.file"),
                            new Scope("openid"),
                            new Scope("email")))
                    .requestOfflineAccess(clienteWeb, true)
                    .build();
            Identity.getAuthorizationClient(this).authorize(pedido)
                    .addOnSuccessListener(r -> {
                        if (r.hasResolution() && r.getPendingIntent() != null) {
                            try {
                                startIntentSenderForResult(r.getPendingIntent().getIntentSender(), PEDIR_GOOGLE, null, 0, 0, 0);
                            } catch (IntentSender.SendIntentException e) {
                                responderGoogle(null, "error");
                            }
                        } else {
                            responderGoogle(r.getServerAuthCode(), null);
                        }
                    })
                    .addOnFailureListener(e -> responderGoogle(null, "error"));
        } catch (Exception e) {
            responderGoogle(null, "error");   // celular sin servicios de Google: la página usa Chrome
        }
    }

    /** Le avisa a la página: { code } · { cancelado: true } · { error } */
    private void responderGoogle(String codigo, String problema) {
        String json;
        try {
            JSONObject o = new JSONObject();
            if (codigo != null && !codigo.isEmpty()) o.put("code", codigo);
            else if ("cancelado".equals(problema)) o.put("cancelado", true);
            else o.put("error", problema == null ? "sin-codigo" : problema);
            json = o.toString();
        } catch (Exception e) {
            json = "{\"error\":\"error\"}";
        }
        web.evaluateJavascript("window.__copilotoGoogle && window.__copilotoGoogle(" + json + ")", null);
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
        public void conectarGoogle(String clienteWeb) {
            runOnUiThread(() -> MainActivity.this.conectarGoogle(clienteWeb));
        }

        @JavascriptInterface
        public void reintentar() {
            runOnUiThread(() -> web.loadUrl(APP_URL));
        }

        @JavascriptInterface
        public String version() {
            return "1.2";
        }
    }
}
