package javax.microedition.io;

import java.io.*;

/** Networking is not emulated: every connection fails the way a phone without coverage would. */
public class Connector {
    public static final int READ = 1, WRITE = 2, READ_WRITE = 3;
    private Connector() { }
    public static Connection open(String n) throws IOException { throw new ConnectionNotFoundException("No network: " + n); }
    public static Connection open(String n, int mode) throws IOException { return open(n); }
    public static Connection open(String n, int mode, boolean t) throws IOException { return open(n); }
    public static InputStream openInputStream(String n) throws IOException { open(n); return null; }
    public static DataInputStream openDataInputStream(String n) throws IOException { open(n); return null; }
    public static OutputStream openOutputStream(String n) throws IOException { open(n); return null; }
    public static DataOutputStream openDataOutputStream(String n) throws IOException { open(n); return null; }
}
