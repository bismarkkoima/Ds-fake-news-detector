package javax.microedition.lcdui;

import java.util.Vector;
import javax.microedition.midlet.MIDlet;

public class Display {
    public static final int LIST_ELEMENT = 1, CHOICE_GROUP_ELEMENT = 2, ALERT = 3;
    public static final int COLOR_BACKGROUND = 0, COLOR_FOREGROUND = 1, COLOR_HIGHLIGHTED_BACKGROUND = 2, COLOR_HIGHLIGHTED_FOREGROUND = 3, COLOR_BORDER = 4, COLOR_HIGHLIGHTED_BORDER = 5;
    private static final Display it = new Display();
    static final int W = Host.width(), H = Host.height();
    static final Image screen = Image.createImage(W, H);
    static final Vector serial = new Vector();
    static Displayable current;
    static List menu;
    private static boolean pending;

    private Display() { }
    public static Display getDisplay(MIDlet m) { if (m == null) throw new NullPointerException(); return it; }
    public Displayable getCurrent() { return current; }
    public boolean isColor() { return true; }
    public int numColors() { return 1 << 24; }
    public int numAlphaLevels() { return 256; }
    public int getColor(int k) { return k == 0 ? 0x0E1626 : k == 2 ? 0x0B5ED7 : k == 4 ? 0x33415C : 0xF2F7FF; }
    public int getBorderStyle(boolean h) { return Graphics.SOLID; }
    public int getBestImageWidth(int t) { return 16; }
    public int getBestImageHeight(int t) { return 16; }
    public boolean vibrate(int ms) { Host.vibrate(ms); return true; }
    public boolean flashBacklight(int ms) { return true; }
    public void setCurrentItem(Item i) { if (i.form != null) { i.form.focus(i); setCurrent(i.form); } }
    public void setCurrent(Alert a, Displayable next) { if (next == null) throw new NullPointerException(); a.next = next; show(a); }
    public void setCurrent(Displayable d) {
        if (d == null) return;
        if (d instanceof Alert) ((Alert) d).next = current instanceof Alert ? ((Alert) current).next : current;
        show(d);
    }
    static void show(Displayable d) {
        Displayable old = current;
        menu = null;
        if (old != d) {
            current = d;
            if (old instanceof Canvas) ((Canvas) old).hideNotify();
            if (d instanceof Canvas) ((Canvas) d).showNotify();
            if (d instanceof Alert) ((Alert) d).shown();
        }
        dirty();
    }
    public void callSerially(Runnable r) {
        synchronized (serial) { serial.addElement(r); }
        Host.post(Host.SERIAL);
    }

    static void dirty() {
        synchronized (serial) { if (pending) return; pending = true; }
        Host.post(Host.PAINT);
    }
    static void paintNow() {
        synchronized (serial) { if (!pending) return; pending = false; }
        synchronized (screen) {
            Displayable d = current;
            if (d == null) return;
            d.paintAll(new Graphics(screen));
            finish();
        }
    }
    /** Draws the command menu, if open, and shows the frame. */
    static void finish() {
        List m = menu;
        if (m != null) {
            int h = Math.min(H * 3 / 4, m.size() * Screen.LINE + Screen.LINE * 2 + 8);
            Graphics g = new Graphics(screen);
            g.translate(0, H - h);
            g.setClip(0, 0, W, h);
            m.paintBox(g, W, h);
        }
        Host.present(screen);
    }

    static void key(Displayable d, int type, int code) {
        if (menu != null) {
            if (type == Host.KEY_UP) return;
            if (code == -7) menu = null;
            else if (code == -5 || code == -6 || code == Canvas.KEY_NUM5) {
                int i = menu.getSelectedIndex();
                menu = null;
                dirty();
                d.fire((Command) d.menuCommands().elementAt(i));
                return;
            } else menu.key(type, code);
            dirty();
            return;
        }
        if (type == Host.KEY_DOWN && (code == -6 || code == -7) && d.soft(code == -6)) return;
        d.key(type, code);
    }
    static void pointer(Displayable d, int type, int x, int y) {
        if (menu != null) {
            if (type != Host.PTR_DOWN) return;
            int h = Math.min(H * 3 / 4, menu.size() * Screen.LINE + Screen.LINE * 2 + 8);
            if (y < H - h) key(d, Host.KEY_DOWN, -7);
            else if (y > H - Screen.BAR) key(d, Host.KEY_DOWN, x < W / 2 ? -6 : -7);
            else if (menu.hit(y - (H - h), h)) key(d, Host.KEY_DOWN, -5);
            return;
        }
        if (d.hasBar() && y >= H - Screen.BAR) { if (type == Host.PTR_DOWN) key(d, Host.KEY_DOWN, x < W / 2 ? -6 : -7); return; }
        d.pointer(type, x, y);
    }
}
