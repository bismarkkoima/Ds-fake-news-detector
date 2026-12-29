package javax.microedition.midlet;

import javax.microedition.lcdui.Host;

public abstract class MIDlet {
    protected MIDlet() { Host.midlet = this; }
    protected abstract void startApp() throws MIDletStateChangeException;
    protected abstract void pauseApp();
    protected abstract void destroyApp(boolean unconditional) throws MIDletStateChangeException;
    public final void notifyDestroyed() { Host.exit(); }
    public final void notifyPaused() { }
    public final void resumeRequest() { }
    public final String getAppProperty(String key) { return Host.property(key); }
    public final boolean platformRequest(String url) { return false; }
    public final int checkPermission(String p) { return 0; }

    /** Lifecycle entry used by the emulator: 0 start, 1 pause, 2 destroy. */
    public static final void lifecycle(MIDlet m, int what) throws MIDletStateChangeException {
        if (what == 0) m.startApp(); else if (what == 1) m.pauseApp(); else m.destroyApp(true);
    }
}
