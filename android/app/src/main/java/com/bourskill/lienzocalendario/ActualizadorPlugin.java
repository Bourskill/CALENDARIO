package com.bourskill.lienzocalendario;

import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Descarga una versión nueva del APK y abre el instalador de Android. */
@CapacitorPlugin(name = "Actualizador")
public class ActualizadorPlugin extends Plugin {

    private long descarga = -1;

    @PluginMethod
    public void descargarEInstalar(PluginCall call) {
        String url = call.getString("url");
        if (url == null) { call.reject("Falta la dirección"); return; }
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permiso = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + ctx.getPackageName()));
            permiso.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permiso);
            JSObject r = new JSObject();
            r.put("resultado", "permiso");
            call.resolve(r);
            return;
        }
        File destino = new File(ctx.getExternalFilesDir(null), "actualizacion.apk");
        if (destino.exists()) destino.delete();
        DownloadManager dm = (DownloadManager) ctx.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request pedido = new DownloadManager.Request(Uri.parse(url))
            .setTitle("Calendario Space")
            .setDescription("Descargando actualización")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationUri(Uri.fromFile(destino));
        descarga = dm.enqueue(pedido);

        BroadcastReceiver alTerminar = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                long id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id != descarga) return;
                try { c.unregisterReceiver(this); } catch (Exception ignorada) { }
                boolean bien = false;
                try (Cursor cur = dm.query(new DownloadManager.Query().setFilterById(id))) {
                    if (cur != null && cur.moveToFirst()) {
                        int estado = cur.getInt(cur.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        bien = estado == DownloadManager.STATUS_SUCCESSFUL;
                    }
                }
                if (bien) instalar(c, destino);
                JSObject r = new JSObject();
                r.put("resultado", bien ? "listo" : "error");
                notifyListeners("descarga", r);
            }
        };
        IntentFilter filtro = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(alTerminar, filtro, Context.RECEIVER_EXPORTED);
        else ctx.registerReceiver(alTerminar, filtro);

        JSObject r = new JSObject();
        r.put("resultado", "descargando");
        call.resolve(r);
    }

    private static void instalar(Context c, File apk) {
        Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", apk);
        Intent abrir = new Intent(Intent.ACTION_VIEW);
        abrir.setDataAndType(uri, "application/vnd.android.package-archive");
        abrir.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        c.startActivity(abrir);
    }
}
