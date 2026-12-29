package javax.microedition.lcdui;

public class StringItem extends Item {
    private String text;
    private final int mode;
    public StringItem(String l, String t) { this(l, t, PLAIN); }
    public StringItem(String l, String t, int m) { label = l; text = t; mode = m; }
    public String getText() { return text; }
    public void setText(String t) { text = t; changed(); }
    public int getAppearanceMode() { return mode; }
    public void setFont(Font f) { }
    public Font getFont() { return Screen.FONT; }
    int body(int w) { return Screen.wrap(text, Screen.FONT, w - 8).size() * (Screen.FONT.getHeight() + 1); }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        if (focus) { g.setColor(0x0B5ED7); g.fillRoundRect(1, y - 1, w - 4, body(w) + 3, 6, 6); }
        Screen.text(g, Screen.wrap(text, Screen.FONT, w - 8), 4, y, 0xF2F7FF, Screen.FONT);
    }
}
