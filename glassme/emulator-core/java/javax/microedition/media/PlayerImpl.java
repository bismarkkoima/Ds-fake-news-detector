package javax.microedition.media;

import java.util.Vector;
import javax.microedition.media.control.*;

public class PlayerImpl implements Player, VolumeControl, ToneControl, TimeBase {
    private static final Vector live = new Vector();
    private int id, state = UNREALIZED, loops = 1, level = 100;
    private boolean mute;
    private final String type;
    private Vector listeners = new Vector();

    /** Host players are identified by id; audio itself is rendered outside the VM. */
    private static native int load(byte[] d, String type);
    private static native void play(int id, int loops);
    private static native void halt(int id);
    private static native void free(int id);
    private static native void volume(int id, int level);
    private static native long time(int id);
    private static native long seek(int id, long us);
    static native void tone(int note, int ms, int vol);

    public PlayerImpl(byte[] d, String t) { type = t; id = load(d, t); live.addElement(this); }
    public static void ended(int id) {
        for (int i = 0; i < live.size(); i++) {
            PlayerImpl p = (PlayerImpl) live.elementAt(i);
            if (p.id == id && p.state == STARTED) { p.state = PREFETCHED; p.fire(PlayerListener.END_OF_MEDIA, new Long(p.getMediaTime())); return; }
        }
    }
    private void fire(String e, Object d) { for (int i = 0; i < listeners.size(); i++) ((PlayerListener) listeners.elementAt(i)).playerUpdate(this, e, d); }
    private void open() { if (state == CLOSED) throw new IllegalStateException("Player is closed"); }
    public void realize() { open(); if (state < REALIZED) state = REALIZED; }
    public void prefetch() { open(); if (state < PREFETCHED) state = PREFETCHED; }
    public void start() { open(); if (state == STARTED) return; state = STARTED; play(id, loops); fire(PlayerListener.STARTED, new Long(getMediaTime())); }
    public void stop() { open(); if (state != STARTED) return; state = PREFETCHED; halt(id); fire(PlayerListener.STOPPED, new Long(getMediaTime())); }
    public void deallocate() { open(); if (state == STARTED) stop(); if (state > REALIZED) state = REALIZED; }
    public void close() { if (state == CLOSED) return; free(id); state = CLOSED; live.removeElement(this); fire(PlayerListener.CLOSED, null); }
    public void setTimeBase(TimeBase t) { }
    public TimeBase getTimeBase() { return this; }
    public long getTime() { return System.currentTimeMillis() * 1000; }
    public long setMediaTime(long t) { open(); return seek(id, Math.max(0L, t)); }
    public long getMediaTime() { return state == CLOSED ? TIME_UNKNOWN : time(id); }
    public int getState() { return state; }
    public long getDuration() { return TIME_UNKNOWN; }
    public String getContentType() { return type; }
    public void setLoopCount(int n) { if (n == 0) throw new IllegalArgumentException(); if (state == STARTED) throw new IllegalStateException(); loops = n; }
    public void addPlayerListener(PlayerListener l) { if (l != null && !listeners.contains(l)) listeners.addElement(l); }
    public void removePlayerListener(PlayerListener l) { listeners.removeElement(l); }
    public Control[] getControls() { return new Control[] { this }; }
    public Control getControl(String t) { return t.endsWith("VolumeControl") || t.endsWith("ToneControl") && type.indexOf("tone") >= 0 ? this : null; }
    public int setLevel(int l) { level = Math.max(0, Math.min(100, l)); volume(id, mute ? 0 : level); fire(PlayerListener.VOLUME_CHANGED, this); return level; }
    public int getLevel() { return level; }
    public void setMute(boolean m) { mute = m; volume(id, m ? 0 : level); }
    public boolean isMuted() { return mute; }
    public void setSequence(byte[] s) { free(id); id = load(s, "audio/x-tone-seq"); volume(id, mute ? 0 : level); }
}
