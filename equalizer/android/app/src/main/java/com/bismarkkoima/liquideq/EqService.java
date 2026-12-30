package com.bismarkkoima.liquideq;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.media.MediaMetadata;
import android.media.audiofx.AudioEffect;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Keeps the sound going when the app is closed. It holds the system-wide equalizer, and as a
 * foreground service it also keeps the process, and so the in-app player, alive.
 */
public final class EqService extends Service {
    static final String PREFS = "eq";
    private static final String CHANNEL = "eq";
    private static final int NOTE = 1;
    private static final String ACT = "com.bismarkkoima.liquideq.";

    /** Ways to reach other apps, in the order the in-app test tries them. */
    static final List<String> METHODS = Arrays.asList("all-classic", "all-precise", "player-classic", "player-precise");
    /** Sessions that players have announced, kept whichever method is in use. */
    static final Set<Integer> players = new LinkedHashSet<>();

    private static EqService running;
    static volatile String status = "";
    private static boolean playing;
    private static String title = "";
    private static String artist = "";

    private final Handler main = new Handler(Looper.getMainLooper());
    final Map<Integer, Effect> effects = new HashMap<>();
    private final Runnable applyNow = this::applyEffects;
    private final Runnable rebuildNow = this::rebuild;
    private int streams = -1;
    private int pulses;
    private MediaSession session;
    private PowerManager.WakeLock wake;
    private Sound sound;
    private String shown = "";
    private boolean waiting;

    // ---- Called from the player page, on the main thread ----

    static void sound(Context c, String json) {
        Sound s = Sound.parse(json);
        if (s == null) return;
        prefs(c).edit().putString("sound", json).apply();
        refresh(c, s.on);
    }

    static void playing(Context c, boolean now, String t, String a) {
        playing = now;
        title = t;
        artist = a;
        refresh(c, now);
    }

    static String method(Context c) {
        String m = prefs(c).getString("method", null);
        return METHODS.contains(m) ? m : METHODS.get(0);
    }

    static void method(Context c, String method) {
        if (!METHODS.contains(method)) return;
        prefs(c).edit().putString("method", method).apply();
        if (running != null) running.rebuild();
    }

    /** Switches to a method and makes other apps' sound dip three times, so the ear can judge it. */
    static void test(Context c, String method) {
        method(c, method);
        if (running != null) running.pulse(6);
    }

    /** A player opened us from its own Equalizer button and said which session is its own. */
    static void playerOpenedUs(Context c, int id) {
        if (id <= 0) return;
        players.add(id);
        if (!prefs(c).getBoolean("confirmed", false) && method(c).startsWith("all")) {
            method(c, METHODS.get(2));
        } else if (running != null) {
            running.update();
        }
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private static void refresh(Context c, boolean needed) {
        if (running != null) {
            running.update();
        } else if (needed) {
            try {
                c.startForegroundService(new Intent(c, EqService.class));
            } catch (IllegalStateException e) {
                // Android only allows a start while the app is on screen; the next tap in the app retries.
                status = "Open the app and switch the equalizer off and on to restart it.";
            }
        }
    }

    // ---- Life cycle ----

    @SuppressLint("UnspecifiedRegisterReceiverFlag") // The flag is passed on every version that has it.
    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, getString(R.string.channel), NotificationManager.IMPORTANCE_LOW));
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "liquideq:player");
        wake.setReferenceCounted(false);

        session = new MediaSession(this, "LiquidGlassEqualizer");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { PlayerHost.command("toggle"); }
            @Override public void onPause() { PlayerHost.command("pause"); }
            @Override public void onStop() { PlayerHost.command("pause"); }
            @Override public void onSkipToNext() { PlayerHost.command("next"); }
            @Override public void onSkipToPrevious() { PlayerHost.command("previous"); }
        });

        IntentFilter sessions = new IntentFilter(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION);
        sessions.addAction(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION);
        IntentFilter unplugged = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(announcements, sessions, RECEIVER_EXPORTED); // Sent by other apps' players.
            registerReceiver(noisy, unplugged, RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(announcements, sessions);
            registerReceiver(noisy, unplugged);
        }
        AudioManager audio = getSystemService(AudioManager.class);
        audio.registerAudioPlaybackCallback(playback, main);
        audio.registerAudioDeviceCallback(devices, main);
        sound = Sound.parse(prefs(this).getString("sound", null));
        goForeground();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        running = this;
        shown = ""; // Android expects the notification again after every start request.
        goForeground();
        String a = intent == null ? null : intent.getAction();
        if ((ACT + "off").equals(a)) {
            // With the page gone the setting still has to be saved, so both paths run.
            setOn(false);
            PlayerHost.command("off");
        } else if (a != null && a.startsWith(ACT)) {
            PlayerHost.command(a.substring(ACT.length()));
        }
        update();
        return START_STICKY; // If the phone runs out of memory, come back with the saved sound.
    }

    @Override
    public void onDestroy() {
        if (running == this) running = null;
        main.removeCallbacksAndMessages(null);
        AudioManager audio = getSystemService(AudioManager.class);
        audio.unregisterAudioPlaybackCallback(playback);
        audio.unregisterAudioDeviceCallback(devices);
        dropEffects();
        unregisterReceiver(announcements);
        unregisterReceiver(noisy);
        session.release();
        if (wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void setOn(boolean on) {
        String json = prefs(this).getString("sound", null);
        if (json != null) {
            prefs(this).edit().putString("sound", json.replace("\"on\":" + !on, "\"on\":" + on)).commit();
        }
    }

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            PlayerHost.command("pause");
        }
    };

    /**
     * Android puts a session 0 effect on whichever output is busy when the effect is created. If a
     * player starts later on another output, the effect hangs on a silent one. So: create it anew.
     */
    final AudioManager.AudioPlaybackCallback playback = new AudioManager.AudioPlaybackCallback() {
        @Override
        public void onPlaybackConfigChanged(List<AudioPlaybackConfiguration> now) {
            boolean more = now.size() > streams;
            streams = now.size();
            if (more) rebuildSoon();
        }
    };

    private final AudioDeviceCallback devices = new AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] d) {
            rebuildSoon();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] d) {
            rebuildSoon();
        }
    };

    private final BroadcastReceiver announcements = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            int id = i.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, 0);
            if (id <= 0) return;
            if (AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION.equals(i.getAction())) {
                players.add(id);
                update();
            } else {
                players.remove(id);
                Effect e = effects.remove(id);
                if (e != null) e.release();
            }
        }
    };

    // ---- Work ----

    private void update() {
        sound = Sound.parse(prefs(this).getString("sound", null));
        boolean on = sound != null && sound.on;
        if (playing) wake.acquire(6 * 60 * 60 * 1000L);
        else if (wake.isHeld()) wake.release();
        if (!on && !playing) {
            // Forget this instance first: switching on again right away must start a fresh service.
            if (running == this) running = null;
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return;
        }
        goForeground();
        // A fader drag sends many updates a second: the phone needs only the latest.
        if (waiting) return;
        waiting = true;
        main.postDelayed(applyNow, 40);
    }

    boolean testing() {
        return pulses > 0;
    }

    private void rebuildSoon() {
        main.removeCallbacks(rebuildNow);
        main.postDelayed(rebuildNow, 350); // Give the new output time to open.
    }

    private void rebuild() {
        dropEffects();
        applyEffects();
    }

    private void pulse(int left) {
        main.removeCallbacksAndMessages(PULSE);
        pulses = left;
        applyEffects();
        if (left > 0) main.postAtTime(() -> pulse(left - 1), PULSE, android.os.SystemClock.uptimeMillis() + 900);
    }

    private static final Object PULSE = new Object();

    private void applyEffects() {
        waiting = false;
        if (sound == null) return;
        String method = method(this);
        boolean all = method.startsWith("all");
        boolean precise = method.endsWith("precise");
        boolean testing = testing();
        // The in-app player already runs the full chain: never equalize it twice.
        boolean enabled = testing || (sound.on && !(all && playing));
        Sound now = testing && pulses % 2 == 0 ? Sound.muffled() : sound;
        String problem = "";

        Set<Integer> wanted = new LinkedHashSet<>();
        if (all) wanted.add(0);
        else wanted.addAll(players);
        if (wanted.isEmpty()) problem = getString(R.string.no_player);
        for (int id : wanted) {
            try {
                Effect e = effects.get(id);
                if (e == null) effects.put(id, e = Effect.create(precise, id, now));
                e.apply(now, enabled);
                if (!e.inControl()) problem = getString(R.string.no_control);
            } catch (RuntimeException e) {
                Log.w("LiquidEq", method + " failed on session " + id, e);
                Effect dead = effects.remove(id);
                if (dead != null) dead.release();
                if (all) problem = getString(R.string.refused);
                else players.remove(id); // That player has closed its session.
            }
        }
        status = problem;
    }

    private void dropEffects() {
        for (Effect e : effects.values()) e.release();
        effects.clear();
    }

    // ---- Notification and lock-screen controls ----

    private Notification.Action action(int icon, int label, String what, int code) {
        PendingIntent p = PendingIntent.getForegroundService(this, code,
                new Intent(this, EqService.class).setAction(ACT + what), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), getString(label), p).build();
    }

    private void goForeground() {
        boolean on = sound != null && sound.on;
        String state = playing + title + artist + on + (sound == null ? "" : sound.label);
        if (state.equals(shown)) return;

        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_note)
                .setColor(0xFF818CF8)
                .setContentIntent(open)
                .setOngoing(true)
                .setShowWhen(false)
                .setVisibility(Notification.VISIBILITY_PUBLIC);
        String eq = on ? getString(R.string.eq_on, sound.label) : getString(R.string.eq_off);
        boolean loaded = playing || session.isActive();
        if (loaded) {
            session.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist).build());
            session.setPlaybackState(new PlaybackState.Builder()
                    .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                            | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                    .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                            PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f).build());
            session.setActive(true);
            n.setContentTitle(title).setContentText(artist).setSubText(eq)
                    .addAction(action(R.drawable.ic_previous, R.string.previous, "previous", 1))
                    .addAction(playing
                            ? action(R.drawable.ic_pause, R.string.pause, "pause", 2)
                            : action(R.drawable.ic_play, R.string.play, "toggle", 3))
                    .addAction(action(R.drawable.ic_next, R.string.next, "next", 4))
                    .addAction(action(R.drawable.ic_power, R.string.turn_off, "off", 5))
                    .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                            .setShowActionsInCompactView(0, 1, 2));
        } else {
            n.setContentTitle(eq).setContentText(getString(R.string.eq_detail))
                    .addAction(action(R.drawable.ic_power, R.string.turn_off, "off", 5));
        }
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTE, n.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(NOTE, n.build());
        }
        shown = state;
    }
}
