package javax.microedition.lcdui;

import java.util.Vector;

public abstract class Screen extends Displayable {
    static final Font FONT = Font.getFont(0, 0, Display.H > 200 ? Font.SIZE_MEDIUM : Font.SIZE_SMALL), BOLD = Font.getFont(0, Font.STYLE_BOLD, Font.SIZE_SMALL);
    static final int LINE = FONT.getHeight() + 6, BAR = BOLD.getHeight() + 5;
    int scroll;
    Screen() { }

    static void bar(Graphics g, String l, String r) {
        int y = Display.H - BAR;
        g.setClip(0, 0, Display.W, Display.H);
        g.setColor(0x16233D); g.fillRect(0, y, Display.W, BAR);
        g.setColor(0xF2F7FF); g.setFont(BOLD);
        g.drawString(l, 5, y + 2, Graphics.TOP | Graphics.LEFT);
        g.drawString(r, Display.W - 5, y + 2, Graphics.TOP | Graphics.RIGHT);
    }
    /** Word-wraps text to the given pixel width. */
    static Vector wrap(String s, Font f, int w) {
        Vector v = new Vector();
        if (s == null || s.length() == 0) return v;
        int start = 0, brk = -1;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\n') { v.addElement(s.substring(start, i)); start = i + 1; brk = -1; continue; }
            if (c == ' ') brk = i;
            if (i > start && f.stringWidth(s.substring(start, i + 1)) > w) {
                if (brk > start) { v.addElement(s.substring(start, brk)); start = brk + 1; }
                else { v.addElement(s.substring(start, i)); start = i; }
                brk = -1;
            }
        }
        v.addElement(s.substring(start));
        return v;
    }
    static int text(Graphics g, Vector lines, int x, int y, int color, Font f) {
        g.setColor(color); g.setFont(f);
        for (int i = 0; i < lines.size(); i++, y += f.getHeight() + 1) g.drawString((String) lines.elementAt(i), x, y, Graphics.TOP | Graphics.LEFT);
        return y;
    }
    int top() { return getTitle() == null ? 0 : BAR; }
    void paintAll(Graphics g) {
        g.setColor(0x0E1626); g.fillRect(0, 0, Display.W, Display.H);
        paintTitle(g);
        g.translate(0, top());
        g.setClip(0, 0, Display.W, getHeight());
        content(g, Display.W, getHeight());
        paintBar(new Graphics(g.image));
    }
    abstract void content(Graphics g, int w, int h);
    void pointer(int type, int x, int y) { }
}
