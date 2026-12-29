package java.lang;

public final class Short extends Number {
    public static final short MIN_VALUE = -32768, MAX_VALUE = 32767;
    private final short value;
    public Short(short v) { value = v; }
    public short shortValue() { return value; }
    public int intValue() { return value; }
    public long longValue() { return value; }
    public float floatValue() { return value; }
    public double doubleValue() { return value; }
    public int hashCode() { return value; }
    public boolean equals(Object o) { return o instanceof Short && ((Short) o).value == value; }
    public String toString() { return String.valueOf((int) value); }
    public static short parseShort(String s) { return parseShort(s, 10); }
    public static short parseShort(String s, int radix) {
        int v = Integer.parseInt(s, radix);
        if (v != (short) v) throw new NumberFormatException(s);
        return (short) v;
    }
}
