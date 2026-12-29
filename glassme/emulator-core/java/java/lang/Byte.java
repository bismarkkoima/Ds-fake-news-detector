package java.lang;

public final class Byte extends Number {
    public static final byte MIN_VALUE = -128, MAX_VALUE = 127;
    private final byte value;
    public Byte(byte v) { value = v; }
    public byte byteValue() { return value; }
    public int intValue() { return value; }
    public long longValue() { return value; }
    public float floatValue() { return value; }
    public double doubleValue() { return value; }
    public int hashCode() { return value; }
    public boolean equals(Object o) { return o instanceof Byte && ((Byte) o).value == value; }
    public String toString() { return String.valueOf((int) value); }
    public static byte parseByte(String s) { return parseByte(s, 10); }
    public static byte parseByte(String s, int radix) {
        int v = Integer.parseInt(s, radix);
        if (v != (byte) v) throw new NumberFormatException(s);
        return (byte) v;
    }
}
