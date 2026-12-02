package com.cosession.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.Executor;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class BiometricVault {
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String KEY_ALIAS = "cosession_biometric_credential";
    private static final String PREFS_NAME = "cosession_biometric_vault";
    private static final String PREF_IV = "credential_iv";
    private static final String PREF_CIPHERTEXT = "credential_ciphertext";
    private static final int GCM_TAG_BITS = 128;

    private final FragmentActivity activity;
    private final WebView webView;
    private final SharedPreferences preferences;
    private final Executor mainExecutor;

    BiometricVault(FragmentActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.preferences = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        this.mainExecutor = ContextCompat.getMainExecutor(activity);
    }

    @JavascriptInterface
    public boolean isAvailable() {
        return BiometricManager.from(activity).canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG)
                == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @JavascriptInterface
    public boolean hasCredential() {
        return preferences.contains(PREF_IV) && preferences.contains(PREF_CIPHERTEXT);
    }

    @JavascriptInterface
    public void enroll(String requestId, String credentialJson) {
        if (!isAvailable()) {
            complete(requestId, false, "Configurá una huella o biometría fuerte para activar esta función.");
            return;
        }
        try {
            JSONObject credential = new JSONObject(credentialJson);
            String email = credential.optString("email", "").trim();
            String password = credential.optString("password", "");
            if (email.isEmpty() || password.isEmpty()) {
                complete(requestId, false, "Faltan los datos de acceso de la cuenta.");
                return;
            }
            Cipher cipher = createEncryptCipher();
            prompt(requestId, "enroll", cipher, credential);
        } catch (Exception error) {
            complete(requestId, false, safeMessage(error, "No se pudo preparar el acceso biométrico."));
        }
    }

    @JavascriptInterface
    public void unlock(String requestId) {
        if (!isAvailable()) {
            complete(requestId, false, "La biometría no está disponible. Ingresá con tu contraseña.");
            return;
        }
        try {
            String ivValue = preferences.getString(PREF_IV, null);
            String ciphertextValue = preferences.getString(PREF_CIPHERTEXT, null);
            if (ivValue == null || ciphertextValue == null) {
                complete(requestId, false, "No hay un acceso biométrico guardado en este dispositivo.");
                return;
            }

            byte[] iv = Base64.decode(ivValue, Base64.NO_WRAP);
            SecretKey key = loadKey();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            prompt(requestId, "unlock", cipher, null);
        } catch (Exception error) {
            try {
                clearStoredCredential();
            } catch (Exception clearError) {
                complete(requestId, false, safeMessage(clearError,
                        "No se pudo borrar el acceso biométrico dañado."));
                return;
            }
            complete(requestId, false, safeMessage(error,
                    "No se pudo desbloquear el acceso. Ingresá con tu contraseña."));
        }
    }

    @JavascriptInterface
    public void disable(String requestId) {
        try {
            clearStoredCredential();
            complete(requestId, true, "ok");
        } catch (Exception error) {
            complete(requestId, false, safeMessage(error, "No se pudo borrar el acceso biométrico."));
        }
    }

    private void prompt(String requestId, String operation, Cipher cipher, JSONObject credential) {
        activity.runOnUiThread(() -> showPrompt(requestId, operation, cipher, credential));
    }

    private void showPrompt(String requestId, String operation, Cipher cipher, JSONObject credential) {
        BiometricPrompt biometricPrompt = new BiometricPrompt(
                activity,
                mainExecutor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(
                            BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        try {
                            Cipher authenticatedCipher = result.getCryptoObject() == null
                                    ? null
                                    : result.getCryptoObject().getCipher();
                            if (authenticatedCipher == null) {
                                throw new IllegalStateException("No se pudo validar la huella.");
                            }
                            if ("enroll".equals(operation)) {
                                saveCredential(authenticatedCipher, credential);
                                complete(requestId, true, "ok");
                            } else {
                                complete(requestId, true, decryptCredential(authenticatedCipher));
                            }
                        } catch (Exception error) {
                            if ("enroll".equals(operation) && credential != null) {
                                credential.remove("password");
                            }
                            if ("unlock".equals(operation)) {
                                try {
                                    clearStoredCredential();
                                } catch (Exception clearError) {
                                    complete(requestId, false, safeMessage(clearError,
                                            "No se pudo borrar el acceso biométrico dañado."));
                                    return;
                                }
                            }
                            complete(requestId, false, safeMessage(error,
                                    "No se pudo completar el acceso biométrico."));
                        }
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        if ("enroll".equals(operation) && credential != null) {
                            credential.remove("password");
                        }
                        complete(requestId, false, errString == null
                                ? "No se pudo validar la huella."
                                : errString.toString());
                    }
                });

        BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("CoSesión")
                .setSubtitle("Confirmá tu identidad para continuar")
                .setNegativeButtonText("Cancelar")
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .build();

        biometricPrompt.authenticate(promptInfo, new BiometricPrompt.CryptoObject(cipher));
    }

    private Cipher createEncryptCipher() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER);
            KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setUserAuthenticationRequired(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                builder.setInvalidatedByBiometricEnrollment(true);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setUserAuthenticationParameters(
                        0, KeyProperties.AUTH_BIOMETRIC_STRONG);
            } else {
                builder.setUserAuthenticationValidityDurationSeconds(-1);
            }
            keyGenerator.init(builder.build());
            keyGenerator.generateKey();
        }

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, loadKey());
        return cipher;
    }

    private SecretKey loadKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (!keyStore.containsAlias(KEY_ALIAS)) {
            throw new IllegalStateException("El acceso biométrico no está configurado.");
        }
        return (SecretKey) keyStore.getKey(KEY_ALIAS, null);
    }

    private void saveCredential(Cipher cipher, JSONObject credential) throws Exception {
        byte[] plaintext = credential.toString().getBytes(StandardCharsets.UTF_8);
        byte[] ciphertext;
        try {
            ciphertext = cipher.doFinal(plaintext);
        } finally {
            java.util.Arrays.fill(plaintext, (byte) 0);
            credential.remove("password");
        }
        String iv = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP);
        String encryptedValue = Base64.encodeToString(ciphertext, Base64.NO_WRAP);
        boolean saved = preferences.edit()
                .putString(PREF_IV, iv)
                .putString(PREF_CIPHERTEXT, encryptedValue)
                .commit();
        if (!saved) {
            throw new IllegalStateException("No se pudo guardar el acceso biométrico.");
        }
    }

    private String decryptCredential(Cipher cipher) throws Exception {
        String ciphertextValue = preferences.getString(PREF_CIPHERTEXT, null);
        if (ciphertextValue == null) {
            throw new IllegalStateException("No hay un acceso biométrico guardado.");
        }
        byte[] ciphertext = Base64.decode(ciphertextValue, Base64.NO_WRAP);
        byte[] plaintext = cipher.doFinal(ciphertext);
        try {
            JSONObject credential = new JSONObject(new String(plaintext, StandardCharsets.UTF_8));
            if (credential.optString("email", "").isEmpty()
                    || credential.optString("password", "").isEmpty()) {
                throw new JSONException("El acceso guardado no es válido.");
            }
            return credential.toString();
        } finally {
            java.util.Arrays.fill(plaintext, (byte) 0);
        }
    }

    private void clearStoredCredential() throws Exception {
        if (!preferences.edit().clear().commit()) {
            throw new IllegalStateException("No se pudo borrar el acceso biométrico guardado.");
        }
        KeyStore keyStore = KeyStore.getInstance(KEYSTORE_PROVIDER);
        keyStore.load(null);
        if (keyStore.containsAlias(KEY_ALIAS)) {
            keyStore.deleteEntry(KEY_ALIAS);
        }
    }

    private void complete(String requestId, boolean success, String result) {
        if (webView == null || requestId == null) {
            return;
        }
        String script = "window.BiometricLogin&&window.BiometricLogin.complete("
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
