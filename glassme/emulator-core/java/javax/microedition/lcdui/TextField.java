package javax.microedition.lcdui;

public class TextField extends Item {
    public static final int ANY = 0, EMAILADDR = 1, NUMERIC = 2, PHONENUMBER = 3, URL = 4, DECIMAL = 5, CONSTRAINT_MASK = 0xffff, PASSWORD = 0x10000, UNEDITABLE = 0x20000, SENSITIVE = 0x40000, NON_PREDICTIVE = 0x80000, INITIAL_CAPS_WORD = 0x100000, INITIAL_CAPS_SENTENCE = 0x200000;
    private final Editor e;
    public TextField(String l, String t, int m, int c) { label = l; e = new Editor(t, m, c); }
    public String getString() { return e.text; }
    public void setString(String t) { e.set(t); changed(); }
    public int size() { return e.text.length(); }
    public int getMaxSize() { return e.max; }
    public int setMaxSize(int m) { e.max = m; if (e.text.length() > m) e.text = e.text.substring(0, m); return m; }
    public int getConstraints() { return e.constraints; }
    public void setConstraints(int c) { e.constraints = c; }
    public void setInitialInputMode(String s) { }
    public int getCaretPosition() { return size(); }
    public void insert(String s, int at) { e.set(e.text.substring(0, at) + s + e.text.substring(at)); changed(); }
    public void delete(int at, int n) { e.set(e.text.substring(0, at) + e.text.substring(at + n)); changed(); }
    public int getChars(char[] c) { e.text.getChars(0, size(), c, 0); return size(); }
    public void setChars(char[] c, int off, int len) { setString(c == null ? "" : new String(c, off, len)); }
    boolean active() { return (e.constraints & UNEDITABLE) == 0; }
    int body(int w) { return Screen.LINE + 2; }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        g.setColor(0x16233D); g.fillRoundRect(3, y, w - 8, Screen.LINE, 6, 6);
        g.setColor(focus ? 0x2F7DF6 : 0x33415C); g.drawRoundRect(3, y, w - 8, Screen.LINE, 6, 6);
        String s = focus ? e.shown() : e.shown().substring(0, size());
        int x = Math.min(7, w - 12 - Screen.FONT.stringWidth(s));
        g.setColor(0xF2F7FF); g.setFont(Screen.FONT);
        g.drawString(s, x, y + 3, Graphics.TOP | Graphics.LEFT);
    }
    boolean key(int code) { if (!e.key(code, label)) return false; notifyStateChanged(); return true; }
}
