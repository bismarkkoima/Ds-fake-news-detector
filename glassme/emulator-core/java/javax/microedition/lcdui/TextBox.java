package javax.microedition.lcdui;

public class TextBox extends Screen {
    private final Editor e;
    public TextBox(String t, String s, int m, int c) { setTitle(t); e = new Editor(s, m, c); }
    public String getString() { return e.text; }
    public void setString(String t) { e.set(t); redraw(); }
    public int size() { return e.text.length(); }
    public int getMaxSize() { return e.max; }
    public int setMaxSize(int m) { e.max = m; if (e.text.length() > m) e.text = e.text.substring(0, m); return m; }
    public int getConstraints() { return e.constraints; }
    public void setConstraints(int c) { e.constraints = c; }
    public void setInitialInputMode(String s) { }
    public int getCaretPosition() { return size(); }
    public void insert(String s, int at) { e.set(e.text.substring(0, at) + s + e.text.substring(at)); redraw(); }
    public void delete(int at, int n) { e.set(e.text.substring(0, at) + e.text.substring(at + n)); redraw(); }
    public int getChars(char[] c) { e.text.getChars(0, size(), c, 0); return size(); }
    public void setChars(char[] c, int off, int len) { setString(c == null ? "" : new String(c, off, len)); }
    void content(Graphics g, int w, int h) {
        java.util.Vector v = wrap(e.shown(), FONT, w - 10);
        int all = v.size() * (FONT.getHeight() + 1);
        text(g, v, 5, 4 - Math.max(0, all + 8 - h), 0xF2F7FF, FONT);
    }
    void key(int type, int code) { if (type != Host.KEY_UP && (e.constraints & TextField.UNEDITABLE) == 0 && e.key(code, getTitle())) redraw(); }
    void pointer(int type, int x, int y) { if (type == Host.PTR_DOWN) key(Host.KEY_DOWN, -5); }
}
