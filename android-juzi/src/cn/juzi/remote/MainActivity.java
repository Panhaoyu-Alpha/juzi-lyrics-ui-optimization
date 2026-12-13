package cn.juzi.remote;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.webkit.WebResourceResponse;
import android.widget.ImageView;
import java.io.IOException;
import java.util.Locale;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private static final String HOME = "https://juzi-lyrics.pages.dev/remote.html";
    private static final int MEDIA_REQUEST = 71, FILE_REQUEST = 72;
    private PermissionRequest mediaRequest;
    private String[] mediaResources;
    private boolean resumed, mediaReady;
    private boolean audioRequested, powerReceiverRegistered;
    private String powerNonce=java.util.UUID.randomUUID().toString();
    private final BroadcastReceiver powerReceiver=new BroadcastReceiver(){
        @Override public void onReceive(Context context,Intent intent){
            if(AudioCaptureService.STOPPED.equals(intent.getAction())){
                audioRequested=false;updateAudioPower();
                if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('juzi-audio-stop'))",null);
            }else if(AudioCaptureService.LIMITED.equals(intent.getAction())&&web!=null){
                web.evaluateJavascript("window.dispatchEvent(new CustomEvent('juzi-power-error',{detail:'后台服务受系统限制，前台收音仍可使用'}))",null);
            }
        }
    };
    private ValueCallback<Uri[]> imageChooser;
    private FrameLayout root;
    private WebView web;
    private LinearLayout notice;
    private TextView message;
    private Button retry;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private AppUpdater updater;

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    // Only static files shipped with this build are served locally. Live APIs still use HTTPS.
    private WebResourceResponse packagedPage(WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!trusted(uri) || !"GET".equals(request.getMethod())) return null;
        String path = uri.getPath();
        // Song titles such as "I Want..." can contain multiple dots in a single filename.
        if (path == null || !path.startsWith("/") || path.contains("/../")
                || path.endsWith("/..") || path.startsWith("/api/")) return null;
        if (path.equals("/")) path = "/index.html";
        String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type;
        switch (ext) {
            case "html": type="text/html"; break;
            case "js": type="text/javascript"; break;
            case "css": type="text/css"; break;
            case "svg": type="image/svg+xml"; break;
            case "json": type="application/json"; break;
            case "lrc": type="text/plain"; break;
            case "jpg": type="image/jpeg"; break;
            case "png": case "webp": type="image/"+ext; break;
            case "ttf": case "woff2": type="font/"+ext; break;
            case "wav": type="audio/wav"; break;
            default: return null;
        }
        String charset = type.startsWith("text/") || ext.equals("json") ? "UTF-8" : null;
        try {
            return new WebResourceResponse(type, charset, getAssets().open("web"+path));
        } catch (IOException missing) { return null; }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(getColor(R.color.surface));
        getWindow().setNavigationBarColor(getColor(R.color.surface));
        root = new FrameLayout(this);
        root.setFitsSystemWindows(true);
        root.setBackgroundColor(getColor(R.color.surface));
        web = new WebView(this);
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void setCapturing(String nonce,boolean active){
                runOnUiThread(()->{if(!powerNonce.equals(nonce)||!trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;audioRequested=active;updateAudioPower();});
            }
        },"JuziNativePower");
        IntentFilter powerFilter=new IntentFilter(AudioCaptureService.STOPPED);
        powerFilter.addAction(AudioCaptureService.LIMITED);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(powerReceiver,powerFilter,Context.RECEIVER_NOT_EXPORTED);else registerReceiver(powerReceiver,powerFilter);
        powerReceiverRegistered=true;
        web.setBackgroundColor(getColor(R.color.surface));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false); // Muted camera preview starts after permission is granted.
        try {
            android.content.pm.PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            settings.setUserAgentString(settings.getUserAgentString() + " JuziRemote/" + info.versionName + " Code/" + info.versionCode
                    + (getPackageName().endsWith(".preview") ? " JuziPreview" : ""));
        } catch (Exception ignored) { }
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        notice = new LinearLayout(this);
        notice.setOrientation(LinearLayout.VERTICAL);
        notice.setGravity(android.view.Gravity.CENTER);
        notice.setBackgroundColor(getColor(R.color.surface));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.launcher);
        logo.setContentDescription("桔子好声音");
        notice.addView(logo, new LinearLayout.LayoutParams(dp(80),dp(80)));
        message = new TextView(this);
        message.setTextColor(getColor(R.color.on_surface));
        message.setTextSize(17);
        message.setGravity(android.view.Gravity.CENTER);
        message.setPadding(dp(24),dp(24),dp(24),dp(24));
        retry = new Button(this);
        retry.setText("重新连接");
        retry.setTextSize(16);
        retry.setTextColor(getColor(R.color.on_primary));
        retry.setBackgroundResource(R.drawable.retry);
        retry.setPadding(dp(28),0,dp(28),0);
        retry.setMinHeight(dp(52));
        retry.setVisibility(View.GONE);
        retry.setOnClickListener(view -> web.reload());
        notice.addView(message);
        notice.addView(retry);
        root.addView(notice, new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        updater = new AppUpdater(this);
        web.setDownloadListener((url, userAgent, disposition, mime, size) -> {
            if (trusted(Uri.parse(url)) && Uri.parse(url).getPath().startsWith("/downloads/juzi-remote-") && Uri.parse(url).getPath().endsWith(".apk")) updater.check(true);
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return packagedPage(request);
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (!request.isForMainFrame()) return;
                message.setText("页面暂时无法打开，请重新连接");
                retry.setVisibility(View.VISIBLE);
                notice.setVisibility(View.VISIBLE);
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                powerNonce=java.util.UUID.randomUUID().toString();audioRequested=false;updateAudioPower();
                if (mediaRequest != null) { mediaRequest.deny(); mediaRequest = null; }
                message.setText("正在打开桔子好声音…");
                retry.setVisibility(View.GONE);
                notice.setVisibility(View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (retry.getVisibility() != View.VISIBLE) notice.setVisibility(View.GONE);
                if(trusted(Uri.parse(url))){
                    String nonce=org.json.JSONObject.quote(powerNonce);
                    web.evaluateJavascript("(()=>{const nonce="+nonce+";window.JuziAppPower={setCapturing(value){JuziNativePower.setCapturing(nonce,!!value)}};window.dispatchEvent(new Event('juzi-power-ready'))})()",null);
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                message.setText("暂时无法连接，请检查网络后重试");
                retry.setVisibility(View.VISIBLE);
                notice.setVisibility(View.VISIBLE);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("juzi-update".equals(uri.getScheme())) {
                    if ("check".equals(uri.getHost()) && request.isForMainFrame() && request.hasGesture() && trusted(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) updater.check(true);
                    return true;
                }
                if (trusted(uri)) return false;
                if (request.isForMainFrame() && request.hasGesture() && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) { }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> {
                    boolean video=false,audio=false;
                    java.util.ArrayList<String> resources=new java.util.ArrayList<>();
                    for(String resource:request.getResources()){
                        if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)){video=true;resources.add(resource);}
                        else if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)){audio=true;resources.add(resource);}
                        else {request.deny();return;}
                    }
                    if(!trusted(request.getOrigin()) || !trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())) || (!video&&!audio)) {request.deny();return;}
                    java.util.ArrayList<String> permissions=new java.util.ArrayList<>();
                    if(video&&checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.CAMERA);
                    if(audio&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.RECORD_AUDIO);
                    if(audio&&Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.POST_NOTIFICATIONS);
                    if(permissions.isEmpty()&&resumed)request.grant(resources.toArray(new String[0]));
                    else{
                        if(mediaRequest!=null)mediaRequest.deny();
                        mediaRequest=request;mediaResources=resources.toArray(new String[0]);
                        mediaReady=permissions.isEmpty();
                        if(!permissions.isEmpty())requestPermissions(permissions.toArray(new String[0]),MEDIA_REQUEST);
                    }
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (mediaRequest == request) mediaRequest = null;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trusted(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) return false;
                if (imageChooser != null) imageChooser.onReceiveValue(null);
                imageChooser = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                String accept = android.text.TextUtils.join(",", params.getAcceptTypes()).toLowerCase(Locale.ROOT);
                if (accept.contains("font") || accept.contains(".ttf") || accept.contains(".woff") || accept.contains(".otf") ||
                        accept.contains(".lrc") || accept.contains(".txt")) intent.setType("*/*");
                else intent.setType(accept.contains("audio") ? "audio/*" : "image/*");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try { startActivityForResult(intent, FILE_REQUEST); }
                catch (Exception error) { imageChooser.onReceiveValue(null); imageChooser = null; }
                return true;
            }
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreen != null) { callback.onCustomViewHidden(); return; }
                fullscreen = view;
                fullscreenCallback = callback;
                web.setVisibility(View.GONE);
                root.addView(view, new FrameLayout.LayoutParams(-1,-1));
                root.setFitsSystemWindows(false);
                getWindow().getDecorView().setSystemUiVisibility(5894);
            }
            @Override public void onHideCustomView() { closeFullscreen(); }
        });
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
        updater.check(false);
    }

    private boolean trusted(Uri uri) {
        return "https".equals(uri.getScheme()) && "juzi-lyrics.pages.dev".equals(uri.getHost()) && (uri.getPort() == -1 || uri.getPort() == 443);
    }
    private void updateAudioPower(){
        AudioCaptureService.desired=audioRequested;
        if(audioRequested&&resumed)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if(Build.VERSION.SDK_INT>=26&&web!=null)web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT,!audioRequested);
        Intent service=new Intent(this,AudioCaptureService.class);
        if(!audioRequested){stopService(service);return;}
        if(!resumed||checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED||AudioCaptureService.running)return;
        try{if(Build.VERSION.SDK_INT>=26)startForegroundService(service);else startService(service);}
        catch(RuntimeException error){
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('juzi-power-error',{detail:'系统暂不允许后台收音，请保持页面前台'}))",null);
        }
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if(code!=MEDIA_REQUEST||mediaRequest==null)return;
        PermissionRequest pending=mediaRequest;String[] resources=mediaResources;
        boolean allowed=resources!=null&&!isFinishing()&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl()));
        if(resources!=null)for(String resource:resources){
            if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)&&checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)allowed=false;
            if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED)allowed=false;
        }
        if(allowed){mediaReady=true;grantMediaWhenResumed();}else{mediaRequest=null;mediaResources=null;mediaReady=false;pending.deny();}
    }
    private void grantMediaWhenResumed(){
        if(!resumed||!mediaReady||mediaRequest==null)return;
        web.post(()->{
            if(!resumed||!mediaReady||mediaRequest==null)return;
            PermissionRequest pending=mediaRequest;String[] resources=mediaResources;
            mediaRequest=null;mediaResources=null;mediaReady=false;
            if(!isFinishing()&&resources!=null&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl()))){updateAudioPower();pending.grant(resources);}else pending.deny();
        });
    }
    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == AppUpdater.INSTALL_PERMISSION) { updater.onPermissionReturned(); return; }
        if (code != FILE_REQUEST || imageChooser == null) return;
        ValueCallback<Uri[]> pending = imageChooser; imageChooser = null;
        Uri uri = data == null ? null : data.getData();
        if (result == RESULT_OK && uri != null && "content".equals(uri.getScheme()) && trusted(Uri.parse(web.getUrl() == null ? "" : web.getUrl()))) pending.onReceiveValue(new Uri[]{uri});
        else pending.onReceiveValue(null);
    }
    private void closeFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        web.setVisibility(View.VISIBLE);
        root.setFitsSystemWindows(true);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        if (fullscreenCallback != null) {
            WebChromeClient.CustomViewCallback callback = fullscreenCallback;
            fullscreenCallback = null;
            callback.onCustomViewHidden();
        }
    }
    @Override public void onBackPressed() {
        if (fullscreen != null) closeFullscreen();
        else web.evaluateJavascript("Boolean(window.JuziBack?.())", result -> {
            if ("true".equals(result) || isFinishing() || isDestroyed()) return;
            if (web.canGoBack()) web.goBack();
            else MainActivity.super.onBackPressed();
        });
    }
    @Override protected void onSaveInstanceState(Bundle state) { web.saveState(state); super.onSaveInstanceState(state); }
    @Override protected void onPause() {
        resumed=false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // The runtime permission dialog can pause this Activity. Keep its
        // pending request alive; grant it only after WebView resumes.
        if(web!=null&&mediaRequest==null){web.evaluateJavascript("window.dispatchEvent(new Event('juzi-app-hidden'))",null);if(!audioRequested)web.onPause();}
        super.onPause();
    }
    @Override protected void onStop(){
        if(web!=null){web.evaluateJavascript("window.dispatchEvent(new Event('juzi-app-hidden'))",null);if(!audioRequested)web.onPause();}
        super.onStop();
    }
    @Override protected void onResume() { super.onResume();resumed=true; if(web!=null){web.onResume();web.evaluateJavascript("window.dispatchEvent(new Event('juzi-app-visible'))",null);updateAudioPower();grantMediaWhenResumed();} if (updater != null) updater.check(false); }
    @Override protected void onDestroy() {
        audioRequested=false;updateAudioPower();
        if(powerReceiverRegistered){unregisterReceiver(powerReceiver);powerReceiverRegistered=false;}
        if (updater != null) updater.close();
        if (mediaRequest != null) { mediaRequest.deny(); mediaRequest = null; }
        if (imageChooser != null) { imageChooser.onReceiveValue(null); imageChooser = null; }
        closeFullscreen();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
