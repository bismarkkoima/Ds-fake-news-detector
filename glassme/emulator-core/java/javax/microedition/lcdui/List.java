package javax.microedition.lcdui;

public class List extends Screen implements Choice {
    public static final Command SELECT_COMMAND = new Command("", Command.SCREEN, 0);
    private final Options o;
    private Command select = SELECT_COMMAND;
    public List(String t, int type) {
        if (type < 1 || type > 3) throw new IllegalArgumentException();
        o = new Options(type); setTitle(t);
    }
    public List(String t, int type, String[] s, Image[] m) { this(t, type); for (int i = 0; i < s.length; i++) append(s[i], m == null ? null : m[i]); }
    public int size() { return o.text.size(); }
    public String getString(int i) { o.check(i); return (String) o.text.elementAt(i); }
    public Image getImage(int i) { o.check(i); return (Image) o.images.elementAt(i); }
    public int append(String s, Image i) { o.insert(size(), s, i); redraw(); return size() - 1; }
    public void insert(int at, String s, Image i) { o.insert(at, s, i); redraw(); }
    public void delete(int i) { o.delete(i); redraw(); }
    public void deleteAll() { o.clear(); redraw(); }
    public void set(int at, String s, Image i) { o.set(at, s, i); redraw(); }
    public boolean isSelected(int i) { return o.is(i); }
    public int getSelectedIndex() { return o.selected(); }
    public int getSelectedFlags(boolean[] f) { return o.flags(f); }
    public void setSelectedIndex(int i, boolean v) { o.select(i, v); redraw(); }
    public void setSelectedFlags(boolean[] f) { o.select(f); redraw(); }
    public void setFitPolicy(int p) { o.fit = p; }
    public int getFitPolicy() { return o.fit; }
    public void setFont(int i, Font f) { }
    public Font getFont(int i) { return FONT; }
    public void setSelectCommand(Command c) { select = c; }
    public void removeCommand(Command c) { if (c == select) select = null; super.removeCommand(c); }

    String leftHint() { return o.type == IMPLICIT && select != null ? "Select" : "Mark"; }
    boolean soft(boolean left) {
        if (super.soft(left)) return true;
        if (left) key(Host.KEY_DOWN, -5);
        return true;
    }
    void content(Graphics g, int w, int h) { body(g, w, h); }
    private void body(Graphics g, int w, int h) {
        int y = o.offset(o.cursor), r = size() > 0 ? o.row(o.cursor) : 0;
        if (y < scroll) scroll = y;
        if (y + r > scroll + h) scroll = y + r - h;
        o.paint(g, 2 - scroll, w, true);
        int all = o.offset(size());
        if (all > h) { g.setColor(0x6F86AD); g.fillRect(w - 2, h * scroll / all, 2, Math.max(6, h * h / all)); }
    }
    /** Draws this list as the pop-up command menu. */
    void paintBox(Graphics g, int w, int h) {
        g.setColor(0x16233D); g.fillRect(0, 0, w, h);
        g.setColor(0x0B5ED7); g.fillRect(0, 0, w, 2);
        g.translate(0, 6);
        g.clipRect(0, 0, w, h - BAR - 6);
        body(g, w, h - BAR - 6);
        bar(new Graphics(g.image), "Select", "Back");
    }
    boolean hit(int y, int h) { int i = o.at(y - 8 + scroll); if (i >= size()) return false; o.cursor = i; return true; }
    void key(int type, int code) {
        if (type == Host.KEY_UP || size() == 0) return;
        if (code == -1 || code == Canvas.KEY_NUM2) o.cursor = (o.cursor + size() - 1) % size();
        else if (code == -2 || code == Canvas.KEY_NUM8) o.cursor = (o.cursor + 1) % size();
        else if (code == -5 || code == Canvas.KEY_NUM5) {
            if (o.type != IMPLICIT) o.toggle(); else if (select != null && this != Display.menu) fire(select);
        }
        redraw();
    }
    void pointer(int type, int x, int y) { if (type == Host.PTR_DOWN && hit(y - top() + 6, 0)) key(type = Host.KEY_DOWN, -5); }
}
