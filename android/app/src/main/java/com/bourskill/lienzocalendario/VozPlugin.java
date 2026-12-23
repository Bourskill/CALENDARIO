package com.bourskill.lienzocalendario;

import android.app.Activity;
import android.content.Intent;
import android.speech.RecognizerIntent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/** Dictado por voz con el reconocedor del teléfono (no necesita permiso de micrófono propio). */
@CapacitorPlugin(name = "Voz")
public class VozPlugin extends Plugin {

    @PluginMethod
    public void escuchar(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("idioma", "es-CO"));
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("pista", "Dime tu recordatorio"));
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("Este teléfono no tiene reconocimiento de voz", "SIN_VOZ");
            return;
        }
        startActivityForResult(call, intent, "alEscuchar");
    }

    @ActivityCallback
    private void alEscuchar(PluginCall call, ActivityResult resultado) {
        if (call == null) return;
        JSArray textos = new JSArray();
        if (resultado.getResultCode() == Activity.RESULT_OK && resultado.getData() != null) {
            ArrayList<String> r = resultado.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null) for (String t : r) textos.put(t);
        }
        JSObject ret = new JSObject();
        ret.put("textos", textos);
        call.resolve(ret);
    }
}
