package java.util;

public abstract class TimeZone {
    static class Zone extends TimeZone {
        final String id; final int off;
        Zone(String i, int o) { id = i; off = o; }
        public int getOffset(int era, int y, int m, int d, int dow, int ms) { return off; }
        public int getRawOffset() { return off; }
        public boolean useDaylightTime() { return false; }
        public String getID() { return id; }
    }
    public abstract int getOffset(int era, int y, int m, int d, int dow, int ms);
    public abstract int getRawOffset();
    public abstract boolean useDaylightTime();
    public String getID() { return null; }
    private static native int local();
    public static TimeZone getDefault() { return new Zone("LOCAL", local()); }
    public static TimeZone getTimeZone(String id) {
        if (id.startsWith("GMT") && id.length() > 4) try {
            int c = id.indexOf(':');
            int h = Integer.parseInt(id.substring(4, c < 0 ? id.length() : c)), m = c < 0 ? 0 : Integer.parseInt(id.substring(c + 1));
            return new Zone(id, (h * 60 + m) * (id.charAt(3) == '-' ? -60000 : 60000));
        } catch (NumberFormatException e) { }
        return new Zone("GMT", 0);
    }
    public static String[] getAvailableIDs() { return new String[] { "GMT" }; }
}
