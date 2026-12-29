package javax.microedition.lcdui;

import java.util.Vector;

public abstract class Item {
    public static final int LAYOUT_DEFAULT = 0, LAYOUT_LEFT = 1, LAYOUT_RIGHT = 2, LAYOUT_CENTER = 3, LAYOUT_TOP = 16, LAYOUT_BOTTOM = 32, LAYOUT_VCENTER = 48, LAYOUT_NEWLINE_BEFORE = 256, LAYOUT_NEWLINE_AFTER = 512, LAYOUT_SHRINK = 1024, LAYOUT_EXPAND = 2048, LAYOUT_VSHRINK = 4096, LAYOUT_VEXPAND = 8192, LAYOUT_2 = 16384, PLAIN = 0, HYPERLINK = 1, BUTTON = 2;
    Form form;
    String label;
    final Vector commands = new Vector();
    ItemCommandListener listener;
    private int layout, pw = -1, ph = -1;
    Command def;
    Item() { }
    public String getLabel() { return label; }
    public void setLabel(String l) { label = l; changed(); }
    public int getLayout() { return layout; }
    public void setLayout(int l) { layout = l; }
    public int getMinimumWidth() { return 10; }
    public int getMinimumHeight() { return Screen.LINE; }
    public int getPreferredWidth() { return pw < 0 ? Display.W : pw; }
    public int getPreferredHeight() { return ph < 0 ? height(Display.W) : ph; }
    public void setPreferredSize(int w, int h) { pw = w; ph = h; }
    public void addCommand(Command c) { if (!commands.contains(c)) commands.addElement(c); }
    public void removeCommand(Command c) { commands.removeElement(c); if (def == c) def = null; }
    public void setDefaultCommand(Command c) { def = c; if (c != null) addCommand(c); }
    public void setItemCommandListener(ItemCommandListener l) { listener = l; }
    public void notifyStateChanged() { if (form != null && form.state != null) form.state.itemStateChanged(this); }

    void changed() { if (form != null) form.redraw(); }
    boolean active() { return commands.size() > 0; }
    int labelHeight(int w) { return Screen.wrap(label, Screen.BOLD, w - 8).size() * (Screen.BOLD.getHeight() + 1); }
    int height(int w) { return labelHeight(w) + body(w) + 5; }
    abstract int body(int w);
    abstract void paintBody(Graphics g, int y, int w, boolean focus);
    void paintItem(Graphics g, int y, int w, boolean focus) {
        if (label != null) Screen.text(g, Screen.wrap(label, Screen.BOLD, w - 8), 4, y, 0x8FB4F0, Screen.BOLD);
        paintBody(g, y + labelHeight(w), w, focus);
    }
    /** Returns true when the key was used, so that focus does not move. */
    boolean key(int code) {
        if (code != -5) return false;
        Command c = def != null ? def : commands.size() > 0 ? (Command) commands.elementAt(0) : null;
        if (c != null && listener != null) listener.commandAction(c, this);
        return c != null;
    }
}
