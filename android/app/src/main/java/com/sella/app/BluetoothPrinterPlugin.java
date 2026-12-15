package com.sella.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Classic Bluetooth (SPP / RFCOMM) receipt printers: the kind most 58 mm and
 * 80 mm ESC/POS printers are. The Android WebView has no Web Bluetooth, so the
 * till talks to the printer through this plugin.
 *
 * Only printers already paired in Android's Bluetooth settings are listed, so
 * no scan (and no location permission) is needed. Android 12+ asks for
 * "Nearby devices" (BLUETOOTH_CONNECT) the first time.
 *
 * "connected" is reported only after the RFCOMM socket has actually opened.
 */
@CapacitorPlugin(
    name = "SellaBluetoothPrinter",
    permissions = {
        @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT })
    }
)
public class BluetoothPrinterPlugin extends Plugin {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private BluetoothSocket socket;
    private OutputStream out;
    private String connectedAddress;

    private BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return m != null ? m.getAdapter() : null;
    }

    private boolean needsRuntimePermission() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
    }

    private boolean hasPermission() {
        if (!needsRuntimePermission()) return true;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
            == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void status(PluginCall call) {
        BluetoothAdapter a = adapter();
        JSObject ret = new JSObject();
        ret.put("supported", a != null);
        ret.put("enabled", a != null && hasPermission() && a.isEnabled());
        ret.put("permission", hasPermission());
        ret.put("connected", socket != null && socket.isConnected());
        ret.put("address", connectedAddress);
        call.resolve(ret);
    }

    @PluginMethod
    public void listPaired(PluginCall call) {
        if (!hasPermission()) {
            requestPermissionForAlias("bluetooth", call, "afterPermission");
            return;
        }
        doList(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (needsRuntimePermission() && getPermissionState("bluetooth") != PermissionState.GRANTED) {
            call.reject("Nearby devices permission was refused", "PERMISSION_DENIED");
            return;
        }
        doList(call);
    }

    @SuppressWarnings("MissingPermission")
    private void doList(PluginCall call) {
        BluetoothAdapter a = adapter();
        if (a == null) {
            call.reject("This device has no Bluetooth", "UNSUPPORTED");
            return;
        }
        if (!a.isEnabled()) {
            call.reject("Bluetooth is off. Turn it on and try again.", "DISABLED");
            return;
        }
        JSArray list = new JSArray();
        Set<BluetoothDevice> bonded = a.getBondedDevices();
        if (bonded != null) {
            for (BluetoothDevice d : bonded) {
                JSObject o = new JSObject();
                o.put("name", d.getName() != null ? d.getName() : d.getAddress());
                o.put("address", d.getAddress());
                int major = d.getBluetoothClass() != null ? d.getBluetoothClass().getMajorDeviceClass() : -1;
                o.put("majorClass", major);
                list.put(o);
            }
        }
        JSObject ret = new JSObject();
        ret.put("devices", list);
        call.resolve(ret);
    }

    @PluginMethod
    @SuppressWarnings("MissingPermission")
    public void connect(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.isEmpty()) {
            call.reject("Missing printer address", "BAD_REQUEST");
            return;
        }
        if (!hasPermission()) {
            call.reject("Nearby devices permission is needed to print", "PERMISSION_DENIED");
            return;
        }
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) {
            call.reject("Bluetooth is off. Turn it on and try again.", "DISABLED");
            return;
        }
        io.execute(() -> {
            closeQuietly();
            try {
                BluetoothDevice device = a.getRemoteDevice(address);
                a.cancelDiscovery();
                BluetoothSocket s;
                try {
                    s = device.createRfcommSocketToServiceRecord(SPP);
                    s.connect();
                } catch (IOException first) {
                    // Some printers only accept an insecure RFCOMM link.
                    s = device.createInsecureRfcommSocketToServiceRecord(SPP);
                    s.connect();
                }
                socket = s;
                out = s.getOutputStream();
                connectedAddress = address;
                JSObject ret = new JSObject();
                ret.put("connected", true);
                ret.put("address", address);
                ret.put("name", device.getName());
                call.resolve(ret);
            } catch (IOException | IllegalArgumentException | SecurityException e) {
                closeQuietly();
                call.reject("Could not connect to the printer: " + e.getMessage(), "CONNECT_FAILED");
            }
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        String data = call.getString("data");
        if (data == null) {
            call.reject("No data", "BAD_REQUEST");
            return;
        }
        if (socket == null || out == null || !socket.isConnected()) {
            call.reject("Printer is not connected", "NOT_CONNECTED");
            return;
        }
        final byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Bad data", "BAD_REQUEST");
            return;
        }
        io.execute(() -> {
            try {
                // Small chunks with a pause: cheap printers have tiny buffers.
                int chunk = 512;
                for (int i = 0; i < bytes.length; i += chunk) {
                    out.write(bytes, i, Math.min(chunk, bytes.length - i));
                    out.flush();
                    Thread.sleep(15);
                }
                JSObject ret = new JSObject();
                ret.put("written", bytes.length);
                call.resolve(ret);
            } catch (IOException e) {
                closeQuietly();
                call.reject("Printer connection lost: " + e.getMessage(), "WRITE_FAILED");
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                call.reject("Printing was interrupted", "WRITE_FAILED");
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        io.execute(() -> {
            closeQuietly();
            call.resolve();
        });
    }

    private void closeQuietly() {
        try {
            if (out != null) out.close();
        } catch (IOException ignored) {
        }
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        out = null;
        socket = null;
        connectedAddress = null;
    }

    @Override
    protected void handleOnDestroy() {
        closeQuietly();
        io.shutdownNow();
    }
}
