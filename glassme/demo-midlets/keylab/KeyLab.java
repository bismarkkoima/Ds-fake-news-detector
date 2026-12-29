import com.nokia.mid.ui.DirectGraphics;
import com.nokia.mid.ui.DirectUtils;
import com.nokia.mid.ui.FullCanvas;
import java.io.*;
import java.util.Vector;
import javax.microedition.lcdui.*;
import javax.microedition.media.*;
import javax.microedition.midlet.MIDlet;
import javax.microedition.rms.RecordStore;

/**
 * Diagnostic MIDlet: shows held keys, pointer position, and frame rate, and plays audio.
 * 1 = tone, 2 = MIDI, 3 = WAV, 0 = add 1 to the RMS counter, # = Nokia Sound API.
 */
public class KeyLab extends MIDlet {
    private Lab lab;

    protected void startApp() {
        if (lab == null) {
            lab = new Lab(this);
            new Thread(lab).start();
        }
        Display.getDisplay(this).setCurrent(lab);
    }
    protected void pauseApp() { System.out.println("LAB pauseApp"); }
    protected void destroyApp(boolean u) { lab.on = false; }
}

class Lab extends FullCanvas implements Runnable {
    volatile boolean on = true;
    private final KeyLab midlet;
    private final Vector held = new Vector();
    private int px = -1, py = -1, saves, frames, fps, spin;
    private long mark = System.currentTimeMillis();
    private String last = "-";

    Lab(KeyLab m) { midlet = m; saves = bump(0); }

    public void run() {
        while (on) {
            spin = (spin + 6) % 360;
            repaint();
            serviceRepaints();
            frames++;
            long now = System.currentTimeMillis();
            if (now - mark >= 1000) { fps = frames; frames = 0; mark = now; }
            try { Thread.sleep(10); } catch (InterruptedException e) { }
        }
    }

    protected void keyPressed(int k) {
        Integer key = new Integer(k);
        if (!held.contains(key)) held.addElement(key);
        System.out.println("LAB held=" + held);
        try {
            if (k == KEY_NUM1) { Manager.playTone(72, 300, 90); last = "tone"; }
            if (k == KEY_NUM2) play("/theme.mid", "audio/midi");
            if (k == KEY_NUM3) play("/blip.wav", "audio/x-wav");
            if (k == KEY_POUND) { new com.nokia.mid.sound.Sound(880, 300L).play(1); last = "nokia"; }
        } catch (Throwable e) { last = "" + e; }
        if (k == KEY_NUM0) saves = bump(1);
    }

    protected void keyReleased(int k) {
        held.removeElement(new Integer(k));
        System.out.println("LAB held=" + held);
    }

    protected void pointerPressed(int x, int y) { px = x; py = y; System.out.println("LAB ptr=" + x + "," + y); }
    protected void pointerDragged(int x, int y) { px = x; py = y; }
    protected void pointerReleased(int x, int y) { px = -1; }

    private void play(String res, String type) throws Exception {
        Player p = Manager.createPlayer(getClass().getResourceAsStream(res), type);
        p.start();
        last = type;
    }

    protected void paint(Graphics g) {
        int w = getWidth(), h = getHeight();
        g.setColor(0x0A1020); g.fillRect(0, 0, w, h);
        DirectGraphics d = DirectUtils.getDirectGraphics(g);
        d.setARGBColor(0x660B5ED7);
        g.fillArc(w / 2 - 40, h / 2 - 40, 80, 80, spin, 120);
        g.setFont(Font.getFont(Font.FACE_SYSTEM, Font.STYLE_PLAIN, Font.SIZE_SMALL));
        String[] s = { "KEY LAB " + w + "x" + h, "FPS " + fps, "Held " + held,
            "Ptr " + (px < 0 ? "-" : px + "," + py), "Audio " + last, "RMS " + saves,
            "1 tone 2 midi 3 wav", "0 save  # nokia" };
        int lh = g.getFont().getHeight() + 1;
        for (int i = 0; i < s.length; i++) {
            g.setColor(i == 0 ? 0x6FB1FF : i > 5 ? 0x8FA6D8 : 0xFFFFFF);
            g.drawString(s[i], 4, 4 + i * lh, Graphics.TOP | Graphics.LEFT);
        }
        if (px >= 0) { g.setColor(0xFFD166); g.drawArc(px - 6, py - 6, 12, 12, 0, 360); }
    }

    /** Add n to a persistent counter and return it. */
    private int bump(int n) {
        try {
            RecordStore rs = RecordStore.openRecordStore("lab", true);
            int v = n;
            if (rs.getNumRecords() > 0) v += Integer.parseInt(new String(rs.getRecord(1)));
            byte[] b = ("" + v).getBytes();
            if (rs.getNumRecords() > 0) rs.setRecord(1, b, 0, b.length); else rs.addRecord(b, 0, b.length);
            rs.closeRecordStore();
            System.out.println("LAB rms=" + v);
            return v;
        } catch (Exception e) { last = "" + e; return -1; }
    }
}
