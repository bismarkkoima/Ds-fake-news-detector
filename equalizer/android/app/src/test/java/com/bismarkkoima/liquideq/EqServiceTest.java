package com.bismarkkoima.liquideq;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.app.Notification;
import android.content.Intent;
import android.media.audiofx.AudioEffect;
import android.os.Looper;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.android.controller.ServiceController;
import org.robolectric.annotation.Config;

import java.time.Duration;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {28, 34}, shadows = FiveBandEqualizer.class)
public class EqServiceTest {
    private final Application app = RuntimeEnvironment.getApplication();
    private ServiceController<EqService> controller;

    private static String sound(boolean on) {
        return "{\"on\":" + on + ",\"edges\":[100,1000,20000],\"gains\":[6,0,-3],\"left\":-4,\"right\":-4,\"virtualizer\":500,\"label\":\"Rock\"}";
    }

    @Before
    public void start() {
        EqService.sound(app, sound(true));
        Intent asked = shadowOf(app).getNextStartedService();
        assertNotNull("switching on must ask for the service", asked);
        controller = Robolectric.buildService(EqService.class, asked).create().startCommand(0, 1);
        settle();
    }

    @After
    public void stop() {
        EqService.playing(app, false, "", "");
        controller.destroy();
        EqService.players.clear();
    }

    private static void settle() {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(100));
    }

    private Notification note() {
        return shadowOf(controller.get()).getLastForegroundNotification();
    }

    @Test
    public void swipingTheAppAwayKeepsItRunning() {
        EqService.playing(app, true, "Song", "Band");
        settle();
        ActivityController<MainActivity> screen = Robolectric.buildActivity(MainActivity.class).setup();
        screen.pause().stop().destroy();
        controller.get().onTaskRemoved(new Intent());
        settle();
        assertFalse(shadowOf(controller.get()).isStoppedBySelf());
        assertEquals("Song", note().extras.getString(Notification.EXTRA_TITLE));
        assertEquals(4, note().actions.length);
    }

    @Test
    public void equalizesAllSoundFromTheStart() {
        assertTrue(controller.get().effects.containsKey(0));
        // 100 Hz edge +6, 1 kHz edge 0, 20 kHz edge -3, as five bands in millibels.
        org.junit.Assert.assertArrayEquals(new short[]{600, 0, 0, -300, -300}, FiveBandEqualizer.LEVELS);
        assertEquals("Equalizer on: Rock", note().extras.getString(Notification.EXTRA_TITLE));
    }

    @Test
    public void everyMethodAttachesOrExplains() {
        for (String m : EqService.METHODS) {
            EqService.method(app, m);
            settle();
            assertEquals(m, m.startsWith("all"), controller.get().effects.containsKey(0));
            assertEquals(m, m.startsWith("player"), EqService.status.contains("No music player"));
        }
    }

    @Test
    public void playersMethodFollowsPlayers() {
        EqService.method(app, "player-classic");
        settle();
        assertTrue(controller.get().effects.isEmpty());
        app.sendBroadcast(new Intent(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION).putExtra(AudioEffect.EXTRA_AUDIO_SESSION, 42));
        settle();
        assertTrue(controller.get().effects.containsKey(42));
        // Robolectric always reports that another app has control, so only the other message is checked.
        assertFalse(EqService.status.contains("No music player"));
        app.sendBroadcast(new Intent(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION).putExtra(AudioEffect.EXTRA_AUDIO_SESSION, 42));
        settle();
        assertTrue(controller.get().effects.isEmpty());
    }

    @Test
    public void openingFromAPlayersEqualizerButtonAttachesToThatPlayer() {
        Intent fromPlayer = new Intent(AudioEffect.ACTION_DISPLAY_AUDIO_EFFECT_CONTROL_PANEL).putExtra(AudioEffect.EXTRA_AUDIO_SESSION, 77);
        Robolectric.buildActivity(MainActivity.class, fromPlayer).setup();
        settle();
        assertTrue(controller.get().effects.containsKey(77));
    }

    @Test
    public void aNewSongMovesTheEffectToTheBusyOutput() {
        Effect before = controller.get().effects.get(0);
        controller.get().playback.onPlaybackConfigChanged(new java.util.ArrayList<>());
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1));
        Effect after = controller.get().effects.get(0);
        assertNotNull(after);
        org.junit.Assert.assertNotSame(before, after);
    }

    @Test
    public void theTestEndsBackOnTheUsersSound() {
        EqService.test(app, "all-precise");
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(8));
        assertTrue(controller.get().effects.containsKey(0));
        assertEquals("all-precise", EqService.method(app));
        assertFalse(controller.get().testing());
    }

    @Test
    public void turningOffFromTheNotificationStopsAndIsRemembered() {
        Intent off = new Intent(app, EqService.class).setAction("com.bismarkkoima.liquideq.off");
        controller.get().onStartCommand(off, 0, 2);
        settle();
        assertTrue(shadowOf(controller.get()).isStoppedBySelf());
        assertFalse(Sound.parse(EqService.prefs(app).getString("sound", null)).on);
        // Straight back on must start a new service, not talk to the one that is closing.
        EqService.sound(app, sound(true));
        assertNotNull(shadowOf(app).getNextStartedService());
    }

    @Test
    public void damagedSettingsAreIgnored() {
        assertNull(Sound.parse("{\"on\":true}"));
        assertNull(Sound.parse(null));
        EqService.sound(app, "nonsense");
        assertTrue(Sound.parse(EqService.prefs(app).getString("sound", null)).on);
    }
}
