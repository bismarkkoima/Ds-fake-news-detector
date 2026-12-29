package java.util;

public class Calendar {
    public static final int YEAR = 1, MONTH = 2, DATE = 5, DAY_OF_MONTH = 5, DAY_OF_WEEK = 7, AM_PM = 9, HOUR = 10, HOUR_OF_DAY = 11, MINUTE = 12, SECOND = 13, MILLISECOND = 14;
    public static final int SUNDAY = 1, MONDAY = 2, TUESDAY = 3, WEDNESDAY = 4, THURSDAY = 5, FRIDAY = 6, SATURDAY = 7;
    public static final int JANUARY = 0, FEBRUARY = 1, MARCH = 2, APRIL = 3, MAY = 4, JUNE = 5, JULY = 6, AUGUST = 7, SEPTEMBER = 8, OCTOBER = 9, NOVEMBER = 10, DECEMBER = 11, AM = 0, PM = 1;
    private long time = System.currentTimeMillis();
    private TimeZone zone;
    protected Calendar() { zone = TimeZone.getDefault(); }
    public static Calendar getInstance() { return new Calendar(); }
    public static Calendar getInstance(TimeZone z) { Calendar c = new Calendar(); c.zone = z; return c; }
    public final Date getTime() { return new Date(time); }
    public final void setTime(Date d) { time = d.getTime(); }
    protected long getTimeInMillis() { return time; }
    protected void setTimeInMillis(long t) { time = t; }
    public TimeZone getTimeZone() { return zone; }
    public void setTimeZone(TimeZone z) { zone = z; }
    private static native int field(long local, int f);
    private static native long with(long local, int f, int v);
    public final int get(int f) { return field(time + zone.getRawOffset(), f); }
    public final void set(int f, int v) { time = with(time + zone.getRawOffset(), f, v) - zone.getRawOffset(); }
    public boolean before(Object o) { return time < ((Calendar) o).time; }
    public boolean after(Object o) { return time > ((Calendar) o).time; }
    public boolean equals(Object o) { return o instanceof Calendar && ((Calendar) o).time == time; }
}
