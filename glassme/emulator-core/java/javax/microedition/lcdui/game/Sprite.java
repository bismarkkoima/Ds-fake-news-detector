package javax.microedition.lcdui.game;

import javax.microedition.lcdui.*;

public class Sprite extends Layer {
    public static final int TRANS_NONE = 0, TRANS_ROT90 = 5, TRANS_ROT180 = 3, TRANS_ROT270 = 6, TRANS_MIRROR = 2, TRANS_MIRROR_ROT90 = 7, TRANS_MIRROR_ROT180 = 1, TRANS_MIRROR_ROT270 = 4;
    private Image image;
    private int fw, fh, per, frames, at, t, rx, ry;
    private int[] seq;
    private int cx, cy, cw, ch;
    public Sprite(Image i) { this(i, i.getWidth(), i.getHeight()); }
    public Sprite(Image i, int w, int h) { init(i, w, h); reset(); cw = w; ch = h; size(); }
    public Sprite(Sprite s) {
        image = s.image; fw = s.fw; fh = s.fh; per = s.per; frames = s.frames; at = s.at; t = s.t; rx = s.rx; ry = s.ry;
        setFrameSequence(s.seq); at = s.at;
        cx = s.cx; cy = s.cy; cw = s.cw; ch = s.ch; x = s.x; y = s.y; width = s.width; height = s.height; visible = s.visible;
    }
    private void init(Image i, int w, int h) {
        if (w < 1 || h < 1 || i.getWidth() % w != 0 || i.getHeight() % h != 0) throw new IllegalArgumentException();
        image = i; fw = w; fh = h; per = i.getWidth() / w; frames = per * (i.getHeight() / h);
    }
    private void reset() { at = 0; seq = new int[frames]; for (int i = 0; i < frames; i++) seq[i] = i; }
    private void size() { width = t >= 4 ? fh : fw; height = t >= 4 ? fw : fh; }
    /** Maps a rectangle of the untransformed frame through the current transform. */
    private int[] map(int px, int py, int w, int h) {
        int a = px, b = py, R = fw - px - w, B = fh - py - h;
        switch (t) {
            case 1: return new int[] { a, B, w, h };
            case 2: return new int[] { R, b, w, h };
            case 3: return new int[] { R, B, w, h };
            case 4: return new int[] { b, a, h, w };
            case 5: return new int[] { B, a, h, w };
            case 6: return new int[] { b, R, h, w };
            case 7: return new int[] { B, R, h, w };
        }
        return new int[] { a, b, w, h };
    }
    private int[] ref() { return map(rx, ry, 1, 1); }
    public void setImage(Image i, int w, int h) {
        int old = frames, ox = getRefPixelX(), oy = getRefPixelY();
        boolean resized = w != fw || h != fh;
        init(i, w, h);
        if (frames < old) reset();
        if (resized) { cx = cy = 0; cw = w; ch = h; }
        size();
        setRefPixelPosition(ox, oy);
    }
    public void defineReferencePixel(int a, int b) { rx = a; ry = b; }
    public void setRefPixelPosition(int a, int b) { int[] r = ref(); x = a - r[0]; y = b - r[1]; }
    public int getRefPixelX() { return x + ref()[0]; }
    public int getRefPixelY() { return y + ref()[1]; }
    public void setTransform(int n) {
        if (n < 0 || n > 7) throw new IllegalArgumentException();
        int a = getRefPixelX(), b = getRefPixelY();
        t = n; size(); setRefPixelPosition(a, b);
    }
    public void setFrame(int i) { if (i < 0 || i >= seq.length) throw new IndexOutOfBoundsException(); at = i; }
    public final int getFrame() { return at; }
    public int getRawFrameCount() { return frames; }
    public int getFrameSequenceLength() { return seq.length; }
    public void nextFrame() { at = (at + 1) % seq.length; }
    public void prevFrame() { at = (at + seq.length - 1) % seq.length; }
    public void setFrameSequence(int[] s) {
        if (s == null) { reset(); return; }
        if (s.length == 0) throw new IllegalArgumentException();
        for (int i = 0; i < s.length; i++) if (s[i] < 0 || s[i] >= frames) throw new ArrayIndexOutOfBoundsException();
        seq = new int[s.length];
        System.arraycopy(s, 0, seq, 0, s.length);
        at = 0;
    }
    public void defineCollisionRectangle(int a, int b, int w, int h) { if (w < 0 || h < 0) throw new IllegalArgumentException(); cx = a; cy = b; cw = w; ch = h; }
    public final void paint(Graphics g) {
        if (visible) g.drawRegion(image, seq[at] % per * fw, seq[at] / per * fh, fw, fh, t, x, y, 0);
    }
    private int[] bounds() { int[] r = map(cx, cy, cw, ch); r[0] += x; r[1] += y; return r; }
    /** Overlap of a and b as { x, y, w, h }, or null. */
    private static int[] overlap(int[] a, int bx, int by, int bw, int bh) {
        int l = Math.max(a[0], bx), u = Math.max(a[1], by), r = Math.min(a[0] + a[2], bx + bw), d = Math.min(a[1] + a[3], by + bh);
        return l < r && u < d ? new int[] { l, u, r - l, d - u } : null;
    }
    /** Renders the current frame's pixels under rectangle r. */
    private int[] pixels(int[] r) {
        Image b = Image.create(r[2], r[3], 0);
        Graphics g = b.getGraphics();
        g.drawRegion(image, seq[at] % per * fw, seq[at] / per * fh, fw, fh, t, x - r[0], y - r[1], 0);
        return read(b, r);
    }
    private static int[] read(Image b, int[] r) { int[] p = new int[r[2] * r[3]]; b.getRGB(p, 0, r[2], 0, 0, r[2], r[3]); return p; }
    private static boolean hit(int[] a, int[] b) { for (int i = 0; i < a.length; i++) if ((a[i] & b[i]) >>> 24 != 0 && a[i] >>> 24 != 0 && b[i] >>> 24 != 0) return true; return false; }
    public final boolean collidesWith(Sprite s, boolean pixel) {
        if (!visible || !s.visible) return false;
        int[] b = s.bounds(), r = overlap(bounds(), b[0], b[1], b[2], b[3]);
        return r != null && (!pixel || hit(pixels(r), s.pixels(r)));
    }
    public final boolean collidesWith(Image i, int ix, int iy, boolean pixel) {
        if (!visible) return false;
        int[] r = overlap(bounds(), ix, iy, i.getWidth(), i.getHeight());
        if (r == null || !pixel) return r != null;
        Image b = Image.create(r[2], r[3], 0);
        b.getGraphics().drawImage(i, ix - r[0], iy - r[1], 0);
        return hit(pixels(r), read(b, r));
    }
    public final boolean collidesWith(TiledLayer l, boolean pixel) {
        if (!visible || !l.visible) return false;
        int[] r = overlap(bounds(), l.x, l.y, l.width, l.height);
        if (r == null) return false;
        if (!pixel) {
            for (int j = (r[1] - l.y) / l.th; j <= (r[1] + r[3] - 1 - l.y) / l.th; j++)
                for (int i = (r[0] - l.x) / l.tw; i <= (r[0] + r[2] - 1 - l.x) / l.tw; i++) if (l.tile(i, j) != 0) return true;
            return false;
        }
        Image b = Image.create(r[2], r[3], 0);
        Graphics g = b.getGraphics();
        g.translate(-r[0], -r[1]);
        l.paint(g);
        return hit(pixels(r), read(b, r));
    }
}
