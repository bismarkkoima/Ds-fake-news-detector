package java.io;

public class DataOutputStream extends OutputStream implements DataOutput {
    protected OutputStream out;
    public DataOutputStream(OutputStream o) { out = o; }
    public void write(int b) throws IOException { out.write(b); }
    public void write(byte[] b, int off, int len) throws IOException { out.write(b, off, len); }
    public void flush() throws IOException { out.flush(); }
    public void close() throws IOException { flush(); out.close(); }
    public final void writeBoolean(boolean v) throws IOException { out.write(v ? 1 : 0); }
    public final void writeByte(int v) throws IOException { out.write(v); }
    public final void writeShort(int v) throws IOException { out.write(v >> 8); out.write(v); }
    public final void writeChar(int v) throws IOException { writeShort(v); }
    public final void writeInt(int v) throws IOException { writeShort(v >> 16); writeShort(v); }
    public final void writeLong(long v) throws IOException { writeInt((int) (v >> 32)); writeInt((int) v); }
    public final void writeFloat(float v) throws IOException { writeInt(Float.floatToIntBits(v)); }
    public final void writeDouble(double v) throws IOException { writeLong(Double.doubleToLongBits(v)); }
    public final void writeChars(String s) throws IOException { for (int i = 0; i < s.length(); i++) writeShort(s.charAt(i)); }
    public final void writeUTF(String s) throws IOException {
        byte[] b = new byte[s.length() * 3];
        int n = 0;
        for (int i = 0; i < s.length(); i++) {
            int c = s.charAt(i);
            if (c > 0 && c < 128) b[n++] = (byte) c;
            else if (c < 2048) { b[n++] = (byte) (192 | c >> 6); b[n++] = (byte) (128 | c & 63); }
            else { b[n++] = (byte) (224 | c >> 12); b[n++] = (byte) (128 | c >> 6 & 63); b[n++] = (byte) (128 | c & 63); }
        }
        if (n > 65535) throw new UTFDataFormatException();
        writeShort(n);
        out.write(b, 0, n);
    }
}
