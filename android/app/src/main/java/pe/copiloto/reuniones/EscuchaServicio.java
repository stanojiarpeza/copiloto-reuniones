package pe.copiloto.reuniones;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.function.Consumer;

/**
 * Escucha la reunión con el reconocedor de voz de Google (el mismo que usa Chrome, gratis),
 * dentro de un "servicio en primer plano": Android no lo detiene al bloquear la pantalla ni al cambiar de app.
 * El reconocedor entrega frase por frase; al terminar cada una se vuelve a encender solo.
 */
public class EscuchaServicio extends Service implements RecognitionListener {

    private static final String CANAL_ESCUCHA = "escucha";
    private static final String CANAL_CONSEJOS = "consejos";
    private static final int NOTIF_ESCUCHA = 1;
    private static final int NOTIF_CONSEJO = 2;

    private static EscuchaServicio instancia;
    private static Consumer<String> oyente;
    private static final ArrayList<String> cola = new ArrayList<>();
    private static String idioma = "es-PE";

    private final Handler h = new Handler(Looper.getMainLooper());
    private SpeechRecognizer rec;
    private PowerManager.WakeLock despierto;
    private boolean activo = false;
    private boolean enFrase = false;
    private final ArrayList<Integer> silenciados = new ArrayList<>();

    /* ---------------- Lo que llama la pantalla ---------------- */

    static void ponerOyente(Consumer<String> o) {
        oyente = o;
        if (o != null && !cola.isEmpty()) {
            ArrayList<String> pendientes = new ArrayList<>(cola);
            cola.clear();
            for (String json : pendientes) o.accept(json);
        }
    }

    static void empezar(Context c, String lang) {
        String nuevo = (lang == null || lang.trim().isEmpty()) ? "es-PE" : lang.trim();
        if (instancia != null && instancia.activo) {
            // Ya está escuchando: si cambió el idioma, la próxima frase usa el nuevo
            idioma = nuevo;
            return;
        }
        idioma = nuevo;
        Intent i = new Intent(c, EscuchaServicio.class);
        c.startForegroundService(i);
    }

    static void detener() {
        if (instancia != null) instancia.terminar();
    }

    static void avisarError(String error) {
        enviar("error", null, error);
    }

    /** Consejo nuevo: si la app no está en pantalla, llega como notificación que vibra */
    static void mostrarConsejo(Context c, String texto) {
        if (MainActivity.visible || texto == null || texto.trim().isEmpty()) return;
        crearCanales(c);
        Notification n = new Notification.Builder(c, CANAL_CONSEJOS)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("💡 Consejo del copiloto")
                .setContentText(texto)
                .setStyle(new Notification.BigTextStyle().bigText(texto))
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setContentIntent(abrirApp(c))
                .setAutoCancel(true)
                .build();
        try {
            ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).notify(NOTIF_CONSEJO, n);
        } catch (Exception e) { /* sin permiso de notificaciones */ }
    }

    static void quitarConsejo(Context c) {
        try {
            ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).cancel(NOTIF_CONSEJO);
        } catch (Exception e) { /* nada */ }
    }

    /* ---------------- Servicio ---------------- */

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        instancia = this;
        crearCanales(this);
        Notification n = new Notification.Builder(this, CANAL_ESCUCHA)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("🎙 Copiloto escuchando")
                .setContentText("Sigue escuchando aunque bloquees la pantalla o cambies de app.")
                .setOngoing(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(abrirApp(this))
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ESCUCHA, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(NOTIF_ESCUCHA, n);
        } catch (Exception e) {
            enviar("error", null, "not-allowed");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!activo) {
            activo = true;
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            despierto = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "copiloto:escucha");
            despierto.acquire(4 * 60 * 60 * 1000L);   // máximo 4 horas
            silenciarPitidos(true);
            arrancar();
        }
        return START_NOT_STICKY;
    }

    private void arrancar() {
        if (!activo) return;
        try {
            if (rec == null) {
                rec = SpeechRecognizer.createSpeechRecognizer(this);
                rec.setRecognitionListener(this);
            }
            Intent it = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            it.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            it.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma);
            it.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            it.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            it.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            it.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
            it.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
            rec.startListening(it);
        } catch (Exception e) {
            reiniciar(true, 1000);
        }
    }

    /** Vuelve a encender el reconocedor (rehacer = crear uno nuevo si el anterior quedó trabado) */
    private void reiniciar(boolean rehacer, long espera) {
        if (!activo) return;
        if (rehacer && rec != null) {
            try { rec.destroy(); } catch (Exception e) { /* nada */ }
            rec = null;
        }
        h.removeCallbacksAndMessages(null);
        h.postDelayed(this::arrancar, espera);
    }

    private void terminar() {
        if (!activo && instancia == null) return;
        activo = false;
        h.removeCallbacksAndMessages(null);
        if (rec != null) {
            try { rec.cancel(); rec.destroy(); } catch (Exception e) { /* nada */ }
            rec = null;
        }
        if (enFrase) { enFrase = false; enviar("fin", null, null); }
        silenciarPitidos(false);
        if (despierto != null && despierto.isHeld()) despierto.release();
        despierto = null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
        instancia = null;
    }

    @Override
    public void onDestroy() {
        terminar();
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Cerraron la app desde "recientes": ya no hay página que reciba el texto
        terminar();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /* ---------------- Reconocedor ---------------- */

    @Override
    public void onReadyForSpeech(Bundle params) {
        enFrase = true;
        enviar("inicio", null, null);
    }

    @Override
    public void onPartialResults(Bundle b) {
        String t = primero(b);
        if (t != null && !t.isEmpty()) enviar("parcial", t, null);
    }

    @Override
    public void onResults(Bundle b) {
        String t = primero(b);
        if (t != null && !t.isEmpty()) enviar("final", t, null);
        if (enFrase) { enFrase = false; enviar("fin", null, null); }
        reiniciar(false, 50);
    }

    @Override
    public void onError(int error) {
        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
            enviar("error", null, "not-allowed");
            terminar();
            return;
        }
        if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT || error == SpeechRecognizer.ERROR_SERVER) {
            enviar("error", null, "network");
        }
        if (enFrase) { enFrase = false; enviar("fin", null, null); }
        boolean trabado = error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_SERVER;
        long espera = trabado ? 600 : (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? 1500 : 80);
        reiniciar(trabado, espera);
    }

    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float rmsdB) { }
    @Override public void onBufferReceived(byte[] buffer) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onEvent(int eventType, Bundle params) { }

    /* ---------------- Ayudas ---------------- */

    private static String primero(Bundle b) {
        if (b == null) return null;
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return (r == null || r.isEmpty()) ? null : r.get(0);
    }

    private static void enviar(String tipo, String texto, String error) {
        String json;
        try {
            JSONObject o = new JSONObject();
            o.put("tipo", tipo);
            if (texto != null) o.put("texto", texto);
            if (error != null) o.put("error", error);
            json = o.toString();
        } catch (Exception e) {
            return;
        }
        Consumer<String> o = oyente;
        if (o != null) o.accept(json);
        else {
            cola.add(json);
            if (cola.size() > 2000) cola.remove(0);
        }
    }

    /** El reconocedor de Google hace "bip" cada vez que se enciende: mientras escucha, esos sonidos se silencian */
    private void silenciarPitidos(boolean silenciar) {
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (am == null) return;
        int[] flujos = { AudioManager.STREAM_SYSTEM, AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_MUSIC };
        if (silenciar) {
            silenciados.clear();
            for (int f : flujos) {
                try {
                    if (!am.isStreamMute(f)) { am.adjustStreamVolume(f, AudioManager.ADJUST_MUTE, 0); silenciados.add(f); }
                } catch (Exception e) { /* "No molestar" no deja cambiarlo */ }
            }
        } else {
            for (int f : silenciados) {
                try { am.adjustStreamVolume(f, AudioManager.ADJUST_UNMUTE, 0); } catch (Exception e) { /* nada */ }
            }
            silenciados.clear();
        }
    }

    private static PendingIntent abrirApp(Context c) {
        Intent i = new Intent(c, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static void crearCanales(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel escucha = new NotificationChannel(CANAL_ESCUCHA, "Escuchando la reunión", NotificationManager.IMPORTANCE_LOW);
        escucha.setDescription("Aviso fijo mientras el copiloto escucha");
        NotificationChannel consejos = new NotificationChannel(CANAL_CONSEJOS, "Consejos del copiloto", NotificationManager.IMPORTANCE_HIGH);
        consejos.setDescription("Consejos importantes mientras estás en otra app o con la pantalla bloqueada");
        consejos.enableVibration(true);
        consejos.setVibrationPattern(new long[] { 0, 250, 150, 250 });
        consejos.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(escucha);
        nm.createNotificationChannel(consejos);
    }
}
