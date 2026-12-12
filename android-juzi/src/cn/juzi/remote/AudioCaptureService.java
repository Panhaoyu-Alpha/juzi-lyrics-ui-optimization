package cn.juzi.remote;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/** Keeps the existing WebView audio session eligible to run in the background.
 * Audio capture and identification remain in the website; no audio is stored here. */
public final class AudioCaptureService extends Service {
    public static final String STOP="cn.juzi.remote.STOP_AUDIO";
    public static final String STOPPED="cn.juzi.remote.AUDIO_STOPPED";
    public static final String LIMITED="cn.juzi.remote.AUDIO_BACKGROUND_LIMITED";
    public static volatile boolean running;
    public static volatile boolean desired;
    private static final String CHANNEL="juzi_audio_capture";
    private PowerManager.WakeLock cpu;

    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent!=null&&STOP.equals(intent.getAction())){
            desired=false;
            sendBroadcast(new Intent(STOPPED).setPackage(getPackageName()));
            stopSelf();return START_NOT_STICKY;
        }
        if(!desired){stopSelf();return START_NOT_STICKY;}
        NotificationManager manager=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        if(Build.VERSION.SDK_INT>=26){
            NotificationChannel channel=new NotificationChannel(CHANNEL,"收音识曲",NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("网页收音时保持前台服务，可在通知中停止");manager.createNotificationChannel(channel);
        }
        int immutable=Build.VERSION.SDK_INT>=23?PendingIntent.FLAG_IMMUTABLE:0;
        PendingIntent open=PendingIntent.getActivity(this,10,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_UPDATE_CURRENT|immutable);
        PendingIntent stop=PendingIntent.getService(this,11,new Intent(this,AudioCaptureService.class).setAction(STOP),PendingIntent.FLAG_UPDATE_CURRENT|immutable);
        Notification.Builder builder=Build.VERSION.SDK_INT>=26?new Notification.Builder(this,CHANNEL):new Notification.Builder(this);
        builder.setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("桔子好声音 · 收音识曲")
            .setContentText("正在尝试后台运行，系统暂停时返回页面恢复")
            .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause,"停止收音",stop).build());
        try{
            if(Build.VERSION.SDK_INT>=29)startForeground(1874,builder.build(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(1874,builder.build());
            if(cpu==null){cpu=((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Juzi:AudioCapture");cpu.setReferenceCounted(false);}
            if(!cpu.isHeld())cpu.acquire();running=true;
        }catch(RuntimeException error){sendBroadcast(new Intent(LIMITED).setPackage(getPackageName()));stopSelf();}
        return START_NOT_STICKY;
    }
    @Override public void onTaskRemoved(Intent rootIntent){desired=false;stopSelf();super.onTaskRemoved(rootIntent);}
    @Override public void onDestroy(){running=false;if(cpu!=null&&cpu.isHeld())cpu.release();stopForeground(true);super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
}
