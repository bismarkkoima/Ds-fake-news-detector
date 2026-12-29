package java.io;

public class InputStreamReader extends Reader {
    private final InputStream in;
    private final int mode;
    public InputStreamReader(InputStream i) { in = i; mode = 0; }
    public InputStreamReader(InputStream i, String enc) throws UnsupportedEncodingException {
        in = i;
        new String(new byte[0], enc);
        String e = enc.toUpperCase();
        mode = e.startsWith("UTF-16") || e.startsWith("UCS") || e.startsWith("UNICODE") ? e.endsWith("LE") ? 3 : 2 : e.startsWith("UTF") ? 1 : 0;
    }
    public int read() throws IOException {
        int a = in.read();
        if (a < 0 || mode == 0 || mode == 1 && a < 128) return a;
        int b = in.read();
        if (mode == 2) return a << 8 | b & 255;
        if (mode == 3) return (b & 255) << 8 | a;
        return a >> 5 == 6 ? (a & 31) << 6 | b & 63 : (a & 15) << 12 | (b & 63) << 6 | in.read() & 63;
    }
    public int read(char[] c, int off, int len) throws IOException {
        int n = 0;
        for (int v; n < len && (v = read()) >= 0; n++) c[off + n] = (char) v;
        return n == 0 && len > 0 ? -1 : n;
    }
    public boolean ready() throws IOException { return in.available() > 0; }
    public void close() throws IOException { in.close(); }
}
