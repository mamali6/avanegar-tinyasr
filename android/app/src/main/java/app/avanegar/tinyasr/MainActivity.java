package app.avanegar.tinyasr;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private String pendingShareJson = null;
    private TextToSpeech tts = null;
    private boolean ttsReady = false;
    private WebView printWebView = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new AvanegarNativeBridge(), "AvanegarAndroid");
        }

        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                ttsReady = true;
            }
        });

        handleShareIntent(getIntent(), false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShareIntent(intent, true);
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        super.onDestroy();
    }

    private void handleShareIntent(Intent intent, boolean notifyWeb) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_SEND.equals(action) && !Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            return;
        }

        try {
            JSONObject payload = new JSONObject();
            JSONArray filesArr = new JSONArray();

            String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
            if (sharedText != null && !sharedText.trim().isEmpty()) {
                payload.put("text", sharedText);
            }

            ArrayList<Uri> uris = new ArrayList<>();
            if (Intent.ACTION_SEND.equals(action)) {
                Uri single = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (single != null) uris.add(single);
            } else {
                ArrayList<Uri> multi = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (multi != null) uris.addAll(multi);
            }

            ContentResolver cr = getContentResolver();
            for (int i = 0; i < uris.size(); i++) {
                Uri u = uris.get(i);
                if (u == null) continue;
                String mime = cr.getType(u);
                if (mime == null) mime = intent.getType();
                if (mime == null) mime = "application/octet-stream";
                String name = queryFileName(cr, u, "shared_" + (i + 1));

                byte[] bytes = readUriBytes(cr, u, 35 * 1024 * 1024);
                if (bytes != null && bytes.length > 0) {
                    JSONObject item = new JSONObject();
                    item.put("name", name);
                    item.put("mime", mime);
                    item.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                    filesArr.put(item);
                }
            }

            if (filesArr.length() > 0 || payload.has("text")) {
                payload.put("files", filesArr);
                pendingShareJson = payload.toString();

                if (notifyWeb && getBridge() != null && getBridge().getWebView() != null) {
                    runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(
                            "window.dispatchEvent(new Event('avanegar-native-share'));", null));
                }
            }
        } catch (Exception ignored) {
        }
    }

    private String queryFileName(ContentResolver cr, Uri uri, String fallback) {
        try (Cursor cursor = cr.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) return name;
                }
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    private byte[] readUriBytes(ContentResolver cr, Uri uri, int maxBytes) {
        try (InputStream is = cr.openInputStream(uri)) {
            if (is == null) return null;
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int total = 0;
            int n;
            while ((n = is.read(buf)) != -1) {
                total += n;
                if (total > maxBytes) break;
                bos.write(buf, 0, n);
            }
            return bos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    private class AvanegarNativeBridge {
        @JavascriptInterface
        public String consumePendingShare() {
            String data = pendingShareJson;
            pendingShareJson = null;
            return data != null ? data : "";
        }

        @JavascriptInterface
        public boolean saveFile(String base64Data, String filename, String mimeType) {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeName = (filename == null || filename.trim().isEmpty()) ? "avanegar-export" : filename.replaceAll("[\\\\/:*?\"<>|]", "_");
                String mime = (mimeType == null || mimeType.isEmpty()) ? "application/octet-stream" : mimeType;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, mime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Avanegar");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return false;
                        os.write(bytes);
                    }
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Avanegar");
                    if (!dir.exists()) dir.mkdirs();
                    File out = new File(dir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(out)) {
                        fos.write(bytes);
                    }
                }

                runOnUiThread(() -> Toast.makeText(
                        MainActivity.this,
                        "ذخیره شد در Downloads/Avanegar/" + safeName,
                        Toast.LENGTH_LONG
                ).show());
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean speak(String text, String langTag, float rate) {
            if (!ttsReady || tts == null || text == null || text.trim().isEmpty()) return false;
            try {
                Locale locale = Locale.forLanguageTag(langTag != null && !langTag.isEmpty() ? langTag : "fa-IR");
                tts.setLanguage(locale);
                tts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "avanegar-tts");
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void stopSpeak() {
            if (tts != null) {
                tts.stop();
            }
        }

        @JavascriptInterface
        public boolean printHtml(String html, String jobName) {
            runOnUiThread(() -> {
                try {
                    WebView wv = new WebView(MainActivity.this);
                    wv.setWebViewClient(new WebViewClient() {
                        @Override
                        public void onPageFinished(WebView view, String url) {
                            PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                            if (pm != null) {
                                String title = (jobName != null && !jobName.trim().isEmpty()) ? jobName : "Avanegar-PDF";
                                PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(title);
                                pm.print(title, adapter, new PrintAttributes.Builder().build());
                            }
                            printWebView = null;
                        }
                    });
                    printWebView = wv;
                    wv.loadDataWithBaseURL("https://localhost/", html, "text/html; charset=UTF-8", "UTF-8", null);
                } catch (Exception ignored) {
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean startBgRecording() {
            try {
                Intent svc = new Intent(MainActivity.this, RecordingForegroundService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc);
                } else {
                    startService(svc);
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void stopBgRecording() {
            try {
                stopService(new Intent(MainActivity.this, RecordingForegroundService.class));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public boolean scheduleReminder(String title, String body, long triggerAtMs) {
            try {
                AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                if (am == null) return false;
                Intent intent = new Intent(MainActivity.this, ReminderReceiver.class);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                int reqCode = (int) (triggerAtMs & 0x7fffffff);
                PendingIntent pi = PendingIntent.getBroadcast(
                        MainActivity.this,
                        reqCode,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                long target = Math.max(System.currentTimeMillis() + 3000L, triggerAtMs);
                am.set(AlarmManager.RTC_WAKEUP, target, pi);
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }
}
