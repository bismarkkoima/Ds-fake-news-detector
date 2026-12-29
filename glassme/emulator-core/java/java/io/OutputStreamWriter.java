package java.io;

public class OutputStreamWriter extends Writer {
    private final OutputStream out;
    private final String enc;
    public OutputStreamWriter(OutputStream o) { out = o; enc = null; }
    public OutputStreamWriter(OutputStream o, String e) throws UnsupportedEncodingException { out = o; enc = e; "".getBytes(e); }
    public void write(char[] c, int off, int len) throws IOException {
        String s = new String(c, off, len);
        out.write(enc == null ? s.getBytes() : s.getBytes(enc));
    }
    public void flush() throws IOException { out.flush(); }
    public void close() throws IOException { out.close(); }
}
