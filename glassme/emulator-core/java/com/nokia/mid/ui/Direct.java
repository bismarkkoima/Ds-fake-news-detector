package com.nokia.mid.ui;

import javax.microedition.lcdui.*;

class Direct implements DirectGraphics {
    private final Graphics g;
    Direct(Graphics x) { g = x; }
    private static native int color(Graphics g);
    private static native void color(Graphics g, int argb);
    private static native void poly(Graphics g, int[] x, int xo, int[] y, int yo, int n);
    /** Reads w*h pixels under (x, y) as ARGB. */
    private static native void grab(Graphics g, int[] d, int x, int y, int w, int h);

    public void setARGBColor(int c) { color(g, c); }
    public int getAlphaComponent() { return color(g) >>> 24; }
    public int getNativePixelFormat() { return TYPE_USHORT_4444_ARGB; }
    /** Nokia manipulation (flip, then counter-clockwise rotation) to a MIDP transform. */
    private static int transform(int m) {
        boolean flip = (m & FLIP_HORIZONTAL) != 0;
        int rot = (m & 0x1fff) / 90 & 3;
        if ((m & FLIP_VERTICAL) != 0) { flip = !flip; rot = rot + 2 & 3; }
        return flip ? new int[] { 2, 4, 1, 7 }[rot] : new int[] { 0, 6, 3, 5 }[rot];
    }
    public void drawImage(Image i, int x, int y, int a, int m) { g.drawRegion(i, 0, 0, i.getWidth(), i.getHeight(), transform(m), x, y, a); }
    public void drawTriangle(int a, int b, int c, int d, int e, int f, int argb) { drawPolygon(new int[] { a, c, e }, 0, new int[] { b, d, f }, 0, 3, argb); }
    public void fillTriangle(int a, int b, int c, int d, int e, int f, int argb) { fillPolygon(new int[] { a, c, e }, 0, new int[] { b, d, f }, 0, 3, argb); }
    public void drawPolygon(int[] x, int xo, int[] y, int yo, int n, int argb) {
        int old = color(g);
        color(g, argb);
        for (int i = 0; i < n; i++) g.drawLine(x[xo + i], y[yo + i], x[xo + (i + 1) % n], y[yo + (i + 1) % n]);
        color(g, old);
    }
    public void fillPolygon(int[] x, int xo, int[] y, int yo, int n, int argb) { int old = color(g); color(g, argb); poly(g, x, xo, y, yo, n); color(g, old); }

    static int argb(int v, int f) {
        switch (f) {
            case TYPE_USHORT_4444_ARGB: return (v >> 12 & 15) * 17 << 24 | (v >> 8 & 15) * 17 << 16 | (v >> 4 & 15) * 17 << 8 | (v & 15) * 17;
            case TYPE_USHORT_444_RGB: return 0xff000000 | (v >> 8 & 15) * 17 << 16 | (v >> 4 & 15) * 17 << 8 | (v & 15) * 17;
            case TYPE_USHORT_1555_ARGB: return ((v & 0x8000) != 0 ? 0xff000000 : 0) | (v >> 10 & 31) * 255 / 31 << 16 | (v >> 5 & 31) * 255 / 31 << 8 | (v & 31) * 255 / 31;
            case TYPE_USHORT_555_RGB: return 0xff000000 | (v >> 10 & 31) * 255 / 31 << 16 | (v >> 5 & 31) * 255 / 31 << 8 | (v & 31) * 255 / 31;
            case TYPE_USHORT_565_RGB: return 0xff000000 | (v >> 11 & 31) * 255 / 31 << 16 | (v >> 5 & 63) * 255 / 63 << 8 | (v & 31) * 255 / 31;
            case TYPE_BYTE_332_RGB: return 0xff000000 | (v >> 5 & 7) * 255 / 7 << 16 | (v >> 2 & 7) * 255 / 7 << 8 | (v & 3) * 85;
            case TYPE_BYTE_8_GRAY: return 0xff000000 | (v & 255) * 0x10101;
            case TYPE_INT_888_RGB: return 0xff000000 | v;
            case TYPE_INT_8888_ARGB: return v;
        }
        throw new IllegalArgumentException("Pixel format " + f);
    }
    static int pack(int c, int f) {
        int a = c >>> 24, r = c >> 16 & 255, n = c >> 8 & 255, b = c & 255;
        switch (f) {
            case TYPE_USHORT_4444_ARGB: return a >> 4 << 12 | r >> 4 << 8 | n >> 4 << 4 | b >> 4;
            case TYPE_USHORT_444_RGB: return r >> 4 << 8 | n >> 4 << 4 | b >> 4;
            case TYPE_USHORT_1555_ARGB: return a >> 7 << 15 | r >> 3 << 10 | n >> 3 << 5 | b >> 3;
            case TYPE_USHORT_555_RGB: return r >> 3 << 10 | n >> 3 << 5 | b >> 3;
            case TYPE_USHORT_565_RGB: return r >> 3 << 11 | n >> 2 << 5 | b >> 3;
            case TYPE_BYTE_332_RGB: return r >> 5 << 5 | n >> 5 << 2 | b >> 6;
            case TYPE_BYTE_8_GRAY: return (r * 77 + n * 151 + b * 28) >> 8;
            case TYPE_INT_888_RGB: return c & 0xffffff;
            case TYPE_INT_8888_ARGB: return c;
        }
        throw new IllegalArgumentException("Pixel format " + f);
    }
    private void blit(int[] d, int x, int y, int w, int h, int m) {
        if (m == 0) g.drawRGB(d, 0, w, x, y, w, h, true);
        else g.drawRegion(Image.createRGBImage(d, w, h, true), 0, 0, w, h, transform(m), x, y, 0);
    }
    public void drawPixels(int[] p, boolean alpha, int off, int scan, int x, int y, int w, int h, int m, int f) {
        if (w <= 0 || h <= 0) return;
        int[] d = new int[w * h];
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++) d[k++] = argb(p[off + j * scan + i], f) | (alpha ? 0 : 0xff000000);
        blit(d, x, y, w, h, m);
    }
    public void drawPixels(short[] p, boolean alpha, int off, int scan, int x, int y, int w, int h, int m, int f) {
        if (w <= 0 || h <= 0) return;
        int[] d = new int[w * h];
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++) d[k++] = argb(p[off + j * scan + i], f) | (alpha ? 0 : 0xff000000);
        blit(d, x, y, w, h, m);
    }
    private static int bit(byte[] p, int off, int scan, int i, int j, boolean vertical) {
        return vertical ? p[(off / scan + j) / 8 * scan + off % scan + i] >> ((off / scan + j) % 8) & 1 : p[(off + j * scan + i) / 8] >> (7 - (off + j * scan + i) % 8) & 1;
    }
    public void drawPixels(byte[] p, byte[] mask, int off, int scan, int x, int y, int w, int h, int m, int f) {
        if (w <= 0 || h <= 0) return;
        int[] d = new int[w * h];
        boolean mono = f == TYPE_BYTE_1_GRAY || f == TYPE_BYTE_1_GRAY_VERTICAL, vert = f == TYPE_BYTE_1_GRAY_VERTICAL;
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++, k++) {
            if (!mono) { d[k] = argb(p[off + j * scan + i], f); continue; }
            d[k] = bit(p, off, scan, i, j, vert) != 0 ? 0xff000000 : 0xffffffff;
            if (mask != null && bit(mask, off, scan, i, j, vert) == 0) d[k] = 0;
        }
        blit(d, x, y, w, h, m);
    }
    public void getPixels(int[] p, int off, int scan, int x, int y, int w, int h, int f) {
        int[] d = new int[w * h];
        grab(g, d, x, y, w, h);
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++) p[off + j * scan + i] = pack(d[k++], f);
    }
    public void getPixels(short[] p, int off, int scan, int x, int y, int w, int h, int f) {
        int[] d = new int[w * h];
        grab(g, d, x, y, w, h);
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++) p[off + j * scan + i] = (short) pack(d[k++], f);
    }
    public void getPixels(byte[] p, byte[] mask, int off, int scan, int x, int y, int w, int h, int f) {
        int[] d = new int[w * h];
        grab(g, d, x, y, w, h);
        for (int j = 0, k = 0; j < h; j++) for (int i = 0; i < w; i++) p[off + j * scan + i] = (byte) pack(d[k++], f);
    }
}
