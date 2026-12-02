package com.cosession.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.fragment.app.FragmentActivity;
import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.util.Collections;

public class MainActivity extends FragmentActivity {
    private static final String APP_HOST = "appassets.androidplatform.net";

    private WebView webView;
    private BiometricVault biometricVault;
    private NotificationBridge notificationBridge;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(0xFF0E2E20);
        getWindow().setNavigationBarColor(0xFF0E2E20);

        webView = new WebView(this);
        biometricVault = new BiometricVault(this, webView);
        notificationBridge = new NotificationBridge(this, webView);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setBackgroundColor(0xFFF5F7F4);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(biometricVault, "CoSessionBiometric");
        webView.addJavascriptInterface(notificationBridge, "CoSessionNotifications");
        webView.setWebViewClient(createWebViewClient());
        setContentView(webView);
        webView.loadUrl("https://" + APP_HOST + "/assets/www/index.html");
    }

    private WebViewClient createWebViewClient() {
        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        return new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost())) {
                    WebResourceResponse response = assetLoader.shouldInterceptRequest(uri);
                    return response != null ? response : blockedResponse(404, "Not Found");
                }
                return blockedResponse(403, "Forbidden");
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost())) {
                    return false;
                }
                String scheme = uri.getScheme();
                if ("https".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {
                        // No installed app can handle this external link.
                    }
                }
                return true;
            }
        };
    }

    private WebResourceResponse blockedResponse(int statusCode, String reason) {
        return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                statusCode,
                reason,
                Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (notificationBridge != null) {
            notificationBridge.onPermissionResult(requestCode, grantResults);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("CoSessionBiometric");
            webView.removeJavascriptInterface("CoSessionNotifications");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
