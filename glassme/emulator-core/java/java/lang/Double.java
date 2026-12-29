package java.lang;

public final class Double extends Number {
    public static final double POSITIVE_INFINITY = 1.0 / 0.0, NEGATIVE_INFINITY = -1.0 / 0.0, NaN = 0.0 / 0.0;
    public static final double MAX_VALUE = 1.7976931348623157e+308, MIN_VALUE = 4.9e-324;
    private final double value;
    public Double(double v) { value = v; }
    public int intValue() { return (int) value; }
    public long longValue() { return (long) value; }
    public float floatValue() { return (float) value; }
    public double doubleValue() { return value; }
    public boolean isNaN() { return value != value; }
    public boolean isInfinite() { return isInfinite(value); }
    public int hashCode() { long b = doubleToLongBits(value); return (int) (b ^ b >>> 32); }
    public boolean equals(Object o) { return o instanceof Double && doubleToLongBits(((Double) o).value) == doubleToLongBits(value); }
    public String toString() { return String.valueOf(value); }
    public static String toString(double d) { return String.valueOf(d); }
    public static boolean isNaN(double d) { return d != d; }
    public static boolean isInfinite(double d) { return d == POSITIVE_INFINITY || d == NEGATIVE_INFINITY; }
    public static native double parseDouble(String s);
    public static Double valueOf(String s) { return new Double(parseDouble(s)); }
    public static native long doubleToLongBits(double d);
    public static native double longBitsToDouble(long l);
}
