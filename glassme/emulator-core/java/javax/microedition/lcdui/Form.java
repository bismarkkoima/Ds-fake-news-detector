package javax.microedition.lcdui;

import java.util.Vector;

public class Form extends Screen {
    private final Vector items = new Vector();
    private int focus = -1;
    ItemStateListener state;
    public Form(String t) { setTitle(t); }
    public Form(String t, Item[] v) { this(t); if (v != null) for (int i = 0; i < v.length; i++) append(v[i]); }
    private Item own(Item i) { if (i.form != null) throw new IllegalStateException(); i.form = this; return i; }
    public int append(Item i) { items.addElement(own(i)); redraw(); return items.size() - 1; }
    public int append(String s) { return append(new StringItem(null, s)); }
    public int append(Image i) { return append(new ImageItem(null, i, 0, null)); }
    public void insert(int at, Item i) { items.insertElementAt(own(i), at); redraw(); }
    public void delete(int at) { get(at).form = null; items.removeElementAt(at); focus = -1; redraw(); }
    public void deleteAll() { for (int i = 0; i < items.size(); i++) get(i).form = null; items.removeAllElements(); focus = -1; scroll = 0; redraw(); }
    public void set(int at, Item i) { get(at).form = null; items.setElementAt(own(i), at); redraw(); }
    public Item get(int i) { return (Item) items.elementAt(i); }
    public int size() { return items.size(); }
    public void setItemStateListener(ItemStateListener l) { state = l; }

    void focus(Item i) { focus = items.indexOf(i); }
    private int offset(int n) { int y = 4; for (int i = 0; i < n; i++) y += get(i).height(Display.W); return y; }
    private int find(int from, int step) { for (int i = from; i >= 0 && i < size(); i += step) if (get(i).active()) return i; return -1; }
    void content(Graphics g, int w, int h) {
        if (focus < 0) focus = find(0, 1);
        int y = 4 - scroll;
        for (int i = 0; i < size(); i++) { Item t = get(i); t.paintItem(g, y, w, i == focus); y += t.height(w); }
        int all = y + scroll;
        if (all > h) { g.setColor(0x6F86AD); g.fillRect(w - 2, h * scroll / all, 2, Math.max(6, h * h / all)); }
    }
    void key(int type, int code) {
        if (type == Host.KEY_UP) return;
        if (focus >= 0 && focus < size() && get(focus).key(code)) { redraw(); return; }
        int step = code == -1 ? -1 : code == -2 ? 1 : 0, h = getHeight();
        if (step == 0) return;
        int next = find(focus + step, step), max = Math.max(0, offset(size()) - h);
        if (next >= 0) {
            int y = offset(next), k = get(next).height(Display.W);
            // Move focus only once the target is within one step of the view, so long text can be read.
            if (y < scroll + h + h / 2 && y + k > scroll - h / 2) {
                focus = next;
                if (y < scroll) scroll = Math.max(0, y - 4);
                if (y + k > scroll + h) scroll = Math.min(y, y + k - h);
                redraw();
                return;
            }
        }
        scroll = Math.max(0, Math.min(max, scroll + step * h / 2));
        redraw();
    }
    void pointer(int type, int x, int y) {
        if (type != Host.PTR_DOWN) return;
        y += scroll - top();
        for (int i = 0; i < size(); i++) {
            int o = offset(i);
            if (y >= o && y < o + get(i).height(Display.W) && get(i).active()) {
                focus = i;
                if (get(i) instanceof ChoiceGroup) ((ChoiceGroup) get(i)).tap(y - o, Display.W);
                get(i).key(-5);
                redraw();
                return;
            }
        }
    }
}
