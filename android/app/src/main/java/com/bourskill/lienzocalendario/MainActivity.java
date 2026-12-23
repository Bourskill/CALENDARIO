package com.bourskill.lienzocalendario;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PanelRapidoPlugin.class);
        registerPlugin(ActualizadorPlugin.class);
        registerPlugin(VozPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
