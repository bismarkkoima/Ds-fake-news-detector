package java.io;

public class ByteArrayOutputStream extends OutputStream {
    protected byte[] buf;
    protected int count;
    public ByteArrayOutputStream() { this(32); }
    public ByteArrayOutputStream(int n) { buf = new byte[n]; }
    private void grow(int n) {
        if (n <= buf.length) return;
        byte[] b = new byte[Math.max(n, buf.length * 2)];
        System.arraycopy(buf, 0, b, 0, count);
        buf = b;
    }
    public void write(int b) { grow(count + 1); buf[count++] = (byte) b; }
    public void write(byte[] b, int off, int len) { grow(count + len); System.arraycopy(b, off, buf, count, len); count += len; }
    public void reset() { count = 0; }
    public byte[] toByteArray() { byte[] b = new byte[count]; System.arraycopy(buf, 0, b, 0, count); return b; }
    public int size() { return count; }
    public String toString() { return new String(buf, 0, count); }
}
