package javax.microedition.lcdui;

import java.io.*;

public class Image {
    private boolean mutable;
    private Image() { }
    private native void blank(int w, int h, int argb);
    private native void decode(byte[] d, int off, int len) throws IOException;
    private native void copy(Image s, int x, int y, int w, int h, int t);
    private native void rgb(int[] d, int w, int h, boolean alpha);
    private native void read(int[] d, int off, int scan, int x, int y, int w, int h);
    public native int getWidth();
    public native int getHeight();
    public boolean isMutable() { return mutable; }
    /** Used by Nokia DirectUtils. */
    public static Image create(int w, int h, int argb) {
        if (w <= 0 || h <= 0) throw new IllegalArgumentException();
        Image i = new Image();
        i.mutable = true;
        i.blank(w, h, argb);
        return i;
    }
    public static Image createImage(int w, int h) { return create(w, h, 0xffffffff); }
    public static Image createImage(Image s) { return s.mutable ? createImage(s, 0, 0, s.getWidth(), s.getHeight(), 0) : s; }
    public static Image createImage(Image s, int x, int y, int w, int h, int t) {
        if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > s.getWidth() || y + h > s.getHeight() || t < 0 || t > 7) throw new IllegalArgumentException();
        Image i = new Image();
        i.copy(s, x, y, w, h, t);
        return i;
    }
    public static Image createImage(byte[] d, int off, int len) {
        if (off < 0 || len < 0 || off + len > d.length) throw new ArrayIndexOutOfBoundsException();
        Image i = new Image();
        try { i.decode(d, off, len); } catch (IOException e) { throw new IllegalArgumentException(e.getMessage()); }
        return i;
    }
    public static Image createImage(String name) throws IOException {
        InputStream in = name.getClass().getResourceAsStream(name.startsWith("/") ? name : "/" + name);
        if (in == null) throw new IOException("Image not found: " + name);
        return createImage(in);
    }
    public static Image createImage(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[1024];
        for (int n; (n = in.read(b, 0, b.length)) > 0; ) o.write(b, 0, n);
        Image i = new Image();
        b = o.toByteArray();
        i.decode(b, 0, b.length);
        return i;
    }
    public static Image createRGBImage(int[] d, int w, int h, boolean alpha) {
        if (w <= 0 || h <= 0) throw new IllegalArgumentException();
        if (d.length < w * h) throw new ArrayIndexOutOfBoundsException();
        Image i = new Image();
        i.rgb(d, w, h, alpha);
        return i;
    }
    public Graphics getGraphics() { if (!mutable) throw new IllegalStateException(); return new Graphics(this); }
    public void getRGB(int[] d, int off, int scan, int x, int y, int w, int h) {
        if (w <= 0 || h <= 0) return;
        if (x < 0 || y < 0 || x + w > getWidth() || y + h > getHeight()) throw new IllegalArgumentException();
        int last = off + (h - 1) * scan;
        if (Math.min(off, last) < 0 || Math.max(off, last) + w > d.length) throw new ArrayIndexOutOfBoundsException();
        read(d, off, scan, x, y, w, h);
    }
}
