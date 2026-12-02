package com.cosession.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class NotificationBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            NotificationScheduler.restore(context);
        }
    }
}
