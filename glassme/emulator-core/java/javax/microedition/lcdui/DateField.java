package javax.microedition.lcdui;

import java.util.*;

public class DateField extends Item {
    public static final int DATE = 1, TIME = 2, DATE_TIME = 3;
    private Date date;
    private int mode;
    public DateField(String l, int m) { this(l, m, null); }
    public DateField(String l, int m, TimeZone z) { label = l; mode = m; }
    public Date getDate() { return date; }
    public void setDate(Date d) { date = d; changed(); }
    public int getInputMode() { return mode; }
    public void setInputMode(int m) { mode = m; }
    boolean active() { return true; }
    int body(int w) { return Screen.LINE; }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        if (focus) { g.setColor(0x0B5ED7); g.fillRoundRect(1, y, w - 4, Screen.LINE, 6, 6); }
        g.setColor(0xF2F7FF); g.setFont(Screen.FONT);
        g.drawString(date == null ? "-" : date.toString(), 4, y + 3, Graphics.TOP | Graphics.LEFT);
    }
    boolean key(int code) {
        if (code != -3 && code != -4) return false;
        long t = date == null ? System.currentTimeMillis() : date.getTime();
        date = new Date(t + (code == -4 ? 1 : -1) * (mode == TIME ? 60000L : 86400000L));
        notifyStateChanged();
        return true;
    }
}
