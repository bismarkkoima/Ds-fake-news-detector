package javax.microedition.lcdui;

public class Graphics {
    public static final int HCENTER = 1, VCENTER = 2, LEFT = 4, RIGHT = 8, TOP = 16, BOTTOM = 32, BASELINE = 64, SOLID = 0, DOTTED = 1;
    // Slot order is shared with gfx.js
    Image image;
    private int color = 0xff000000, tx, ty, cx, cy, cw, ch, stroke;
    private Font font = Font.getDefaultFont();

    Graphics(Image i) { image = i; cw = i.getWidth(); ch = i.getHeight(); }
    public void translate(int x, int y) { tx += x; ty += y; }
    public int getTranslateX() { return tx; }
    public int getTranslateY() { return ty; }
    public int getColor() { return color & 0xffffff; }
    public int getRedComponent() { return color >> 16 & 255; }
    public int getGreenComponent() { return color >> 8 & 255; }
    public int getBlueComponent() { return color & 255; }
    public int getGrayScale() { return (getRedComponent() * 77 + getGreenComponent() * 151 + getBlueComponent() * 28) >> 8; }
    public int getDisplayColor(int c) { return c & 0xffffff; }
    public void setColor(int c) { color = c | 0xff000000; }
    public void setColor(int r, int g, int b) {
        if (((r | g | b) & ~255) != 0) throw new IllegalArgumentException();
        color = 0xff000000 | r << 16 | g << 8 | b;
    }
    public void setGrayScale(int v) { setColor(v, v, v); }
    public Font getFont() { return font; }
    public void setFont(Font f) { font = f == null ? Font.getDefaultFont() : f; }
    public void setStrokeStyle(int s) { stroke = s; }
    public int getStrokeStyle() { return stroke; }
    public int getClipX() { return cx - tx; }
    public int getClipY() { return cy - ty; }
    public int getClipWidth() { return cw; }
    public int getClipHeight() { return ch; }
    public void setClip(int x, int y, int w, int h) { cx = x + tx; cy = y + ty; cw = Math.max(0, w); ch = Math.max(0, h); }
    public void clipRect(int x, int y, int w, int h) {
        x += tx; y += ty;
        int x1 = Math.min(cx + cw, x + Math.max(0, w)), y1 = Math.min(cy + ch, y + Math.max(0, h));
        cx = Math.max(cx, x); cy = Math.max(cy, y);
        cw = Math.max(0, x1 - cx); ch = Math.max(0, y1 - cy);
    }
    public native void drawLine(int x0, int y0, int x1, int y1);
    public native void fillRect(int x, int y, int w, int h);
    public native void drawRect(int x, int y, int w, int h);
    public native void drawRoundRect(int x, int y, int w, int h, int aw, int ah);
    public native void fillRoundRect(int x, int y, int w, int h, int aw, int ah);
    public native void drawArc(int x, int y, int w, int h, int a, int s);
    public native void fillArc(int x, int y, int w, int h, int a, int s);
    public native void fillTriangle(int x0, int y0, int x1, int y1, int x2, int y2);
    private native void text(String s, int x, int y);
    private native void region(Image i, int sx, int sy, int w, int h, int t, int x, int y);
    private native void rgb(int[] d, int off, int scan, int x, int y, int w, int h, boolean alpha);

    private static int ax(int x, int w, int a) { return (a & HCENTER) != 0 ? x - w / 2 : (a & RIGHT) != 0 ? x - w : x; }
    private static int ay(int y, int h, int a) { return (a & VCENTER) != 0 ? y - h / 2 : (a & BOTTOM) != 0 ? y - h : y; }
    public void drawString(String s, int x, int y, int a) {
        if ((a & BASELINE) != 0) y -= font.getBaselinePosition();
        text(s, (a & (HCENTER | RIGHT)) == 0 ? x : ax(x, font.stringWidth(s), a), ay(y, font.getHeight(), a));
    }
    public void drawSubstring(String s, int off, int len, int x, int y, int a) { drawString(s.substring(off, off + len), x, y, a); }
    public void drawChar(char c, int x, int y, int a) { drawString(String.valueOf(c), x, y, a); }
    public void drawChars(char[] c, int off, int len, int x, int y, int a) { drawString(new String(c, off, len), x, y, a); }
    public void drawImage(Image i, int x, int y, int a) {
        int w = i.getWidth(), h = i.getHeight();
        region(i, 0, 0, w, h, 0, ax(x, w, a), ay(y, h, a));
    }
    public void drawRegion(Image i, int sx, int sy, int w, int h, int t, int x, int y, int a) {
        if (t < 0 || t > 7 || sx < 0 || sy < 0 || w < 0 || h < 0 || sx + w > i.getWidth() || sy + h > i.getHeight()) throw new IllegalArgumentException();
        boolean swap = t >= 4;
        region(i, sx, sy, w, h, t, ax(x, swap ? h : w, a), ay(y, swap ? w : h, a));
    }
    public void drawRGB(int[] d, int off, int scan, int x, int y, int w, int h, boolean alpha) {
        if (w <= 0 || h <= 0) return;
        int last = off + (h - 1) * scan;
        if (Math.min(off, last) < 0 || Math.max(off, last) + w > d.length) throw new ArrayIndexOutOfBoundsException();
        rgb(d, off, scan, x, y, w, h, alpha);
    }
    public void copyArea(int sx, int sy, int w, int h, int x, int y, int a) { region(image, sx + tx, sy + ty, w, h, 0, ax(x, w, a), ay(y, h, a)); }
}
