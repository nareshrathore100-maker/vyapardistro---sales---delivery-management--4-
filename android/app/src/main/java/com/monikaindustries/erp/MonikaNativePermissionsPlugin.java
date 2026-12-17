package com.monikaindustries.erp;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Official Android native permission, Photo Picker / SAF, Dialer (ACTION_DIAL),
 * Maps navigation, and Android Settings bridge for Monika Industries ERP.
 *
 * Security & Privacy guarantees:
 * - Always queries real Android OS permission status (never fabricates granted status).
 * - Uses official Android runtime permission dialogs via Capacitor / ActivityCompat.
 * - Uses ACTION_DIAL (never places silent phone calls or requests CALL_PHONE).
 * - Uses Android Photo Picker (API 33+) & Storage Access Framework (ACTION_OPEN_DOCUMENT)
 *   so broad storage permissions are never required.
 */
@CapacitorPlugin(
    name = "MonikaNativePermissions",
    permissions = {
        @Permission(
            alias = "camera",
            strings = { Manifest.permission.CAMERA }
        ),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = { "android.permission.POST_NOTIFICATIONS" }
        )
    }
)
public class MonikaNativePermissionsPlugin extends Plugin {

    private static final String PREFS_NAME = "monika_runtime_permission_flags";
    private static final int MAX_PICKED_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safety cap

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean wasRequestedBefore(String alias) {
        return getPrefs().getBoolean("requested_" + alias, false);
    }

    private void markRequested(String alias) {
        getPrefs().edit().putBoolean("requested_" + alias, true).apply();
    }

    private String evaluatePermissionStatus(String manifestPermission, String alias) {
        Context ctx = getContext();
        Activity activity = getActivity();
        boolean granted = ContextCompat.checkSelfPermission(ctx, manifestPermission) == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            return "granted";
        }
        boolean showRationale = activity != null && ActivityCompat.shouldShowRequestPermissionRationale(activity, manifestPermission);
        if (showRationale) {
            return "denied";
        }
        if (wasRequestedBefore(alias)) {
            return "permanently_denied";
        }
        return "prompt";
    }

    private JSObject buildSnapshotObject() {
        Context ctx = getContext();
        Activity activity = getActivity();
        JSObject res = new JSObject();

        // Android OS metadata
        res.put("platform", "android");
        res.put("sdkInt", Build.VERSION.SDK_INT);
        res.put("androidRelease", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "Unknown");
        res.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        res.put("model", Build.MODEL != null ? Build.MODEL : "");

        // Camera
        String cameraStatus = evaluatePermissionStatus(Manifest.permission.CAMERA, "camera");
        res.put("camera", cameraStatus);

        // Location (Foreground Fine or Coarse)
        boolean fineGranted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarseGranted = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        String locationStatus;
        if (fineGranted || coarseGranted) {
            locationStatus = "granted";
        } else {
            boolean showRationale = activity != null && (
                ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.ACCESS_FINE_LOCATION) ||
                ActivityCompat.shouldShowRequestPermissionRationale(activity, Manifest.permission.ACCESS_COARSE_LOCATION)
            );
            if (showRationale) {
                locationStatus = "denied";
            } else if (wasRequestedBefore("location")) {
                locationStatus = "permanently_denied";
            } else {
                locationStatus = "prompt";
            }
        }
        res.put("location", locationStatus);
        res.put("locationAccuracy", fineGranted ? "precise" : (coarseGranted ? "approximate" : "none"));

        // Notifications (Android 13+ / API 33 uses runtime POST_NOTIFICATIONS; Android 10-12 uses NotificationManagerCompat)
        String notifStatus;
        if (Build.VERSION.SDK_INT >= 33) {
            boolean notifGranted = ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
            boolean channelEnabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
            if (notifGranted && channelEnabled) {
                notifStatus = "granted";
            } else if (notifGranted && !channelEnabled) {
                notifStatus = "permanently_denied";
            } else {
                boolean showRationale = activity != null &&
                    ActivityCompat.shouldShowRequestPermissionRationale(activity, "android.permission.POST_NOTIFICATIONS");
                if (showRationale) {
                    notifStatus = "denied";
                } else if (wasRequestedBefore("notifications")) {
                    notifStatus = "permanently_denied";
                } else {
                    notifStatus = "prompt";
                }
            }
        } else {
            boolean enabled = NotificationManagerCompat.from(ctx).areNotificationsEnabled();
            notifStatus = enabled ? "granted" : "permanently_denied";
        }
        res.put("notifications", notifStatus);

        // Photos & Files: handled via Android Photo Picker (API 33+) & Storage Access Framework (ACTION_OPEN_DOCUMENT)
        res.put("photosAndFiles", "not_required");
        res.put("photosMechanism", Build.VERSION.SDK_INT >= 33 ? "ANDROID_PHOTO_PICKER_AND_SAF" : "STORAGE_ACCESS_FRAMEWORK");

        // Microphone: NOT declared in AndroidManifest.xml (no voice recording feature active)
        res.put("microphone", "not_required");

        // Phone Dialer: uses ACTION_DIAL (no CALL_PHONE permission required)
        res.put("dialer", "not_required");

        return res;
    }

    @PluginMethod
    public void getRuntimePermissionSnapshot(PluginCall call) {
        call.resolve(buildSnapshotObject());
    }

    @PluginMethod
    public void requestNativePermission(PluginCall call) {
        String permission = call.getString("permission", "");
        if (permission == null || permission.trim().isEmpty()) {
            call.reject("Missing permission parameter");
            return;
        }

        switch (permission) {
            case "camera": {
                if (getPermissionState("camera") == PermissionState.GRANTED) {
                    call.resolve(buildSnapshotObject());
                    return;
                }
                markRequested("camera");
                requestPermissionForAlias("camera", call, "onPermissionCallback");
                break;
            }
            case "location": {
                Context ctx = getContext();
                boolean fine = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                boolean coarse = ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (fine || coarse) {
                    call.resolve(buildSnapshotObject());
                    return;
                }
                markRequested("location");
                requestPermissionForAlias("location", call, "onPermissionCallback");
                break;
            }
            case "notifications": {
                if (Build.VERSION.SDK_INT < 33) {
                    // Android 10-12: Notifications do not have a runtime dialog; return real OS toggle state
                    call.resolve(buildSnapshotObject());
                    return;
                }
                if (ContextCompat.checkSelfPermission(getContext(), "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED) {
                    call.resolve(buildSnapshotObject());
                    return;
                }
                markRequested("notifications");
                requestPermissionForAlias("notifications", call, "onPermissionCallback");
                break;
            }
            default:
                call.reject("Unsupported runtime permission: " + permission);
        }
    }

    @PermissionCallback
    private void onPermissionCallback(PluginCall call) {
        call.resolve(buildSnapshotObject());
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            Uri uri = Uri.fromParts("package", activity.getPackageName(), null);
            intent.setData(uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to open Android App Settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        try {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.fromParts("package", activity.getPackageName(), null));
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to open Notification Settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openDialer(PluginCall call) {
        String rawPhone = call.getString("phone", "");
        if (rawPhone == null) rawPhone = "";
        String sanitized = rawPhone.replaceAll("[^0-9+#*]", "").trim();
        if (sanitized.isEmpty()) {
            call.reject("Invalid phone number");
            return;
        }
        try {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            // Strictly ACTION_DIAL — opens system dialer without silently placing calls
            Intent intent = new Intent(Intent.ACTION_DIAL);
            intent.setData(Uri.parse("tel:" + sanitized));
            activity.startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("opened", true);
            ret.put("phone", sanitized);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to open Android Dialer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openMapsNavigation(PluginCall call) {
        Double lat = call.getDouble("lat");
        Double lng = call.getDouble("lng");
        String query = call.getString("query", "");
        String label = call.getString("label", "");

        try {
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable");
                return;
            }
            Uri geoUri;
            if (lat != null && lng != null && !(lat == 0.0 && lng == 0.0)) {
                String encodedLabel = Uri.encode(label != null && !label.isEmpty() ? label : "Shop Location");
                geoUri = Uri.parse("geo:" + lat + "," + lng + "?q=" + lat + "," + lng + "(" + encodedLabel + ")");
            } else if (query != null && !query.trim().isEmpty()) {
                geoUri = Uri.parse("geo:0,0?q=" + Uri.encode(query.trim()));
            } else {
                call.reject("Coordinates or query required");
                return;
            }

            Intent mapIntent = new Intent(Intent.ACTION_VIEW, geoUri);
            if (mapIntent.resolveActivity(activity.getPackageManager()) != null) {
                activity.startActivity(mapIntent);
            } else {
                String fallbackUrl = (lat != null && lng != null)
                    ? "https://maps.google.com/?q=" + lat + "," + lng
                    : "https://maps.google.com/?q=" + Uri.encode(query != null ? query : "");
                Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
                activity.startActivity(webIntent);
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Unable to open Maps navigation: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pickDocument(PluginCall call) {
        try {
            JSArray mimeArr = call.getArray("mimeTypes");
            boolean allowMultiple = Boolean.TRUE.equals(call.getBoolean("allowMultiple", false));
            boolean imagesOnly = Boolean.TRUE.equals(call.getBoolean("imagesOnly", false));

            Intent intent;
            if (imagesOnly && Build.VERSION.SDK_INT >= 33) {
                // Official Android 13+ Photo Picker (zero storage permission required)
                intent = new Intent(MediaStore.ACTION_PICK_IMAGES);
                if (allowMultiple) {
                    intent.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 8);
                }
            } else {
                // Official Android Storage Access Framework (zero storage permission required)
                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                if (allowMultiple) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                List<String> mimes = new ArrayList<>();
                if (mimeArr != null) {
                    for (int i = 0; i < mimeArr.length(); i++) {
                        String m = mimeArr.optString(i, "").trim();
                        if (!m.isEmpty()) mimes.add(m);
                    }
                }
                if (mimes.isEmpty()) {
                    if (imagesOnly) {
                        mimes.add("image/*");
                    } else {
                        mimes.add("application/pdf");
                        mimes.add("image/*");
                        mimes.add("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
                        mimes.add("application/vnd.ms-excel");
                        mimes.add("text/csv");
                    }
                }
                intent.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
            }

            startActivityForResult(call, intent, "onPickDocumentResult");
        } catch (Exception e) {
            call.reject("Unable to launch Android file picker: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void onPickDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            canceled.put("files", new JSArray());
            call.resolve(canceled);
            return;
        }

        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            int count = Math.min(data.getClipData().getItemCount(), 8);
            for (int i = 0; i < count; i++) {
                Uri u = data.getClipData().getItemAt(i).getUri();
                if (u != null) uris.add(u);
            }
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }

        JSArray files = new JSArray();
        for (Uri uri : uris) {
            JSObject fileObj = readUriToJsObject(uri);
            if (fileObj != null) {
                files.put(fileObj);
            }
        }

        JSObject out = new JSObject();
        out.put("canceled", false);
        out.put("files", files);
        call.resolve(out);
    }

    private JSObject readUriToJsObject(Uri uri) {
        Context ctx = getContext();
        String name = "document";
        long size = 0;
        String mimeType = ctx.getContentResolver().getType(uri);
        if (mimeType == null) mimeType = "application/octet-stream";

        try (Cursor cursor = ctx.getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (nameIdx >= 0) {
                    String n = cursor.getString(nameIdx);
                    if (n != null && !n.trim().isEmpty()) name = n;
                }
                if (sizeIdx >= 0) {
                    size = cursor.getLong(sizeIdx);
                }
            }
        } catch (Exception ignored) {
        }

        if (size > MAX_PICKED_FILE_BYTES) {
            return null;
        }

        try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int total = 0;
            int len;
            while ((len = in.read(buf)) != -1) {
                total += len;
                if (total > MAX_PICKED_FILE_BYTES) {
                    return null;
                }
                bos.write(buf, 0, len);
            }
            String b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
            JSObject obj = new JSObject();
            obj.put("name", name);
            obj.put("mimeType", mimeType);
            obj.put("size", total);
            obj.put("dataUrl", "data:" + mimeType + ";base64," + b64);
            return obj;
        } catch (Exception ignored) {
            return null;
        }
    }
}
