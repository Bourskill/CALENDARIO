package com.bourskill.lienzocalendario;

import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Mosaico del panel de control (ajustes rápidos): muestra lo próximo que hay
 * en el calendario y, al tocarlo, abre la app.
 */
public class MosaicoCalendario extends TileService {

    static final String PREFERENCIAS = "calendario_space";
    static final String PROXIMOS = "proximos";

    static ComponentName componente(Context ctx) {
        return new ComponentName(ctx, MosaicoCalendario.class);
    }

    @Override
    public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile == null) return;
        String[] proximo = proximo(this);
        tile.setLabel(getString(R.string.app_name));
        tile.setIcon(Icon.createWithResource(this, R.drawable.ic_stat_aviso));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) tile.setSubtitle(proximo[0]);
        tile.setContentDescription(getString(R.string.app_name) + ". " + proximo[0]);
        tile.setState("hoy".equals(proximo[1]) ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        if (isLocked()) unlockAndRun(this::abrirApp);
        else abrirApp();
    }

    private void abrirApp() {
        Intent intent = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            PendingIntent pi = PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            startActivityAndCollapse(pi);
        } else {
            startActivityAndCollapseLegacy(intent);
        }
    }

    @SuppressWarnings("deprecation")
    private void startActivityAndCollapseLegacy(Intent intent) {
        startActivityAndCollapse(intent);
    }

    /**
     * Texto de lo próximo que no terminó (lista guardada por la app) y si es hoy.
     * Cada elemento: { ini, fin (ms), titulo, todoElDia }.
     */
    static String[] proximo(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE);
        long ahora = System.currentTimeMillis();
        try {
            JSONArray lista = new JSONArray(p.getString(PROXIMOS, "[]"));
            for (int i = 0; i < lista.length(); i++) {
                JSONObject e = lista.getJSONObject(i);
                long ini = e.getLong("ini"), fin = e.getLong("fin");
                if (fin <= ahora) continue;
                boolean todoElDia = e.optBoolean("todoElDia", false);
                String dia = dia(Math.max(ini, ahora));
                String hora = todoElDia || ini < ahora ? "" : " " + new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(ini));
                return new String[] { dia + hora + " · " + e.optString("titulo", ""), dia.equals("Hoy") ? "hoy" : "" };
            }
        } catch (Exception ignorada) {
            // Datos dañados: se muestra como vacío.
        }
        return new String[] { "Nada próximo", "" };
    }

    private static String dia(long ms) {
        Calendar hoy = Calendar.getInstance(), c = Calendar.getInstance();
        c.setTimeInMillis(ms);
        if (mismoDia(hoy, c)) return "Hoy";
        hoy.add(Calendar.DAY_OF_YEAR, 1);
        if (mismoDia(hoy, c)) return "Mañana";
        String t = new SimpleDateFormat("EEE d", new Locale("es")).format(c.getTime());
        return Character.toUpperCase(t.charAt(0)) + t.substring(1);
    }

    private static boolean mismoDia(Calendar a, Calendar b) {
        return a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR);
    }
}
