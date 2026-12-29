package javax.microedition.lcdui;

import java.util.Vector;
import javax.microedition.midlet.MIDlet;

/** Bridge between the Java class library and the emulator: natives, start-up, and the UI event loop. */
public final class Host implements Runnable {
    public static final int KEY_DOWN = 0, KEY_UP = 1, KEY_REPEAT = 2, PTR_DOWN = 3, PTR_UP = 4, PTR_DRAG = 5,
        PAINT = 6, SERIAL = 7, PAUSE = 8, RESUME = 9, MEDIA_END = 10;
    public static MIDlet midlet;
    private static boolean paused;
    private Host() { }

    static native int next(int[] ev);
    static native void post(int type);
    static native void present(Image screen);
    public static native int width();
    public static native int height();
    static native void vibrate(int ms);
    static native String edit(String title, String text, int max, int constraints);
    public static native String property(String key);
    public static native int keyStates();
    public static native void exit();

    /** Runs the MIDlet's startApp on its own thread. */
    static void main(String cls) throws Exception {
        midlet = (MIDlet) Class.forName(cls).newInstance();
        MIDlet.lifecycle(midlet, 0);
    }
    public static void vibra(int ms) { vibrate(ms); }

    public static void suppress(Canvas c) { c.suppress = true; }
    /** GameCanvas.flushGraphics: shows the off-screen buffer without calling paint(). */
    public static void flush(Canvas c, Image buffer) {
        if (Display.current != c) return;
        synchronized (Display.screen) { c.show(buffer); Display.finish(); }
    }

    public void run() { loop(); }

    static void loop() {
        int[] e = new int[3];
        while (true) {
            int type = next(e);
            try { dispatch(type, e[0], e[1]); }
            catch (Throwable t) { System.err.print("Uncaught in event handler: "); t.printStackTrace(); }
        }
    }

    private static void dispatch(int type, int a, int b) throws Exception {
        Displayable d = Display.current;
        switch (type) {
            case KEY_DOWN: case KEY_UP: case KEY_REPEAT: if (d != null) Display.key(d, type, a); break;
            case PTR_DOWN: case PTR_UP: case PTR_DRAG: if (d != null) Display.pointer(d, type, a, b); break;
            case PAINT: Display.paintNow(); break;
            case SERIAL: {
                Runnable r = null;
                synchronized (Display.serial) {
                    if (Display.serial.size() > 0) { r = (Runnable) Display.serial.elementAt(0); Display.serial.removeElementAt(0); }
                }
                if (r != null) r.run();
                break;
            }
            // Like Nokia Series 40, interruptions hide the canvas but do not call pauseApp/startApp:
            // many games restart themselves when startApp runs twice.
            case PAUSE: if (!paused) { paused = true; if (d instanceof Canvas) ((Canvas) d).hideNotify(); } break;
            case RESUME:
                if (paused) { paused = false; if (d instanceof Canvas) ((Canvas) d).showNotify(); Display.dirty(); }
                break;
            case MEDIA_END: javax.microedition.media.PlayerImpl.ended(a); break;
        }
    }
}
