package com.cosession.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import org.json.JSONObject;

final class NotificationBridge {
    private static final int REQUEST_NOTIFICATIONS = 6417;

    private final FragmentActivity activity;
    private final WebView webView;
    private String pendingPermissionRequestId;

    NotificationBridge(FragmentActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public boolean areNotificationsEnabled() {
        return NotificationManagerCompat.from(activity).areNotificationsEnabled();
    }

    @JavascriptInterface
    public void syncReminders(String requestId, String remindersJson) {
        try {
            NotificationScheduler.sync(activity, remindersJson);
            complete(requestId, true, "ok");
        } catch (Exception error) {
            complete(requestId, false, safeMessage(error, "No se pudieron programar los avisos."));
        }
    }

    @JavascriptInterface
    public void requestPermission(String requestId) {
        activity.runOnUiThread(() -> {
            if (areNotificationsEnabled()) {
                complete(requestId, true, "granted");
                return;
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                complete(requestId, true, "denied");
                return;
            }
            if (pendingPermissionRequestId != null) {
                complete(requestId, false, "Ya hay una solicitud de permiso de notificaciones abierta.");
                return;
            }
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED) {
                complete(requestId, true, "granted");
                return;
            }
            pendingPermissionRequestId = requestId;
            ActivityCompat.requestPermissions(
                    activity,
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    REQUEST_NOTIFICATIONS);
        });
    }

    void onPermissionResult(int requestCode, int[] grantResults) {
        if (requestCode != REQUEST_NOTIFICATIONS || pendingPermissionRequestId == null) return;
        String requestId = pendingPermissionRequestId;
        pendingPermissionRequestId = null;
        boolean granted = grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED
                && areNotificationsEnabled();
        complete(requestId, true, granted ? "granted" : "denied");
    }

    private void complete(String requestId, boolean success, String result) {
        String script = "window.LocalNotifications&&window.LocalNotifications.complete("
                + JSONObject.quote(requestId) + ","
                + success + ","
                + JSONObject.quote(result == null ? "" : result) + ");";
        webView.post(() -> webView.evaluateJavascript(script, null));
    }

    private String safeMessage(Exception error, String fallback) {
        String message = error.getMessage();
        return message == null || message.trim().isEmpty() ? fallback : message;
    }
}
