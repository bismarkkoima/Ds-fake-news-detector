package java.lang;

public final class Float extends Number {
    public static final float POSITIVE_INFINITY = 1.0f / 0.0f, NEGATIVE_INFINITY = -1.0f / 0.0f, NaN = 0.0f / 0.0f;
    public static final float MAX_VALUE = 3.4028235e+38f, MIN_VALUE = 1.4e-45f;
    private final float value;
    public Float(float v) { value = v; }
    public Float(double v) { value = (float) v; }
    public int intValue() { return (int) value; }
    public long longValue() { return (long) value; }
    public float floatValue() { return value; }
    public double doubleValue() { return value; }
    public boolean isNaN() { return value != value; }
    public boolean isInfinite() { return isInfinite(value); }
    public int hashCode() { return floatToIntBits(value); }
    public boolean equals(Object o) { return o instanceof Float && floatToIntBits(((Float) o).value) == floatToIntBits(value); }
    public String toString() { return String.valueOf(value); }
    public static String toString(float f) { return String.valueOf(f); }
    public static boolean isNaN(float f) { return f != f; }
    public static boolean isInfinite(float f) { return f == POSITIVE_INFINITY || f == NEGATIVE_INFINITY; }
    public static float parseFloat(String s) { return (float) Double.parseDouble(s); }
    public static Float valueOf(String s) { return new Float(parseFloat(s)); }
    public static native int floatToIntBits(float f);
    public static native float intBitsToFloat(int i);
}
