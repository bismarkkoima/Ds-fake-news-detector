package com.samsung.util;

import java.io.*;
import javax.microedition.media.*;

public class AudioClip {
    public static final int TYPE_MMF = 1, TYPE_MP3 = 2, TYPE_MIDI = 3;
    private PlayerImpl p;
    public AudioClip(int type, byte[] d, int off, int len) { byte[] b = new byte[len]; System.arraycopy(d, off, b, 0, len); p = new PlayerImpl(b, ""); }
    public AudioClip(int type, String name) throws IOException {
        InputStream in = name.getClass().getResourceAsStream(name);
        if (in == null) throw new IOException(name);
        byte[] b = new byte[in.available()];
        in.read(b);
        p = new PlayerImpl(b, "");
    }
    public static boolean isSupported() { return true; }
    public void play(int loop, int vol) { p.stop(); p.setMediaTime(0); p.setLoopCount(loop == 0 ? -1 : loop); p.setLevel(vol * 20); p.start(); }
    public void stop() { p.stop(); }
    public void pause() { p.stop(); }
    public void resume() { p.start(); }
}
