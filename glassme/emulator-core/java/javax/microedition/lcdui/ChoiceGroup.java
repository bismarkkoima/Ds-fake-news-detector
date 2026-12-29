package javax.microedition.lcdui;

public class ChoiceGroup extends Item implements Choice {
    private final Options o;
    public ChoiceGroup(String l, int type) {
        if (type != EXCLUSIVE && type != MULTIPLE && type != POPUP) throw new IllegalArgumentException();
        label = l; o = new Options(type);
    }
    public ChoiceGroup(String l, int type, String[] s, Image[] m) { this(l, type); for (int i = 0; i < s.length; i++) append(s[i], m == null ? null : m[i]); }
    public int size() { return o.text.size(); }
    public String getString(int i) { o.check(i); return (String) o.text.elementAt(i); }
    public Image getImage(int i) { o.check(i); return (Image) o.images.elementAt(i); }
    public int append(String s, Image i) { o.insert(size(), s, i); changed(); return size() - 1; }
    public void insert(int at, String s, Image i) { o.insert(at, s, i); changed(); }
    public void delete(int i) { o.delete(i); changed(); }
    public void deleteAll() { o.clear(); changed(); }
    public void set(int at, String s, Image i) { o.set(at, s, i); changed(); }
    public boolean isSelected(int i) { return o.is(i); }
    public int getSelectedIndex() { return o.selected(); }
    public int getSelectedFlags(boolean[] f) { return o.flags(f); }
    public void setSelectedIndex(int i, boolean v) { o.select(i, v); changed(); }
    public void setSelectedFlags(boolean[] f) { o.select(f); changed(); }
    public void setFitPolicy(int p) { o.fit = p; }
    public int getFitPolicy() { return o.fit; }
    public void setFont(int i, Font f) { }
    public Font getFont(int i) { return Screen.FONT; }
    boolean active() { return size() > 0; }
    int body(int w) { return o.offset(size()); }
    void paintBody(Graphics g, int y, int w, boolean focus) { o.paint(g, y, w, focus); }
    void tap(int y, int w) { int i = o.at(y - labelHeight(w)); if (i >= 0 && i < size()) o.cursor = i; }
    boolean key(int code) {
        if (code == -1 && o.cursor > 0) { o.cursor--; return true; }
        if (code == -2 && o.cursor < size() - 1) { o.cursor++; return true; }
        if (code == -5) { o.toggle(); notifyStateChanged(); return true; }
        return false;
    }
}
