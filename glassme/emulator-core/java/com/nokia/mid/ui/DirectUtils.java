package com.nokia.mid.ui;

import javax.microedition.lcdui.*;

public class DirectUtils {
    public static DirectGraphics getDirectGraphics(Graphics g) { return new Direct(g); }
    public static Image createImage(byte[] d, int off, int len) {
        Image s = Image.createImage(d, off, len), i = Image.create(s.getWidth(), s.getHeight(), 0);
        i.getGraphics().drawImage(s, 0, 0, 0);
        return i;
    }
    public static Image createImage(int w, int h, int argb) { return Image.create(w, h, argb); }
}
