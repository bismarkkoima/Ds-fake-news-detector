package javax.microedition.lcdui;

import java.util.Vector;

public abstract class Displayable {
    private String title;
    private Ticker ticker;
    CommandListener listener;
    final Vector commands = new Vector();
    Displayable() { }
    public String getTitle() { return title; }
    public void setTitle(String t) { title = t; redraw(); }
    public Ticker getTicker() { return ticker; }
    public void setTicker(Ticker t) { ticker = t; redraw(); }
    public int getWidth() { return Display.W; }
    public int getHeight() { return Display.H - Screen.BAR - (title == null ? 0 : Screen.BAR); }
    public boolean isShown() { return Display.current == this && Display.menu == null; }
    protected void sizeChanged(int w, int h) { }
    public void addCommand(Command c) {
        if (commands.contains(c)) return;
        int i = 0;
        while (i < commands.size() && ((Command) commands.elementAt(i)).getPriority() <= c.getPriority()) i++;
        commands.insertElementAt(c, i);
        redraw();
    }
    public void removeCommand(Command c) { commands.removeElement(c); redraw(); }
    public void setCommandListener(CommandListener l) { listener = l; }

    void redraw() { if (Display.current == this) Display.dirty(); }
    boolean hasBar() { return true; }
    abstract void paintAll(Graphics g);
    abstract void key(int type, int code);
    abstract void pointer(int type, int x, int y);
    void fire(Command c) { if (listener != null) listener.commandAction(c, this); }

    /** The command on the right soft key: the first "negative" command, else the second of exactly two. */
    Command right() {
        for (int i = 0; i < commands.size(); i++) {
            Command c = (Command) commands.elementAt(i);
            int t = c.getCommandType();
            if (t == Command.BACK || t == Command.EXIT || t == Command.CANCEL || t == Command.STOP) return c;
        }
        return commands.size() == 2 ? (Command) commands.elementAt(1) : null;
    }
    Vector menuCommands() {
        Vector v = new Vector();
        Command r = right();
        for (int i = 0; i < commands.size(); i++) if (commands.elementAt(i) != r) v.addElement(commands.elementAt(i));
        return v;
    }
    /** Handles a soft key; returns false when no command is bound to it. */
    boolean soft(boolean left) {
        if (!left) { Command r = right(); if (r == null) return false; fire(r); return true; }
        Vector v = menuCommands();
        if (v.size() == 0) return false;
        if (v.size() == 1) { fire((Command) v.elementAt(0)); return true; }
        List m = new List("Options", Choice.IMPLICIT);
        for (int i = 0; i < v.size(); i++) m.append(((Command) v.elementAt(i)).getLabel(), null);
        Display.menu = m;
        Display.dirty();
        return true;
    }
    void paintBar(Graphics g) {
        Vector v = menuCommands();
        Command r = right();
        Screen.bar(g, v.size() > 1 ? "Options" : v.size() == 1 ? ((Command) v.elementAt(0)).getLabel() : leftHint(), r == null ? "" : r.getLabel());
    }
    String leftHint() { return ""; }
    void paintTitle(Graphics g) {
        if (title == null) return;
        g.setColor(0x16233D); g.fillRect(0, 0, Display.W, Screen.BAR);
        g.setColor(0x0B5ED7); g.fillRect(0, Screen.BAR - 1, Display.W, 1);
        g.setColor(0xF2F7FF); g.setFont(Screen.BOLD);
        g.drawString(ticker == null ? title : title + " - " + ticker.getString(), Display.W / 2, 2, Graphics.TOP | Graphics.HCENTER);
    }
}
