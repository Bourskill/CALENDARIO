package com.bourskill.lienzocalendario;

import android.app.StatusBarManager;
import android.content.Context;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.TileService;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Puente entre la app y el mosaico del panel de control. */
@CapacitorPlugin(name = "PanelRapido")
public class PanelRapidoPlugin extends Plugin {

    /** Guarda los próximos eventos para que el mosaico los muestre. */
    @PluginMethod
    public void actualizar(PluginCall call) {
        JSArray proximos = call.getArray("proximos", new JSArray());
        Context ctx = getContext();
        ctx.getSharedPreferences(MosaicoCalendario.PREFERENCIAS, Context.MODE_PRIVATE)
            .edit().putString(MosaicoCalendario.PROXIMOS, proximos.toString()).apply();
        try {
            TileService.requestListeningState(ctx, MosaicoCalendario.componente(ctx));
        } catch (Exception ignorada) {
            // El mosaico todavía no está en el panel: no hay nada que refrescar.
        }
        call.resolve();
    }

    /**
     * Pide a Android que agregue el mosaico al panel (Android 13 o más nuevo).
     * resultado: "agregado", "ya-estaba", "no-agregado" o "no-disponible".
     */
    @PluginMethod
    public void pedirAgregar(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            responder(call, "no-disponible");
            return;
        }
        try {
            Context ctx = getContext();
            StatusBarManager sbm = ctx.getSystemService(StatusBarManager.class);
            sbm.requestAddTileService(
                MosaicoCalendario.componente(ctx),
                ctx.getString(R.string.app_name),
                Icon.createWithResource(ctx, R.drawable.ic_stat_aviso),
                ctx.getMainExecutor(),
                r -> {
                    if (r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ADDED) responder(call, "agregado");
                    else if (r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED) responder(call, "ya-estaba");
                    else if (r == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_NOT_ADDED) responder(call, "no-agregado");
                    else responder(call, "no-disponible");
                }
            );
        } catch (Exception e) {
            responder(call, "no-disponible");
        }
    }

    private static void responder(PluginCall call, String resultado) {
        JSObject r = new JSObject();
        r.put("resultado", resultado);
        call.resolve(r);
    }
}
