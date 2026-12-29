package javax.microedition.lcdui;

public class Alert extends Screen {
    public static final int FOREVER = -2;
    public static final Command DISMISS_COMMAND = new Command("OK", Command.OK, 0);
    private String text;
    private Image image;
    private AlertType type;
    private Gauge gauge;
    private int timeout = 2500;
    Displayable next;
    public Alert(String t) { this(t, null, null, null); }
    public Alert(String t, String s, Image i, AlertType y) { setTitle(t); text = s; image = i; type = y; }
    public int getDefaultTimeout() { return 2500; }
    public int getTimeout() { return commands.size() > 1 ? FOREVER : timeout; }
    public void setTimeout(int t) { if (t <= 0 && t != FOREVER) throw new IllegalArgumentException(); timeout = t; }
    public AlertType getType() { return type; }
    public void setType(AlertType t) { type = t; }
    public String getString() { return text; }
    public void setString(String s) { text = s; redraw(); }
    public Image getImage() { return image; }
    public void setImage(Image i) { image = i; redraw(); }
    public Gauge getIndicator() { return gauge; }
    public void setIndicator(Gauge g) { gauge = g; redraw(); }

    void shown() {
        if (type != null) type.playSound(null);
        final int ms = getTimeout();
        if (ms > 0) new Thread() {
            public void run() {
                try { Thread.sleep(ms); } catch (InterruptedException e) { }
                if (Display.current == Alert.this) done(DISMISS_COMMAND);
            }
        }.start();
    }
    private void done(Command c) { if (listener != null) listener.commandAction(c, this); else if (next != null) Display.show(next); }
    void fire(Command c) { done(c); }
    String leftHint() { return "OK"; }
    boolean soft(boolean left) { if (!super.soft(left)) done(DISMISS_COMMAND); return true; }
    void content(Graphics g, int w, int h) {
        int y = 8 - scroll;
        if (image != null) { g.drawImage(image, w / 2, y, Graphics.TOP | Graphics.HCENTER); y += image.getHeight() + 6; }
        y = text(g, wrap(text, FONT, w - 12), 6, y, 0xF2F7FF, FONT);
        if (gauge != null) gauge.paintItem(g, y + 4, w, false);
    }
    void key(int type, int code) {
        if (type == Host.KEY_UP) return;
        if (code == -5) soft(true);
        int max = Math.max(0, wrap(text, FONT, Display.W - 12).size() * (FONT.getHeight() + 1) + 16 - getHeight());
        if (code == -1 || code == -2) { scroll = Math.max(0, Math.min(max, scroll + (code == -2 ? LINE : -LINE))); redraw(); }
    }
}
