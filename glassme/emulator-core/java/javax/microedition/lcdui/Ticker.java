package javax.microedition.lcdui;

public class Ticker {
    private String s;
    public Ticker(String t) { setString(t); }
    public String getString() { return s; }
    public void setString(String t) { if (t == null) throw new NullPointerException(); s = t; }
}
