package com.nokia.mid.sound;

import javax.microedition.media.*;

public class Sound implements PlayerListener {
    public static final int FORMAT_TONE = 1, FORMAT_WAV = 5, SOUND_PLAYING = 0, SOUND_STOPPED = 1, SOUND_UNINITIALIZED = 3;
    private PlayerImpl player;
    private int gain = 255, state = SOUND_UNINITIALIZED;
    private SoundListener listener;
    public Sound(byte[] d, int type) { init(d, type); }
    public Sound(int freq, long ms) { init(freq, ms); }
    public static int getConcurrentSoundCount(int type) { return 1; }
    public static int[] getSupportedFormats() { return new int[] { FORMAT_TONE, FORMAT_WAV }; }
    private void open(byte[] d, String type) {
        if (player != null) player.close();
        player = new PlayerImpl(d, type);
        player.addPlayerListener(this);
        state = SOUND_STOPPED;
        setGain(gain);
    }
    public void init(byte[] d, int type) {
        if (type != FORMAT_TONE && type != FORMAT_WAV) throw new IllegalArgumentException();
        open(d, type == FORMAT_TONE ? "audio/x-nokia-ott" : "");
    }
    public void init(int freq, long ms) {
        int n = (int) ms;
        open(new byte[] { (byte) (freq >> 8), (byte) freq, (byte) (n >> 24), (byte) (n >> 16), (byte) (n >> 8), (byte) n }, "audio/x-nokia-beep");
    }
    public void play(int loops) {
        if (loops < 0) throw new IllegalArgumentException();
        player.stop();
        player.setMediaTime(0);
        player.setLoopCount(loops == 0 ? -1 : loops);
        player.start();
        set(SOUND_PLAYING);
    }
    public void resume() { if (state == SOUND_STOPPED) { player.start(); set(SOUND_PLAYING); } }
    public void stop() { if (state == SOUND_PLAYING) { player.stop(); set(SOUND_STOPPED); } }
    public void release() { if (player != null) { player.close(); player = null; } state = SOUND_UNINITIALIZED; }
    public int getGain() { return gain; }
    public void setGain(int g) { gain = Math.max(0, Math.min(255, g)); if (player != null) player.setLevel(gain * 100 / 255); }
    public int getState() { return state; }
    public void setSoundListener(SoundListener l) { listener = l; }
    private void set(int s) { state = s; if (listener != null) listener.soundStateChanged(this, s); }
    public void playerUpdate(Player p, String e, Object d) { if (e == END_OF_MEDIA) set(SOUND_STOPPED); }
}
