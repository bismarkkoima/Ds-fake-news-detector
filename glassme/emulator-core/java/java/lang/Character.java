package java.lang;

public final class Character {
    public static final int MIN_RADIX = 2, MAX_RADIX = 36;
    public static final char MIN_VALUE = 0, MAX_VALUE = 0xffff;
    private final char value;
    public Character(char v) { value = v; }
    public char charValue() { return value; }
    public int hashCode() { return value; }
    public boolean equals(Object o) { return o instanceof Character && ((Character) o).value == value; }
    public String toString() { return String.valueOf(value); }
    public static boolean isDigit(char c) { return c >= '0' && c <= '9'; }
    public static boolean isLowerCase(char c) { return c != toUpperCase(c) || c == 0xdf; }
    public static boolean isUpperCase(char c) { return c != toLowerCase(c); }
    public static char toLowerCase(char c) { return String.valueOf(c).toLowerCase().charAt(0); }
    public static char toUpperCase(char c) { return c == 0xdf ? c : String.valueOf(c).toUpperCase().charAt(0); }
    public static int digit(char c, int radix) {
        int v = c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'z' ? c - 'a' + 10 : c >= 'A' && c <= 'Z' ? c - 'A' + 10 : 99;
        return v < radix ? v : -1;
    }
}
