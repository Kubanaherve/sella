package com.sella.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Opens WhatsApp straight on the client's chat with the receipt PDF attached.
 * The shop owner only taps Send. Android allows this through the "jid" extra;
 * iOS has no equivalent, so iOS uses the share sheet.
 */
@CapacitorPlugin(name = "WhatsAppShare")
public class WhatsAppSharePlugin extends Plugin {

    private static final String WHATSAPP = "com.whatsapp";
    private static final String WHATSAPP_BUSINESS = "com.whatsapp.w4b";

    @PluginMethod
    public void available(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("whatsapp", isInstalled(WHATSAPP));
        ret.put("business", isInstalled(WHATSAPP_BUSINESS));
        call.resolve(ret);
    }

    @PluginMethod
    public void sendFile(PluginCall call) {
        String path = call.getString("path");
        String phone = call.getString("phone", "");
        String text = call.getString("text");
        String mime = call.getString("mimeType", "application/pdf");
        if (path == null || path.isEmpty()) {
            call.reject("Missing file path", "NO_FILE");
            return;
        }

        // Shops mostly run WhatsApp Business; use it when it is there.
        String pkg = isInstalled(WHATSAPP_BUSINESS) ? WHATSAPP_BUSINESS : isInstalled(WHATSAPP) ? WHATSAPP : null;
        if (pkg == null) {
            call.reject("WhatsApp is not installed", "NOT_INSTALLED");
            return;
        }

        try {
            String filePath = path.startsWith("file://") ? Uri.parse(path).getPath() : path;
            File file = new File(filePath);
            if (!file.exists()) {
                call.reject("File not found", "NO_FILE");
                return;
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);

            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType(mime);
            intent.setPackage(pkg);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            if (text != null && !text.isEmpty()) intent.putExtra(Intent.EXTRA_TEXT, text);
            String digits = phone == null ? "" : phone.replaceAll("\\D", "");
            if (!digits.isEmpty()) intent.putExtra("jid", digits + "@s.whatsapp.net");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(intent);

            JSObject ret = new JSObject();
            ret.put("app", pkg);
            ret.put("direct", !digits.isEmpty());
            call.resolve(ret);
        } catch (ActivityNotFoundException e) {
            call.reject("WhatsApp is not installed", "NOT_INSTALLED");
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "Could not open WhatsApp" : e.getMessage(), "FAILED");
        }
    }

    private boolean isInstalled(String pkg) {
        try {
            getContext().getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }
}
