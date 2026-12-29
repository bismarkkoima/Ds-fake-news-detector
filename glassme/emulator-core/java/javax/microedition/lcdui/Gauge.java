package javax.microedition.lcdui;

public class Gauge extends Item {
    public static final int INDEFINITE = -1, CONTINUOUS_IDLE = 0, INCREMENTAL_IDLE = 1, CONTINUOUS_RUNNING = 2, INCREMENTAL_UPDATING = 3;
    private final boolean interactive;
    private int max, value;
    public Gauge(String l, boolean i, int m, int v) { label = l; interactive = i; max = m; setValue(v); }
    public int getValue() { return value; }
    public void setValue(int v) { value = max < 0 ? v : Math.max(0, Math.min(max, v)); changed(); }
    public int getMaxValue() { return max; }
    public void setMaxValue(int m) { max = m; setValue(value); }
    public boolean isInteractive() { return interactive; }
    boolean active() { return interactive || super.active(); }
    int body(int w) { return 14; }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        g.setColor(focus ? 0xF2F7FF : 0x33415C); g.drawRoundRect(4, y, w - 10, 10, 6, 6);
        g.setColor(0x2F7DF6);
        g.fillRoundRect(6, y + 2, max <= 0 ? w - 13 : (w - 13) * value / max, 7, 4, 4);
    }
    boolean key(int code) {
        if (!interactive || code != -3 && code != -4) return super.key(code);
        int old = value;
        setValue(value + (code == -4 ? 1 : -1) * Math.max(1, max / 20));
        if (old != value) notifyStateChanged();
        return true;
    }
}
