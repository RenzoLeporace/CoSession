package com.cosession.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

public final class ReminderReceiver extends BroadcastReceiver {
    static final String CHANNEL_ID = "cosession_reminders";

    @Override
    public void onReceive(Context context, Intent intent) {
        String reminderId = NotificationScheduler.reminderId(intent);
        String kind = NotificationScheduler.reminderKind(intent);
        if (reminderId == null || NotificationScheduler.wasFired(context, reminderId)) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;

        createChannel(context);
        String title;
        String message;
        if (kind != null && kind.startsWith("session_note_")) {
            title = "Evolución pendiente";
            message = "Revisá si registraste la evolución de una sesión reciente.";
        } else if (kind != null && kind.startsWith("session_")) {
            title = "Sesión próxima";
            String lead = kind.substring("session_".length());
            message = "Tenés una sesión agendada dentro de " + readableDelay(lead) + ".";
        } else if (kind != null && kind.startsWith("payment_")) {
            title = "Cobro pendiente";
            message = "Hay un comprobante pendiente de cobro. Revisá tu historial de facturación.";
        } else if ("arca_30m".equals(kind)) {
            title = "Factura pendiente en ARCA";
            message = "Hace 30 minutos registraste este comprobante. Revisá si ya lo emitiste en ARCA.";
        } else if ("arca_24h".equals(kind)) {
            title = "Factura pendiente en ARCA";
            message = "Recordatorio de 24 horas: revisá si emitiste este comprobante en ARCA.";
        } else {
            title = "Factura pendiente en ARCA";
            message = "Recordatorio de 48 horas: revisá si emitiste este comprobante en ARCA.";
        }
        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                context,
                reminderId.hashCode(),
                openApp,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder notification = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(message)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(message))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .setContentIntent(contentIntent);

        try {
            NotificationManagerCompat.from(context).notify(reminderId.hashCode(), notification.build());
            NotificationScheduler.markFired(context, reminderId);
        } catch (SecurityException | IllegalStateException error) {
            android.util.Log.e("CoSesionNotifications", "No se pudo mostrar el aviso", error);
        }
    }

    private String readableDelay(String delay) {
        if ("24h".equals(delay)) return "24 horas";
        if ("1h".equals(delay)) return "1 hora";
        if ("10m".equals(delay)) return "10 minutos";
        return "30 minutos";
    }

    private void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Avisos de CoSesión", NotificationManager.IMPORTANCE_DEFAULT);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) manager.createNotificationChannel(channel);
    }
}
