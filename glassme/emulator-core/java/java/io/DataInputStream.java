package java.io;

public class DataInputStream extends InputStream implements DataInput {
    protected InputStream in;
    public DataInputStream(InputStream i) { in = i; }
    public int read() throws IOException { return in.read(); }
    public final int read(byte[] b) throws IOException { return in.read(b, 0, b.length); }
    public final int read(byte[] b, int off, int len) throws IOException { return in.read(b, off, len); }
    public long skip(long n) throws IOException { return in.skip(n); }
    public int available() throws IOException { return in.available(); }
    public void close() throws IOException { in.close(); }
    public void mark(int n) { in.mark(n); }
    public void reset() throws IOException { in.reset(); }
    public boolean markSupported() { return in.markSupported(); }
    public final void readFully(byte[] b) throws IOException { readFully(b, 0, b.length); }
    public final void readFully(byte[] b, int off, int len) throws IOException {
        while (len > 0) {
            int n = in.read(b, off, len);
            if (n < 0) throw new EOFException();
            off += n; len -= n;
        }
    }
    public final int skipBytes(int n) throws IOException { return (int) in.skip(n); }
    private int u() throws IOException { int v = in.read(); if (v < 0) throw new EOFException(); return v; }
    public final boolean readBoolean() throws IOException { return u() != 0; }
    public final byte readByte() throws IOException { return (byte) u(); }
    public final int readUnsignedByte() throws IOException { return u(); }
    public final int readUnsignedShort() throws IOException { int a = u(); return a << 8 | u(); }
    public final short readShort() throws IOException { return (short) readUnsignedShort(); }
    public final char readChar() throws IOException { return (char) readUnsignedShort(); }
    public final int readInt() throws IOException { int a = readUnsignedShort(); return a << 16 | readUnsignedShort(); }
    public final long readLong() throws IOException { long a = readInt(); return a << 32 | readInt() & 0xffffffffL; }
    public final float readFloat() throws IOException { return Float.intBitsToFloat(readInt()); }
    public final double readDouble() throws IOException { return Double.longBitsToDouble(readLong()); }
    public final String readUTF() throws IOException { return readUTF(this); }
    public static final String readUTF(DataInput in) throws IOException {
        int n = in.readUnsignedShort();
        byte[] b = new byte[n];
        in.readFully(b, 0, n);
        char[] c = new char[n];
        int k = 0;
        try {
            for (int i = 0; i < n; ) {
                int a = b[i++] & 255;
                if (a < 128) c[k++] = (char) a;
                else if (a >> 5 == 6) c[k++] = (char) ((a & 31) << 6 | b[i++] & 63);
                else if (a >> 4 == 14) { c[k++] = (char) ((a & 15) << 12 | (b[i] & 63) << 6 | b[i + 1] & 63); i += 2; }
                else throw new UTFDataFormatException();
            }
        } catch (ArrayIndexOutOfBoundsException e) { throw new UTFDataFormatException(); }
        return new String(c, 0, k);
    }
}
