package java.util;

public class Date {
    private long time;
    public Date() { time = System.currentTimeMillis(); }
    public Date(long t) { time = t; }
    public long getTime() { return time; }
    public void setTime(long t) { time = t; }
    public boolean equals(Object o) { return o instanceof Date && ((Date) o).time == time; }
    public int hashCode() { return (int) (time ^ time >>> 32); }
    public String toString() { return format(time); }
    private static native String format(long t);
}
