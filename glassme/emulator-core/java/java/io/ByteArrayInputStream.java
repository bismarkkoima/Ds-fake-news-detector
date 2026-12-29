package java.io;

public class ByteArrayInputStream extends InputStream {
    protected byte[] buf;
    protected int pos, mark, count;
    public ByteArrayInputStream(byte[] b) { buf = b; count = b.length; }
    public ByteArrayInputStream(byte[] b, int off, int len) { buf = b; pos = mark = off; count = Math.min(off + len, b.length); }
    public int read() { return pos < count ? buf[pos++] & 255 : -1; }
    public int read(byte[] b, int off, int len) {
        if (off < 0 || len < 0 || off + len > b.length) throw new IndexOutOfBoundsException();
        if (pos >= count) return -1;
        len = Math.min(len, count - pos);
        if (len <= 0) return 0;
        System.arraycopy(buf, pos, b, off, len);
        pos += len;
        return len;
    }
    public long skip(long n) { int k = (int) Math.max(0L, Math.min(n, (long) (count - pos))); pos += k; return k; }
    public int available() { return count - pos; }
    public boolean markSupported() { return true; }
    public void mark(int limit) { mark = pos; }
    public void reset() { pos = mark; }
}
