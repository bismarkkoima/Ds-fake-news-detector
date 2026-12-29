package javax.microedition.lcdui;

import java.util.Vector;

/** Element storage and drawing shared by List and ChoiceGroup. */
class Options {
    final int type;
    final Vector text = new Vector(), images = new Vector(), on = new Vector();
    int cursor, fit;
    Options(int t) { type = t; }
    void check(int i) { if (i < 0 || i >= text.size()) throw new IndexOutOfBoundsException("" + i); }
    void insert(int i, String s, Image m) {
        if (s == null) throw new NullPointerException();
        if (i < 0 || i > text.size()) throw new IndexOutOfBoundsException("" + i);
        text.insertElementAt(s, i); images.insertElementAt(m, i);
        on.insertElementAt(text.size() == 1 && type != Choice.MULTIPLE ? Boolean.TRUE : Boolean.FALSE, i);
    }
    void delete(int i) {
        check(i);
        boolean was = is(i);
        text.removeElementAt(i); images.removeElementAt(i); on.removeElementAt(i);
        if (cursor >= text.size()) cursor = Math.max(0, text.size() - 1);
        if (was && type != Choice.MULTIPLE && text.size() > 0) select(Math.min(i, text.size() - 1), true);
    }
    void clear() { text.removeAllElements(); images.removeAllElements(); on.removeAllElements(); cursor = 0; }
    void set(int i, String s, Image m) { check(i); if (s == null) throw new NullPointerException(); text.setElementAt(s, i); images.setElementAt(m, i); }
    boolean is(int i) { check(i); return type == Choice.IMPLICIT ? i == cursor : on.elementAt(i) == Boolean.TRUE; }
    int selected() { if (type != Choice.MULTIPLE) for (int i = 0; i < text.size(); i++) if (is(i)) return i; return -1; }
    int flags(boolean[] f) {
        int n = 0;
        for (int i = 0; i < f.length; i++) { f[i] = i < text.size() && is(i); if (f[i]) n++; }
        return n;
    }
    void select(int i, boolean v) {
        check(i);
        if (type != Choice.MULTIPLE) {
            if (!v) return;
            for (int k = 0; k < on.size(); k++) on.setElementAt(Boolean.FALSE, k);
            if (type == Choice.IMPLICIT) cursor = i;
        }
        on.setElementAt(v ? Boolean.TRUE : Boolean.FALSE, i);
    }
    void select(boolean[] f) { for (int i = 0; i < text.size(); i++) if (type == Choice.MULTIPLE || f[i]) select(i, f[i]); }
    void toggle() { if (text.size() > 0) select(cursor, type != Choice.MULTIPLE || !is(cursor)); }
    int row(int i) { Image m = (Image) images.elementAt(i); return Math.max(Screen.LINE, m == null ? 0 : Math.min(m.getHeight(), 64) + 4); }
    int offset(int n) { int y = 0; for (int i = 0; i < n; i++) y += row(i); return y; }
    int at(int y) { int i = 0; while (i < text.size() && (y -= row(i)) >= 0) i++; return i; }
    void paint(Graphics g, int y, int w, boolean focus) {
        for (int i = 0; i < text.size(); i++) {
            int h = row(i), x = 6;
            if (y + h >= g.getClipY() && y <= g.getClipY() + g.getClipHeight()) {
                if (focus && i == cursor) { g.setColor(0x0B5ED7); g.fillRoundRect(2, y, w - 4, h - 1, 8, 8); }
                if (type != Choice.IMPLICIT) {
                    int c = y + h / 2 - 5;
                    g.setColor(0xF2F7FF);
                    if (type == Choice.MULTIPLE) { g.drawRect(x, c, 9, 9); if (is(i)) g.fillRect(x + 2, c + 2, 6, 6); }
                    else { g.drawArc(x, c, 10, 10, 0, 360); if (is(i)) g.fillArc(x + 3, c + 3, 5, 5, 0, 360); }
                    x += 16;
                }
                Image m = (Image) images.elementAt(i);
                if (m != null) { g.drawImage(m, x, y + h / 2, Graphics.LEFT | Graphics.VCENTER); x += m.getWidth() + 5; }
                g.setColor(0xF2F7FF); g.setFont(Screen.FONT);
                g.drawString((String) text.elementAt(i), x, y + (h - Screen.FONT.getHeight()) / 2, Graphics.LEFT | Graphics.TOP);
            }
            y += h;
        }
    }
}
