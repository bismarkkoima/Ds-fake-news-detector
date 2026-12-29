package javax.microedition.lcdui;

/** T9-style multi-tap text editing shared by TextField and TextBox. */
class Editor {
    private static final String[] MAP = { " 0", ".,?!1'-:/@", "abc2", "def3", "ghi4", "jkl5", "mno6", "pqrs7", "tuv8", "wxyz9" };
    String text = "";
    int max, constraints;
    private int last = -1, tap;
    private long at;
    private boolean caps;
    Editor(String t, int m, int c) { if (m <= 0) throw new IllegalArgumentException(); max = m; constraints = c; set(t); }
    void set(String t) { if (t == null) t = ""; if (t.length() > max) throw new IllegalArgumentException(); text = t; }
    String shown() {
        if ((constraints & TextField.PASSWORD) == 0) return text + "_";
        StringBuffer b = new StringBuffer();
        for (int i = 0; i < text.length(); i++) b.append('*');
        return b.append('_').toString();
    }
    /** Returns true when the key changed or was used by the editor. */
    boolean key(int k, String title) {
        int kind = constraints & TextField.CONSTRAINT_MASK;
        boolean digits = kind == TextField.NUMERIC || kind == TextField.PHONENUMBER || kind == TextField.DECIMAL;
        if (k == -5) { String s = Host.edit(title, text, max, constraints); if (s != null) text = s.length() > max ? s.substring(0, max) : s; return true; }
        if (k == -3) { if (text.length() > 0) text = text.substring(0, text.length() - 1); last = -1; return true; }
        if (k == 35) { if (digits) add('#'); else caps = !caps; return true; }
        if (k == 42) { add(kind == TextField.DECIMAL ? '.' : digits && text.length() == 0 ? '+' : '*'); return true; }
        if (k < 48 || k > 57) return false;
        if (digits) { add((char) k); return true; }
        String m = MAP[k - 48];
        long now = System.currentTimeMillis();
        if (k == last && now - at < 900 && text.length() > 0) { tap = (tap + 1) % m.length(); text = text.substring(0, text.length() - 1); } else tap = 0;
        last = k; at = now;
        char c = m.charAt(tap);
        add(caps ? Character.toUpperCase(c) : c);
        return true;
    }
    private void add(char c) { if (text.length() < max) text += c; }
}
