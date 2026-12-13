package cn.juzi.remote;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class AppUpdater {
    static final int INSTALL_PERMISSION=73;
    private static final String MANIFEST="https://juzi-lyrics.pages.dev/downloads/android-update.json";
    private static final long MAX_BYTES=80L*1024*1024;
    private final Activity activity;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed=false,cancelled=false;
    private volatile HttpsURLConnection activeDownload;
    private boolean checking=false,downloading=false;
    private long lastCheck=0;
    private JSONObject available;
    private ProgressDialog progress;
    private AlertDialog prompt;

    AppUpdater(Activity activity) { this.activity=activity; }
    private void ui(Runnable work) { activity.runOnUiThread(() -> { if (!closed && !activity.isFinishing()) work.run(); }); }
    private void toast(String text) { Toast.makeText(activity,text,Toast.LENGTH_LONG).show(); }
    private HttpsURLConnection open(String address) throws Exception {
        URL url=new URL(address);
        if (!"https".equals(url.getProtocol()) || !"juzi-lyrics.pages.dev".equals(url.getHost()) || (url.getPort()!=-1 && url.getPort()!=443) || url.getUserInfo()!=null) throw new Exception("更新地址不正确");
        HttpsURLConnection connection=(HttpsURLConnection)url.openConnection();
        connection.setConnectTimeout(15000);connection.setReadTimeout(30000);connection.setInstanceFollowRedirects(false);
        connection.setRequestProperty("Cache-Control","no-cache");
        if (connection.getResponseCode()!=200) { connection.disconnect();throw new Exception("更新服务暂时不可用"); }
        return connection;
    }
    void check(boolean manual) {
        if (activity.getPackageName().endsWith(".preview")) return;
        if (closed || checking || downloading) return;
        if (!manual && System.currentTimeMillis()-lastCheck<5*60*1000L) return;
        checking=true;lastCheck=System.currentTimeMillis();
        if (manual) toast("正在检查更新…");
        worker.execute(() -> {
            try {
                HttpsURLConnection connection=open(MANIFEST);
                JSONObject metadata;
                try (InputStream input=connection.getInputStream();ByteArrayOutputStream buffer=new ByteArrayOutputStream()) {
                    byte[] data=new byte[4096];int count;
                    while ((count=input.read(data))!=-1) { buffer.write(data,0,count);if (buffer.size()>32768) throw new Exception("更新信息过大"); }
                    metadata=new JSONObject(buffer.toString("UTF-8"));
                } finally { connection.disconnect(); }
                PackageInfo own=activity.getPackageManager().getPackageInfo(activity.getPackageName(),0);
                int version=metadata.getInt("versionCode");long bytes=metadata.getLong("bytes");
                if (version<=own.versionCode) { ui(() -> { if (manual) toast("已经是最新版本"); });return; }
                if (bytes<=0 || bytes>MAX_BYTES || !metadata.getString("sha256").matches("[0-9a-fA-F]{64}") || !metadata.getString("url").matches("https://juzi-lyrics\\.pages\\.dev/downloads/juzi-remote-[0-9.]+\\.apk")) throw new Exception("更新信息不完整");
                ui(() -> {
                    available=metadata;
                    long dismissed=activity.getPreferences(0).getLong("update-dismissed-"+version,0);
                    if (!manual && System.currentTimeMillis()-dismissed<24*60*60*1000L) return;
                    if (prompt!=null && prompt.isShowing()) return;
                    StringBuilder description=new StringBuilder("下载后会打开安卓安装确认。设备配对和记忆会保留。");
                    JSONArray notes=metadata.optJSONArray("notes");
                    if (notes!=null) for (int i=0;i<Math.min(6,notes.length());i++) description.append("\n• ").append(notes.optString(i).substring(0,Math.min(notes.optString(i).length(),200)));
                    prompt=new AlertDialog.Builder(activity).setTitle("发现新版本 "+metadata.optString("versionName"))
                        .setMessage(description).setPositiveButton("立即更新",(dialog,which)->download())
                        .setNegativeButton("稍后",(dialog,which)->activity.getPreferences(0).edit().putLong("update-dismissed-"+version,System.currentTimeMillis()).apply()).create();
                    prompt.show();
                });
            } catch (Exception error) { ui(() -> { if (manual) toast("暂时无法检查更新，请稍后重试"); }); }
            finally { ui(() -> checking=false); }
        });
    }
    private String sha256(File file) throws Exception {
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try (InputStream input=new FileInputStream(file)) { byte[] buffer=new byte[8192];int n;while ((n=input.read(buffer))!=-1) digest.update(buffer,0,n); }
        StringBuilder hex=new StringBuilder();for (byte value:digest.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",value&255));return hex.toString();
    }
    private void verify(File file,JSONObject metadata) throws Exception {
        if (file.length()!=metadata.getLong("bytes") || !sha256(file).equalsIgnoreCase(metadata.getString("sha256"))) throw new Exception("下载校验失败，请重新更新");
        PackageManager manager=activity.getPackageManager();
        PackageInfo own=manager.getPackageInfo(activity.getPackageName(),PackageManager.GET_SIGNATURES);
        PackageInfo apk=manager.getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        if (apk==null || !activity.getPackageName().equals(apk.packageName) || apk.versionCode!=metadata.getInt("versionCode") || apk.versionCode<=own.versionCode || own.signatures==null || apk.signatures==null || own.signatures.length!=1 || apk.signatures.length!=1 || !Arrays.equals(own.signatures[0].toByteArray(),apk.signatures[0].toByteArray())) throw new Exception("更新包身份不匹配，已停止安装");
    }
    private void download() {
        if (closed || downloading || available==null) return;
        final JSONObject metadata=available;downloading=true;cancelled=false;
        progress=new ProgressDialog(activity);progress.setTitle("正在下载新版遥控器");progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
        progress.setMax(100);progress.setCancelable(false);
        progress.setButton(ProgressDialog.BUTTON_NEGATIVE,"取消",(dialog,which)->{cancelled=true;HttpsURLConnection connection=activeDownload;if (connection!=null) connection.disconnect();});
        progress.show();
        worker.execute(() -> {
            File target=UpdateProvider.apk(activity),temporary=new File(target.getParentFile(),"download.tmp.apk");
            try {
                if (!target.getParentFile().isDirectory() && !target.getParentFile().mkdirs()) throw new Exception("无法创建更新目录");
                boolean cached=false;
                if (target.isFile()) { try { verify(target,metadata);cached=true; } catch (Exception ignored) { } }
                if (!cached) {
                    HttpsURLConnection connection=open(metadata.getString("url"));
                    activeDownload=connection;
                    try (InputStream input=connection.getInputStream();FileOutputStream output=new FileOutputStream(temporary)) {
                        byte[] buffer=new byte[8192];int count,lastPercent=-1;long total=0,expected=metadata.getLong("bytes");
                        while ((count=input.read(buffer))!=-1) {
                            if (closed || cancelled || Thread.currentThread().isInterrupted()) throw new Exception("下载已取消");
                            total+=count;if (total>expected || total>MAX_BYTES) throw new Exception("更新包大小异常");output.write(buffer,0,count);
                            final int percent=(int)(100*total/expected);
                            if (percent!=lastPercent) { lastPercent=percent;ui(() -> { if (progress!=null) progress.setProgress(percent); }); }
                        }
                        output.flush();
                    } finally { connection.disconnect();activeDownload=null; }
                    verify(temporary,metadata);
                    if (target.exists() && !target.delete()) throw new Exception("无法替换更新文件");
                    if (!temporary.renameTo(target)) throw new Exception("无法保存更新文件");
                }
                ui(() -> { downloading=false;dismissProgress();if (!cancelled) install(); });
            } catch (Exception error) {
                temporary.delete();ui(() -> { downloading=false;dismissProgress();toast(cancelled?"下载已取消":error.getMessage()==null?"下载失败，请稍后重试":error.getMessage()); });
            }
        });
    }
    private void dismissProgress() { if (progress!=null) { progress.dismiss();progress=null; } }
    private void install() {
        if (closed || !UpdateProvider.apk(activity).isFile()) return;
        if (Build.VERSION.SDK_INT>=26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(activity).setTitle("允许安装新版遥控器")
                .setMessage("接下来请允许“桔子好声音遥控”安装应用，返回后继续安装。")
                .setPositiveButton("去设置",(dialog,which)->{
                    try { activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+activity.getPackageName())),INSTALL_PERMISSION); }
                    catch (Exception error) { toast("请在系统设置中允许本应用安装更新"); }
                }).setNegativeButton("稍后",null).show();return;
        }
        try {
            Uri uri=Uri.parse("content://"+activity.getPackageName()+".updates/update.apk");
            Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);intent.setClipData(ClipData.newRawUri("Juzi Remote update",uri));
            activity.startActivity(intent);
        } catch (Exception error) { toast("无法打开系统安装器，请稍后在“检查更新”中重试"); }
    }
    void onPermissionReturned() {
        if (Build.VERSION.SDK_INT<26 || activity.getPackageManager().canRequestPackageInstalls()) install();
        else toast("安装授权未开启，可以稍后再次更新");
    }
    void close() { closed=true;cancelled=true;if (activeDownload!=null) activeDownload.disconnect();worker.shutdownNow();dismissProgress();if (prompt!=null) prompt.dismiss(); }
}
