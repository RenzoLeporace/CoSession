package com.cosession.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

final class NotificationScheduler {
    private static final String PREFS_NAME = "cosession_local_notifications";
    private static final String PREF_SCHEDULED = "scheduled_reminders";
    private static final String PREF_FIRED = "fired_reminders";
    private static final String EXTRA_ID = "reminder_id";
    private static final String EXTRA_KIND = "reminder_kind";

    private NotificationScheduler() {}

    static void sync(Context context, String remindersJson) throws Exception {
        JSONArray incoming = new JSONArray(remindersJson);
        JSONArray normalized = new JSONArray();
        Set<String> incomingIds = new HashSet<>();

        for (int index = 0; index < incoming.length(); index++) {
            JSONObject item = incoming.getJSONObject(index);
            String id = item.optString("id", "");
            String kind = item.optString("kind", "");
            long triggerAt = item.optLong("triggerAt", -1);
            if (id.isEmpty()
                    || (!"session_24h".equals(kind)
                    && !"session_1h".equals(kind)
                    && !"session_30m".equals(kind)
                    && !"session_10m".equals(kind)
                    && !"session_note_1h".equals(kind)
                    && !"session_note_24h".equals(kind)
                    && !"session_note_48h".equals(kind)
                    && !"payment_24h".equals(kind)
                    && !"payment_72h".equals(kind)
                    && !"payment_7d".equals(kind)
                    && !"arca_30m".equals(kind)
                    && !"arca_24h".equals(kind)
                    && !"arca_48h".equals(kind))
                    || triggerAt < 0) {
                throw new JSONException("El recordatorio recibido no es válido.");
            }
            if (!incomingIds.add(id)) {
                throw new JSONException("Se recibió un recordatorio duplicado.");
            }
            JSONObject reminder = new JSONObject();
            reminder.put("id", id);
            reminder.put("kind", kind);
            reminder.put("triggerAt", Math.max(triggerAt, System.currentTimeMillis() + 1000));
            normalized.put(reminder);
        }

        android.content.SharedPreferences preferences =
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONArray previous = new JSONArray(preferences.getString(PREF_SCHEDULED, "[]"));
        for (int index = 0; index < previous.length(); index++) {
            cancel(context, previous.getJSONObject(index).optString("id", ""));
        }

        Set<String> firedIds = new HashSet<>(preferences.getStringSet(PREF_FIRED, new HashSet<>()));
        firedIds.retainAll(incomingIds);
        if (!preferences.edit()
                .putString(PREF_SCHEDULED, normalized.toString())
                .putStringSet(PREF_FIRED, firedIds)
                .commit()) {
            throw new IllegalStateException("No se pudo guardar la programación de notificaciones.");
        }

        for (int index = 0; index < normalized.length(); index++) {
            JSONObject reminder = normalized.getJSONObject(index);
            String id = reminder.getString("id");
            if (!firedIds.contains(id)) {
                schedule(context, id, reminder.getString("kind"), reminder.getLong("triggerAt"));
            }
        }
    }

    static void restore(Context context) {
        try {
            android.content.SharedPreferences preferences =
                    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray scheduled = new JSONArray(preferences.getString(PREF_SCHEDULED, "[]"));
            Set<String> firedIds = preferences.getStringSet(PREF_FIRED, new HashSet<>());
            for (int index = 0; index < scheduled.length(); index++) {
                JSONObject reminder = scheduled.getJSONObject(index);
                String id = reminder.getString("id");
                if (!firedIds.contains(id)) {
                    schedule(context, id, reminder.getString("kind"), reminder.getLong("triggerAt"));
                }
            }
        } catch (Exception error) {
            android.util.Log.e("CoSesionNotifications", "No se pudieron restaurar los avisos", error);
        }
    }

    static boolean wasFired(Context context, String id) {
        Set<String> firedIds = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getStringSet(PREF_FIRED, new HashSet<>());
        return firedIds.contains(id);
    }

    static void markFired(Context context, String id) {
        android.content.SharedPreferences preferences =
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        Set<String> firedIds = new HashSet<>(preferences.getStringSet(PREF_FIRED, new HashSet<>()));
        firedIds.add(id);
        if (!preferences.edit().putStringSet(PREF_FIRED, firedIds).commit()) {
            throw new IllegalStateException("No se pudo registrar el aviso enviado.");
        }
    }

    private static void schedule(Context context, String id, String kind, long triggerAt) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            throw new IllegalStateException("El sistema de alarmas no está disponible.");
        }
        PendingIntent pendingIntent = createPendingIntent(
                context, id, kind, PendingIntent.FLAG_UPDATE_CURRENT);
        long fireAt = Math.max(triggerAt, System.currentTimeMillis());
        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, fireAt, pendingIntent);
    }

    private static void cancel(Context context, String id) {
        if (id.isEmpty()) return;
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            throw new IllegalStateException("El sistema de alarmas no está disponible.");
        }
        PendingIntent pendingIntent = createPendingIntent(
                context, id, null, PendingIntent.FLAG_NO_CREATE);
        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent);
            pendingIntent.cancel();
        }
    }

    private static PendingIntent createPendingIntent(
            Context context, String id, String kind, int operationFlag) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.setData(Uri.parse("cosession://reminder/" + Uri.encode(id)));
        if (kind != null) {
            intent.putExtra(EXTRA_ID, id);
            intent.putExtra(EXTRA_KIND, kind);
        }
        int flags = operationFlag | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, 0, intent, flags);
    }

    static String reminderId(Intent intent) {
        return intent.getStringExtra(EXTRA_ID);
    }

    static String reminderKind(Intent intent) {
        return intent.getStringExtra(EXTRA_KIND);
    }
}
