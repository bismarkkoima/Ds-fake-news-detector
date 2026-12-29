import java.io.*;
import java.util.Random;
import javax.microedition.lcdui.*;
import javax.microedition.lcdui.game.GameCanvas;
import javax.microedition.media.*;
import javax.microedition.media.control.VolumeControl;
import javax.microedition.midlet.MIDlet;
import javax.microedition.rms.RecordStore;

/** Original side-scrolling shooter bundled with GlassME as a playable demo. */
public class StarHopper extends MIDlet {
    private Game game;

    protected void startApp() {
        if (game == null) {
            game = new Game(this);
            Display.getDisplay(this).setCurrent(game);
            new Thread(game).start();
        }
        game.setPaused(false);
    }

    protected void pauseApp() { if (game != null) game.setPaused(true); }

    protected void destroyApp(boolean unconditional) { if (game != null) game.stop(); }

    void quit() { destroyApp(true); notifyDestroyed(); }
}

class Game extends GameCanvas implements Runnable {
    private static final int TITLE = 0, PLAY = 1, OVER = 2;
    private static final int MAX = 24;
    private final StarHopper midlet;
    private final Random rnd = new Random();
    private volatile boolean running = true, paused;
    private int state = TITLE, w, h, tick, score, best, lives, cool, safe;
    private int px, py;
    private final int[] starX = new int[40], starY = new int[40];
    private final int[] rx = new int[MAX], ry = new int[MAX], rs = new int[MAX];
    private final int[] bx = new int[MAX], by = new int[MAX];
    private final int[] fx = new int[MAX], fy = new int[MAX], ft = new int[MAX];
    private Player music;

    Game(StarHopper m) {
        super(false);
        midlet = m;
        setFullScreenMode(true);
        w = getWidth();
        h = getHeight();
        for (int i = 0; i < starX.length; i++) { starX[i] = rnd(w); starY[i] = rnd(h); }
        best = loadBest();
        try {
            InputStream in = getClass().getResourceAsStream("/theme.mid");
            music = Manager.createPlayer(in, "audio/midi");
            music.setLoopCount(-1);
            music.realize();
            VolumeControl v = (VolumeControl) music.getControl("VolumeControl");
            if (v != null) v.setLevel(55);
        } catch (Exception e) { music = null; }
    }

    private int rnd(int n) { return (rnd.nextInt() & 0x7fffffff) % n; }

    protected void hideNotify() { if (state == PLAY) setPaused(true); }

    protected void showNotify() { if (paused) setPaused(false); }

    void setPaused(boolean p) { paused = p; if (state == PLAY) music(!p); }

    void stop() { running = false; if (music != null) music.close(); }

    private void music(boolean on) {
        if (music == null) return;
        try { if (on) music.start(); else music.stop(); } catch (MediaException e) { }
    }

    private void tone(int note, int ms) {
        try { Manager.playTone(note, ms, 60); } catch (MediaException e) { }
    }

    private void reset() {
        score = 0; lives = 3; cool = 0; safe = 30; tick = 0;
        px = w / 6; py = h / 2;
        for (int i = 0; i < MAX; i++) { rs[i] = 0; bx[i] = -1; ft[i] = 0; }
        state = PLAY;
        music(true);
    }

    protected void keyPressed(int key) {
        if (key == -7) { midlet.quit(); return; }
        if (key == -6 && state == PLAY) { setPaused(!paused); return; }
        if (state != PLAY && (key == -5 || key == KEY_NUM5 || key == -6)) reset();
    }

    public void run() {
        while (running) {
            long t = System.currentTimeMillis();
            if (!paused && state == PLAY) step();
            tick++;
            draw();
            flushGraphics();
            long left = 33 - (System.currentTimeMillis() - t);
            try { Thread.sleep(left > 1 ? left : 1); } catch (InterruptedException e) { }
        }
    }

    private void step() {
        int k = getKeyStates();
        int v = 3 + w / 120;
        if ((k & UP_PRESSED) != 0) py -= v;
        if ((k & DOWN_PRESSED) != 0) py += v;
        if ((k & LEFT_PRESSED) != 0) px -= v;
        if ((k & RIGHT_PRESSED) != 0) px += v;
        px = Math.max(8, Math.min(w - 12, px));
        py = Math.max(22, Math.min(h - 8, py));
        if (cool > 0) cool--;
        if (safe > 0) safe--;
        if ((k & FIRE_PRESSED) != 0 && cool == 0) {
            for (int i = 0; i < MAX; i++) if (bx[i] < 0) { bx[i] = px + 10; by[i] = py; break; }
            cool = 6;
        }
        for (int i = 0; i < MAX; i++) if (bx[i] >= 0 && (bx[i] += 8) > w) bx[i] = -1;
        int gap = Math.max(7, 22 - score / 150);
        if (tick % gap == 0) for (int i = 0; i < MAX; i++) if (rs[i] == 0) {
            rs[i] = 5 + rnd(8); rx[i] = w + 12; ry[i] = 24 + rnd(h - 36); break;
        }
        for (int i = 0; i < MAX; i++) {
            if (ft[i] > 0) ft[i]--;
            if (rs[i] == 0) continue;
            rx[i] -= 2 + (13 - rs[i]) / 3 + score / 400;
            if (rx[i] < -14) { rs[i] = 0; continue; }
            for (int j = 0; j < MAX; j++) if (bx[j] >= 0
                    && Math.abs(bx[j] - rx[i]) < rs[i] + 4 && Math.abs(by[j] - ry[i]) < rs[i] + 2) {
                boom(rx[i], ry[i]); bx[j] = -1; rs[i] = 0; score += 10; tone(76, 40); break;
            }
            if (rs[i] > 0 && safe == 0 && Math.abs(rx[i] - px) < rs[i] + 6 && Math.abs(ry[i] - py) < rs[i] + 4) {
                boom(px, py); rs[i] = 0; safe = 45; tone(45, 200);
                Display.getDisplay(midlet).vibrate(120);
                if (--lives == 0) gameOver();
            }
        }
    }

    private void boom(int x, int y) {
        for (int i = 0; i < MAX; i++) if (ft[i] == 0) { fx[i] = x; fy[i] = y; ft[i] = 8; return; }
    }

    private void gameOver() {
        state = OVER;
        music(false);
        if (score > best) { best = score; saveBest(best); }
    }

    private void draw() {
        Graphics g = getGraphics();
        g.setColor(0x070B1A);
        g.fillRect(0, 0, w, h);
        for (int i = 0; i < starX.length; i++) {
            int layer = i % 3 + 1;
            if (!paused) starX[i] -= layer;
            if (starX[i] < 0) { starX[i] = w; starY[i] = rnd(h); }
            g.setColor(layer == 3 ? 0xFFFFFF : layer == 2 ? 0x8FA6D8 : 0x44557F);
            g.fillRect(starX[i], starY[i], layer == 3 ? 2 : 1, 1);
        }
        g.setFont(Font.getFont(Font.FACE_SYSTEM, Font.STYLE_BOLD, Font.SIZE_SMALL));
        int mid = Graphics.HCENTER | Graphics.TOP;
        if (state == TITLE) {
            ship(g, w / 2 - 2, h / 3 + (tick / 8 % 2));
            g.setColor(0x6FB1FF);
            g.drawString("STAR HOPPER", w / 2, h / 2 - 8, mid);
            g.setColor(0xFFFFFF);
            if (tick / 15 % 2 == 0) g.drawString("Press OK", w / 2, h * 2 / 3, mid);
            g.setColor(0x8FA6D8);
            g.drawString("Best " + best, w / 2, h - 34, mid);
            return;
        }
        for (int i = 0; i < MAX; i++) {
            if (bx[i] >= 0) { g.setColor(0xFFE066); g.fillRect(bx[i], by[i] - 1, 6, 2); }
            if (rs[i] > 0) {
                int r = rs[i];
                g.setColor(0x6B5B53); g.fillArc(rx[i] - r, ry[i] - r, r * 2, r * 2, 0, 360);
                g.setColor(0x9C877B); g.fillArc(rx[i] - r + 1, ry[i] - r + 1, r, r, 0, 360);
            }
            if (ft[i] > 0) {
                int r = 14 - ft[i];
                g.setColor(ft[i] > 4 ? 0xFFD166 : 0xEF6C3B); g.drawArc(fx[i] - r, fy[i] - r, r * 2, r * 2, 0, 360);
            }
        }
        if (state == PLAY && safe / 3 % 2 == 0) ship(g, px, py);
        g.setColor(0xFFFFFF);
        g.drawString("" + score, 4, 3, Graphics.LEFT | Graphics.TOP);
        g.setColor(0xFF5C7A);
        for (int i = 0; i < lives; i++) g.fillRect(w - 10 - i * 10, 6, 7, 7);
        g.setColor(0xFFFFFF);
        if (state == OVER) {
            g.drawString("GAME OVER", w / 2, h / 2 - 16, mid);
            g.drawString("Best " + best, w / 2, h / 2 + 2, mid);
        } else if (paused) g.drawString("PAUSED", w / 2, h / 2 - 8, mid);
    }

    private void ship(Graphics g, int x, int y) {
        g.setColor(tick % 2 == 0 ? 0xFF9F43 : 0xFFD166);
        g.fillTriangle(x - 8, y - 2, x - 8, y + 2, x - 14, y);
        g.setColor(0x2F7DF6); g.fillTriangle(x - 8, y - 7, x - 8, y + 7, x + 4, y);
        g.setColor(0xE8F1FF); g.fillTriangle(x - 6, y - 3, x - 6, y + 3, x + 11, y);
    }

    private int loadBest() {
        try {
            RecordStore rs = RecordStore.openRecordStore("best", true);
            int v = 0;
            if (rs.getNumRecords() > 0) v = new DataInputStream(new ByteArrayInputStream(rs.getRecord(1))).readInt();
            rs.closeRecordStore();
            return v;
        } catch (Exception e) { return 0; }
    }

    private void saveBest(int v) {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            new DataOutputStream(out).writeInt(v);
            byte[] b = out.toByteArray();
            RecordStore rs = RecordStore.openRecordStore("best", true);
            if (rs.getNumRecords() > 0) rs.setRecord(1, b, 0, b.length); else rs.addRecord(b, 0, b.length);
            rs.closeRecordStore();
        } catch (Exception e) { }
    }
}
